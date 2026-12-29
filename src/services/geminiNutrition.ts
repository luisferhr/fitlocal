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
    reader.onerror = () => reject(new Error('Error leyendo el archivo de imagen.'));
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

  const parts: Array<Record<string, unknown>> = [
    { text: SYSTEM_PROMPT },
  ];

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

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
    key,
  )}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.1,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Gemini API error HTTP ${res.status}${errText ? `: ${errText.slice(0, 140)}` : ''}`,
    );
  }

  const json = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const modelText = json.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!modelText) {
    throw new Error('Gemini devolvió una respuesta vacía.');
  }

  return parseStrictJsonResponse(modelText);
}
