import {
  Activity,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Flame,
  Scale,
  Timer,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  formatLocalDateKey,
  formatSpanishDateLabel,
  getLogicalDateKey,
  parseDateKey,
} from '../../domain/logicalDate';
import type {
  BodyMeasurement,
  CardioSession,
  DailyLog,
  FastingSession,
  MealEntry,
  WorkoutSession,
  WorkoutSet,
} from '../../domain/types';

interface DashboardCalendarCardProps {
  logicalToday: string;
  initialDate: string;
  dayCutoffHour: number;
  measurements: BodyMeasurement[];
  fastingSessions: FastingSession[];
  workoutSessions: WorkoutSession[];
  workoutSets: WorkoutSet[];
  cardioSessions: CardioSession[];
  dailyLogs: DailyLog[];
  mealEntries: MealEntry[];
}

interface DaySummary {
  date: string;
  measurement?: BodyMeasurement;
  fasting: Array<{
    id: string;
    hours: number;
    targetHours: number;
    completed: boolean;
    inProgress: boolean;
  }>;
  workouts: Array<{
    id: string;
    name: string;
    durationMin: number;
    totalSets: number;
    totalVolumeKg: number;
    exercises: string[];
  }>;
  cardio: CardioSession[];
  steps: number;
  consumedKcal: number;
}

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export function DashboardCalendarCard({
  logicalToday,
  initialDate,
  dayCutoffHour,
  measurements,
  fastingSessions,
  workoutSessions,
  workoutSets,
  cardioSessions,
  dailyLogs,
  mealEntries,
}: DashboardCalendarCardProps) {
  const [monthKey, setMonthKey] = useState(() => initialDate.slice(0, 7));
  const [activeDate, setActiveDate] = useState(() => initialDate);

  const monthData = useMemo(() => {
    const [yearStr, monthStr] = monthKey.split('-');
    const year = Number(yearStr);
    const monthIndex = Number(monthStr) - 1; // 0-indexed
    const firstDay = new Date(year, monthIndex, 1, 12, 0, 0, 0);
    const daysInMonth = new Date(year, monthIndex + 1, 0, 12, 0, 0, 0).getDate();
    // Monday = 0 .. Sunday = 6
    const leadingEmpty = (firstDay.getDay() + 6) % 7;

    const monthTitle = new Intl.DateTimeFormat('es-CL', {
      month: 'long',
      year: 'numeric',
    }).format(firstDay);

    const days: string[] = [];
    for (let d = 1; d <= daysInMonth; d += 1) {
      days.push(formatLocalDateKey(new Date(year, monthIndex, d, 12, 0, 0, 0)));
    }

    return { year, monthIndex, leadingEmpty, days, monthTitle };
  }, [monthKey]);

  const dayMap = useMemo(() => {
    const map = new Map<string, DaySummary>();
    const ensure = (date: string): DaySummary => {
      let existing = map.get(date);
      if (!existing) {
        existing = {
          date,
          fasting: [],
          workouts: [],
          cardio: [],
          steps: 0,
          consumedKcal: 0,
        };
        map.set(date, existing);
      }
      return existing;
    };

    for (const m of measurements) {
      ensure(m.date).measurement = m;
    }

    for (const f of fastingSessions) {
      const startMs = new Date(f.startedAt).getTime();
      const endMs = f.endedAt ? new Date(f.endedAt).getTime() : Date.now();
      const hours = Math.max(0, (endMs - startMs) / 3_600_000);
      const startKey = getLogicalDateKey(new Date(f.startedAt), dayCutoffHour);
      const endKey = f.endedAt
        ? getLogicalDateKey(new Date(f.endedAt), dayCutoffHour)
        : logicalToday;

      const entry = {
        id: f.id,
        hours,
        targetHours: f.targetHours,
        completed: hours >= f.targetHours || Boolean(f.endedAt),
        inProgress: !f.endedAt,
      };

      ensure(endKey).fasting.push(entry);
      if (startKey !== endKey) {
        ensure(startKey).fasting.push(entry);
      }
    }

    const setsBySession = new Map<string, WorkoutSet[]>();
    for (const s of workoutSets) {
      if (!setsBySession.has(s.sessionId)) {
        setsBySession.set(s.sessionId, []);
      }
      setsBySession.get(s.sessionId)!.push(s);
    }

    for (const w of workoutSessions) {
      if (w.status !== 'completed') continue;
      const sessionSets = (setsBySession.get(w.id) ?? []).filter((s) => s.completed);
      const exercises = Array.from(new Set(sessionSets.map((s) => s.exerciseName)));
      ensure(w.date).workouts.push({
        id: w.id,
        name: w.name,
        durationMin: w.durationMin,
        totalSets: w.totalSets || sessionSets.length,
        totalVolumeKg: w.totalVolumeKg,
        exercises,
      });
    }

    for (const c of cardioSessions) {
      ensure(c.date).cardio.push(c);
    }

    for (const l of dailyLogs) {
      ensure(l.date).steps = l.steps;
    }

    for (const meal of mealEntries) {
      ensure(meal.date).consumedKcal += meal.kcal;
    }

    return map;
  }, [
    measurements,
    fastingSessions,
    workoutSessions,
    workoutSets,
    cardioSessions,
    dailyLogs,
    mealEntries,
    dayCutoffHour,
    logicalToday,
  ]);

  const monthStats = useMemo(() => {
    let measuredDays = 0;
    let fastingDays = 0;
    let workoutDays = 0;
    for (const d of monthData.days) {
      const s = dayMap.get(d);
      if (!s) continue;
      if (s.measurement) measuredDays += 1;
      if (s.fasting.length > 0) fastingDays += 1;
      if (s.workouts.length > 0 || s.cardio.length > 0) workoutDays += 1;
    }
    return { measuredDays, fastingDays, workoutDays };
  }, [monthData.days, dayMap]);

  function shiftMonth(delta: number) {
    const d = parseDateKey(`${monthKey}-01`);
    d.setMonth(d.getMonth() + delta);
    setMonthKey(formatLocalDateKey(d).slice(0, 7));
  }

  const activeSummary: DaySummary = dayMap.get(activeDate) ?? {
    date: activeDate,
    fasting: [],
    workouts: [],
    cardio: [],
    steps: 0,
    consumedKcal: 0,
  };

  return (
    <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-zinc-100">
            <CalendarIcon className="h-4 w-4 text-emerald-400" />
            Calendario de control diario
          </h2>
          <p className="text-[11px] text-zinc-400">
            Toca un día para ver medidas, ayuno y qué hiciste de rutina
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950 p-1">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            aria-label="Mes anterior"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[116px] text-center text-xs font-bold capitalize text-zinc-100">
            {monthData.monthTitle}
          </span>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label="Mes siguiente"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Month summary pills */}
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl border border-zinc-800/80 bg-zinc-950 p-2">
          <span className="flex items-center justify-center gap-1 text-[10px] text-zinc-400">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            Medición
          </span>
          <p className="mt-0.5 text-sm font-black tabular-nums text-emerald-400">
            {monthStats.measuredDays} d
          </p>
        </div>
        <div className="rounded-xl border border-zinc-800/80 bg-zinc-950 p-2">
          <span className="flex items-center justify-center gap-1 text-[10px] text-zinc-400">
            <span className="h-2 w-2 rounded-full bg-amber-400" />
            Ayuno
          </span>
          <p className="mt-0.5 text-sm font-black tabular-nums text-amber-400">
            {monthStats.fastingDays} d
          </p>
        </div>
        <div className="rounded-xl border border-zinc-800/80 bg-zinc-950 p-2">
          <span className="flex items-center justify-center gap-1 text-[10px] text-zinc-400">
            <span className="h-2 w-2 rounded-full bg-sky-400" />
            Rutina
          </span>
          <p className="mt-0.5 text-sm font-black tabular-nums text-sky-400">
            {monthStats.workoutDays} d
          </p>
        </div>
      </div>

      {/* Calendar + Selected Day Detail */}
      <div className="space-y-4 lg:grid lg:grid-cols-[1.2fr_1fr] lg:items-start lg:gap-4 lg:space-y-0">
        <div>
          <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold uppercase text-zinc-500">
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: monthData.leadingEmpty }).map((_, idx) => (
              <div key={`empty-${idx}`} className="h-11 rounded-xl" />
            ))}
            {monthData.days.map((dateKey) => {
              const s = dayMap.get(dateKey);
              const hasMeas = Boolean(s?.measurement);
              const hasFast = (s?.fasting.length ?? 0) > 0;
              const hasWorkout =
                (s?.workouts.length ?? 0) > 0 || (s?.cardio.length ?? 0) > 0;
              const isSelected = activeDate === dateKey;
              const isToday = logicalToday === dateKey;
              const dayNum = Number(dateKey.slice(8, 10));

              return (
                <button
                  key={dateKey}
                  type="button"
                  onClick={() => setActiveDate(dateKey)}
                  className={`flex h-11 flex-col items-center justify-center gap-1 rounded-xl border text-xs transition-colors ${
                    isSelected
                      ? 'border-emerald-400 bg-emerald-500/15 font-black text-zinc-50'
                      : isToday
                        ? 'border-zinc-600 bg-zinc-900 font-bold text-emerald-300'
                        : 'border-zinc-800/70 bg-zinc-950/80 font-medium text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  <span className="leading-none tabular-nums">{dayNum}</span>
                  <div className="flex h-1.5 items-center gap-0.5">
                    {hasMeas && (
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-emerald-400"
                        title="Medido"
                      />
                    )}
                    {hasFast && (
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-amber-400"
                        title="Ayuno"
                      />
                    )}
                    {hasWorkout && (
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-sky-400"
                        title="Rutina"
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Day Breakdown */}
        <div className="space-y-2.5 rounded-2xl border border-zinc-800 bg-zinc-950 p-3.5">
          <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
            <h3 className="text-xs font-bold capitalize text-zinc-100">
              {formatSpanishDateLabel(activeSummary.date)}
            </h3>
            <div className="flex items-center gap-2 text-[10px] tabular-nums text-zinc-400">
              {activeSummary.consumedKcal > 0 && (
                <span className="inline-flex items-center gap-0.5 text-amber-300">
                  <Flame className="h-3 w-3" />
                  {Math.round(activeSummary.consumedKcal)} kcal
                </span>
              )}
              {activeSummary.steps > 0 && (
                <span>{activeSummary.steps.toLocaleString('es-CL')} pasos</span>
              )}
            </div>
          </div>

          {/* 1. Measurements */}
          <div className="flex items-start gap-2.5 rounded-xl border border-zinc-800/80 bg-zinc-900/60 p-2.5">
            <Scale
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                activeSummary.measurement ? 'text-emerald-400' : 'text-zinc-600'
              }`}
            />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold text-zinc-200">
                {activeSummary.measurement ? 'Sí te mediste' : 'Sin medición'}
              </p>
              {activeSummary.measurement ? (
                <p className="mt-0.5 text-[11px] tabular-nums text-zinc-400">
                  {activeSummary.measurement.weightKg} kg
                  {(activeSummary.measurement.bodyFatPct ??
                    activeSummary.measurement.navyBodyFatPct) !== undefined
                    ? ` · ${(
                        activeSummary.measurement.bodyFatPct ??
                        activeSummary.measurement.navyBodyFatPct
                      )?.toFixed(1)}% grasa`
                    : ''}
                  {activeSummary.measurement.waistCm !== undefined
                    ? ` · ${activeSummary.measurement.waistCm} cm cintura`
                    : ''}
                </p>
              ) : (
                <p className="text-[11px] text-zinc-500">
                  No registraste peso ni medidas este día.
                </p>
              )}
            </div>
          </div>

          {/* 2. Fasting */}
          <div className="flex items-start gap-2.5 rounded-xl border border-zinc-800/80 bg-zinc-900/60 p-2.5">
            <Timer
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                activeSummary.fasting.length > 0
                  ? 'text-amber-400'
                  : 'text-zinc-600'
              }`}
            />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold text-zinc-200">
                {activeSummary.fasting.length > 0
                  ? 'Ayuno registrado'
                  : 'Sin ayuno'}
              </p>
              {activeSummary.fasting.length > 0 ? (
                <div className="mt-0.5 space-y-0.5 text-[11px] tabular-nums text-zinc-400">
                  {activeSummary.fasting.map((f) => (
                    <p key={f.id}>
                      {f.hours.toFixed(1)} h (meta {f.targetHours} h)
                      {f.inProgress ? ' · En curso' : ''}
                    </p>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-zinc-500">
                  No hubo sesión de ayuno este día.
                </p>
              )}
            </div>
          </div>

          {/* 3. Routine / Cardio */}
          <div className="flex items-start gap-2.5 rounded-xl border border-zinc-800/80 bg-zinc-900/60 p-2.5">
            <Dumbbell
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                activeSummary.workouts.length > 0 ||
                activeSummary.cardio.length > 0
                  ? 'text-sky-400'
                  : 'text-zinc-600'
              }`}
            />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold text-zinc-200">
                {activeSummary.workouts.length > 0 ||
                activeSummary.cardio.length > 0
                  ? 'Rutina realizada'
                  : 'Día sin rutina'}
              </p>
              {activeSummary.workouts.length === 0 &&
              activeSummary.cardio.length === 0 ? (
                <p className="text-[11px] text-zinc-500">
                  Sin entrenamientos ni cardio registrados.
                </p>
              ) : (
                <div className="mt-1 space-y-1.5">
                  {activeSummary.workouts.map((w) => (
                    <div key={w.id} className="text-[11px]">
                      <p className="font-semibold text-sky-300">
                        {w.name}{' '}
                        <span className="font-normal tabular-nums text-zinc-400">
                          · {w.durationMin} min · {w.totalSets} series ·{' '}
                          {w.totalVolumeKg.toLocaleString('es-CL')} kg
                        </span>
                      </p>
                      {w.exercises.length > 0 && (
                        <p className="mt-0.5 text-[10px] leading-relaxed text-zinc-400">
                          {w.exercises.join(' · ')}
                        </p>
                      )}
                    </div>
                  ))}
                  {activeSummary.cardio.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center gap-1 text-[11px] text-amber-300"
                    >
                      <Activity className="h-3 w-3 shrink-0" />
                      <span className="truncate">
                        {c.title} · {c.durationMin} min ·{' '}
                        {Math.round(c.kcalOverride ?? c.estimatedKcal)} kcal
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
