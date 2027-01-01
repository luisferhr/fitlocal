import { useLiveQuery } from 'dexie-react-hooks';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  Plus,
  Scale,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { db } from '../../db/dexie';
import {
  calculateDailyEnergySummary,
  calculateWeightMovingAverage7d,
} from '../../domain/calculations';
import {
  formatSpanishDateLabel,
  getDateKeyRange,
  shiftDateKey,
} from '../../domain/logicalDate';
import type { UserProfile } from '../../domain/types';
import { repositories } from '../../repositories';
import { analyzeBodyScanWithGemini } from '../../services/geminiMeasurements';
import { MeasurementsChartCard } from './MeasurementsChartCard';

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
      db.dailyLogs
        .where('date')
        .between(weekRange.start, weekRange.end, true, true)
        .toArray(),
      db.mealEntries
        .where('date')
        .between(weekRange.start, weekRange.end, true, true)
        .toArray(),
      db.workoutSessions
        .where('date')
        .between(weekRange.start, weekRange.end, true, true)
        .toArray(),
      db.cardioSessions
        .where('date')
        .between(weekRange.start, weekRange.end, true, true)
        .toArray(),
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
          bfForDay = allMeas[i].bodyFatPct ?? bfForDay;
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

    const avgDailyBalance =
      daysWithMeals > 0 ? totalBalance / daysWithMeals : null;
    const projectedWeeklyKg =
      avgDailyBalance !== null ? (avgDailyBalance * 7) / 7700 : null;
    return { daysWithMeals, avgDailyBalance, projectedWeeklyKg };
  }, [weekRange.start, weekRange.end, profile]);

  // Core measurement form fields (neck replaced with biceps!)
  const [date, setDate] = useState(logicalToday);
  const [weightKg, setWeightKg] = useState('');
  const [bodyFatPct, setBodyFatPct] = useState('');
  const [waistCm, setWaistCm] = useState('');
  const [bicepsCm, setBicepsCm] = useState('');
  const [heightCm, setHeightCm] = useState(String(profile.heightCm));
  const [notes, setNotes] = useState('');

  // Smart scale composition fields (populated automatically by AI image reader or manually)
  const [showScaleFields, setShowScaleFields] = useState(false);
  const [bmi, setBmi] = useState('');
  const [muscleMassKg, setMuscleMassKg] = useState('');
  const [skeletalMuscleKg, setSkeletalMuscleKg] = useState('');
  const [bodyWaterPct, setBodyWaterPct] = useState('');
  const [visceralFat, setVisceralFat] = useState('');
  const [boneMassKg, setBoneMassKg] = useState('');
  const [scaleBmrKcal, setScaleBmrKcal] = useState('');
  const [fatFreeMassKg, setFatFreeMassKg] = useState('');
  const [bodyScore, setBodyScore] = useState('');

  // AI scan state
  const [scanningImage, setScanningImage] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [awaitingApproval, setAwaitingApproval] = useState(false);
  const [scanPreviewUrl, setScanPreviewUrl] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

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
    latest && previous
      ? Number((latest.weightKg - previous.weightKg).toFixed(2))
      : null;

  const sevenDayMeas = (measurements ?? []).filter(
    (m) => m.date >= weekRange.start,
  );
  const actualWeekDelta =
    sevenDayMeas.length >= 2
      ? Number(
          (
            sevenDayMeas[sevenDayMeas.length - 1].weightKg -
            sevenDayMeas[0].weightKg
          ).toFixed(2),
        )
      : null;

  async function handleScanImage(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setScanError(null);
    setAwaitingApproval(false);
    setScanPreviewUrl(URL.createObjectURL(file));
    setScanningImage(true);
    try {
      const parsed = await analyzeBodyScanWithGemini(file);
      if (parsed.date) setDate(parsed.date);
      if (parsed.weightKg != null) setWeightKg(String(parsed.weightKg));
      if (parsed.bodyFatPct != null) setBodyFatPct(String(parsed.bodyFatPct));
      if (parsed.waistCm != null) setWaistCm(String(parsed.waistCm));
      if (parsed.bicepsCm != null) setBicepsCm(String(parsed.bicepsCm));
      if (parsed.bmi != null) setBmi(String(parsed.bmi));
      if (parsed.muscleMassKg != null)
        setMuscleMassKg(String(parsed.muscleMassKg));
      if (parsed.skeletalMuscleKg != null)
        setSkeletalMuscleKg(String(parsed.skeletalMuscleKg));
      if (parsed.bodyWaterPct != null)
        setBodyWaterPct(String(parsed.bodyWaterPct));
      if (parsed.visceralFat != null)
        setVisceralFat(String(parsed.visceralFat));
      if (parsed.boneMassKg != null) setBoneMassKg(String(parsed.boneMassKg));
      if (parsed.scaleBmrKcal != null)
        setScaleBmrKcal(String(parsed.scaleBmrKcal));
      if (parsed.fatFreeMassKg != null)
        setFatFreeMassKg(String(parsed.fatFreeMassKg));
      if (parsed.bodyScore != null) setBodyScore(String(parsed.bodyScore));
      if (parsed.notes) setNotes(parsed.notes);

      setShowScaleFields(true);
      setAwaitingApproval(true);
    } catch (err) {
      setScanError(
        err instanceof Error
          ? err.message
          : 'No se pudieron leer las medidas de la imagen.',
      );
    } finally {
      setScanningImage(false);
    }
  }

  function parseOpt(val: string): number | undefined {
    const t = val.trim();
    if (!t) return undefined;
    const n = Number(t);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : undefined;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const w = Number(weightKg);
    if (!Number.isFinite(w) || w <= 0) return;

    await repositories.measurements.save({
      id: crypto.randomUUID(),
      date,
      weightKg: Number(w.toFixed(2)),
      bodyFatPct: parseOpt(bodyFatPct),
      waistCm: parseOpt(waistCm),
      bicepsCm: parseOpt(bicepsCm),
      heightCm: parseOpt(heightCm) ?? profile.heightCm,
      bmi: parseOpt(bmi),
      muscleMassKg: parseOpt(muscleMassKg),
      skeletalMuscleKg: parseOpt(skeletalMuscleKg),
      bodyWaterPct: parseOpt(bodyWaterPct),
      visceralFat: parseOpt(visceralFat),
      boneMassKg: parseOpt(boneMassKg),
      scaleBmrKcal: parseOpt(scaleBmrKcal),
      fatFreeMassKg: parseOpt(fatFreeMassKg),
      bodyScore: parseOpt(bodyScore),
      notes: notes.trim() || undefined,
      createdAt: new Date().toISOString(),
    });

    setWeightKg('');
    setBodyFatPct('');
    setWaistCm('');
    setBicepsCm('');
    setBmi('');
    setMuscleMassKg('');
    setSkeletalMuscleKg('');
    setBodyWaterPct('');
    setVisceralFat('');
    setBoneMassKg('');
    setScaleBmrKcal('');
    setFatFreeMassKg('');
    setBodyScore('');
    setNotes('');
    setAwaitingApproval(false);
    setScanPreviewUrl(null);
    setSavedMsg('Medición aprobada y guardada');
    setTimeout(() => setSavedMsg(null), 2600);
  }

  return (
    <div className="space-y-4 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6 lg:space-y-0">
      {/* Left Column on Desktop: KPIs + Evolution Chart + Weekly Deficit */}
      <div className="space-y-4 lg:col-span-7">
        {/* Top KPI Cards */}
        <section className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-3.5">
            <p className="text-[11px] font-medium text-zinc-400">Peso actual</p>
            <p className="mt-1 text-2xl font-black tabular-nums text-zinc-50">
              {latest
                ? `${latest.weightKg.toFixed(1)} kg`
                : `${profile.initialWeightKg} kg`}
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
              Grasa:{' '}
              <span className="font-semibold text-zinc-200">
                {latest?.bodyFatPct ?? profile.initialBodyFatPct}%
              </span>
              {latest?.bicepsCm ? ` · Bíc. ${latest.bicepsCm} cm` : ''}
            </p>
          </div>
        </section>

        {/* Interactive Measurements Evolution Chart */}
        <MeasurementsChartCard
          measurements={measurements ?? []}
          logicalToday={logicalToday}
        />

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
                Meta: -{profile.weeklyFatLossMinKg} a -{profile.weeklyFatLossMaxKg}{' '}
                kg/sem
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Right Column on Desktop: Form + Historical List */}
      <div className="space-y-4 lg:col-span-5">
        {/* Add Measurement Form + AI Body Scan Reader */}
        <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4"
      >
        <div className="flex items-center justify-between gap-2">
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

        {/* AI Smart-Scale Image Uploader */}
        <label className="flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2.5 text-xs font-bold text-emerald-300 transition-colors hover:bg-emerald-500/15">
          {scanningImage ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Leyendo captura de báscula con IA…
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              <Camera className="h-4 w-4" />
              Subir captura de báscula / medidas (IA)
            </>
          )}
          <input
            type="file"
            accept="image/*"
            disabled={scanningImage}
            onChange={(e) => void handleScanImage(e)}
            className="hidden"
          />
        </label>

        {scanError && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {scanError}
          </div>
        )}

        {awaitingApproval && (
          <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
            <p className="font-bold">
              Datos detectados desde tu imagen — revisa los campos abajo y toca
              &ldquo;Aprobar y guardar medición&rdquo;.
            </p>
            {scanPreviewUrl && (
              <img
                src={scanPreviewUrl}
                alt="Captura escaneada"
                className="max-h-36 w-full rounded-lg border border-zinc-800 object-contain"
              />
            )}
          </div>
        )}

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
              placeholder="Ej. 77.8"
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
              placeholder="Ej. 23.1"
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
              placeholder="Ej. 90.5"
              className="mt-1 h-11 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm tabular-nums text-zinc-100 outline-none focus:border-emerald-500"
            />
          </label>
          <label className="block">
            <span className="text-[11px] font-medium text-zinc-400">
              Bíceps (cm)
            </span>
            <input
              type="number"
              step="0.1"
              value={bicepsCm}
              onChange={(e) => setBicepsCm(e.target.value)}
              placeholder="Ej. 36.5"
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

        {/* Collapsible Smart-Scale Body Composition Fields */}
        <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-2.5">
          <button
            type="button"
            onClick={() => setShowScaleFields((v) => !v)}
            className="flex w-full items-center justify-between text-xs font-semibold text-zinc-300"
          >
            <span>Composición de báscula (músculo, agua, visceral, IMC…)</span>
            {showScaleFields ? (
              <ChevronUp className="h-4 w-4 text-zinc-400" />
            ) : (
              <ChevronDown className="h-4 w-4 text-zinc-400" />
            )}
          </button>

          {showScaleFields && (
            <div className="mt-2.5 grid grid-cols-3 gap-2">
              <SmallInput label="IMC" value={bmi} onChange={setBmi} />
              <SmallInput
                label="Masa musc. kg"
                value={muscleMassKg}
                onChange={setMuscleMassKg}
              />
              <SmallInput
                label="Músc. esq. kg"
                value={skeletalMuscleKg}
                onChange={setSkeletalMuscleKg}
              />
              <SmallInput
                label="% Agua"
                value={bodyWaterPct}
                onChange={setBodyWaterPct}
              />
              <SmallInput
                label="Grasa visceral"
                value={visceralFat}
                onChange={setVisceralFat}
              />
              <SmallInput
                label="Masa ósea kg"
                value={boneMassKg}
                onChange={setBoneMassKg}
              />
              <SmallInput
                label="BMR báscula"
                value={scaleBmrKcal}
                onChange={setScaleBmrKcal}
              />
              <SmallInput
                label="Peso magro kg"
                value={fatFreeMassKg}
                onChange={setFatFreeMassKg}
              />
              <SmallInput
                label="Puntuación"
                value={bodyScore}
                onChange={setBodyScore}
              />
            </div>
          )}
        </div>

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
          {awaitingApproval ? (
            <>
              <Check className="h-4 w-4" />
              Aprobar y guardar medición
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" />
              Guardar medición
            </>
          )}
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
                className="flex items-start justify-between gap-2 rounded-xl border border-zinc-800/80 bg-zinc-950 px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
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
                    {m.bodyScore != null && (
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                        {m.bodyScore} pts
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
                    {m.waistCm != null ? ` · Cint. ${m.waistCm} cm` : ''}
                    {m.bicepsCm != null ? ` · Bíc. ${m.bicepsCm} cm` : ''}
                  </p>
                  {(m.muscleMassKg != null ||
                    m.visceralFat != null ||
                    m.bodyWaterPct != null ||
                    m.bmi != null) && (
                    <p className="mt-1 flex flex-wrap gap-1.5 text-[10px] tabular-nums text-zinc-500">
                      {m.bmi != null && <span>IMC {m.bmi}</span>}
                      {m.muscleMassKg != null && (
                        <span>Músc. {m.muscleMassKg} kg</span>
                      )}
                      {m.skeletalMuscleKg != null && (
                        <span>Esq. {m.skeletalMuscleKg} kg</span>
                      )}
                      {m.bodyWaterPct != null && (
                        <span>Agua {m.bodyWaterPct}%</span>
                      )}
                      {m.visceralFat != null && (
                        <span>Visceral {m.visceralFat}</span>
                      )}
                      {m.scaleBmrKcal != null && (
                        <span>BMR {m.scaleBmrKcal}</span>
                      )}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void repositories.measurements.delete(m.id)}
                  aria-label="Eliminar medición"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-900 hover:text-rose-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            );
          })}
        </div>
      </section>
      </div>
    </div>
  );
}

function SmallInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block">
      <span className="text-[10px] text-zinc-400">{label}</span>
      <input
        type="number"
        step="0.1"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-0.5 h-9 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2 text-xs tabular-nums text-zinc-100 outline-none focus:border-emerald-500"
      />
    </label>
  );
}
