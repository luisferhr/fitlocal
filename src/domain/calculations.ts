import { diffDays } from './logicalDate';
import type {
  DailyEnergySummary,
  ExerciseIntensity,
  Sex,
  WeightMovingAveragePoint,
} from './types';

export const BASE_MAINTENANCE_MULTIPLIER = 1.15;

export const INTENSITY_MET_MULTIPLIER: Record<ExerciseIntensity, number> = {
  low: 0.85,
  moderate: 1.0,
  high: 1.18,
};

export interface BmrInput {
  weightKg: number;
  heightCm: number;
  age: number;
  sex: Sex;
  bodyFatPct?: number | null;
}

export interface BmrResult {
  bmr: number;
  formula: 'katch-mcardle' | 'mifflin-st-jeor';
}

/**
 * Computes Basal Metabolic Rate (BMR):
 * - Uses Katch-McArdle when valid bodyFatPct is available:
 *     370 + 21.6 * (weightKg * (1 - bodyFatPct / 100))
 * - Falls back to Mifflin-St Jeor when bodyFatPct is missing.
 */
export function calculateBmr(input: BmrInput): BmrResult {
  const weightKg = Math.max(0, input.weightKg);
  const hasValidBodyFat =
    typeof input.bodyFatPct === 'number' &&
    Number.isFinite(input.bodyFatPct) &&
    input.bodyFatPct > 2 &&
    input.bodyFatPct < 75;

  if (hasValidBodyFat) {
    const leanBodyMassKg = weightKg * (1 - (input.bodyFatPct as number) / 100);
    const bmr = 370 + 21.6 * leanBodyMassKg;
    return { bmr: round1(bmr), formula: 'katch-mcardle' };
  }

  const sexOffset = input.sex === 'male' ? 5 : -161;
  const bmr = 10 * weightKg + 6.25 * input.heightCm - 5 * input.age + sexOffset;
  return { bmr: round1(Math.max(0, bmr)), formula: 'mifflin-st-jeor' };
}

/**
 * Base Maintenance (without steps or exercise): BMR * 1.15.
 * Covers basal metabolism + baseline thermic effect without double-counting activity.
 */
export function calculateBaseMaintenance(bmr: number): number {
  return round1(Math.max(0, bmr) * BASE_MAINTENANCE_MULTIPLIER);
}

/**
 * Calories burned from daily steps:
 *   steps * weightKg * stepKcalFactor (default 0.00048 -> ~524 kcal for 14,000 steps @ 78 kg).
 */
export function calculateStepsKcal(
  steps: number,
  weightKg: number,
  stepKcalFactor = 0.00048,
): number {
  if (steps <= 0 || weightKg <= 0 || stepKcalFactor <= 0) return 0;
  return round1(steps * weightKg * stepKcalFactor);
}

/**
 * Calories burned during a training or cardio session using standard ACSM MET formula:
 *   ((MET * intensityMultiplier) * 3.5 * weightKg / 200) * durationMin
 * Respects manual override if provided.
 */
export function calculateActivityKcal(params: {
  durationMin: number;
  weightKg: number;
  met: number;
  intensity?: ExerciseIntensity;
  kcalOverride?: number | null;
}): number {
  if (
    typeof params.kcalOverride === 'number' &&
    Number.isFinite(params.kcalOverride) &&
    params.kcalOverride >= 0
  ) {
    return round1(params.kcalOverride);
  }
  if (params.durationMin <= 0 || params.weightKg <= 0 || params.met <= 0) return 0;
  const multiplier = params.intensity ? INTENSITY_MET_MULTIPLIER[params.intensity] : 1;
  const effectiveMet = params.met * multiplier;
  const kcal = ((effectiveMet * 3.5 * params.weightKg) / 200) * params.durationMin;
  return round1(kcal);
}

/**
 * Full daily energy summary with zero double-counting:
 *   totalBurned = baseMaintenance + stepsKcal + trainingKcal
 *   netBalance  = consumedKcal - totalBurned (negative = deficit, positive = surplus)
 */
