import { useLiveQuery } from 'dexie-react-hooks';
import { Calculator, Plus, Scale, Trash2, TrendingDown, TrendingUp } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { db } from '../../db/dexie';
import {
  calculateDailyEnergySummary,
  calculateNavyBodyFatPct,
  calculateWeightMovingAverage7d,
} from '../../domain/calculations';
import { formatSpanishDateLabel, getDateKeyRange, shiftDateKey } from '../../domain/logicalDate';
import type { UserProfile } from '../../domain/types';
import { repositories } from '../../repositories';

interface MeasurementsPageProps {
  logicalToday: string;
  profile: UserProfile;
}

export function MeasurementsPage({
  logicalToday,
  profile,
}: MeasurementsPageProps) {
  const measurements = useLiveQuery(() => repositories.measurements.getAll(), []);
  const weekRange = useMemo(
    () => ({
      start: shiftDateKey(logicalToday, -6),
      end: logicalToday,
    }),
    [logicalToday],
  );

  const weeklyDeficitStats = useLiveQuery(async () => {
    const dates = getDateKeyRange(weekRange.start, weekRange.end);
    const [logs, meals, workouts, cardio, allMeas] = await Promise.all([
      db.dailyLogs.where('date').between(weekRange.start, weekRange.end, true, true).toArray(),
      db.mealEntries.where('date').between(weekRange.start, weekRange.end, true, true).toArray(),
      db.workoutSessions.where('date').between(weekRange.start, weekRange.end, true, true).toArray(),
      db.cardioSessions.where('date').between(weekRange.start, weekRange.end, true, true).toArray(),
      repositories.measurements.getAll(),
    ]);

    const logMap = new Map(logs.map((l) => [l.date, l]));
    let daysWithMeals = 0;
    let totalBalance = 0;

    for (const d of dates) {
      const dayMeals = meals.filter((m) => m.date === d);
      if (dayMeals.length === 0) continue;
      daysWithMeals += 1;
      const consumedKcal = dayMeals.reduce((s, m) => s + m.kcal, 0);
      const daySteps = logMap.get(d)?.steps ?? 0;
      const trainingKcal =
        workouts
          .filter((w) => w.date === d)
          .reduce((s, w) => s + (w.kcalOverride ?? w.estimatedKcal), 0) +
        cardio
          .filter((c) => c.date === d)
          .reduce((s, c) => s + (c.kcalOverride ?? c.estimatedKcal), 0);

      let weightForDay = profile.initialWeightKg;
      let bfForDay: number | undefined = profile.initialBodyFatPct;
      for (let i = allMeas.length - 1; i >= 0; i -= 1) {
        if (allMeas[i].date <= d) {
          weightForDay = allMeas[i].weightKg;
          bfForDay = allMeas[i].bodyFatPct ?? allMeas[i].navyBodyFatPct ?? bfForDay;
          break;
        }
      }

      const summary = calculateDailyEnergySummary({
        bmrInput: {
          weightKg: weightForDay,
          heightCm: profile.heightCm,
          age: profile.age,
          sex: profile.sex,
          bodyFatPct: bfForDay,
        },
        steps: daySteps,
        stepKcalFactor: profile.stepKcalFactor,
        trainingKcal,
        consumedKcal,
      });
      totalBalance += summary.netBalanceKcal;
    }

    const avgDailyBalance = daysWithMeals > 0 ? totalBalance / daysWithMeals : null;
    const projectedWeeklyKg =
      avgDailyBalance !== null ? (avgDailyBalance * 7) / 7700 : null;
    return { daysWithMeals, avgDailyBalance, projectedWeeklyKg };
  }, [weekRange.start, weekRange.end, profile]);

  const [date, setDate] = useState(logicalToday);
  const [weightKg, setWeightKg] = useState('');
  const [bodyFatPct, setBodyFatPct] = useState('');
  const [waistCm, setWaistCm] = useState('');
  const [neckCm, setNeckCm] = useState('');
  const [heightCm, setHeightCm] = useState(String(profile.heightCm));
  const [notes, setNotes] = useState('');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const navyPreview = useMemo(() => {
    const h = Number(heightCm);
    const w = Number(waistCm);
    const n = Number(neckCm);
    if (!h || !w || !n) return null;
    return calculateNavyBodyFatPct({
      sex: profile.sex,
      heightCm: h,
      waistCm: w,
      neckCm: n,
    });
  }, [heightCm, waistCm, neckCm, profile.sex]);

  const ma7Series = useMemo(
    () =>
      calculateWeightMovingAverage7d(
        (measurements ?? []).map((m) => ({ date: m.date, weightKg: m.weightKg })),
      ),
    [measurements],
  );

  const latest =
    measurements && measurements.length > 0
      ? measurements[measurements.length - 1]
      : undefined;
  const previous =
    measurements && measurements.length > 1
      ? measurements[measurements.length - 2]
      : undefined;
  const latestMa7 =
    ma7Series.length > 0 ? ma7Series[ma7Series.length - 1].movingAvg7d : null;

  const weightDelta =
    latest && previous ? Number((latest.weightKg - previous.weightKg).toFixed(2)) : null;

  // Actual 7-day weight delta
  const sevenDayMeas = (measurements ?? []).filter((m) => m.date >= weekRange.start);
  const actualWeekDelta =
    sevenDayMeas.length >= 2
      ? Number(
          (
            sevenDayMeas[sevenDayMeas.length - 1].weightKg -
            sevenDayMeas[0].weightKg
          ).toFixed(2),
        )
      : null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const w = Number(weightKg);
    if (!Number.isFinite(w) || w <= 0) return;

    const bf = bodyFatPct.trim() ? Number(bodyFatPct) : undefined;
    const waist = waistCm.trim() ? Number(waistCm) : undefined;
    const neck = neckCm.trim() ? Number(neckCm) : undefined;
    const height = heightCm.trim() ? Number(heightCm) : profile.heightCm;

    await repositories.measurements.save({
      id: crypto.randomUUID(),
      date,
      weightKg: Number(w.toFixed(2)),
      bodyFatPct: bf && Number.isFinite(bf) ? Number(bf.toFixed(1)) : undefined,
      navyBodyFatPct: navyPreview ?? undefined,
      waistCm: waist && Number.isFinite(waist) ? Number(waist.toFixed(1)) : undefined,
      neckCm: neck && Number.isFinite(neck) ? Number(neck.toFixed(1)) : undefined,
      heightCm: height && Number.isFinite(height) ? height : profile.heightCm,
      notes: notes.trim() || undefined,
      createdAt: new Date().toISOString(),
    });

    setWeightKg('');
    setBodyFatPct('');
    setWaistCm('');
    setNeckCm('');
    setNotes('');
    setSavedMsg('Medición guardada en IndexedDB');
    setTimeout(() => setSavedMsg(null), 2500);
  }

  return (
    <div className="space-y-4">
      {/* Top KPI Cards */}
      <section className="grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-3.5">
          <p className="text-[11px] font-medium text-zinc-400">Peso actual</p>
          <p className="mt-1 text-2xl font-black tabular-nums text-zinc-50">
            {latest ? `${latest.weightKg.toFixed(1)} kg` : `${profile.initialWeightKg} kg`}
          </p>
          {weightDelta !== null ? (
            <p
              className={`mt-1 inline-flex items-center gap-1 text-[11px] font-semibold tabular-nums ${
                weightDelta <= 0 ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {weightDelta <= 0 ? (
                <TrendingDown className="h-3.5 w-3.5" />
              ) : (
                <TrendingUp className="h-3.5 w-3.5" />
              )}
              {weightDelta > 0 ? '+' : ''}
              {weightDelta} kg vs anterior
            </p>
          ) : (
            <p className="mt-1 text-[11px] text-zinc-500">Sin registro previo</p>
          )}
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-3.5">
          <p className="text-[11px] font-medium text-zinc-400">Media móvil 7d</p>
          <p className="mt-1 text-2xl font-black tabular-nums text-emerald-400">
            {latestMa7 !== null ? `${latestMa7.toFixed(2)} kg` : '—'}
          </p>
          <p className="mt-1 text-[11px] text-zinc-400">
            % Grasa:{' '}
            <span className="font-semibold text-zinc-200">
              {latest?.bodyFatPct ?? latest?.navyBodyFatPct ?? profile.initialBodyFatPct}%
            </span>
            {latest?.waistCm ? ` · ${latest.waistCm} cm` : ''}
          </p>
        </div>
      </section>

      {/* Weekly Deficit vs Real Weight Change */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
        <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
          Déficit promedio 7 días vs. cambio real
        </h2>
        <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-xl bg-zinc-950 p-3">
            <span className="text-zinc-400">Balance medio / día</span>
            <p className="mt-0.5 text-lg font-bold tabular-nums text-zinc-100">
              {weeklyDeficitStats?.avgDailyBalance != null
                ? `${Math.round(weeklyDeficitStats.avgDailyBalance)} kcal`
                : 'Sin datos'}
            </p>
            <p className="text-[11px] text-zinc-500">
              {weeklyDeficitStats?.projectedWeeklyKg != null
                ? `Teórico: ${weeklyDeficitStats.projectedWeeklyKg > 0 ? '+' : ''}${weeklyDeficitStats.projectedWeeklyKg.toFixed(2)} kg/sem`
                : 'Registra comidas para calcular'}
            </p>
          </div>
          <div className="rounded-xl bg-zinc-950 p-3">
            <span className="text-zinc-400">Cambio real (7d)</span>
            <p
              className={`mt-0.5 text-lg font-bold tabular-nums ${
                actualWeekDelta !== null && actualWeekDelta <= 0
                  ? 'text-emerald-400'
                  : 'text-zinc-100'
              }`}
            >
              {actualWeekDelta !== null
                ? `${actualWeekDelta > 0 ? '+' : ''}${actualWeekDelta.toFixed(2)} kg`
                : '—'}
            </p>
            <p className="text-[11px] text-zinc-500">
              Meta: -{profile.weeklyFatLossMinKg} a -{profile.weeklyFatLossMaxKg} kg/sem
            </p>
          </div>
        </div>
      </section>

      {/* Add Measurement Form */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-100">
            <Scale className="h-4 w-4 text-emerald-400" />
            Nueva medición
          </h2>
          {savedMsg && (
            <span className="text-xs font-semibold text-emerald-400">
              {savedMsg}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <label className="block">
            <span className="text-[11px] font-medium text-zinc-400">Fecha</span>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
              className="mt-1 h-11 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-zinc-100 outline-none focus:border-emerald-500"
            />
          </label>
          <label className="block">
            <span className="text-[11px] font-medium text-zinc-400">
              Peso (kg) *
            </span>
            <input
              type="number"
              step="0.1"
              min="20"
              max="300"
              value={weightKg}
              onChange={(e) => setWeightKg(e.target.value)}
              placeholder="Ej. 77.4"
              required
              className="mt-1 h-11 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm font-semibold tabular-nums text-zinc-100 outline-none focus:border-emerald-500"
            />
          </label>
          <label className="block">
            <span className="text-[11px] font-medium text-zinc-400">
              % Grasa corporal
            </span>
            <input
              type="number"
              step="0.1"
              min="3"
              max="65"
              value={bodyFatPct}
              onChange={(e) => setBodyFatPct(e.target.value)}
              placeholder="Ej. 22.5"
              className="mt-1 h-11 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm tabular-nums text-zinc-100 outline-none focus:border-emerald-500"
            />
          </label>
          <label className="block">
            <span className="text-[11px] font-medium text-zinc-400">
              Cintura (cm)
            </span>
            <input
              type="number"
              step="0.1"
              value={waistCm}
              onChange={(e) => setWaistCm(e.target.value)}
              placeholder="Ej. 91.0"
              className="mt-1 h-11 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm tabular-nums text-zinc-100 outline-none focus:border-emerald-500"
            />
          </label>
          <label className="block">
            <span className="text-[11px] font-medium text-zinc-400">
              Cuello (cm, para Navy)
            </span>
            <input
              type="number"
              step="0.1"
              value={neckCm}
              onChange={(e) => setNeckCm(e.target.value)}
              placeholder="Ej. 38.5"
              className="mt-1 h-11 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm tabular-nums text-zinc-100 outline-none focus:border-emerald-500"
            />
          </label>
          <label className="block">
            <span className="text-[11px] font-medium text-zinc-400">
              Altura (cm)
            </span>
            <input
              type="number"
              step="0.5"
              value={heightCm}
              onChange={(e) => setHeightCm(e.target.value)}
              className="mt-1 h-11 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm tabular-nums text-zinc-100 outline-none focus:border-emerald-500"
            />
          </label>
        </div>

        {navyPreview !== null && (
          <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs">
            <span className="flex items-center gap-1.5 text-emerald-200">
              <Calculator className="h-4 w-4 text-emerald-400" />
              Estimación método Navy: <strong>{navyPreview}%</strong>
            </span>
            <button
              type="button"
              onClick={() => setBodyFatPct(String(navyPreview))}
              className="font-bold text-emerald-300 underline"
            >
              Usar este %
            </button>
          </div>
        )}

        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Notas opcionales (ej. en ayunas)"
          className="h-11 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-zinc-100 outline-none focus:border-emerald-500"
        />

        <button
          type="submit"
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 text-sm font-bold text-zinc-950 transition-colors hover:bg-emerald-400 active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" />
          Guardar medición
        </button>
      </form>

      {/* Historical List */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
        <h2 className="text-sm font-bold text-zinc-100">Historial corporal</h2>
        <div className="mt-3 space-y-2">
          {[...(measurements ?? [])].reverse().map((m, idx, arr) => {
            const prev = arr[idx + 1];
            const delta = prev
              ? Number((m.weightKg - prev.weightKg).toFixed(2))
              : null;
            return (
              <div
                key={m.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800/80 bg-zinc-950 px-3 py-2.5"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold tabular-nums text-zinc-100">
                      {m.weightKg.toFixed(1)} kg
                    </span>
                    {delta !== null && (
                      <span
                        className={`text-[11px] font-semibold tabular-nums ${
                          delta <= 0 ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        ({delta > 0 ? '+' : ''}
                        {delta})
                      </span>
                    )}
                    {m.isDemo && (
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">
                        demo
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-zinc-400">
                    {formatSpanishDateLabel(m.date)}
                    {m.bodyFatPct != null ? ` · ${m.bodyFatPct}% grasa` : ''}
                    {m.navyBodyFatPct != null ? ` (Navy ${m.navyBodyFatPct}%)` : ''}
                    {m.waistCm != null ? ` · Cint. ${m.waistCm} cm` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void repositories.measurements.delete(m.id)}
                  aria-label="Eliminar medición"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-900 hover:text-rose-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
