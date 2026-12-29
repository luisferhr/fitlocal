import type {
  CoreMealBlockId,
  ExerciseCatalogItem,
  FoodItem,
  UserProfile,
  WorkShift,
  WorkoutTemplate,
} from './types';

export const CORE_MEAL_BLOCKS: ReadonlyArray<{ id: CoreMealBlockId; label: string }> = [
  { id: 'breakfast', label: 'Desayuno' },
  { id: 'lunch', label: 'Almuerzo' },
  { id: 'snack_pm', label: 'Merienda' },
  { id: 'dinner', label: 'Cena' },
];

export const SHIFT_LABELS: Record<WorkShift, string> = {
  morning: 'Mañana',
  afternoon: 'Tarde',
  night: 'Noche',
  off: 'Libre',
};

export const MUSCLE_GROUP_LABELS = {
  chest: 'Pecho',
  back: 'Espalda',
  shoulders: 'Hombros',
  biceps: 'Bíceps',
  triceps: 'Tríceps',
  quads: 'Cuádriceps',
  hamstrings: 'Isquios',
  glutes: 'Glúteos',
  calves: 'Gemelos',
  core: 'Core',
  full_body: 'Cuerpo completo',
} as const;

export const CARDIO_TYPE_LABELS = {
  stairs: 'Vueltas de escaleras',
  running: 'Trote / Running',
  hiking: 'Senderismo / Cerro',
  kettlebell: 'Kettlebell / Halos',
  other: 'Otro acondicionamiento',
} as const;

export function createDefaultProfile(nowIso = new Date().toISOString()): UserProfile {
  return {
    id: 'default',
    sex: 'male',
    age: 38,
    heightCm: 174,
    initialWeightKg: 78,
    initialBodyFatPct: 23,
    targetKcal: 2030,
    targetKcalMin: 1980,
    targetKcalMax: 2080,
    targetProteinG: 208,
    targetCarbsG: 175,
    targetFatG: 55,
    targetSteps: 14000,
    targetCreatineG: 5,
    targetWaterMl: 3000,
    weeklyFatLossMinKg: 0.6,
    weeklyFatLossMaxKg: 0.8,
    defaultRestTimerSec: 60,
    dayCutoffHour: 4,
    stepKcalFactor: 0.00048,
    metValues: {
      weights: 5.0,
      stairs: 8.8,
      running: 9.8,
      hiking: 6.5,
      kettlebell: 8.0,
      other: 6.0,
    },
    lastBackupAt: null,
    updatedAt: nowIso,
  };
}

export const DEFAULT_EXERCISES: ExerciseCatalogItem[] = [
  // Push
  { id: 'ex-bench-press', name: 'Press de banca con barra', muscleGroup: 'chest', equipment: 'Barra', defaultRestSec: 90, isCustom: false },
  { id: 'ex-incline-db-press', name: 'Press inclinado con mancuernas', muscleGroup: 'chest', equipment: 'Mancuernas', defaultRestSec: 60, isCustom: false },
  { id: 'ex-overhead-press', name: 'Press militar de pie', muscleGroup: 'shoulders', equipment: 'Barra', defaultRestSec: 90, isCustom: false },
  { id: 'ex-lateral-raise', name: 'Elevaciones laterales', muscleGroup: 'shoulders', equipment: 'Mancuernas', defaultRestSec: 60, isCustom: false },
  { id: 'ex-triceps-pushdown', name: 'Extensión de tríceps en polea', muscleGroup: 'triceps', equipment: 'Polea', defaultRestSec: 60, isCustom: false },
  // Pull
  { id: 'ex-pull-up', name: 'Dominadas / Jalón al pecho', muscleGroup: 'back', equipment: 'Barra / Polea', defaultRestSec: 90, isCustom: false },
  { id: 'ex-barbell-row', name: 'Remo con barra', muscleGroup: 'back', equipment: 'Barra', defaultRestSec: 90, isCustom: false },
  { id: 'ex-seated-cable-row', name: 'Remo sentado en polea', muscleGroup: 'back', equipment: 'Polea', defaultRestSec: 60, isCustom: false },
  { id: 'ex-face-pull', name: 'Face pull', muscleGroup: 'shoulders', equipment: 'Polea', defaultRestSec: 60, isCustom: false },
  { id: 'ex-biceps-curl', name: 'Curl de bíceps con barra/mancuernas', muscleGroup: 'biceps', equipment: 'Mancuernas', defaultRestSec: 60, isCustom: false },
  // Legs
  { id: 'ex-back-squat', name: 'Sentadilla trasera', muscleGroup: 'quads', equipment: 'Barra', defaultRestSec: 120, isCustom: false },
  { id: 'ex-romanian-deadlift', name: 'Peso muerto rumano', muscleGroup: 'hamstrings', equipment: 'Barra', defaultRestSec: 90, isCustom: false },
  { id: 'ex-leg-press', name: 'Prensa de piernas', muscleGroup: 'quads', equipment: 'Máquina', defaultRestSec: 90, isCustom: false },
  { id: 'ex-leg-curl', name: 'Curl femoral', muscleGroup: 'hamstrings', equipment: 'Máquina', defaultRestSec: 60, isCustom: false },
  { id: 'ex-calf-raise', name: 'Elevación de talones', muscleGroup: 'calves', equipment: 'Máquina', defaultRestSec: 60, isCustom: false },
  { id: 'ex-plank', name: 'Plancha abdominal', muscleGroup: 'core', equipment: 'Peso corporal', defaultRestSec: 60, isCustom: false },
];

