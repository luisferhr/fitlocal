import type { FoodState } from '../domain/types';
import { callGeminiJson, fileToBase64 } from './geminiClient';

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
- Si el usuario menciona marcas locales (ej. Soprole, Colun, etc.) o unidades ("2 huevos", "1 lata de atún", "2 cucharadas"), estima gramos realistas por unidad/porción y macros precisos.
- Nunca incluyas markdown ni texto fuera del JSON.`;

export async function analyzeMealWithGemini(params: {
  text?: string;
  imageFile?: File | null;
}): Promise<AiDetectedFood[]> {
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

  const { data } = await callGeminiJson<{ items?: unknown[] }>(parts);
  const items = data?.items;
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
