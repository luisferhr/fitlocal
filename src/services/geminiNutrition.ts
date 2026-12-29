import type { FoodState } from '../domain/types';
import { getStoredApiKeys } from './apiKeys';

export interface AiDetectedFood {
  id: string;
  name: string;
  grams: number;
  state: FoodState;
  oilFree: boolean;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

const WORKING_MODEL_STORAGE_KEY = 'fitlocal_gemini_working_model';

/**
 * Ordered preference of fast, multimodal Gemini models supported for new API keys.
 * Falls back automatically if a model returns 404 (unavailable/deprecated) or 429/503.
 */
const DEFAULT_MODEL_CANDIDATES = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-flash-latest',
  'gemini-flash-lite-latest',
  'gemini-2.5-flash-lite',
] as const;

const SYSTEM_PROMPT = `Eres un nutricionista técnico para la app FitLocal.
Devuelve EXCLUSIVAMENTE un objeto JSON válido con la estructura exacta:
{
  "items": [
    {
      "name": "Nombre claro en español",
      "grams": 150,
      "state": "raw" | "cooked" | "packaged",
      "oilFree": true,
      "kcal": 200,
      "proteinG": 30,
      "carbsG": 10,
      "fatG": 4
    }
  ]
}
Reglas estrictas:
- Respeta siempre el estado indicado (crudo = "raw", cocido = "cooked", envasado/etiqueta = "packaged").
- Si el usuario dice "sin aceite" o "airfryer" o "hervido", marca "oilFree": true y NO agregues calorías de aceite.
- Los valores kcal, proteinG, carbsG y fatG deben corresponder al total de los "grams" indicados (no por 100g, salvo que la foto sea una etiqueta sin gramos especificados, en cuyo caso usa 100g o la porción indicada).
- Si el usuario menciona marcas locales (ej. Soprole, Colun, etc.) o unidades ("2 huevos", "1 lata de atún", "2 cucharadas"), estima gramos realistas por unidad/porción y macros precisos.
- Nunca incluyas markdown ni texto fuera del JSON.`;

function fileToBase64(file: File): Promise<{ mimeType: string; data: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const match = result.match(/^data:([^;]+);base64,(.*)$/);
      if (!match) {
        reject(new Error('No se pudo leer la imagen.'));
        return;
      }
      resolve({ mimeType: match[1], data: match[2] });
    };
    reader.onerror = () =>
      reject(new Error('Error leyendo el archivo de imagen.'));
    reader.readAsDataURL(file);
  });
}

function parseStrictJsonResponse(text: string): AiDetectedFood[] {
  const cleaned = text
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '');

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      parsed = JSON.parse(cleaned.slice(start, end + 1));
    } else {
      throw new Error('Gemini no devolvió un JSON válido.');
    }
  }

  const items = (parsed as { items?: unknown[] })?.items;
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('No se detectaron alimentos en la respuesta.');
  }

  return items.map((raw) => {
    const o = raw as Record<string, unknown>;
    const rawState = String(o.state ?? 'cooked').toLowerCase();
    const state: FoodState =
      rawState === 'raw' || rawState === 'crudo'
        ? 'raw'
        : rawState === 'packaged' || rawState === 'envasado'
          ? 'packaged'
          : 'cooked';

    return {
      id: crypto.randomUUID(),
      name: String(o.name ?? 'Alimento').trim(),
      grams: Math.max(1, Math.round(Number(o.grams) || 100)),
      state,
      oilFree: Boolean(o.oilFree ?? true),
      kcal: Math.max(0, Math.round(Number(o.kcal) || 0)),
      proteinG: Math.max(0, Math.round((Number(o.proteinG) || 0) * 10) / 10),
      carbsG: Math.max(0, Math.round((Number(o.carbsG) || 0) * 10) / 10),
      fatG: Math.max(0, Math.round((Number(o.fatG) || 0) * 10) / 10),
    };
  });
}

function getCachedModel(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(WORKING_MODEL_STORAGE_KEY);
}

function setCachedModel(modelId: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(WORKING_MODEL_STORAGE_KEY, modelId);
}