export function createDefaultWorkoutTemplates(nowIso = new Date().toISOString()): WorkoutTemplate[] {
  return [
    {
      id: 'tpl-push',
      name: 'Push (Empuje)',
      description: 'Pecho, hombros y tríceps',
      order: 1,
      exercises: [
        { exerciseId: 'ex-bench-press', targetSets: 4, targetRepsMin: 6, targetRepsMax: 8, restSec: 90 },
        { exerciseId: 'ex-incline-db-press', targetSets: 3, targetRepsMin: 8, targetRepsMax: 10, restSec: 60 },
        { exerciseId: 'ex-overhead-press', targetSets: 3, targetRepsMin: 6, targetRepsMax: 10, restSec: 90 },
        { exerciseId: 'ex-lateral-raise', targetSets: 3, targetRepsMin: 12, targetRepsMax: 15, restSec: 60 },
        { exerciseId: 'ex-triceps-pushdown', targetSets: 3, targetRepsMin: 10, targetRepsMax: 12, restSec: 60 },
      ],
      updatedAt: nowIso,
    },
    {
      id: 'tpl-pull',
      name: 'Pull (Tirón)',
      description: 'Espalda, deltoides posterior y bíceps',
      order: 2,
      exercises: [
        { exerciseId: 'ex-pull-up', targetSets: 4, targetRepsMin: 6, targetRepsMax: 10, restSec: 90 },
        { exerciseId: 'ex-barbell-row', targetSets: 4, targetRepsMin: 8, targetRepsMax: 10, restSec: 90 },
        { exerciseId: 'ex-seated-cable-row', targetSets: 3, targetRepsMin: 10, targetRepsMax: 12, restSec: 60 },
        { exerciseId: 'ex-face-pull', targetSets: 3, targetRepsMin: 12, targetRepsMax: 15, restSec: 60 },
        { exerciseId: 'ex-biceps-curl', targetSets: 3, targetRepsMin: 10, targetRepsMax: 12, restSec: 60 },
      ],
      updatedAt: nowIso,
    },
    {
      id: 'tpl-legs',
      name: 'Legs (Pierna)',
      description: 'Sentadilla trasera, cadena posterior y core',
      order: 3,
      exercises: [
        { exerciseId: 'ex-back-squat', targetSets: 4, targetRepsMin: 5, targetRepsMax: 8, restSec: 120 },
        { exerciseId: 'ex-romanian-deadlift', targetSets: 3, targetRepsMin: 8, targetRepsMax: 10, restSec: 90 },
        { exerciseId: 'ex-leg-press', targetSets: 3, targetRepsMin: 10, targetRepsMax: 12, restSec: 90 },
        { exerciseId: 'ex-leg-curl', targetSets: 3, targetRepsMin: 10, targetRepsMax: 12, restSec: 60 },
        { exerciseId: 'ex-calf-raise', targetSets: 3, targetRepsMin: 12, targetRepsMax: 15, restSec: 60 },
      ],
      updatedAt: nowIso,
    },
  ];
}

export function createStarterFoods(nowIso = new Date().toISOString()): FoodItem[] {
  return [
    {
      id: 'food-chicken-breast-raw',
      name: 'Pechuga de pollo',
      source: 'local',
      state: 'raw',
      oilFreeDefault: true,
      kcalPer100g: 120,
      proteinPer100g: 22.5,
      carbsPer100g: 0,
      fatPer100g: 2.6,
      servingSizeG: 300,
      servingLabel: 'Porción 300g crudo',
      isFavorite: true,
      useCount: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'food-white-rice-cooked',
      name: 'Arroz blanco',
      source: 'local',
      state: 'cooked',
      oilFreeDefault: true,
      kcalPer100g: 130,
      proteinPer100g: 2.7,
      carbsPer100g: 28.2,
      fatPer100g: 0.3,
      servingSizeG: 180,
      servingLabel: 'Porción cocida 180g',
      isFavorite: true,
      useCount: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'food-eggs-whole',
      name: 'Huevo entero',
      source: 'local',
      state: 'raw',
      oilFreeDefault: true,
      kcalPer100g: 143,
      proteinPer100g: 12.6,
      carbsPer100g: 0.7,
      fatPer100g: 9.5,
      servingSizeG: 60,
      servingLabel: '1 huevo grande (60g)',
      isFavorite: true,
      useCount: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'food-whey-protein',
      name: 'Proteína Whey Isolate',
      source: 'local',
      state: 'packaged',
      oilFreeDefault: true,
      kcalPer100g: 375,
      proteinPer100g: 85,
      carbsPer100g: 4,
      fatPer100g: 1.5,
      servingSizeG: 30,
      servingLabel: '1 scoop (30g)',
      isFavorite: true,
      useCount: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'food-oats-raw',
      name: 'Avena tradicional',
      source: 'local',
      state: 'raw',
      oilFreeDefault: true,
      kcalPer100g: 389,
      proteinPer100g: 16.9,
      carbsPer100g: 66.3,
      fatPer100g: 6.9,
      fiberPer100g: 10.6,
      servingSizeG: 50,
      servingLabel: 'Media taza (50g)',
      isFavorite: false,
      useCount: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}
