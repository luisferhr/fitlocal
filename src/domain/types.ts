export type Sex = 'male' | 'female';

export type WorkShift = 'morning' | 'afternoon' | 'night' | 'off';

export type FoodState = 'raw' | 'cooked' | 'packaged';

export type FoodSource = 'local' | 'openfoodfacts' | 'usda' | 'ai' | 'template';

export type CoreMealBlockId = 'breakfast' | 'lunch' | 'snack_pm' | 'dinner';

export type MealBlockId = CoreMealBlockId | (string & {});

export type MuscleGroup =
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'biceps'
  | 'triceps'
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'calves'
  | 'core'
  | 'full_body';

export type CardioType = 'stairs' | 'running' | 'hiking' | 'kettlebell' | 'other';

export type ExerciseIntensity = 'low' | 'moderate' | 'high';

export type WorkoutStatus = 'in_progress' | 'completed';

export type AppTab = 'today' | 'nutrition' | 'workout' | 'measurements' | 'stats' | 'settings';

export interface MetConfig {
  weights: number;
  stairs: number;
  running: number;
  hiking: number;
  kettlebell: number;
  other: number;
}

export interface UserProfile {
  id: 'default';
  sex: Sex;
  age: number;
  heightCm: number;
  initialWeightKg: number;
  initialBodyFatPct: number;
  targetKcal: number;
  targetKcalMin: number;
  targetKcalMax: number;
  targetProteinG: number;
  targetCarbsG: number;
  targetFatG: number;
  targetSteps: number;
  targetCreatineG: number;
  targetWaterMl: number;
  weeklyFatLossMinKg: number;
  weeklyFatLossMaxKg: number;
  defaultRestTimerSec: number;
  dayCutoffHour: number;
  stepKcalFactor: number;
  metValues: MetConfig;
  lastBackupAt: string | null;
  updatedAt: string;
}

export interface DailyLog {
  date: string; // YYYY-MM-DD logical date
  shift: WorkShift;
  steps: number;
  stepsClosed: boolean;
  creatineTaken: boolean;
  waterDone: boolean;
  waterMl?: number;
  notes?: string;
  isDemo?: boolean;
  updatedAt: string;
}

export interface FoodItem {
  id: string;
  name: string;
  brand?: string;
  barcode?: string;
  source: Exclude<FoodSource, 'template'>;
  externalId?: string;
  state: FoodState;
  oilFreeDefault: boolean;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  fiberPer100g?: number;
  servingSizeG?: number;
  servingLabel?: string;
  isFavorite: boolean;
  useCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface MealEntry {
  id: string;
  date: string; // YYYY-MM-DD logical date
  blockId: MealBlockId;
  blockLabel: string;
  foodId?: string;
  name: string;
  grams: number;
  state: FoodState;
  oilFree: boolean;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  source: FoodSource;
  isDemo?: boolean;
  createdAt: string;
}

export interface MealTemplateItem {
  foodId?: string;
  name: string;
  grams: number;
  state: FoodState;
  oilFree: boolean;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface MealTemplate {
  id: string;
  name: string;
  defaultBlockId?: MealBlockId;
  items: MealTemplateItem[];
  totalKcal: number;
  totalProteinG: number;
  totalCarbsG: number;
  totalFatG: number;
  createdAt: string;
  updatedAt: string;
}

export interface ExerciseCatalogItem {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
  equipment?: string;
  defaultRestSec?: number;
  isCustom: boolean;
  source?: 'local' | 'movekit';
  externalId?: string;
  description?: string;
  posterUrl?: string;
  previewUrl?: string;
  secondaryMuscles?: string[];
}

export interface WorkoutTemplateExercise {
  exerciseId: string;
  targetSets: number;
  targetRepsMin: number;
  targetRepsMax: number;
  restSec?: number;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  description?: string;
  order: number;
  exercises: WorkoutTemplateExercise[];
  updatedAt: string;
}

export interface WorkoutSession {
  id: string;
  date: string; // YYYY-MM-DD logical date
  templateId?: string;
  name: string;
  startedAt: string;
  endedAt?: string;
  durationMin: number;
  estimatedKcal: number;
  kcalOverride?: number;
  totalVolumeKg: number;
  totalSets: number;
  notes?: string;
  exerciseOrder?: string[];
  status: WorkoutStatus;
  isDemo?: boolean;
}

export interface WorkoutSet {
  id: string;
  sessionId: string;
  date: string; // YYYY-MM-DD logical date
  exerciseId: string;
  exerciseName: string;
  muscleGroup: MuscleGroup;
  setNumber: number;
  weightKg: number;
  reps: number;
  rir?: number;
  completed: boolean;
  estimated1RM: number;
  isWeightPR: boolean;
  is1RMPR: boolean;
  isDemo?: boolean;
  completedAt?: string;
}

export interface CardioMetrics {
  floors?: number;
  laps?: number;
  distanceKm?: number;
  elevationGainM?: number;
  sets?: number;
  reps?: number;
  weightKg?: number;
}

export interface CardioSession {
  id: string;
  date: string; // YYYY-MM-DD logical date
  type: CardioType;
  title: string;
  durationMin: number;
  intensity: ExerciseIntensity;
  metUsed: number;
  estimatedKcal: number;
  kcalOverride?: number;
  metrics: CardioMetrics;
  notes?: string;
  isDemo?: boolean;
  createdAt: string;
}

export interface BodyMeasurement {
  id: string;
  date: string; // YYYY-MM-DD logical date
  weightKg: number;
  bodyFatPct?: number;
  navyBodyFatPct?: number;
  waistCm?: number;
  bicepsCm?: number;
  neckCm?: number; // legacy optional field kept for old backups
  heightCm?: number;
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
  isDemo?: boolean;
  createdAt: string;
}

export interface FastingSession {
  id: string;
  startedAt: string; // ISO datetime
  endedAt?: string; // ISO datetime (undefined while running)
  targetHours: number;
  notes?: string;
  createdAt: string;
}

export interface FitLocalBackup {
  schemaVersion: number;
  app: 'FitLocal';
  exportedAt: string;
  data: {
    userProfile: UserProfile[];
    dailyLogs: DailyLog[];
    foods: FoodItem[];
    mealEntries: MealEntry[];
    mealTemplates: MealTemplate[];
    exercises: ExerciseCatalogItem[];
    workoutTemplates: WorkoutTemplate[];
    workoutSessions: WorkoutSession[];
    workoutSets: WorkoutSet[];
    cardioSessions: CardioSession[];
    bodyMeasurements: BodyMeasurement[];
    fastingSessions?: FastingSession[];
  };
}

export interface DailyEnergySummary {
  bmr: number;
  bmrFormula: 'katch-mcardle' | 'mifflin-st-jeor';
  baseMaintenanceKcal: number;
  stepsKcal: number;
  trainingKcal: number;
  totalBurnedKcal: number;
  consumedKcal: number;
  netBalanceKcal: number; // negative = deficit, positive = surplus
}

export interface WeightMovingAveragePoint {
  date: string;
  weightKg: number;
  movingAvg7d: number;
}
