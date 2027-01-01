import { callGeminiJson, fileToBase64 } from './geminiClient';

export interface ParsedBodyScan {
  date?: string; // YYYY-MM-DD if clearly visible
  weightKg?: number;
  bodyFatPct?: number;
  waistCm?: number;
  bicepsCm?: number;
  bmi?: number;
  muscleMassKg?: number;
  skeletalMuscleKg?: number;
  bodyWaterPct?: number;
  visceralFat?: number;
  boneMassKg?: number;
  scaleBmrKcal?: number;
  fatFreeMassKg?: number;
  bodyScore?: number;
  notes?: string;
}

const BODY_SCAN_PROMPT = `Eres un lector experto de capturas de básculas inteligentes (Xiaomi Mi Fitness, Zepp Life, Huawei Health, Renpho, InBody, etc.) y reportes de medidas corporales.
Analiza la imagen adjunta y devuelve EXCLUSIVAMENTE un objeto JSON válido con los campos numéricos que sean legibles (omite o pon null en cualquier campo que no aparezca en la imagen):
{
  "date": "YYYY-MM-DD o null (solo si la fecha es legible en la imagen)",
  "weightKg": 77.8,
  "bodyFatPct": 23.1,
  "bmi": 25.7,
  "muscleMassKg": 56.6,
  "skeletalMuscleKg": 31.5,
  "bodyWaterPct": 55.4,
  "visceralFat": 8,
  "boneMassKg": 3.2,
  "scaleBmrKcal": 1662,
  "fatFreeMassKg": 59.8,
  "bodyScore": 81,
  "waistCm": null,
  "bicepsCm": null,
  "notes": "Resumen breve opcional (ej. lectura báscula inteligente)"
}
Reglas estrictas:
- Usa punto decimal (ej. 77.8, no 77,8).
- Si la masa muscular aparece en kg (ej. 56.6 kg) ponla en muscleMassKg. Si aparece músculo esquelético en kg (ej. 31.5 kg) ponlo en skeletalMuscleKg.
- Si aparece "Body water" en % (ej. 55.4%) ponlo en bodyWaterPct.
- Si aparece "Basal metabolic rate" / "Metabolismo basal" (ej. 1662 kcal) ponlo en scaleBmrKcal.
- Si aparece "Fat-free body weight" / "Peso sin grasa" (ej. 59.8 kg) ponlo en fatFreeMassKg.
- No inventes números que no estén en la imagen. Devuelve únicamente JSON válido.`;

function optNum(val: unknown): number | undefined {
  if (val === null || val === undefined || val === '') return undefined;
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : undefined;
}

export async function analyzeBodyScanWithGemini(
  imageFile: File,
): Promise<ParsedBodyScan> {
  const img = await fileToBase64(imageFile);
  const { data } = await callGeminiJson<Record<string, unknown>>([
    { text: BODY_SCAN_PROMPT },
    {
      inline_data: {
        mime_type: img.mimeType,
        data: img.data,
      },
    },
  ]);

  const rawDate = typeof data.date === 'string' ? data.date.trim() : '';
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : undefined;

  return {
    date: validDate,
    weightKg: optNum(data.weightKg),
    bodyFatPct: optNum(data.bodyFatPct),
    waistCm: optNum(data.waistCm),
    bicepsCm: optNum(data.bicepsCm),
    bmi: optNum(data.bmi),
    muscleMassKg: optNum(data.muscleMassKg),
    skeletalMuscleKg: optNum(data.skeletalMuscleKg),
    bodyWaterPct: optNum(data.bodyWaterPct),
    visceralFat: optNum(data.visceralFat),
    boneMassKg: optNum(data.boneMassKg),
    scaleBmrKcal: optNum(data.scaleBmrKcal),
    fatFreeMassKg: optNum(data.fatFreeMassKg),
    bodyScore: optNum(data.bodyScore),
    notes: typeof data.notes === 'string' ? data.notes.trim() || undefined : undefined,
  };
}
