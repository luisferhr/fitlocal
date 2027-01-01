import {
  createDefaultProfile,
  createDefaultWorkoutTemplates,
  createStarterFoods,
  DEFAULT_EXERCISES,
} from '../domain/defaults';
import { getLogicalDateKey } from '../domain/logicalDate';
import { db, getActiveDbName, runWithoutSyncTracking } from './dexie';

const ROUTINE_SYNC_FLAG = 'fitlocal_user_routine_v14_synced';

const seededDbNames = new Set<string>();

/**
 * Idempotent per-database initialization:
 * Seeds default profile, exercise catalog, PULL / PIERNAS / PUSH routines,
 * and starter foods for the currently active user's isolated IndexedDB database.
 */
export async function ensureDatabaseSeeded(options?: {
  isAdmin?: boolean;
}): Promise<void> {
  const dbName = getActiveDbName();
  if (seededDbNames.has(dbName)) return;

  await runWithoutSyncTracking(() => runSeed(Boolean(options?.isAdmin)));
  seededDbNames.add(dbName);
}

export function resetSeedCache(): void {
  seededDbNames.clear();
}

async function runSeed(isAdmin: boolean): Promise<void> {
  const nowIso = new Date().toISOString();
  const needsRoutineSync =
    isAdmin &&
    typeof window !== 'undefined' &&
    window.localStorage.getItem(ROUTINE_SYNC_FLAG) !== 'true';

  await db.transaction(
    'rw',
    [
      db.userProfile,
      db.exercises,
      db.workoutTemplates,
      db.foods,
      db.bodyMeasurements,
    ],
    async () => {
      const existingProfile = await db.userProfile.get('default');
      if (!existingProfile) {
        const defaultProfile = createDefaultProfile(nowIso);
        if (!isAdmin) {
          // Neutral editable starter defaults for invited users
          defaultProfile.age = 30;
          defaultProfile.heightCm = 170;
          defaultProfile.initialWeightKg = 70;
          defaultProfile.initialBodyFatPct = 20;
          defaultProfile.targetKcal = 2000;
          defaultProfile.targetKcalMin = 1900;
          defaultProfile.targetKcalMax = 2100;
          defaultProfile.targetProteinG = 150;
          defaultProfile.targetCarbsG = 210;
          defaultProfile.targetFatG = 60;
          defaultProfile.targetSteps = 10000;
          defaultProfile.dayCutoffHour = 0;
        }
        await db.userProfile.put(defaultProfile);

        const measurementCount = await db.bodyMeasurements.count();
        if (measurementCount === 0) {
          await db.bodyMeasurements.put({
            id: 'meas-initial',
            date: getLogicalDateKey(new Date(), defaultProfile.dayCutoffHour),
            weightKg: defaultProfile.initialWeightKg,
            bodyFatPct: defaultProfile.initialBodyFatPct,
            heightCm: defaultProfile.heightCm,
            notes: 'Registro inicial (editable en Ajustes)',
            createdAt: nowIso,
          });
        }
      }

      const exerciseCount = await db.exercises.count();
      if (exerciseCount === 0 || needsRoutineSync) {
        await db.exercises.bulkPut(DEFAULT_EXERCISES);
      }

      const templateCount = await db.workoutTemplates.count();
      if (templateCount === 0 || needsRoutineSync) {
        await db.workoutTemplates.bulkPut(createDefaultWorkoutTemplates(nowIso));
      }

      const foodCount = await db.foods.count();
      if (foodCount === 0) {
        await db.foods.bulkPut(createStarterFoods(nowIso));
      }
    },
  );

  if (typeof window !== 'undefined' && needsRoutineSync) {
    window.localStorage.setItem(ROUTINE_SYNC_FLAG, 'true');
  }
}
