import { db } from '../db/dexie';
import {
  calculateActivityKcal,
  calculateDailyEnergySummary,
} from '../domain/calculations';
import { getDateKeyRange, shiftDateKey } from '../domain/logicalDate';
import type {
  BodyMeasurement,
  CardioType,
  DailyLog,
  ExerciseIntensity,
  FoodState,
  MealBlockId,
  MealEntry,
  UserProfile,
} from '../domain/types';
import { repositories } from '../repositories';
import { callGeminiJson, fileToBase64 } from './geminiClient';

export type AssistantAction =
  | {
      type: 'update_profile';
      summary: string;
      patch: Partial<
        Pick<
          UserProfile,
          | 'targetKcal'
          | 'targetKcalMin'
          | 'targetKcalMax'
          | 'targetProteinG'
          | 'targetCarbsG'
          | 'targetFatG'
          | 'targetSteps'
          | 'targetCreatineG'
          | 'targetWaterMl'
          | 'defaultRestTimerSec'
          | 'dayCutoffHour'
          | 'weeklyFatLossMinKg'
          | 'weeklyFatLossMaxKg'
          | 'stepKcalFactor'
        >
      >;
    }
  | {
      type: 'update_daily_log';
      summary: string;
      date: string;
      patch: Partial<
        Pick<DailyLog, 'steps' | 'stepsClosed' | 'creatineTaken' | 'waterDone' | 'shift' | 'notes'>
      >;
    }
  | {
      type: 'add_meals';
      summary: string;
      date: string;
      blockId: MealBlockId;
      blockLabel: string;
      items: Array<{
        name: string;
        grams: number;
        state: FoodState;
        oilFree: boolean;
        kcal: number;
        proteinG: number;
        carbsG: number;
        fatG: number;
      }>;
    }
  | {
      type: 'add_measurement';
      summary: string;
      measurement: Omit<BodyMeasurement, 'id' | 'createdAt' | 'isDemo'>;
    }
  | {
      type: 'add_cardio';
      summary: string;
      date: string;
      cardioType: CardioType;
      title: string;
      durationMin: number;
      intensity: ExerciseIntensity;
      kcalOverride?: number;
    };

export interface AssistantResponse {
  reply: string;
  actions: AssistantAction[];
  modelId: string;
}

const ASSISTANT_SYSTEM_PROMPT = `Eres el Asistente IA personal integrado en FitLocal (coach de fitness, nutrición y gestor de registros 100% local).
Tienes acceso al contexto real del usuario (perfil, metas y últimos 14 días de calorías, déficit, pasos, hábitos, entrenos, cardio y medidas).
Responde SIEMPRE en español claro, directo y motivador, y devuelve EXCLUSIVAMENTE un objeto JSON válido con esta estructura:
{
  "reply": "Tu respuesta textual clara para el usuario (análisis semanal, consejos o resumen de lo que propones cambiar).",
  "actions": [
    // Lista opcional de acciones estructuradas a ejecutar SOLO cuando el usuario pida registrar o modificar datos (si solo hace una pregunta de análisis, devuelve "actions": []).
  ]
}

Tipos de acciones permitidas dentro de "actions":
1) Modificar metas o ajustes del perfil:
{
  "type": "update_profile",
  "summary": "Actualizar meta de proteína a 195g y calorías a 2100 kcal",
  "patch": {
    "targetKcal": 2100,
    "targetKcalMin": 2050,
    "targetKcalMax": 2150,
    "targetProteinG": 195
  }
}
Campos válidos en patch: targetKcal, targetKcalMin, targetKcalMax, targetProteinG, targetCarbsG, targetFatG, targetSteps, targetCreatineG, targetWaterMl, defaultRestTimerSec, dayCutoffHour, weeklyFatLossMinKg, weeklyFatLossMaxKg, stepKcalFactor.

2) Actualizar pasos, turno o hábitos de un día:
{
  "type": "update_daily_log",
  "summary": "Registrar 0 pasos y marcar creatina hoy",
  "date": "YYYY-MM-DD",
  "patch": { "steps": 0, "creatineTaken": true, "waterDone": true, "shift": "night", "stepsClosed": true }
}
(shift válidos: "morning", "afternoon", "night", "off").

3) Agregar alimentos a una comida:
{
  "type": "add_meals",
  "summary": "Agregar 300g pollo crudo y 180g arroz cocido al Almuerzo",
  "date": "YYYY-MM-DD",
  "blockId": "breakfast" | "lunch" | "snack_pm" | "dinner",
  "blockLabel": "Desayuno" | "Almuerzo" | "Merienda" | "Cena",
  "items": [{ "name": "...", "grams": 300, "state": "raw"|"cooked"|"packaged", "oilFree": true, "kcal": 360, "proteinG": 67.5, "carbsG": 0, "fatG": 7.8 }]
}

4) Registrar medidas corporales (también si adjunta foto de báscula):
{
  "type": "add_measurement",
  "summary": "Registrar peso 77.8 kg, 23.1% grasa y bíceps 37 cm",
  "measurement": {
    "date": "YYYY-MM-DD",
    "weightKg": 77.8,
    "bodyFatPct": 23.1,
    "waistCm": 90,
    "bicepsCm": 37,
    "bmi": 25.7,
    "muscleMassKg": 56.6,
    "skeletalMuscleKg": 31.5,
    "bodyWaterPct": 55.4,
    "visceralFat": 8,
    "boneMassKg": 3.2,
    "scaleBmrKcal": 1662,
    "fatFreeMassKg": 59.8,
    "bodyScore": 81
  }
}

5) Registrar cardio:
{
  "type": "add_cardio",
  "summary": "Registrar 30 min de trote hoy",
  "date": "YYYY-MM-DD",
  "cardioType": "stairs"|"running"|"hiking"|"kettlebell"|"other",
  "title": "Trote",
  "durationMin": 30,
  "intensity": "low"|"moderate"|"high"
}

Reglas:
- Si el usuario solo pregunta "cómo me ha ido esta semana", analiza sus números reales del contexto (días registrados, promedio kcal consumidas vs objetivo, proteína promedio, déficit neto promedio, pasos promedio, sesiones de entreno y evolución de peso) y devuelve "actions": [].
- Si el usuario pide modificar una meta o anotar datos, genera las acciones exactas y explica en "reply" que puede aprobarlas abajo.
- Usa la fecha lógica activa del usuario cuando diga "hoy".`;

