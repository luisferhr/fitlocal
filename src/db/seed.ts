import {
  createDefaultProfile,
  createDefaultWorkoutTemplates,
  createStarterFoods,
  DEFAULT_EXERCISES,
} from '../domain/defaults';
import { getLogicalDateKey } from '../domain/logicalDate';
import { db } from './dexie';

let seedPromise: Promise<void> | null = null;

/**
 * Idempotent database initialization:
 * Seeds default profile (38y, 174cm, 78kg, 23% BF, 2030 kcal, 208g P, 14k steps, 04:00 cutoff),
 * baseline exercises, editable Push/Pull/Legs templates, starter foods, and initial weight measurement.
 */
export function ensureDatabaseSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

async function runSeed(): Promise<void> {
  const nowIso = new Date().toISOString();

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
        await db.userProfile.put(defaultProfile);

        const measurementCount = await db.bodyMeasurements.count();
        if (measurementCount === 0) {
          await db.bodyMeasurements.put({
            id: 'meas-initial',
            date: getLogicalDateKey(new Date(), defaultProfile.dayCutoffHour),
            weightKg: defaultProfile.initialWeightKg,
            bodyFatPct: defaultProfile.initialBodyFatPct,
            heightCm: defaultProfile.heightCm,
            notes: 'Registro inicial preconfigurado',
            createdAt: nowIso,
          });
        }
      }

      const exerciseCount = await db.exercises.count();
      if (exerciseCount === 0) {
        await db.exercises.bulkPut(DEFAULT_EXERCISES);
      }

      const templateCount = await db.workoutTemplates.count();
      if (templateCount === 0) {
        await db.workoutTemplates.bulkPut(createDefaultWorkoutTemplates(nowIso));
      }

      const foodCount = await db.foods.count();
      if (foodCount === 0) {
        await db.foods.bulkPut(createStarterFoods(nowIso));
      }
    },
  );
}