async function discoverGenerateContentModels(apiKey: string): Promise<string[]> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(
        apiKey,
      )}`,
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      models?: Array<{
        name?: string;
        supportedGenerationMethods?: string[];
      }>;
    };

    const excluded =
      /(embedding|imagen|veo|tts|audio|live|aqa|robotics|computer-use|image-generation|-image$|gemini-2\.0|gemini-2\.5-flash$|gemini-2\.5-pro$)/i;
    const valid = (data.models ?? [])
      .filter(
        (m) =>
          m.name &&
          m.supportedGenerationMethods?.includes('generateContent') &&
          /gemini/i.test(m.name) &&
          !excluded.test(m.name.replace(/^models\//, '')),
      )
      .map((m) => m.name!.replace(/^models\//, ''));

    // Prefer flash / flash-lite models first
    return valid.sort((a, b) => {
      const score = (id: string) =>
        (/flash-lite/i.test(id) ? 3 : /flash/i.test(id) ? 2 : 1) +
        (/latest/i.test(id) ? 0.5 : 0);
      return score(b) - score(a);
    });
  } catch {
    return [];
  }
}

async function callGenerateContent(
  apiKey: string,
  modelId: string,
  parts: Array<Record<string, unknown>>,
): Promise<Response> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    modelId,
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  return fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseMimeType: 'application/json',
      },
    }),
  });
}

export async function analyzeMealWithGemini(params: {
  text?: string;
  imageFile?: File | null;
}): Promise<AiDetectedFood[]> {
  const { geminiApiKey } = getStoredApiKeys();
  const key = geminiApiKey.trim();
  if (!key) {
    throw new Error(
      'Configura tu Gemini API Key en Ajustes para usar el asistente de nutrición IA.',
    );
  }

  const parts: Array<Record<string, unknown>> = [{ text: SYSTEM_PROMPT }];

  if (params.text?.trim()) {
    parts.push({
      text: `Entrada del usuario: ${params.text.trim()}`,
    });
  } else if (params.imageFile) {
    parts.push({
      text: 'Lee esta etiqueta nutricional o comida y devuelve los alimentos/macros en JSON estricto.',
    });
  }

  if (params.imageFile) {
    const img = await fileToBase64(params.imageFile);
    parts.push({
      inline_data: {
        mime_type: img.mimeType,
        data: img.data,
      },
    });
  }

  const cached = getCachedModel();
  const tried = new Set<string>();
  const initialQueue = [
    ...(cached ? [cached] : []),
    ...DEFAULT_MODEL_CANDIDATES,
  ];

  let lastErrorText = '';
  let lastStatus = 0;

  const tryList = async (models: string[]): Promise<AiDetectedFood[] | null> => {
    for (const modelId of models) {
      if (tried.has(modelId)) continue;
      tried.add(modelId);

      const res = await callGenerateContent(key, modelId, parts);
      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
          }>;
        };
        const modelText = json.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!modelText) {
          throw new Error('Gemini devolvió una respuesta vacía.');
        }
        setCachedModel(modelId);
        return parseStrictJsonResponse(modelText);
      }

      lastStatus = res.status;
      lastErrorText = await res.text().catch(() => '');

      // Retry next model only on 404 (model unavailable/deprecated), 429 (quota), or 503 (overloaded)
      if (res.status === 404 || res.status === 429 || res.status === 503) {
        continue;
      }
      // Auth/400 errors should fail immediately
      break;
    }
    return null;
  };

  const firstAttempt = await tryList(initialQueue);
  if (firstAttempt) return firstAttempt;

  // Dynamic discovery fallback if every default candidate returned 404/429/503
  if (lastStatus === 404 || lastStatus === 429 || lastStatus === 503) {
    const discovered = await discoverGenerateContentModels(key);
    const secondAttempt = await tryList(discovered.slice(0, 6));
    if (secondAttempt) return secondAttempt;
  }

  throw new Error(
    `Gemini API error HTTP ${lastStatus}${lastErrorText ? `: ${lastErrorText.slice(0, 180)}` : ''}`,
  );
}
