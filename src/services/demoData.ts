import { db } from '../db/dexie';
import { calculateActivityKcal, calculateEpley1RM, calculateNavyBodyFatPct } from '../domain/calculations';
import { getLogicalDateKey, shiftDateKey } from '../domain/logicalDate';
import type {
  BodyMeasurement,
  CardioSession,
  DailyLog,
  MealEntry,
  WorkShift,
  WorkoutSession,
  WorkoutSet,
} from '../domain/types';
import { repositories } from '../repositories';

/**
 * Loads 7 days of realistic demo records tagged with isDemo: true
 * so the user can test charts, stats, progression, and dashboard immediately,
 * and surgically delete them later without touching real records.
 */
export async function seedDemoData7Days(): Promise<void> {
  const profile = await repositories.profile.get();
  await repositories.backup.clearDemoData();

  const today = getLogicalDateKey(new Date(), profile.dayCutoffHour);
  const shifts: WorkShift[] = [
    'morning',
    'morning',
    'afternoon',
    'afternoon',
    'night',
    'night',
    'off',
  ];
  const stepsArr = [14250, 13400, 15100, 12800, 14600, 11900, 16200];
  const weightsArr = [78.1, 77.9, 77.8, 77.6, 77.5, 77.3, 77.2];
  const waistArr = [91.5, 91.4, 91.2, 91.1, 90.9, 90.8, 90.6];

  const dailyLogs: DailyLog[] = [];
  const meals: MealEntry[] = [];
  const measurements: BodyMeasurement[] = [];
  const sessions: WorkoutSession[] = [];
  const sets: WorkoutSet[] = [];
  const cardio: CardioSession[] = [];

  for (let i = 0; i < 7; i += 1) {
    const offset = -(6 - i);
    const date = shiftDateKey(today, offset);
    const iso = `${date}T13:00:00.000Z`;
    const weight = weightsArr[i];
    const waist = waistArr[i];
    const neck = 38.5;
    const navyBf =
      calculateNavyBodyFatPct({
        sex: profile.sex,
        heightCm: profile.heightCm,
        waistCm: waist,
        neckCm: neck,
      }) ?? undefined;

    dailyLogs.push({
      date,
      shift: shifts[i],
      steps: stepsArr[i],
      stepsClosed: i < 6,
      creatineTaken: true,
      waterDone: i !== 4,
      isDemo: true,
      updatedAt: iso,
    });

    measurements.push({
      id: `demo-meas-${date}`,
      date,
      weightKg: weight,
      bodyFatPct: Number((23.0 - i * 0.12).toFixed(1)),
      navyBodyFatPct: navyBf,
      waistCm: waist,
      neckCm: neck,
      heightCm: profile.heightCm,
      notes: 'Demo 7 días',
      isDemo: true,
      createdAt: iso,
    });

    // Meals (~1980 - 2070 kcal, ~205-212g protein)
    const riceGrams = i % 2 === 0 ? 180 : 200;
    const chickenGrams = 300;
    const dayMeals: Array<Omit<MealEntry, 'id' | 'date' | 'isDemo' | 'createdAt'>> = [
      {
        blockId: 'breakfast',
        blockLabel: 'Desayuno',
        name: 'Claras + 2 huevos enteros + avena',
        grams: 260,
        state: 'raw',
        oilFree: true,
        kcal: 470,
        proteinG: 46,
        carbsG: 42,
        fatG: 13,
        source: 'local',
      },
      {
        blockId: 'lunch',
        blockLabel: 'Almuerzo',
        name: 'Pechuga de pollo airfryer',
        grams: chickenGrams,
        state: 'raw',
        oilFree: true,
        kcal: 360,
        proteinG: 67.5,
        carbsG: 0,
        fatG: 7.8,
        source: 'local',
      },
      {
        blockId: 'lunch',
        blockLabel: 'Almuerzo',
        name: 'Arroz blanco cocido',
        grams: riceGrams,
        state: 'cooked',
        oilFree: true,
        kcal: Math.round(riceGrams * 1.3),
        proteinG: Number((riceGrams * 0.027).toFixed(1)),
        carbsG: Number((riceGrams * 0.282).toFixed(1)),
        fatG: Number((riceGrams * 0.003).toFixed(1)),
        source: 'local',
      },
      {
        blockId: 'snack_pm',
        blockLabel: 'Merienda',
        name: 'Whey Isolate + yogurt griego 0%',
        grams: 230,
        state: 'packaged',
        oilFree: true,
        kcal: 335,
        proteinG: 48,
        carbsG: 24,
        fatG: 3.5,
        source: 'local',
      },
      {
        blockId: 'dinner',
        blockLabel: 'Cena',
        name: 'Carne magra / atún + papa cocida + ensalada',
        grams: 420,
        state: 'cooked',
        oilFree: true,
        kcal: 590 + (i % 3) * 25,
        proteinG: 46,
        carbsG: 58,
        fatG: 15,
        source: 'local',
      },
    ];

    dayMeals.forEach((m, idx) => {
      meals.push({
        ...m,
        id: `demo-meal-${date}-${idx}`,
        date,
        isDemo: true,
        createdAt: `${date}T${String(9 + idx * 3).padStart(2, '0')}:00:00.000Z`,
      });
    });

    // Workouts on days 0 (Push), 1 (Pull), 3 (Legs), 5 (Push progress), 6 (Legs progress)
    const workoutSchedule: Record<number, { name: string; tplId: string; ex: Array<{ id: string; name: string; mg: WorkoutSet['muscleGroup']; w: number; r: number }> }> = {
      0: {
        name: 'Push (Empuje)',
        tplId: 'tpl-push',
        ex: [
          { id: 'ex-bench-press', name: 'Press de banca con barra', mg: 'chest', w: 72.5, r: 8 },
          { id: 'ex-overhead-press', name: 'Press militar de pie', mg: 'shoulders', w: 42.5, r: 8 },
          { id: 'ex-triceps-pushdown', name: 'Extensión de tríceps en polea', mg: 'triceps', w: 27.5, r: 12 },
        ],
      },
      1: {
        name: 'Pull (Tirón)',
        tplId: 'tpl-pull',
        ex: [
          { id: 'ex-barbell-row', name: 'Remo con barra', mg: 'back', w: 67.5, r: 9 },
          { id: 'ex-pull-up', name: 'Dominadas / Jalón al pecho', mg: 'back', w: 65, r: 10 },
          { id: 'ex-biceps-curl', name: 'Curl de bíceps con barra/mancuernas', mg: 'biceps', w: 16, r: 12 },
        ],
      },
      3: {
        name: 'Legs (Pierna)',
        tplId: 'tpl-legs',
        ex: [
          { id: 'ex-back-squat', name: 'Sentadilla trasera', mg: 'quads', w: 92.5, r: 6 },
          { id: 'ex-romanian-deadlift', name: 'Peso muerto rumano', mg: 'hamstrings', w: 80, r: 8 },
          { id: 'ex-calf-raise', name: 'Elevación de talones', mg: 'calves', w: 50, r: 14 },
        ],
      },
      5: {
        name: 'Push (Empuje)',
        tplId: 'tpl-push',
        ex: [
          { id: 'ex-bench-press', name: 'Press de banca con barra', mg: 'chest', w: 75, r: 8 },
          { id: 'ex-overhead-press', name: 'Press militar de pie', mg: 'shoulders', w: 45, r: 7 },
          { id: 'ex-triceps-pushdown', name: 'Extensión de tríceps en polea', mg: 'triceps', w: 30, r: 12 },
        ],
      },
      6: {
        name: 'Legs (Pierna)',
        tplId: 'tpl-legs',
        ex: [
          { id: 'ex-back-squat', name: 'Sentadilla trasera', mg: 'quads', w: 95, r: 6 },
          { id: 'ex-romanian-deadlift', name: 'Peso muerto rumano', mg: 'hamstrings', w: 82.5, r: 8 },
        ],
      },
    };

    const plan = workoutSchedule[i];
    if (plan) {
      const sessionId = `demo-ws-${date}`;
      let totalVolume = 0;
      let totalSets = 0;

      plan.ex.forEach((item) => {
        for (let s = 1; s <= 3; s += 1) {
          const reps = Math.max(5, item.r - (s === 3 ? 1 : 0));
          const e1rm = calculateEpley1RM(item.w, reps);
          totalVolume += item.w * reps;
          totalSets += 1;
          sets.push({
            id: `demo-set-${date}-${item.id}-${s}`,
            sessionId,
            date,
            exerciseId: item.id,
            exerciseName: item.name,
            muscleGroup: item.mg,
            setNumber: s,
            weightKg: item.w,
            reps,
            rir: s === 3 ? 1 : 2,
            completed: true,
            estimated1RM: e1rm,
            isWeightPR: i >= 5 && s === 1,
            is1RMPR: i >= 5 && s === 1,
            isDemo: true,
            completedAt: `${date}T18:${String(10 + totalSets * 2).padStart(2, '0')}:00.000Z`,
          });
        }
      });

      const durationMin = 52;
      sessions.push({
        id: sessionId,
        date,
        templateId: plan.tplId,
        name: plan.name,
        startedAt: `${date}T18:00:00.000Z`,
        endedAt: `${date}T18:52:00.000Z`,
        durationMin,
        estimatedKcal: calculateActivityKcal({
          durationMin,
          weightKg: weight,
          met: profile.metValues.weights,
          intensity: 'moderate',
        }),
        totalVolumeKg: Math.round(totalVolume),
        totalSets,
        status: 'completed',
        isDemo: true,
      });
    }

    // Hybrid cardio on days 2 (stairs), 4 (kettlebell), 6 (running)
    if (i === 2) {
      cardio.push({
        id: `demo-cardio-${date}`,
        date,
        type: 'stairs',
        title: 'Vueltas de escaleras',
        durationMin: 24,
        intensity: 'high',
        metUsed: profile.metValues.stairs,
        estimatedKcal: calculateActivityKcal({
          durationMin: 24,
          weightKg: weight,
          met: profile.metValues.stairs,
          intensity: 'high',
        }),
        metrics: { floors: 48, laps: 12 },
        isDemo: true,
        createdAt: `${date}T19:00:00.000Z`,
      });
    } else if (i === 4) {
      cardio.push({
        id: `demo-cardio-${date}`,
        date,
        type: 'kettlebell',
        title: 'Kettlebell Halos + Swings',
        durationMin: 18,
        intensity: 'moderate',
        metUsed: profile.metValues.kettlebell,
        estimatedKcal: calculateActivityKcal({
          durationMin: 18,
          weightKg: weight,
          met: profile.metValues.kettlebell,
          intensity: 'moderate',
        }),
        metrics: { sets: 5, reps: 20, weightKg: 16 },
        isDemo: true,
        createdAt: `${date}T19:00:00.000Z`,
      });
    } else if (i === 6) {
      cardio.push({
        id: `demo-cardio-${date}`,
        date,
        type: 'running',
        title: 'Trote zona 2',
        durationMin: 30,
        intensity: 'moderate',
        metUsed: profile.metValues.running,
        estimatedKcal: calculateActivityKcal({
          durationMin: 30,
          weightKg: weight,
          met: profile.metValues.running,
          intensity: 'moderate',
        }),
        metrics: { distanceKm: 5.1 },
        isDemo: true,
        createdAt: `${date}T09:30:00.000Z`,
      });
    }
  }

  await db.transaction(
    'rw',
    [
      db.dailyLogs,
      db.mealEntries,
      db.bodyMeasurements,
      db.workoutSessions,
      db.workoutSets,
      db.cardioSessions,
    ],
    async () => {
      await db.dailyLogs.bulkPut(dailyLogs);
      await db.mealEntries.bulkPut(meals);
      await db.bodyMeasurements.bulkPut(measurements);
      await db.workoutSessions.bulkPut(sessions);
      await db.workoutSets.bulkPut(sets);
      await db.cardioSessions.bulkPut(cardio);
    },
  );
}