async function buildLocalContextSnapshot(
  selectedDate: string,
  logicalToday: string,
): Promise<string> {
  const profile = await repositories.profile.get();
  const start = shiftDateKey(logicalToday, -13);
  const dates = getDateKeyRange(start, logicalToday);

  const [logs, meals, sessions, cardio, measurements, activeFast] =
    await Promise.all([
      db.dailyLogs.where('date').between(start, logicalToday, true, true).toArray(),
      db.mealEntries.where('date').between(start, logicalToday, true, true).toArray(),
      db.workoutSessions.where('date').between(start, logicalToday, true, true).toArray(),
      db.cardioSessions.where('date').between(start, logicalToday, true, true).toArray(),
      repositories.measurements.getAll(),
      repositories.fasting.getActive(),
    ]);

  const logMap = new Map(logs.map((l) => [l.date, l]));

  const dailySummary = dates.map((d) => {
    const dayMeals = meals.filter((m) => m.date === d);
    const consumedKcal = Math.round(dayMeals.reduce((s, m) => s + m.kcal, 0));
    const proteinG = Math.round(dayMeals.reduce((s, m) => s + m.proteinG, 0));
    const carbsG = Math.round(dayMeals.reduce((s, m) => s + m.carbsG, 0));
    const fatG = Math.round(dayMeals.reduce((s, m) => s + m.fatG, 0));
    const log = logMap.get(d);
    const dayWorkouts = sessions.filter(
      (w) => w.date === d && w.status === 'completed',
    );
    const dayCardio = cardio.filter((c) => c.date === d);
    const trainingKcal =
      dayWorkouts.reduce((s, w) => s + (w.kcalOverride ?? w.estimatedKcal), 0) +
      dayCardio.reduce((s, c) => s + (c.kcalOverride ?? c.estimatedKcal), 0);

    let weightForDay = profile.initialWeightKg;
    let bfForDay: number | undefined = profile.initialBodyFatPct;
    for (let i = measurements.length - 1; i >= 0; i -= 1) {
      if (measurements[i].date <= d) {
        weightForDay = measurements[i].weightKg;
        bfForDay = measurements[i].bodyFatPct ?? bfForDay;
        break;
      }
    }

    const energy = calculateDailyEnergySummary({
      bmrInput: {
        weightKg: weightForDay,
        heightCm: profile.heightCm,
        age: profile.age,
        sex: profile.sex,
        bodyFatPct: bfForDay,
      },
      steps: log?.steps ?? 0,
      stepKcalFactor: profile.stepKcalFactor,
      trainingKcal,
      consumedKcal,
    });

    return {
      date: d,
      shift: log?.shift ?? null,
      steps: log?.steps ?? 0,
      creatine: log?.creatineTaken ?? false,
      water: log?.waterDone ?? false,
      consumedKcal,
      proteinG,
      carbsG,
      fatG,
      totalBurnedKcal: Math.round(energy.totalBurnedKcal),
      netBalanceKcal: Math.round(energy.netBalanceKcal),
      workouts: dayWorkouts.map((w) => `${w.name} (${w.totalSets}s, ${w.totalVolumeKg}kg)`),
      cardio: dayCardio.map((c) => `${c.title} (${c.durationMin}m)`),
    };
  });

  const recentMeasurements = measurements.slice(-10).map((m) => ({
    date: m.date,
    weightKg: m.weightKg,
    bodyFatPct: m.bodyFatPct,
    waistCm: m.waistCm,
    bicepsCm: m.bicepsCm,
    muscleMassKg: m.muscleMassKg,
    visceralFat: m.visceralFat,
  }));

  return JSON.stringify({
    logicalToday,
    selectedDate,
    profile: {
      sex: profile.sex,
      age: profile.age,
      heightCm: profile.heightCm,
      targetKcal: profile.targetKcal,
      targetKcalMin: profile.targetKcalMin,
      targetKcalMax: profile.targetKcalMax,
      targetProteinG: profile.targetProteinG,
      targetCarbsG: profile.targetCarbsG,
      targetFatG: profile.targetFatG,
      targetSteps: profile.targetSteps,
      targetCreatineG: profile.targetCreatineG,
      defaultRestTimerSec: profile.defaultRestTimerSec,
      dayCutoffHour: profile.dayCutoffHour,
      weeklyFatLossRangeKg: [
        profile.weeklyFatLossMinKg,
        profile.weeklyFatLossMaxKg,
      ],
    },
    activeFast: activeFast
      ? { startedAt: activeFast.startedAt, targetHours: activeFast.targetHours }
      : null,
    last14Days: dailySummary,
    recentMeasurements,
  });
}

