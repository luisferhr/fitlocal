import { useLiveQuery } from 'dexie-react-hooks';
import {
  BarChart3,
  Calendar,
  Dumbbell,
  Flame,
  Scale,
  TrendingDown,
  TrendingUp,
  UtensilsCrossed,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { db } from '../../db/dexie';
import {
  calculateDailyEnergySummary,
  calculateWeightMovingAverage7d,
} from '../../domain/calculations';
import { MUSCLE_GROUP_LABELS } from '../../domain/defaults';
import {
  formatSpanishDateLabel,
  getDateKeyRange,
  shiftDateKey,
} from '../../domain/logicalDate';
import type { MuscleGroup, UserProfile } from '../../domain/types';
import { repositories } from '../../repositories';
import { DarkSelect } from '../../components/ui/DarkSelect';
import { DashboardCalendarCard } from './DashboardCalendarCard';

type PeriodKey = 'day' | '7d' | '30d' | 'month';

interface StatsPageProps {
  logicalToday: string;
  selectedDate: string;
  profile: UserProfile;
}

function getPeriodRange(
  period: PeriodKey,
  logicalToday: string,
  selectedDate: string,
): { start: string; end: string; label: string } {
  if (period === 'day') {
    return {
      start: selectedDate,
      end: selectedDate,
      label: formatSpanishDateLabel(selectedDate),
    };
  }
  if (period === '7d') {
    return {
      start: shiftDateKey(logicalToday, -6),
      end: logicalToday,
      label: 'Últimos 7 días',
    };
  }
  if (period === '30d') {
    return {
      start: shiftDateKey(logicalToday, -29),
      end: logicalToday,
      label: 'Últimos 30 días',
    };
  }
  // Calendar month
  const [y, m] = logicalToday.split('-');
  const start = `${y}-${m}-01`;
  return {
    start,
    end: logicalToday,
    label: `Mes calendario (${y}-${m})`,
  };
}

export function StatsPage({
  logicalToday,
  selectedDate,
  profile,
}: StatsPageProps) {
  const [period, setPeriod] = useState<PeriodKey>('7d');
  const [selectedExerciseId, setSelectedExerciseId] = useState<string>('');

  const range = useMemo(
    () => getPeriodRange(period, logicalToday, selectedDate),
    [period, logicalToday, selectedDate],
  );

  // Calendar month range for monthly exercise summary
  const monthStart = `${logicalToday.slice(0, 7)}-01`;

  const data = useLiveQuery(async () => {
    const [
      logs,
      meals,
      sessions,
      sets,
      cardio,
      measurements,
      monthSessions,
      monthSets,
      allSets,
      exercises,
      fastingSessions,
      allLogs,
      allMeals,
      allSessions,
      allCardio,
    ] = await Promise.all([
      db.dailyLogs.where('date').between(range.start, range.end, true, true).toArray(),
      db.mealEntries.where('date').between(range.start, range.end, true, true).toArray(),
      db.workoutSessions.where('date').between(range.start, range.end, true, true).toArray(),
      db.workoutSets.where('date').between(range.start, range.end, true, true).toArray(),
      db.cardioSessions.where('date').between(range.start, range.end, true, true).toArray(),
      repositories.measurements.getAll(),
      db.workoutSessions.where('date').between(monthStart, logicalToday, true, true).toArray(),
      db.workoutSets.where('date').between(monthStart, logicalToday, true, true).toArray(),
      db.workoutSets.toArray(),
      repositories.workouts.getExercises(),
      repositories.fasting.getAll(),
      db.dailyLogs.toArray(),
      db.mealEntries.toArray(),
      db.workoutSessions.toArray(),
      db.cardioSessions.toArray(),
    ]);

    return {
      logs,
      meals,
      sessions,
      sets,
      cardio,
      measurements,
      monthSessions,
      monthSets,
      allSets,
      exercises,
      fastingSessions,
      allLogs,
      allMeals,
      allSessions,
      allCardio,
    };
  }, [range.start, range.end, monthStart, logicalToday]);

  // Build daily calorie series (Consumed vs Total Burned vs Base Maintenance)
  const calorieSeries = useMemo(() => {
    if (!data) return [];
    const dates = getDateKeyRange(range.start, range.end);
    const logMap = new Map(data.logs.map((l) => [l.date, l]));

    return dates.map((d) => {
      const consumed = data.meals
        .filter((m) => m.date === d)
        .reduce((s, m) => s + m.kcal, 0);
      const steps = logMap.get(d)?.steps ?? 0;
      const training =
        data.sessions
          .filter((w) => w.date === d)
          .reduce((s, w) => s + (w.kcalOverride ?? w.estimatedKcal), 0) +
        data.cardio
          .filter((c) => c.date === d)
          .reduce((s, c) => s + (c.kcalOverride ?? c.estimatedKcal), 0);

      let weightForDay = profile.initialWeightKg;
      let bfForDay: number | undefined = profile.initialBodyFatPct;
      for (let i = data.measurements.length - 1; i >= 0; i -= 1) {
        if (data.measurements[i].date <= d) {
          weightForDay = data.measurements[i].weightKg;
          bfForDay =
            data.measurements[i].bodyFatPct ??
            data.measurements[i].navyBodyFatPct ??
            bfForDay;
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
        steps,
        stepKcalFactor: profile.stepKcalFactor,
        trainingKcal: training,
        consumedKcal: consumed,
      });

      return {
        date: d,
        shortDate: d.slice(5),
        consumidas: Math.round(energy.consumedKcal),
        quemadas: Math.round(energy.totalBurnedKcal),
        mantenimiento: Math.round(energy.baseMaintenanceKcal),
        balance: Math.round(energy.netBalanceKcal),
        pasosKcal: Math.round(energy.stepsKcal),
        entrenoKcal: Math.round(energy.trainingKcal),
      };
    });
  }, [data, range.start, range.end, profile]);

  const periodAverages = useMemo(() => {
    const activeDays = calorieSeries.filter((c) => c.consumidas > 0);
    if (activeDays.length === 0) return null;
    const avgConsumed = Math.round(
      activeDays.reduce((s, d) => s + d.consumidas, 0) / activeDays.length,
    );
    const avgBurned = Math.round(
      activeDays.reduce((s, d) => s + d.quemadas, 0) / activeDays.length,
    );
    return {
      days: activeDays.length,
      avgConsumed,
      avgBurned,
      avgBalance: avgConsumed - avgBurned,
    };
  }, [calorieSeries]);

  // Daily food & macro intake series
  const nutritionSeries = useMemo(() => {
    if (!data) return [];
    const dates = getDateKeyRange(range.start, range.end);
    return dates.map((d) => {
      const dayMeals = data.meals.filter((m) => m.date === d);
      const kcal = Math.round(dayMeals.reduce((s, m) => s + m.kcal, 0));
      const proteinG = Math.round(dayMeals.reduce((s, m) => s + m.proteinG, 0));
      const carbsG = Math.round(dayMeals.reduce((s, m) => s + m.carbsG, 0));
      const fatG = Math.round(dayMeals.reduce((s, m) => s + m.fatG, 0));
      return {
        date: d,
        shortDate: d.slice(5),
        kcal,
        metaKcal: profile.targetKcal,
        proteina: proteinG,
        carbs: carbsG,
        grasa: fatG,
        comidas: dayMeals.length,
      };
    });
  }, [data, range.start, range.end, profile.targetKcal]);

  const nutritionAverages = useMemo(() => {
    const active = nutritionSeries.filter((n) => n.kcal > 0);
    if (active.length === 0) return null;
    const len = active.length;
    return {
      days: len,
      kcal: Math.round(active.reduce((s, n) => s + n.kcal, 0) / len),
      proteina: Math.round(active.reduce((s, n) => s + n.proteina, 0) / len),
      carbs: Math.round(active.reduce((s, n) => s + n.carbs, 0) / len),
      grasa: Math.round(active.reduce((s, n) => s + n.grasa, 0) / len),
    };
  }, [nutritionSeries]);

  // Weight + 7-day MA + waist/BF series
  const weightSeries = useMemo(() => {
    if (!data) return [];
    const ma = calculateWeightMovingAverage7d(
      data.measurements.map((m) => ({ date: m.date, weightKg: m.weightKg })),
    );
    const measMap = new Map(data.measurements.map((m) => [m.date, m]));
    return ma.map((pt) => {
      const m = measMap.get(pt.date);
      return {
        date: pt.date,
        shortDate: pt.date.slice(5),
        peso: pt.weightKg,
        media7d: pt.movingAvg7d,
        cintura: m?.waistCm ?? null,
        grasa: m?.bodyFatPct ?? m?.navyBodyFatPct ?? null,
      };
    });
  }, [data]);

  // Daily exercise summary in selected range
  const dailyWorkoutSummary = useMemo(() => {
    if (!data) return [];
    const byDate = new Map<
      string,
      { exercises: Set<string>; sets: number; volumeKg: number }
    >();
    for (const s of data.sets) {
      if (!s.completed) continue;
      if (!byDate.has(s.date)) {
        byDate.set(s.date, { exercises: new Set(), sets: 0, volumeKg: 0 });
      }
      const bucket = byDate.get(s.date)!;
      bucket.exercises.add(s.exerciseName);
      bucket.sets += 1;
      bucket.volumeKg += s.weightKg * s.reps;
    }
    return Array.from(byDate.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([date, info]) => ({
        date,
        exercises: Array.from(info.exercises),
        sets: info.sets,
        volumeKg: Math.round(info.volumeKg),
      }));
  }, [data]);

  // Monthly summary: sessions, volume by muscle group, top exercises
  const monthlySummary = useMemo(() => {
    if (!data) return null;
    const completedSets = data.monthSets.filter((s) => s.completed);
    const muscleVolume = new Map<MuscleGroup, number>();
    const exerciseFreq = new Map<string, { name: string; sets: number; volume: number }>();

    for (const s of completedSets) {
      const vol = s.weightKg * s.reps;
      muscleVolume.set(s.muscleGroup, (muscleVolume.get(s.muscleGroup) ?? 0) + vol);
      const curr = exerciseFreq.get(s.exerciseId) ?? {
        name: s.exerciseName,
        sets: 0,
        volume: 0,
      };
      curr.sets += 1;
      curr.volume += vol;
      exerciseFreq.set(s.exerciseId, curr);
    }

    const muscles = Array.from(muscleVolume.entries())
      .map(([group, volume]) => ({
        group,
        label: MUSCLE_GROUP_LABELS[group],
        volume: Math.round(volume),
      }))
      .sort((a, b) => b.volume - a.volume);

    const topExercises = Array.from(exerciseFreq.values())
      .sort((a, b) => b.sets - a.sets)
      .slice(0, 5);

    return {
      sessionsCount: data.monthSessions.filter((s) => s.status === 'completed').length,
      totalSets: completedSets.length,
      totalVolumeKg: Math.round(
        completedSets.reduce((sum, s) => sum + s.weightKg * s.reps, 0),
      ),
      muscles,
      topExercises,
    };
  }, [data]);

  // Exercise progression options & chart data
  const performedExercises = useMemo(() => {
    if (!data) return [];
    const map = new Map<string, string>();
    for (const s of data.allSets) {
      if (s.completed) map.set(s.exerciseId, s.exerciseName);
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [data]);

  const activeExerciseId =
    selectedExerciseId || performedExercises[0]?.id || '';

  const exerciseProgression = useMemo(() => {
    if (!data || !activeExerciseId) return [];
    const byDate = new Map<
      string,
      { maxWeight: number; max1RM: number; volume: number }
    >();
    for (const s of data.allSets) {
      if (!s.completed || s.exerciseId !== activeExerciseId) continue;
      const cur = byDate.get(s.date) ?? { maxWeight: 0, max1RM: 0, volume: 0 };
      cur.maxWeight = Math.max(cur.maxWeight, s.weightKg);
      cur.max1RM = Math.max(cur.max1RM, s.estimated1RM);
      cur.volume += s.weightKg * s.reps;
      byDate.set(s.date, cur);
    }
    return Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, v]) => ({
        date,
        shortDate: date.slice(5),
        pesoMax: v.maxWeight,
        e1rm: v.max1RM,
        volumen: Math.round(v.volume),
      }));
  }, [data, activeExerciseId]);

  // 12-week weight & fat-loss projection based on current balance vs profile goal
  const projectionSummary = useMemo(() => {
    const latestWeight =
      data?.measurements[data.measurements.length - 1]?.weightKg ??
      profile.initialWeightKg;
    const goalWeeklyLoss = Number(
      ((profile.weeklyFatLossMinKg + profile.weeklyFatLossMaxKg) / 2).toFixed(2),
    );
    const actualWeeklyDelta = periodAverages
      ? Number(((periodAverages.avgBalance * 7) / 7700).toFixed(2))
      : -goalWeeklyLoss;

    const weeks = [0, 2, 4, 6, 8, 10, 12];
    const series = weeks.map((w) => ({
      semana: w === 0 ? 'Hoy' : `S${w}`,
      ritmoActual: Number(Math.max(40, latestWeight + actualWeeklyDelta * w).toFixed(1)),
      metaObjetivo: Number(Math.max(40, latestWeight - goalWeeklyLoss * w).toFixed(1)),
    }));

    return {
      latestWeight,
      actualWeeklyDelta,
      goalWeeklyLoss,
      series,
      week4Actual: series[2].ritmoActual,
      week8Actual: series[4].ritmoActual,
      week12Actual: series[6].ritmoActual,
    };
  }, [data, profile, periodAverages]);

  return (
    <div className="space-y-4 lg:space-y-5">
      {/* 0. Dashboard Calendar: Measurements, Fasting & Routine */}
      {data && (
        <DashboardCalendarCard
          logicalToday={logicalToday}
          initialDate={selectedDate}
          dayCutoffHour={profile.dayCutoffHour}
          measurements={data.measurements}
          fastingSessions={data.fastingSessions}
          workoutSessions={data.allSessions}
          workoutSets={data.allSets}
          cardioSessions={data.allCardio}
          dailyLogs={data.allLogs}
          mealEntries={data.allMeals}
        />
      )}

      {/* Period Selector */}
      <div className="grid grid-cols-4 gap-1.5 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-1 lg:max-w-md">
        {(
          [
            { id: 'day', label: 'Día' },
            { id: '7d', label: '7 días' },
            { id: '30d', label: '30 días' },
            { id: 'month', label: 'Mes' },
          ] as const
        ).map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setPeriod(p.id)}
            className={`h-9 rounded-xl text-xs font-bold transition-colors ${
              period === p.id
                ? 'bg-emerald-500 text-zinc-950'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Projections Chart */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4 lg:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-zinc-100">
              <TrendingDown className="h-4 w-4 text-emerald-400" />
              Proyección de peso (12 semanas)
            </h2>
            <p className="text-[11px] text-zinc-400">
              {periodAverages
                ? `Según tu balance medio (${periodAverages.avgBalance > 0 ? '+' : ''}${periodAverages.avgBalance} kcal/d): ${projectionSummary.actualWeeklyDelta > 0 ? '+' : ''}${projectionSummary.actualWeeklyDelta} kg/sem`
                : `Estimación objetivo: -${projectionSummary.goalWeeklyLoss} kg/sem`}
            </p>
          </div>
          <div className="flex gap-2 text-right text-[11px] tabular-nums">
            <div className="rounded-lg bg-zinc-950 px-2.5 py-1">
              <span className="block text-[9px] text-zinc-500">4 sem</span>
              <span className="font-bold text-emerald-400">
                {projectionSummary.week4Actual} kg
              </span>
            </div>
            <div className="rounded-lg bg-zinc-950 px-2.5 py-1">
              <span className="block text-[9px] text-zinc-500">8 sem</span>
              <span className="font-bold text-sky-400">
                {projectionSummary.week8Actual} kg
              </span>
            </div>
            <div className="rounded-lg bg-zinc-950 px-2.5 py-1">
              <span className="block text-[9px] text-zinc-500">12 sem</span>
              <span className="font-bold text-amber-400">
                {projectionSummary.week12Actual} kg
              </span>
            </div>
          </div>
        </div>

        <div className="mt-3 h-56 w-full lg:h-64">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={projectionSummary.series}
              margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
              <XAxis
                dataKey="semana"
                tick={{ fill: '#a1a1aa', fontSize: 10 }}
                axisLine={{ stroke: '#3f3f46' }}
              />
              <YAxis
                domain={['auto', 'auto']}
                tick={{ fill: '#a1a1aa', fontSize: 10 }}
                axisLine={{ stroke: '#3f3f46' }}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#09090b',
                  borderColor: '#27272a',
                  borderRadius: 12,
                  fontSize: 12,
                }}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Line
                type="monotone"
                dataKey="ritmoActual"
                name="Ritmo actual (kg)"
                stroke="#34d399"
                strokeWidth={2.5}
                dot={{ r: 3 }}
              />
              <Line
                type="monotone"
                dataKey="metaObjetivo"
                name="Meta objetivo (kg)"
                stroke="#38bdf8"
                strokeWidth={2}
                strokeDasharray="5 4"
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* 1. MAIN REQUIRED CHART: Consumed vs Total Burned vs Base Maintenance */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4 lg:p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-zinc-100">
              <Flame className="h-4 w-4 text-emerald-400" />
              Consumidas vs. Quemadas vs. Mantenimiento
            </h2>
            <p className="text-[11px] text-zinc-400">{range.label}</p>
          </div>
          {periodAverages && (
            <div className="text-right">
              <span className="block text-[10px] text-zinc-400">
                Déficit medio ({periodAverages.days}d)
              </span>
              <span
                className={`text-xs font-black tabular-nums ${
                  periodAverages.avgBalance <= 0
                    ? 'text-emerald-400'
                    : 'text-rose-400'
                }`}
              >
                {periodAverages.avgBalance > 0 ? '+' : ''}
                {periodAverages.avgBalance} kcal/d
              </span>
            </div>
          )}
        </div>

        <div className="mt-3 h-64 w-full lg:h-80">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={calorieSeries}
              margin={{ top: 8, right: 6, left: -18, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
              <XAxis
                dataKey="shortDate"
                tick={{ fill: '#a1a1aa', fontSize: 10 }}
                axisLine={{ stroke: '#3f3f46' }}
              />
              <YAxis
                tick={{ fill: '#a1a1aa', fontSize: 10 }}
                axisLine={{ stroke: '#3f3f46' }}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0].payload as (typeof calorieSeries)[number];
                  const isDef = row.balance <= 0;
                  return (
                    <div className="rounded-xl border border-zinc-700 bg-zinc-950/95 p-2.5 text-xs shadow-xl">
                      <p className="font-bold text-zinc-100">
                        {formatSpanishDateLabel(row.date)}
                      </p>
                      <div className="mt-1 space-y-0.5 tabular-nums">
                        <p className="text-sky-400">
                          Consumidas: <strong>{row.consumidas} kcal</strong>
                        </p>
                        <p className="text-emerald-400">
                          Quemadas totales: <strong>{row.quemadas} kcal</strong>
                        </p>
                        <p className="text-amber-300">
                          Mantenimiento base: <strong>{row.mantenimiento} kcal</strong>
                        </p>
                        <p className="text-[11px] text-zinc-400">
                          (Pasos +{row.pasosKcal} · Entreno +{row.entrenoKcal})
                        </p>
                        <p
                          className={`mt-1 border-t border-zinc-800 pt-1 font-bold ${
                            isDef ? 'text-emerald-300' : 'text-rose-400'
                          }`}
                        >
                          {isDef ? 'Déficit neto' : 'Superávit neto'}:{' '}
                          {row.balance > 0 ? '+' : ''}
                          {row.balance} kcal
                        </p>
                      </div>
                    </div>
                  );
                }}
              />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Bar
                dataKey="consumidas"
                name="Consumidas"
                fill="#38bdf8"
                radius={[4, 4, 0, 0]}
              />
              <Bar
                dataKey="quemadas"
                name="Quemadas"
                fill="#10b981"
                radius={[4, 4, 0, 0]}
              />
              <Line
                type="monotone"
                dataKey="mantenimiento"
                name="Manten. Base"
                stroke="#fbbf24"
                strokeWidth={2}
                strokeDasharray="4 4"
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* 1b. Food & Macronutrients Evolution Chart */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4 lg:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-zinc-100">
              <UtensilsCrossed className="h-4 w-4 text-amber-400" />
              Comidas: Macronutrientes y Calorías
            </h2>
            <p className="text-[11px] text-zinc-400">{range.label}</p>
          </div>
          {nutritionAverages && (
            <div className="flex flex-wrap gap-1.5 text-right text-[10px] tabular-nums">
              <span className="rounded-lg bg-zinc-950 px-2 py-1 font-bold text-zinc-200">
                {nutritionAverages.kcal} / {profile.targetKcal} kcal
              </span>
              <span className="rounded-lg bg-zinc-950 px-2 py-1 font-bold text-emerald-400">
                P {nutritionAverages.proteina}g
              </span>
              <span className="rounded-lg bg-zinc-950 px-2 py-1 font-bold text-sky-400">
                C {nutritionAverages.carbs}g
              </span>
              <span className="rounded-lg bg-zinc-950 px-2 py-1 font-bold text-amber-400">
                G {nutritionAverages.grasa}g
              </span>
            </div>
          )}
        </div>

        <div className="mt-3 h-60 w-full lg:h-72">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={nutritionSeries}
              margin={{ top: 8, right: 6, left: -18, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
              <XAxis
                dataKey="shortDate"
                tick={{ fill: '#a1a1aa', fontSize: 10 }}
                axisLine={{ stroke: '#3f3f46' }}
              />
              <YAxis
                yAxisId="macros"
                tick={{ fill: '#a1a1aa', fontSize: 10 }}
                axisLine={{ stroke: '#3f3f46' }}
              />
              <YAxis
                yAxisId="kcal"
                orientation="right"
                hide
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0].payload as (typeof nutritionSeries)[number];
                  return (
                    <div className="rounded-xl border border-zinc-700 bg-zinc-950/95 p-2.5 text-xs shadow-xl">
                      <p className="font-bold text-zinc-100">
                        {formatSpanishDateLabel(row.date)}
                      </p>
                      <div className="mt-1 space-y-0.5 tabular-nums">
                        <p className="text-zinc-100">
                          Comidas: <strong>{row.kcal} kcal</strong>{' '}
                          <span className="text-zinc-400">(meta {row.metaKcal})</span>
                        </p>
                        <p className="text-emerald-400">
                          Proteína: <strong>{row.proteina} g</strong>
                        </p>
                        <p className="text-sky-400">
                          Carbohidratos: <strong>{row.carbs} g</strong>
                        </p>
                        <p className="text-amber-400">
                          Grasa: <strong>{row.grasa} g</strong>
                        </p>
                      </div>
                    </div>
                  );
                }}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar
                yAxisId="macros"
                dataKey="proteina"
                name="Proteína (g)"
                stackId="macros"
                fill="#10b981"
                radius={[0, 0, 0, 0]}
              />
              <Bar
                yAxisId="macros"
                dataKey="carbs"
                name="Carbs (g)"
                stackId="macros"
                fill="#38bdf8"
                radius={[0, 0, 0, 0]}
              />
              <Bar
                yAxisId="macros"
                dataKey="grasa"
                name="Grasa (g)"
                stackId="macros"
                fill="#f59e0b"
                radius={[4, 4, 0, 0]}
              />
              <Line
                yAxisId="kcal"
                type="monotone"
                dataKey="kcal"
                name="Kcal comidas"
                stroke="#f4f4f5"
                strokeWidth={2}
                dot={{ r: 2.5 }}
              />
              <Line
                yAxisId="kcal"
                type="monotone"
                dataKey="metaKcal"
                name="Meta kcal"
                stroke="#fb7185"
                strokeWidth={1.5}
                strokeDasharray="4 4"
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Secondary Charts: 2-column grid on desktop */}
      <div className="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-5 lg:space-y-0">
        {/* 2. Weight Daily vs 7-Day Moving Average + Waist/BF */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-zinc-100">
            <Scale className="h-4 w-4 text-sky-400" />
            Peso diario vs. Tendencia móvil 7 días
          </h2>

          {weightSeries.length < 2 ? (
            <p className="mt-3 rounded-xl border border-dashed border-zinc-800 p-4 text-center text-xs text-zinc-400">
              Registra al menos 2 pesajes en <strong>Medidas</strong> (o carga los
              datos demo en Ajustes) para visualizar la tendencia.
            </p>
          ) : (
            <>
              <div className="mt-3 h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={weightSeries}
                    margin={{ top: 8, right: 6, left: -18, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                    <XAxis
                      dataKey="shortDate"
                      tick={{ fill: '#a1a1aa', fontSize: 10 }}
                    />
                    <YAxis
                      domain={['dataMin - 0.5', 'dataMax + 0.5']}
                      tick={{ fill: '#a1a1aa', fontSize: 10 }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#09090b',
                        borderColor: '#3f3f46',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Line
                      type="monotone"
                      dataKey="peso"
                      name="Peso (kg)"
                      stroke="#71717a"
                      strokeWidth={1.5}
                      dot={{ r: 3, fill: '#e4e4e7' }}
                    />
                    <Line
                      type="monotone"
                      dataKey="media7d"
                      name="Media móvil 7d"
                      stroke="#10b981"
                      strokeWidth={2.5}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              {weightSeries.some((p) => p.cintura != null || p.grasa != null) && (
                <div className="mt-4 border-t border-zinc-800 pt-3">
                  <p className="mb-2 text-xs font-semibold text-zinc-300">
                    Evolución Cintura (cm) y % Grasa
                  </p>
                  <div className="h-44 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart
                        data={weightSeries}
                        margin={{ top: 5, right: 6, left: -18, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                        <XAxis
                          dataKey="shortDate"
                          tick={{ fill: '#a1a1aa', fontSize: 10 }}
                        />
                        <YAxis
                          yAxisId="left"
                          domain={['auto', 'auto']}
                          tick={{ fill: '#38bdf8', fontSize: 10 }}
                        />
                        <YAxis
                          yAxisId="right"
                          orientation="right"
                          domain={['auto', 'auto']}
                          tick={{ fill: '#fbbf24', fontSize: 10 }}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#09090b',
                            borderColor: '#3f3f46',
                            borderRadius: '12px',
                            fontSize: '12px',
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: '11px' }} />
                        <Line
                          yAxisId="left"
                          type="monotone"
                          dataKey="cintura"
                          name="Cintura (cm)"
                          stroke="#38bdf8"
                          strokeWidth={2}
                          connectNulls
                        />
                        <Line
                          yAxisId="right"
                          type="monotone"
                          dataKey="grasa"
                          name="% Grasa"
                          stroke="#fbbf24"
                          strokeWidth={2}
                          connectNulls
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        {/* 3. Exercise Progression Chart */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-zinc-100">
              <TrendingUp className="h-4 w-4 text-emerald-400" />
              Progresión por ejercicio
            </h2>
          </div>

          {performedExercises.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-zinc-800 p-4 text-center text-xs text-zinc-400">
              Completa series en <strong>Entreno</strong> para ver la evolución de
              peso máximo, 1RM estimado y volumen.
            </p>
          ) : (
            <>
              <DarkSelect
                title="Ejercicio"
                value={activeExerciseId}
                onChange={setSelectedExerciseId}
                options={performedExercises.map((ex) => ({
                  value: ex.id,
                  label: ex.name,
                }))}
                className="mt-2.5 h-10 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs font-semibold text-zinc-100"
              />

              <div className="mt-3 h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={exerciseProgression}
                    margin={{ top: 8, right: 4, left: -18, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                    <XAxis
                      dataKey="shortDate"
                      tick={{ fill: '#a1a1aa', fontSize: 10 }}
                    />
                    <YAxis
                      yAxisId="kg"
                      tick={{ fill: '#a1a1aa', fontSize: 10 }}
                    />
                    <YAxis
                      yAxisId="vol"
                      orientation="right"
                      tick={{ fill: '#71717a', fontSize: 10 }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#09090b',
                        borderColor: '#3f3f46',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar
                      yAxisId="vol"
                      dataKey="volumen"
                      name="Volumen (kg)"
                      fill="#3f3f46"
                      radius={[4, 4, 0, 0]}
                    />
                    <Line
                      yAxisId="kg"
                      type="monotone"
                      dataKey="pesoMax"
                      name="Peso máx (kg)"
                      stroke="#38bdf8"
                      strokeWidth={2}
                    />
                    <Line
                      yAxisId="kg"
                      type="monotone"
                      dataKey="e1rm"
                      name="1RM est. (kg)"
                      stroke="#10b981"
                      strokeWidth={2.5}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Daily & Monthly Summaries: 2-column grid on desktop */}
      <div className="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-5 lg:space-y-0">
        {/* 4. Daily Exercise Summary */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-zinc-100">
            <Dumbbell className="h-4 w-4 text-sky-400" />
            Resumen diario de entrenamiento ({range.label})
          </h2>
          {dailyWorkoutSummary.length === 0 ? (
            <p className="mt-2.5 text-xs text-zinc-400">
              Sin series completadas en este período.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {dailyWorkoutSummary.map((day) => (
                <div
                  key={day.date}
                  className="rounded-xl border border-zinc-800/80 bg-zinc-950 p-3"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold capitalize text-zinc-100">
                      {formatSpanishDateLabel(day.date)}
                    </span>
                    <span className="font-bold tabular-nums text-emerald-400">
                      {day.sets} series · {day.volumeKg.toLocaleString('es-CL')} kg
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                    {day.exercises.join(' · ')}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 5. Monthly Exercise Summary */}
        {monthlySummary && (
          <section className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-zinc-100">
                <Calendar className="h-4 w-4 text-amber-400" />
                Resumen mensual ({logicalToday.slice(0, 7)})
              </h2>
              <BarChart3 className="h-4 w-4 text-zinc-500" />
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-zinc-950 p-2.5">
                <span className="text-[10px] text-zinc-400">Sesiones</span>
                <p className="text-lg font-black tabular-nums text-zinc-50">
                  {monthlySummary.sessionsCount}
                </p>
              </div>
              <div className="rounded-xl bg-zinc-950 p-2.5">
                <span className="text-[10px] text-zinc-400">Series</span>
                <p className="text-lg font-black tabular-nums text-emerald-400">
                  {monthlySummary.totalSets}
                </p>
              </div>
              <div className="rounded-xl bg-zinc-950 p-2.5">
                <span className="text-[10px] text-zinc-400">Volumen</span>
                <p className="text-sm font-black tabular-nums text-sky-400">
                  {monthlySummary.totalVolumeKg.toLocaleString('es-CL')} kg
                </p>
              </div>
            </div>

            {monthlySummary.muscles.length > 0 && (
              <div>
                <p className="mb-1.5 text-[11px] font-semibold text-zinc-300">
                  Volumen por grupo muscular
                </p>
                <div className="space-y-1.5">
                  {monthlySummary.muscles.map((m) => {
                    const maxVol = monthlySummary.muscles[0].volume || 1;
                    const pct = Math.max(8, Math.round((m.volume / maxVol) * 100));
                    return (
                      <div key={m.group} className="space-y-0.5 text-[11px]">
                        <div className="flex justify-between">
                          <span className="text-zinc-300">{m.label}</span>
                          <span className="font-semibold tabular-nums text-zinc-400">
                            {m.volume.toLocaleString('es-CL')} kg
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                          <div
                            className="h-full rounded-full bg-emerald-400"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {monthlySummary.topExercises.length > 0 && (
              <div className="border-t border-zinc-800 pt-2.5">
                <p className="mb-1.5 text-[11px] font-semibold text-zinc-300">
                  Top ejercicios más frecuentes del mes
                </p>
                <div className="space-y-1">
                  {monthlySummary.topExercises.map((ex, i) => (
                    <div
                      key={ex.name}
                      className="flex items-center justify-between rounded-lg bg-zinc-950 px-2.5 py-1.5 text-xs"
                    >
                      <span className="truncate text-zinc-200">
                        <span className="mr-1.5 font-bold text-emerald-400">
                          #{i + 1}
                        </span>
                        {ex.name}
                      </span>
                      <span className="shrink-0 tabular-nums text-zinc-400">
                        {ex.sets} series
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
