import { DexieBackupRepository } from './dexie/backupRepo';
import { DexieCardioRepository } from './dexie/cardioRepo';
import { DexieDailyLogRepository } from './dexie/dailyLogRepo';
import { DexieFastingRepository } from './dexie/fastingRepo';
import { DexieFoodRepository } from './dexie/foodRepo';
import { DexieMealRepository } from './dexie/mealRepo';
import { DexieBodyMeasurementRepository } from './dexie/measurementRepo';
import { DexieProfileRepository } from './dexie/profileRepo';
import { DexieWorkoutRepository } from './dexie/workoutRepo';
import type { FitLocalRepositories } from './interfaces';

/**
 * Single repository container used by the entire application.
 * To migrate to Capacitor SQLite in the future, swap the implementations here
 * without modifying UI or domain layers.
 */
export const repositories: FitLocalRepositories = {
  profile: new DexieProfileRepository(),
  dailyLogs: new DexieDailyLogRepository(),
  foods: new DexieFoodRepository(),
  meals: new DexieMealRepository(),
  workouts: new DexieWorkoutRepository(),
  cardio: new DexieCardioRepository(),
  measurements: new DexieBodyMeasurementRepository(),
  fasting: new DexieFastingRepository(),
  backup: new DexieBackupRepository(),
};

export type { FitLocalRepositories } from './interfaces';
