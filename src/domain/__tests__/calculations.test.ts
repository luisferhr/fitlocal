import { describe, expect, it } from 'vitest';
import {
  calculateActivityKcal,
  calculateBaseMaintenance,
  calculateBmr,
  calculateDailyEnergySummary,
  calculateEpley1RM,
  calculateMacrosForGrams,
  calculateNavyBodyFatPct,
  calculateStepsKcal,
  calculateWeightMovingAverage7d,
} from '../calculations';

describe('calculations engine (zero double-counting)', () => {
  it('uses Katch-McArdle when bodyFatPct is available (default profile: 78kg, 23%)', () => {
    const result = calculateBmr({
      weightKg: 78,
      heightCm: 174,
      age: 38,
      sex: 'male',
      bodyFatPct: 23,
    });
    // LBM = 78 * 0.77 = 60.06 => 370 + 21.6 * 60.06 = 1667.296 => 1667.3
    expect(result.formula).toBe('katch-mcardle');
    expect(result.bmr).toBeCloseTo(1667.3, 1);
  });

  it('falls back to Mifflin-St Jeor when bodyFatPct is missing', () => {
    const male = calculateBmr({
      weightKg: 78,
      heightCm: 174,
      age: 38,
      sex: 'male',
      bodyFatPct: null,
    });
    // 10*78 + 6.25*174 - 5*38 + 5 = 780 + 1087.5 - 190 + 5 = 1682.5
    expect(male.formula).toBe('mifflin-st-jeor');
    expect(male.bmr).toBe(1682.5);

    const female = calculateBmr({
      weightKg: 60,
      heightCm: 165,
      age: 30,
      sex: 'female',
    });
    // 600 + 1031.25 - 150 - 161 = 1320.25 => 1320.3
    expect(female.formula).toBe('mifflin-st-jeor');
    expect(female.bmr).toBe(1320.3);
  });

  it('computes base maintenance as BMR * 1.15', () => {
    expect(calculateBaseMaintenance(1667.3)).toBeCloseTo(1917.4, 1);
  });

  it('computes step calories (~524 kcal for 14,000 steps @ 78kg with 0.00048 factor)', () => {
    const kcal = calculateStepsKcal(14000, 78, 0.00048);
    expect(kcal).toBeCloseTo(524.2, 1);
    expect(calculateStepsKcal(0, 78, 0.00048)).toBe(0);
  });

  it('computes training/cardio calories via MET and honors manual override', () => {
    // 60 min weights (MET 5.0) @ 78kg => (5 * 3.5 * 78 / 200) * 60 = 409.5 kcal
    const estimated = calculateActivityKcal({
      durationMin: 60,
      weightKg: 78,
      met: 5.0,
      intensity: 'moderate',
    });
    expect(estimated).toBe(409.5);

    const overridden = calculateActivityKcal({
      durationMin: 60,
      weightKg: 78,
      met: 5.0,
      kcalOverride: 350,
    });
    expect(overridden).toBe(350);
  });

  it('computes full daily energy summary and deficit accurately', () => {
    const summary = calculateDailyEnergySummary({
      bmrInput: {
        weightKg: 78,
        heightCm: 174,
        age: 38,
        sex: 'male',
        bodyFatPct: 23,
      },
      steps: 14000,
      stepKcalFactor: 0.00048,
      trainingKcal: 360,
      consumedKcal: 2030,
    });

    // Base 1917.4 + Steps 524.2 + Training 360 = 2801.6 burned
    // Net = 2030 - 2801.6 = -771.6 (deficit)
    expect(summary.baseMaintenanceKcal).toBeCloseTo(1917.4, 1);
    expect(summary.stepsKcal).toBeCloseTo(524.2, 1);
    expect(summary.totalBurnedKcal).toBeCloseTo(2801.6, 1);
    expect(summary.netBalanceKcal).toBeCloseTo(-771.6, 1);
    expect(summary.netBalanceKcal).toBeLessThan(0);
  });

  it('computes Epley 1RM accurately', () => {
    expect(calculateEpley1RM(100, 1)).toBe(100);
    // 100 * (1 + 10/30) = 133.3
    expect(calculateEpley1RM(100, 10)).toBeCloseTo(133.3, 1);
    expect(calculateEpley1RM(80, 6)).toBe(96);
    expect(calculateEpley1RM(0, 8)).toBe(0);
  });

  it('computes U.S. Navy body fat percentage for male profile', () => {
    const bf = calculateNavyBodyFatPct({
      sex: 'male',
      heightCm: 174,
      waistCm: 92,
      neckCm: 39,
    });
    expect(bf).not.toBeNull();
    expect(bf as number).toBeGreaterThan(18);
    expect(bf as number).toBeLessThan(26);

    // Invalid waist <= neck returns null
    expect(
      calculateNavyBodyFatPct({
        sex: 'male',
        heightCm: 174,
        waistCm: 38,
        neckCm: 39,
      }),
    ).toBeNull();
  });

  it('computes 7-day trailing moving average weight with missing days', () => {
    const result = calculateWeightMovingAverage7d([
      { date: '2026-05-01', weightKg: 78.4 },
      { date: '2026-05-02', weightKg: 78.0 },
      { date: '2026-05-04', weightKg: 77.6 },
      { date: '2026-05-08', weightKg: 77.2 }, // 7 days after May 1 -> excludes May 1!
    ]);

    expect(result).toHaveLength(4);
    expect(result[0].movingAvg7d).toBe(78.4);
    expect(result[1].movingAvg7d).toBe(78.2);
    expect(result[2].movingAvg7d).toBe(78.0);
    // May 8 window is [May 2..May 8] => (78.0 + 77.6 + 77.2) / 3 = 77.6
    expect(result[3].movingAvg7d).toBe(77.6);
  });

  it('scales food macros proportionally by grams', () => {
    const macros = calculateMacrosForGrams(
      { kcal: 120, proteinG: 22.5, carbsG: 0, fatG: 2.6 },
      300,
    );
    expect(macros).toEqual({
      kcal: 360,
      proteinG: 67.5,
      carbsG: 0,
      fatG: 7.8,
    });
  });
});