export function calculateDailyEnergySummary(params: {
  bmrInput: BmrInput;
  steps: number;
  stepKcalFactor: number;
  trainingKcal: number;
  consumedKcal: number;
}): DailyEnergySummary {
  const { bmr, formula } = calculateBmr(params.bmrInput);
  const baseMaintenanceKcal = calculateBaseMaintenance(bmr);
  const stepsKcal = calculateStepsKcal(
    params.steps,
    params.bmrInput.weightKg,
    params.stepKcalFactor,
  );
  const trainingKcal = round1(Math.max(0, params.trainingKcal));
  const totalBurnedKcal = round1(baseMaintenanceKcal + stepsKcal + trainingKcal);
  const consumedKcal = round1(Math.max(0, params.consumedKcal));
  const netBalanceKcal = round1(consumedKcal - totalBurnedKcal);

  return {
    bmr,
    bmrFormula: formula,
    baseMaintenanceKcal,
    stepsKcal,
    trainingKcal,
    totalBurnedKcal,
    consumedKcal,
    netBalanceKcal,
  };
}

/**
 * Epley 1RM formula: weight * (1 + reps / 30).
 * Returns weight as-is for 1 rep, and 0 for invalid inputs.
 */
export function calculateEpley1RM(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return round1(weightKg);
  return round1(weightKg * (1 + reps / 30));
}

/**
 * U.S. Navy body fat percentage estimate (metric cm).
 * Male formula requires waistCm, neckCm, heightCm (with waistCm > neckCm).
 * Female formula additionally requires hipCm (with waistCm + hipCm > neckCm).
 */
export function calculateNavyBodyFatPct(params: {
  sex: Sex;
  heightCm: number;
  waistCm: number;
  neckCm: number;
  hipCm?: number;
}): number | null {
  const { sex, heightCm, waistCm, neckCm, hipCm } = params;
  if (heightCm <= 0 || waistCm <= 0 || neckCm <= 0) return null;

  if (sex === 'male') {
    const diff = waistCm - neckCm;
    if (diff <= 0) return null;
    const denominator =
      1.0324 - 0.19077 * Math.log10(diff) + 0.15456 * Math.log10(heightCm);
    if (denominator <= 0) return null;
    const bf = 495 / denominator - 450;
    return clampBodyFat(bf);
  }

  if (!hipCm || hipCm <= 0) return null;
  const sumDiff = waistCm + hipCm - neckCm;
  if (sumDiff <= 0) return null;
  const denominator =
    1.29579 - 0.35004 * Math.log10(sumDiff) + 0.221 * Math.log10(heightCm);
  if (denominator <= 0) return null;
  const bf = 495 / denominator - 450;
  return clampBodyFat(bf);
}

/**
 * Computes a trailing 7-calendar-day moving average for body weight entries.
 * Handles missing days cleanly by averaging all entries within [date - 6 days, date].
 */
export function calculateWeightMovingAverage7d(
  entries: ReadonlyArray<{ date: string; weightKg: number }>,
): WeightMovingAveragePoint[] {
  if (entries.length === 0) return [];

  // Deduplicate by date (keep last entry for same date) and sort chronologically
  const byDate = new Map<string, number>();
  for (const item of entries) {
    if (item.weightKg > 0) {
      byDate.set(item.date, item.weightKg);
    }
  }
  const sorted = Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, weightKg]) => ({ date, weightKg }));

  return sorted.map((current, index) => {
    let sum = 0;
    let count = 0;
    for (let i = index; i >= 0; i -= 1) {
      const gap = diffDays(sorted[i].date, current.date);
      if (gap <= 6 && gap >= 0) {
        sum += sorted[i].weightKg;
        count += 1;
      } else if (gap > 6) {
        break;
      }
    }
    return {
      date: current.date,
      weightKg: round2(current.weightKg),
      movingAvg7d: round2(count > 0 ? sum / count : current.weightKg),
    };
  });
}

/**
 * Scales per-100g macros by grams.
 */
export function calculateMacrosForGrams(
  per100g: { kcal: number; proteinG: number; carbsG: number; fatG: number },
  grams: number,
): { kcal: number; proteinG: number; carbsG: number; fatG: number } {
  const factor = Math.max(0, grams) / 100;
  return {
    kcal: Math.round(per100g.kcal * factor),
    proteinG: round1(per100g.proteinG * factor),
    carbsG: round1(per100g.carbsG * factor),
    fatG: round1(per100g.fatG * factor),
  };
}

function clampBodyFat(value: number): number | null {
  if (!Number.isFinite(value) || value < 2 || value > 65) return null;
  return round1(value);
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