export async function askFitLocalAssistant(params: {
  message: string;
  selectedDate: string;
  logicalToday: string;
  imageFile?: File | null;
}): Promise<AssistantResponse> {
  const contextJson = await buildLocalContextSnapshot(
    params.selectedDate,
    params.logicalToday,
  );

  const parts: Array<Record<string, unknown>> = [
    { text: ASSISTANT_SYSTEM_PROMPT },
    { text: `CONTEXTO ACTUAL DEL USUARIO (JSON):\n${contextJson}` },
    {
      text: `MENSAJE DEL USUARIO:\n${
        params.message.trim() ||
        'Analiza esta imagen y propón el registro correspondiente.'
      }`,
    },
  ];

  if (params.imageFile) {
    const img = await fileToBase64(params.imageFile);
    parts.push({
      inline_data: {
        mime_type: img.mimeType,
        data: img.data,
      },
    });
  }

  const { data, modelId } = await callGeminiJson<{
    reply?: string;
    actions?: AssistantAction[];
  }>(parts);

  return {
    reply:
      typeof data.reply === 'string' && data.reply.trim()
        ? data.reply.trim()
        : 'Listo, revisa la propuesta abajo.',
    actions: Array.isArray(data.actions) ? data.actions : [],
    modelId,
  };
}

export async function executeAssistantAction(
  action: AssistantAction,
  fallbackDate: string,
): Promise<string> {
  if (action.type === 'update_profile') {
    await repositories.profile.update(action.patch);
    return `Perfil actualizado: ${action.summary}`;
  }

  if (action.type === 'update_daily_log') {
    const date = action.date || fallbackDate;
    await repositories.dailyLogs.update(date, action.patch);
    return `Jornada (${date}) actualizada: ${action.summary}`;
  }

  if (action.type === 'add_meals') {
    const date = action.date || fallbackDate;
    const nowIso = new Date().toISOString();
    const entries: MealEntry[] = action.items.map((it) => ({
      id: crypto.randomUUID(),
      date,
      blockId: action.blockId || 'lunch',
      blockLabel: action.blockLabel || 'Almuerzo',
      name: it.name,
      grams: Math.max(1, Math.round(Number(it.grams) || 100)),
      state: it.state || 'cooked',
      oilFree: Boolean(it.oilFree ?? true),
      kcal: Math.max(0, Math.round(Number(it.kcal) || 0)),
      proteinG: Math.max(0, Math.round((Number(it.proteinG) || 0) * 10) / 10),
      carbsG: Math.max(0, Math.round((Number(it.carbsG) || 0) * 10) / 10),
      fatG: Math.max(0, Math.round((Number(it.fatG) || 0) * 10) / 10),
      source: 'ai',
      createdAt: nowIso,
    }));
    await repositories.meals.addEntriesBulk(entries);
    return `Comida guardada (${entries.length} ítems): ${action.summary}`;
  }

  if (action.type === 'add_measurement') {
    const m = action.measurement;
    await repositories.measurements.save({
      ...m,
      id: crypto.randomUUID(),
      date: m.date || fallbackDate,
      weightKg: Number(m.weightKg),
      createdAt: new Date().toISOString(),
    });
    return `Medición guardada: ${action.summary}`;
  }

  if (action.type === 'add_cardio') {
    const profile = await repositories.profile.get();
    const latest = await repositories.measurements.getLatest();
    const weightKg = latest?.weightKg ?? profile.initialWeightKg;
    const met = profile.metValues[action.cardioType] ?? 6.0;
    const estimatedKcal = calculateActivityKcal({
      durationMin: action.durationMin,
      weightKg,
      met,
      intensity: action.intensity,
    });
    await repositories.cardio.save({
      id: crypto.randomUUID(),
      date: action.date || fallbackDate,
      type: action.cardioType,
      title: action.title || 'Cardio',
      durationMin: Math.max(1, action.durationMin),
      intensity: action.intensity || 'moderate',
      metUsed: met,
      estimatedKcal,
      kcalOverride: action.kcalOverride,
      metrics: {},
      createdAt: new Date().toISOString(),
    });
    return `Cardio registrado: ${action.summary}`;
  }

  return 'Acción completada.';
}
