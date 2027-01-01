import { getStoredApiKeys } from './apiKeys';

const WORKING_MODEL_STORAGE_KEY = 'fitlocal_gemini_working_model';

const DEFAULT_MODEL_CANDIDATES = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-flash-latest',
  'gemini-flash-lite-latest',
  'gemini-2.5-flash-lite',
] as const;

export function fileToBase64(
  file: File,
): Promise<{ mimeType: string; data: string }> {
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

export function extractJsonObject<T = unknown>(text: string): T {
  const cleaned = text
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '');

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as T;
    }
    throw new Error('Gemini no devolvió un JSON válido.');
  }
}

export async function callGeminiJson<T = unknown>(
  parts: Array<Record<string, unknown>>,
): Promise<{ data: T; modelId: string }> {
  const { geminiApiKey } = getStoredApiKeys();
  const key = geminiApiKey.trim();
  if (!key) {
    throw new Error(
      'Configura tu Gemini API Key en Ajustes para usar el asistente de IA.',
    );
  }

  const cached = getCachedModel();
  const tried = new Set<string>();
  const initialQueue = [
    ...(cached ? [cached] : []),
    ...DEFAULT_MODEL_CANDIDATES,
  ];

  let lastErrorText = '';
  let lastStatus = 0;

  const tryList = async (
    models: string[],
  ): Promise<{ data: T; modelId: string } | null> => {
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
        return { data: extractJsonObject<T>(modelText), modelId };
      }

      lastStatus = res.status;
      lastErrorText = await res.text().catch(() => '');

      if (res.status === 404 || res.status === 429 || res.status === 503) {
        continue;
      }
      break;
    }
    return null;
  };

  const firstAttempt = await tryList(initialQueue);
  if (firstAttempt) return firstAttempt;

  if (lastStatus === 404 || lastStatus === 429 || lastStatus === 503) {
    const discovered = await discoverGenerateContentModels(key);
    const secondAttempt = await tryList(discovered.slice(0, 6));
    if (secondAttempt) return secondAttempt;
  }

  throw new Error(
    `Gemini API error HTTP ${lastStatus}${
      lastErrorText ? `: ${lastErrorText.slice(0, 180)}` : ''
    }`,
  );
}
