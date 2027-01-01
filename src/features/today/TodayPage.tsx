import { useLiveQuery } from 'dexie-react-hooks';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Droplets,
  Dumbbell,
  Flame,
  Footprints,
  Lock,
  Pill,
  Plus,
  UtensilsCrossed,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { db } from '../../db/dexie';
import { calculateDailyEnergySummary } from '../../domain/calculations';
import { SHIFT_LABELS } from '../../domain/defaults';
import type { AppTab, UserProfile, WorkShift } from '../../domain/types';
import { repositories } from '../../repositories';

interface TodayPageProps {
  date: string;
  profile: UserProfile;
  onNavigate: (tab: AppTab) => void;
}

const SHIFTS: WorkShift[] = ['morning', 'afternoon', 'night', 'off'];

export function TodayPage({ date, profile, onNavigate }: TodayPageProps) {
  const dailyLog = useLiveQuery(() => db.dailyLogs.get(date), [date]);
  const meals = useLiveQuery(
    () => db.mealEntries.where('date').equals(date).toArray(),
    [date],
  );
  const workouts = useLiveQuery(
    () => db.workoutSessions.where('date').equals(date).toArray(),
    [date],
  );
  const cardio = useLiveQuery(
    () => db.cardioSessions.where('date').equals(date).toArray(),
    [date],
  );
  const latestMeasurement = useLiveQuery(async () => {
    const all = await repositories.measurements.getAll();
    for (let i = all.length - 1; i >= 0; i -= 1) {
      if (all[i].date <= date) return all[i];
    }
    return all[all.length - 1];
  }, [date]);

  const [stepsInput, setStepsInput] = useState<string>('');

  useEffect(() => {
    setStepsInput(dailyLog ? String(dailyLog.steps) : '');
  }, [dailyLog?.steps, date]);

  const currentWeight = latestMeasurement?.weightKg ?? profile.initialWeightKg;
  const currentBodyFat =
    latestMeasurement?.bodyFatPct ??
    latestMeasurement?.navyBodyFatPct ??
    profile.initialBodyFatPct;

  const consumedKcal = (meals ?? []).reduce((sum, m) => sum + m.kcal, 0);
  const consumedP = (meals ?? []).reduce((sum, m) => sum + m.proteinG, 0);
  const consumedC = (meals ?? []).reduce((sum, m) => sum + m.carbsG, 0);
  const consumedF = (meals ?? []).reduce((sum, m) => sum + m.fatG, 0);

  const workoutKcal = (workouts ?? []).reduce(
    (sum, w) => sum + (w.kcalOverride ?? w.estimatedKcal),
    0,
  );
  const cardioKcal = (cardio ?? []).reduce(
    (sum, c) => sum + (c.kcalOverride ?? c.estimatedKcal),
    0,
  );
  const trainingKcal = workoutKcal + cardioKcal;
  const steps = dailyLog?.steps ?? 0;

  const energy = calculateDailyEnergySummary({
    bmrInput: {
      weightKg: currentWeight,
      heightCm: profile.heightCm,
      age: profile.age,
      sex: profile.sex,
      bodyFatPct: currentBodyFat,
    },
    steps,
    stepKcalFactor: profile.stepKcalFactor,
    trainingKcal,
    consumedKcal,
  });

  // Subtle backup reminder if >7 days since lastBackupAt (or never backed up)
  const daysSinceBackup = profile.lastBackupAt
    ? Math.floor(
        (Date.now() - new Date(profile.lastBackupAt).getTime()) / 86_400_000,
      )
    : null;
  const showBackupReminder = daysSinceBackup === null || daysSinceBackup >= 7;

  const remainingKcal = Math.round(profile.targetKcal - consumedKcal);
  const kcalPct = Math.min(100, Math.round((consumedKcal / Math.max(1, profile.targetKcal)) * 100));
  const inTargetRange =
    consumedKcal >= profile.targetKcalMin && consumedKcal <= profile.targetKcalMax;

  async function saveSteps(nextSteps: number, closeDay?: boolean) {
    const clean = Math.max(0, Math.round(nextSteps));
    setStepsInput(String(clean));
    await repositories.dailyLogs.update(date, {
      steps: clean,
      ...(closeDay !== undefined ? { stepsClosed: closeDay } : {}),
    });
  }

  async function handleShiftChange(shift: WorkShift) {
    await repositories.dailyLogs.update(date, { shift });
  }

  async function toggleHabit(field: 'creatineTaken' | 'waterDone') {
    const current = dailyLog?.[field] ?? false;
    await repositories.dailyLogs.update(date, { [field]: !current });
  }

  const isDeficit = energy.netBalanceKcal <= 0;

  return (
    <div className="space-y-4 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6 lg:space-y-0">
      {showBackupReminder && (
        <button
          type="button"
          onClick={() => onNavigate('settings')}
          className="flex w-full items-center justify-between gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-left transition-colors hover:bg-amber-500/15 lg:col-span-12"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <p className="text-xs text-amber-100">
              {daysSinceBackup === null
                ? 'Aún no has exportado un respaldo local (.json).'
                : `Han pasado ${daysSinceBackup} días desde tu último respaldo.`}
            </p>
          </div>
          <span className="shrink-0 text-[11px] font-semibold text-amber-300">
            Respaldar
          </span>
        </button>
      )}

      {/* Left Column on Desktop (Main Energy + Workout Summary) */}
      <div className="space-y-4 lg:col-span-7">
        {/* Main Energy & Macros Card */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4 lg:p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-zinc-400">
                Calorías consumidas hoy
              </p>
              <div className="mt-0.5 flex items-baseline gap-2">
                <span className="text-3xl font-black tracking-tight tabular-nums text-zinc-50">
                  {Math.round(consumedKcal)}
                </span>
                <span className="text-sm font-medium tabular-nums text-zinc-400">
                  / {profile.targetKcal} kcal
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                Rango ideal: {profile.targetKcalMin}–{profile.targetKcalMax} kcal{' '}
                {inTargetRange && (
                  <span className="font-semibold text-emerald-400">· En meta</span>
                )}
              </p>
            </div>

            <div
              className={`rounded-xl border px-3 py-2 text-right ${
                isDeficit
                  ? 'border-emerald-500/30 bg-emerald-500/10'
                  : 'border-rose-500/30 bg-rose-500/10'
              }`}
            >
              <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-300">
                {isDeficit ? 'Déficit neto' : 'Superávit'}
              </p>
              <p
                className={`text-lg font-extrabold tabular-nums ${
                  isDeficit ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {energy.netBalanceKcal > 0 ? '+' : ''}
                {Math.round(energy.netBalanceKcal)}
              </p>
              <p className="text-[10px] text-zinc-400">kcal</p>
            </div>
          </div>

          <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                consumedKcal > profile.targetKcalMax
                  ? 'bg-rose-500'
                  : inTargetRange
                    ? 'bg-emerald-400'
                    : 'bg-emerald-500'
              }`}
              style={{ width: `${kcalPct}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-zinc-400">
            <span className="tabular-nums">
              {remainingKcal >= 0
                ? `Restan ${remainingKcal} kcal`
                : `Excedido por ${Math.abs(remainingKcal)} kcal`}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('nutrition')}
              className="inline-flex items-center gap-1 font-semibold text-emerald-400 hover:text-emerald-300"
            >
              <Plus className="h-3.5 w-3.5" />
              Agregar comida
            </button>
          </div>

          {/* Remaining Macros */}
          <div className="mt-4 grid grid-cols-3 gap-2">
            <MacroBar
              label="Proteína"
              consumed={consumedP}
              target={profile.targetProteinG}
              barClass="bg-emerald-400"
            />
            <MacroBar
              label="Carbos"
              consumed={consumedC}
              target={profile.targetCarbsG}
              barClass="bg-sky-400"
            />
            <MacroBar
              label="Grasas"
              consumed={consumedF}
              target={profile.targetFatG}
              barClass="bg-amber-400"
            />
          </div>

          {/* Burned Calories Breakdown (Zero Double-Counting) */}
          <div className="mt-4 rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-semibold text-zinc-200">
                <Flame className="h-4 w-4 text-amber-400" />
                Quemadas totales
              </span>
              <span className="text-sm font-bold tabular-nums text-zinc-50">
                {Math.round(energy.totalBurnedKcal)} kcal
              </span>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2 text-center text-[11px]">
              <div className="rounded-lg bg-zinc-900 px-2 py-1.5">
                <span className="block text-zinc-400">Base ×1.15</span>
                <span className="font-bold tabular-nums text-zinc-200">
                  {Math.round(energy.baseMaintenanceKcal)}
                </span>
              </div>
              <div className="rounded-lg bg-zinc-900 px-2 py-1.5">
                <span className="block text-zinc-400">Pasos</span>
                <span className="font-bold tabular-nums text-emerald-300">
                  +{Math.round(energy.stepsKcal)}
                </span>
              </div>
              <div className="rounded-lg bg-zinc-900 px-2 py-1.5">
                <span className="block text-zinc-400">Entreno</span>
                <span className="font-bold tabular-nums text-sky-300">
                  +{Math.round(energy.trainingKcal)}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Workout & Cardio Summary Today (Desktop: under energy; Mobile: stays in order via lg:block / lg:hidden? Wait - keep single DOM order cleanly!) */}
        <section className="hidden rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5 lg:block">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Dumbbell className="h-4 w-4 text-sky-400" />
              <h2 className="text-sm font-bold text-zinc-100">
                Entrenamiento de hoy
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('workout')}
              className="text-xs font-semibold text-emerald-400 hover:text-emerald-300"
            >
              Ir a entrenar →
            </button>
          </div>

          {(workouts?.length ?? 0) === 0 && (cardio?.length ?? 0) === 0 ? (
            <div className="mt-3 flex items-center justify-between rounded-xl border border-dashed border-zinc-800 bg-zinc-950/50 px-3.5 py-3">
              <p className="text-xs text-zinc-400">
                Sin sesiones registradas hoy todavía.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('workout')}
                className="rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-zinc-100 hover:bg-zinc-700"
              >
                Iniciar
              </button>
            </div>
          ) : (
            <div className="mt-3 space-y-2">
              {(workouts ?? []).map((w) => (
                <div
                  key={w.id}
                  className="flex items-center justify-between rounded-xl bg-zinc-950 px-3 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-zinc-100">{w.name}</p>
                    <p className="text-[11px] text-zinc-400">
                      {w.totalSets} series · {w.totalVolumeKg.toLocaleString('es-CL')} kg vol ·{' '}
                      {w.durationMin} min
                    </p>
                  </div>
                  <span className="font-bold tabular-nums text-sky-300">
                    +{Math.round(w.kcalOverride ?? w.estimatedKcal)} kcal
                  </span>
                </div>
              ))}
              {(cardio ?? []).map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-xl bg-zinc-950 px-3 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <Activity className="h-4 w-4 text-amber-400" />
                    <div>
                      <p className="font-semibold text-zinc-100">{c.title}</p>
                      <p className="text-[11px] text-zinc-400">{c.durationMin} min</p>
                    </div>
                  </div>
                  <span className="font-bold tabular-nums text-amber-300">
                    +{Math.round(c.kcalOverride ?? c.estimatedKcal)} kcal
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Right Column on Desktop (Steps, Habits, Shift, Quick Actions) */}
      <div className="space-y-4 lg:col-span-5">
        {/* Steps Card */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Footprints className="h-4 w-4 text-emerald-400" />
              <h2 className="text-sm font-bold text-zinc-100">Pasos del día</h2>
            </div>
            {dailyLog?.stepsClosed ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                <Lock className="h-3 w-3" />
                Día cerrado
              </span>
            ) : (
              <span className="text-xs tabular-nums text-zinc-400">
                Meta {profile.targetSteps.toLocaleString('es-CL')}
              </span>
            )}
          </div>

          <div className="mt-3 flex items-center gap-2">
            <input
              type="number"
              inputMode="numeric"
              min={0}
              step={100}
              value={stepsInput}
              onChange={(e) => setStepsInput(e.target.value)}
              onBlur={() => {
                const trimmed = stepsInput.trim();
                const parsed = trimmed === '' ? 0 : Number(trimmed);
                if (Number.isFinite(parsed) && parsed >= 0) {
                  void saveSteps(parsed);
                }
              }}
              placeholder="0"
              className="h-12 min-w-0 flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-lg font-bold tabular-nums text-zinc-50 outline-none focus:border-emerald-500"
            />
            <button
              type="button"
              onClick={() => {
                const trimmed = stepsInput.trim();
                const parsed = trimmed === '' ? 0 : Number(trimmed);
                const nextSteps = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
                void saveSteps(nextSteps, !(dailyLog?.stepsClosed ?? false));
              }}
              className={`flex h-12 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-xs font-bold transition-colors active:scale-95 ${
                dailyLog?.stepsClosed
                  ? 'border border-zinc-700 bg-zinc-800 text-zinc-200'
                  : 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
              }`}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {dailyLog?.stepsClosed ? 'Reabrir' : 'Cerrar día'}
            </button>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => void saveSteps(0)}
                className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs font-semibold text-zinc-400 hover:border-zinc-700 hover:text-zinc-200 active:scale-95"
              >
                0
              </button>
              {[1000, 2500].map((inc) => (
                <button
                  key={inc}
                  type="button"
                  onClick={() => void saveSteps(steps + inc)}
                  className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs font-semibold text-zinc-300 hover:border-zinc-700 active:scale-95"
                >
                  +{inc.toLocaleString('es-CL')}
                </button>
              ))}
              <button
                type="button"
                onClick={() => void saveSteps(profile.targetSteps)}
                className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 hover:border-emerald-500/40 active:scale-95"
              >
                Meta
              </button>
            </div>
            <span className="text-xs font-semibold tabular-nums text-emerald-400">
              +{Math.round(energy.stepsKcal)} kcal
            </span>
          </div>
        </section>

        {/* Habits & Shift Selector */}
        <section className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => void toggleHabit('creatineTaken')}
            className={`flex min-h-[68px] items-center justify-between rounded-2xl border p-3.5 text-left transition-colors active:scale-[0.98] ${
              dailyLog?.creatineTaken
                ? 'border-emerald-500/40 bg-emerald-500/15'
                : 'border-zinc-800 bg-zinc-900/80'
            }`}
          >
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-100">
                <Pill className="h-4 w-4 text-emerald-400" />
                Creatina
              </div>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                {profile.targetCreatineG} g / día
              </p>
            </div>
            <span
              className={`flex h-6 w-6 items-center justify-center rounded-full border ${
                dailyLog?.creatineTaken
                  ? 'border-emerald-400 bg-emerald-400 text-zinc-950'
                  : 'border-zinc-700 bg-zinc-950 text-transparent'
              }`}
            >
              <Check className="h-4 w-4" strokeWidth={3} />
            </span>
          </button>

          <button
            type="button"
            onClick={() => void toggleHabit('waterDone')}
            className={`flex min-h-[68px] items-center justify-between rounded-2xl border p-3.5 text-left transition-colors active:scale-[0.98] ${
              dailyLog?.waterDone
                ? 'border-sky-500/40 bg-sky-500/15'
                : 'border-zinc-800 bg-zinc-900/80'
            }`}
          >
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-100">
                <Droplets className="h-4 w-4 text-sky-400" />
                Agua
              </div>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                {(profile.targetWaterMl / 1000).toFixed(1)} L meta
              </p>
            </div>
            <span
              className={`flex h-6 w-6 items-center justify-center rounded-full border ${
                dailyLog?.waterDone
                  ? 'border-sky-400 bg-sky-400 text-zinc-950'
                  : 'border-zinc-700 bg-zinc-950 text-transparent'
              }`}
            >
              <Check className="h-4 w-4" strokeWidth={3} />
            </span>
          </button>
        </section>

        {/* Shift Selector */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Turno de la jornada
            </h2>
            <span className="text-[11px] text-zinc-500">
              Corte {String(profile.dayCutoffHour).padStart(2, '0')}:00 h
            </span>
          </div>
          <div className="mt-2.5 grid grid-cols-4 gap-1.5">
            {SHIFTS.map((shift) => {
              const active = (dailyLog?.shift ?? 'morning') === shift;
              return (
                <button
                  key={shift}
                  type="button"
                  onClick={() => void handleShiftChange(shift)}
                  className={`min-h-[42px] rounded-xl border text-xs font-semibold transition-colors active:scale-95 ${
                    active
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {SHIFT_LABELS[shift]}
                </button>
              );
            })}
          </div>
        </section>

        {/* Workout & Cardio Summary Today (Mobile only — shown in left column on Desktop) */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4 lg:hidden">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Dumbbell className="h-4 w-4 text-sky-400" />
              <h2 className="text-sm font-bold text-zinc-100">
                Entrenamiento de hoy
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('workout')}
              className="text-xs font-semibold text-emerald-400 hover:text-emerald-300"
            >
              Ir a entrenar →
            </button>
          </div>

          {(workouts?.length ?? 0) === 0 && (cardio?.length ?? 0) === 0 ? (
            <div className="mt-3 flex items-center justify-between rounded-xl border border-dashed border-zinc-800 bg-zinc-950/50 px-3.5 py-3">
              <p className="text-xs text-zinc-400">
                Sin sesiones registradas hoy todavía.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('workout')}
                className="rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-zinc-100 hover:bg-zinc-700"
              >
                Iniciar
              </button>
            </div>
          ) : (
            <div className="mt-3 space-y-2">
              {(workouts ?? []).map((w) => (
                <div
                  key={w.id}
                  className="flex items-center justify-between rounded-xl bg-zinc-950 px-3 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-zinc-100">{w.name}</p>
                    <p className="text-[11px] text-zinc-400">
                      {w.totalSets} series · {w.totalVolumeKg.toLocaleString('es-CL')} kg vol ·{' '}
                      {w.durationMin} min
                    </p>
                  </div>
                  <span className="font-bold tabular-nums text-sky-300">
                    +{Math.round(w.kcalOverride ?? w.estimatedKcal)} kcal
                  </span>
                </div>
              ))}
              {(cardio ?? []).map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-xl bg-zinc-950 px-3 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <Activity className="h-4 w-4 text-amber-400" />
                    <div>
                      <p className="font-semibold text-zinc-100">{c.title}</p>
                      <p className="text-[11px] text-zinc-400">{c.durationMin} min</p>
                    </div>
                  </div>
                  <span className="font-bold tabular-nums text-amber-300">
                    +{Math.round(c.kcalOverride ?? c.estimatedKcal)} kcal
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Quick Actions */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('nutrition')}
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 text-xs font-bold text-zinc-100 hover:border-emerald-500/40 active:scale-95"
          >
            <UtensilsCrossed className="h-4 w-4 text-emerald-400" />
            Registrar Comida
          </button>
          <button
            type="button"
            onClick={() => onNavigate('workout')}
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 text-xs font-bold text-zinc-100 hover:border-sky-500/40 active:scale-95"
          >
            <Dumbbell className="h-4 w-4 text-sky-400" />
            Registrar Entreno
          </button>
        </div>
      </div>
    </div>
  );
}

function MacroBar({
  label,
  consumed,
  target,
  barClass,
}: {
  label: string;
  consumed: number;
  target: number;
  barClass: string;
}) {
  const remaining = Math.round(target - consumed);
  const pct = Math.min(100, Math.round((consumed / Math.max(1, target)) * 100));
  return (
    <div className="rounded-xl bg-zinc-950/70 p-2.5">
      <div className="flex items-baseline justify-between text-[11px]">
        <span className="font-medium text-zinc-400">{label}</span>
        <span className="font-bold tabular-nums text-zinc-100">
          {Math.round(consumed)}g
        </span>
      </div>
      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
        <div
          className={`h-full rounded-full ${barClass}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="mt-1 text-[10px] tabular-nums text-zinc-500">
        {remaining >= 0 ? `Faltan ${remaining}g` : `+${Math.abs(remaining)}g`}
      </p>
    </div>
  );
}
