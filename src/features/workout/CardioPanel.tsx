import { useLiveQuery } from 'dexie-react-hooks';
import { Activity, Flame, Footprints, Mountain, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { db } from '../../db/dexie';
import { calculateActivityKcal } from '../../domain/calculations';
import { CARDIO_TYPE_LABELS } from '../../domain/defaults';
import type {
  CardioMetrics,
  CardioType,
  ExerciseIntensity,
  UserProfile,
} from '../../domain/types';
import { repositories } from '../../repositories';
import { DarkSelect } from '../../components/ui/DarkSelect';

interface CardioPanelProps {
  date: string;
  profile: UserProfile;
  currentWeightKg: number;
}

const CARDIO_TYPES: Array<{ id: CardioType; label: string; short: string }> = [
  { id: 'stairs', label: 'Vueltas de escaleras', short: 'Escaleras' },
  { id: 'running', label: 'Trote / Running', short: 'Trote' },
  { id: 'hiking', label: 'Caminata en cerro', short: 'Cerro' },
  { id: 'kettlebell', label: 'Kettlebell Halos', short: 'Kettlebell' },
];

export function CardioPanel({
  date,
  profile,
  currentWeightKg,
}: CardioPanelProps) {
  const sessions = useLiveQuery(
    () => db.cardioSessions.where('date').equals(date).toArray(),
    [date],
  );

  const [type, setType] = useState<CardioType>('stairs');
  const [title, setTitle] = useState<string>(CARDIO_TYPE_LABELS.stairs);
  const [durationMin, setDurationMin] = useState(20);
  const [intensity, setIntensity] = useState<ExerciseIntensity>('moderate');
  const [kcalOverride, setKcalOverride] = useState('');

  // Type-specific fields
  const [floors, setFloors] = useState('40');
  const [laps, setLaps] = useState('10');
  const [distanceKm, setDistanceKm] = useState('5');
  const [elevationGainM, setElevationGainM] = useState('350');
  const [sets, setSets] = useState('5');
  const [reps, setReps] = useState('20');
  const [weightKg, setWeightKg] = useState('16');

  const baseMet = profile.metValues[type] ?? 6.0;
  const estimatedKcal = calculateActivityKcal({
    durationMin,
    weightKg: currentWeightKg,
    met: baseMet,
    intensity,
    kcalOverride: kcalOverride.trim() ? Number(kcalOverride) : null,
  });

  function selectType(next: CardioType) {
    setType(next);
    setTitle(CARDIO_TYPE_LABELS[next]);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const metrics: CardioMetrics = {};
    if (type === 'stairs') {
      if (floors) metrics.floors = Number(floors);
      if (laps) metrics.laps = Number(laps);
    } else if (type === 'running') {
      if (distanceKm) metrics.distanceKm = Number(distanceKm);
    } else if (type === 'hiking') {
      if (distanceKm) metrics.distanceKm = Number(distanceKm);
      if (elevationGainM) metrics.elevationGainM = Number(elevationGainM);
    } else if (type === 'kettlebell') {
      if (sets) metrics.sets = Number(sets);
      if (reps) metrics.reps = Number(reps);
      if (weightKg) metrics.weightKg = Number(weightKg);
    }

    const overrideNum = kcalOverride.trim() ? Number(kcalOverride) : undefined;
    await repositories.cardio.save({
      id: crypto.randomUUID(),
      date,
      type,
      title: title.trim() || CARDIO_TYPE_LABELS[type],
      durationMin: Math.max(1, Number(durationMin) || 1),
      intensity,
      metUsed: baseMet,
      estimatedKcal: calculateActivityKcal({
        durationMin,
        weightKg: currentWeightKg,
        met: baseMet,
        intensity,
      }),
      kcalOverride:
        overrideNum !== undefined && Number.isFinite(overrideNum)
          ? Math.max(0, overrideNum)
          : undefined,
      metrics,
      createdAt: new Date().toISOString(),
    });
    setKcalOverride('');
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-100">
            <Activity className="h-4 w-4 text-amber-400" />
            Cardio híbrido / Acondicionamiento
          </h2>
          <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold tabular-nums text-amber-300">
            ~{Math.round(estimatedKcal)} kcal
          </span>
        </div>

        {/* Type Pills */}
        <div className="grid grid-cols-4 gap-1.5">
          {CARDIO_TYPES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => selectType(t.id)}
              className={`h-10 rounded-xl border text-[11px] font-bold transition-colors ${
                type === t.id
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-400'
              }`}
            >
              {t.short}
            </button>
          ))}
        </div>

        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Nombre de la sesión"
          className="h-10 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-zinc-100"
        />

        {/* Conditional Metrics */}
        {type === 'stairs' && (
          <div className="grid grid-cols-2 gap-2">
            <MetricField label="Pisos totales" value={floors} onChange={setFloors} />
            <MetricField label="Vueltas / reps" value={laps} onChange={setLaps} />
          </div>
        )}
        {type === 'running' && (
          <MetricField label="Distancia (km)" value={distanceKm} onChange={setDistanceKm} step="0.1" />
        )}
        {type === 'hiking' && (
          <div className="grid grid-cols-2 gap-2">
            <MetricField label="Distancia (km)" value={distanceKm} onChange={setDistanceKm} step="0.1" />
            <MetricField label="Desnivel + (m)" value={elevationGainM} onChange={setElevationGainM} />
          </div>
        )}
        {type === 'kettlebell' && (
          <div className="grid grid-cols-3 gap-2">
            <MetricField label="Series" value={sets} onChange={setSets} />
            <MetricField label="Reps" value={reps} onChange={setReps} />
            <MetricField label="Peso (kg)" value={weightKg} onChange={setWeightKg} step="0.5" />
          </div>
        )}

        <div className="grid grid-cols-3 gap-2">
          <label className="block">
            <span className="text-[11px] text-zinc-400">Duración (min)</span>
            <input
              type="number"
              min={1}
              value={durationMin}
              onChange={(e) => setDurationMin(Number(e.target.value) || 0)}
              className="mt-1 h-10 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 text-sm font-bold tabular-nums text-zinc-100"
            />
          </label>
          <div className="block">
            <span className="text-[11px] text-zinc-400">Intensidad</span>
            <DarkSelect<ExerciseIntensity>
              title="Intensidad"
              value={intensity}
              onChange={setIntensity}
              options={[
                { value: 'low', label: 'Suave' },
                { value: 'moderate', label: 'Moderada' },
                { value: 'high', label: 'Alta' },
              ]}
              className="mt-1 h-10 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 text-xs text-zinc-100"
            />
          </div>
          <label className="block">
            <span className="text-[11px] text-zinc-400">Kcal manual</span>
            <input
              type="number"
              min={0}
              value={kcalOverride}
              onChange={(e) => setKcalOverride(e.target.value)}
              placeholder={`Auto (${Math.round(estimatedKcal)})`}
              className="mt-1 h-10 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 text-xs tabular-nums text-zinc-100"
            />
          </label>
        </div>

        <button
          type="submit"
          className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-amber-500 text-xs font-bold text-zinc-950 hover:bg-amber-400 active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" />
          Registrar cardio / acondicionamiento
        </button>
      </form>

      {/* Today's Cardio List */}
      {(sessions ?? []).length > 0 && (
        <section className="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
            Cardio registrado en esta jornada
          </h3>
          {(sessions ?? []).map((c) => (
            <div
              key={c.id}
              className="flex items-center justify-between gap-2 rounded-xl bg-zinc-950 px-3 py-2.5"
            >
              <div className="flex items-center gap-2.5">
                {c.type === 'hiking' ? (
                  <Mountain className="h-4 w-4 text-emerald-400" />
                ) : c.type === 'stairs' ? (
                  <Footprints className="h-4 w-4 text-amber-400" />
                ) : (
                  <Flame className="h-4 w-4 text-amber-400" />
                )}
                <div>
                  <p className="text-xs font-bold text-zinc-100">{c.title}</p>
                  <p className="text-[11px] text-zinc-400">
                    {c.durationMin} min
                    {c.metrics.floors ? ` · ${c.metrics.floors} pisos` : ''}
                    {c.metrics.laps ? ` · ${c.metrics.laps} vueltas` : ''}
                    {c.metrics.distanceKm ? ` · ${c.metrics.distanceKm} km` : ''}
                    {c.metrics.elevationGainM ? ` · +${c.metrics.elevationGainM}m` : ''}
                    {c.metrics.sets && c.metrics.reps
                      ? ` · ${c.metrics.sets}×${c.metrics.reps}${c.metrics.weightKg ? ` (${c.metrics.weightKg}kg)` : ''}`
                      : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold tabular-nums text-amber-300">
                  +{Math.round(c.kcalOverride ?? c.estimatedKcal)} kcal
                </span>
                <button
                  type="button"
                  onClick={() => void repositories.cardio.delete(c.id)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

function MetricField({
  label,
  value,
  onChange,
  step = '1',
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  step?: string;
}) {
  return (
    <label className="block">
      <span className="text-[11px] text-zinc-400">{label}</span>
      <input
        type="number"
        step={step}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 h-10 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 text-sm tabular-nums text-zinc-100"
      />
    </label>
  );
}
