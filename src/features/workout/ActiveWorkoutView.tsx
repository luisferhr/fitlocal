import { useLiveQuery } from 'dexie-react-hooks';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Dumbbell,
  Eye,
  Plus,
  Search,
  Trash2,
  Trophy,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { db } from '../../db/dexie';
import { calculateActivityKcal, calculateEpley1RM } from '../../domain/calculations';
import { MUSCLE_GROUP_LABELS } from '../../domain/defaults';
import type {
  ExerciseCatalogItem,
  UserProfile,
  WorkoutSession,
  WorkoutSet,
} from '../../domain/types';
import { useRestTimer } from '../../hooks/useRestTimer';
import { repositories } from '../../repositories';
import {
  findMoveKitForCatalogItem,
  loadMoveKitExercises,
  type MoveKitExercise,
} from '../../services/exerciseLibrary';
import { ExerciseLibraryModal } from './ExerciseLibraryModal';
import {
  ExercisePreviewModal,
  type ExercisePreviewData,
} from './ExercisePreviewModal';
import { RestTimerBanner } from './RestTimerBanner';

function selectInputOnFocus(el: HTMLInputElement) {
  el.select();
  window.setTimeout(() => {
    if (document.activeElement === el) {
      el.select();
    }
  }, 0);
}

function InlineExerciseExample({
  name,
  posterUrl,
  previewUrl,
  onClick,
}: {
  name: string;
  posterUrl?: string;
  previewUrl?: string;
  onClick: () => void;
}) {
  const [videoFailed, setVideoFailed] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);

  const showVideo = Boolean(previewUrl) && !videoFailed;
  const showPoster = !showVideo && Boolean(posterUrl) && !posterFailed;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Ver ejemplo de ${name}`}
      className="relative h-14 w-20 shrink-0 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 transition-colors hover:border-sky-500/50"
    >
      {showVideo ? (
        <video
          src={previewUrl}
          poster={!posterFailed ? posterUrl : undefined}
          autoPlay
          loop
          muted
          playsInline
          onError={() => setVideoFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : showPoster ? (
        <img
          src={posterUrl}
          alt={name}
          loading="lazy"
          onError={() => setPosterFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-zinc-600">
          <Dumbbell className="h-5 w-5" />
        </div>
      )}
    </button>
  );
}

interface ActiveWorkoutViewProps {
  session: WorkoutSession;
  profile: UserProfile;
  currentWeightKg: number;
  exercisesCatalog: ExerciseCatalogItem[];
  onFinished: () => void;
}

export function ActiveWorkoutView({
  session,
  profile,
  currentWeightKg,
  exercisesCatalog,
  onFinished,
}: ActiveWorkoutViewProps) {
  const timer = useRestTimer();
  const sets = useLiveQuery(
    () => repositories.workouts.getSetsBySession(session.id),
    [session.id],
  );

  // Map exerciseId -> previous session's completed sets
  const [previousMap, setPreviousMap] = useState<Record<string, WorkoutSet[]>>({});
  const [movekitCatalog, setMovekitCatalog] = useState<MoveKitExercise[] | null>(
    null,
  );
  const [showAddExercise, setShowAddExercise] = useState(false);
  const [previewExercise, setPreviewExercise] =
    useState<ExercisePreviewData | null>(null);
  const [showFinishModal, setShowFinishModal] = useState(false);
  const [finishDuration, setFinishDuration] = useState(45);
  const [finishKcalOverride, setFinishKcalOverride] = useState('');

  useEffect(() => {
    let active = true;
    loadMoveKitExercises()
      .then((list) => {
        if (active) setMovekitCatalog(list);
      })
      .catch(() => {
        // Offline or unavailable: fall back to locally saved poster/preview or icon
      });
    return () => {
      active = false;
    };
  }, []);

  // Group sets by exercise preserving session.exerciseOrder when available
  const exerciseGroups = useMemo(() => {
    const detectedOrder: string[] = [];
    const grouped = new Map<string, WorkoutSet[]>();
    for (const s of sets ?? []) {
      if (!grouped.has(s.exerciseId)) {
        detectedOrder.push(s.exerciseId);
        grouped.set(s.exerciseId, []);
      }
      grouped.get(s.exerciseId)!.push(s);
    }

    const savedOrder = session.exerciseOrder ?? [];
    const orderedIds: string[] = [];
    for (const id of savedOrder) {
      if (grouped.has(id) && !orderedIds.includes(id)) {
        orderedIds.push(id);
      }
    }
    for (const id of detectedOrder) {
      if (!orderedIds.includes(id)) {
        orderedIds.push(id);
      }
    }

    return orderedIds.map((exId) => ({
      exerciseId: exId,
      sets: (grouped.get(exId) ?? []).sort((a, b) => a.setNumber - b.setNumber),
    }));
  }, [sets, session.exerciseOrder]);

  async function moveExercise(index: number, direction: -1 | 1) {
    const currentOrder = exerciseGroups.map((g) => g.exerciseId);
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= currentOrder.length) return;
    const nextOrder = [...currentOrder];
    const [moved] = nextOrder.splice(index, 1);
    nextOrder.splice(targetIndex, 0, moved);
    await repositories.workouts.saveSession({
      ...session,
      exerciseOrder: nextOrder,
    });
  }

  const exerciseIdsKey = exerciseGroups.map((g) => g.exerciseId).join(',');

  useEffect(() => {
    let active = true;
    async function loadPrev() {
      const entries: Record<string, WorkoutSet[]> = {};
      for (const g of exerciseGroups) {
        entries[g.exerciseId] =
          await repositories.workouts.getLastCompletedSetsForExercise(
            g.exerciseId,
            session.id,
          );
      }
      if (active) setPreviousMap(entries);
    }
    if (exerciseGroups.length > 0) {
      void loadPrev();
    }
    return () => {
      active = false;
    };
  }, [exerciseIdsKey, session.id]);

  async function updateSetField(
    setItem: WorkoutSet,
    patch: Partial<Pick<WorkoutSet, 'weightKg' | 'reps' | 'rir'>>,
  ) {
    const nextWeight = patch.weightKg ?? setItem.weightKg;
    const nextReps = patch.reps ?? setItem.reps;
    await repositories.workouts.saveSet({
      ...setItem,
      ...patch,
      estimated1RM: calculateEpley1RM(nextWeight, nextReps),
    });
  }

  async function toggleSetCompleted(setItem: WorkoutSet) {
    const nextCompleted = !setItem.completed;
    const e1rm = calculateEpley1RM(setItem.weightKg, setItem.reps);
    let isWeightPR = false;
    let is1RMPR = false;

    if (nextCompleted && setItem.weightKg > 0 && setItem.reps > 0) {
      const best = await repositories.workouts.getBestRecordsForExercise(
        setItem.exerciseId,
        setItem.id,
      );
      if (best.maxWeightKg > 0 && setItem.weightKg > best.maxWeightKg) {
        isWeightPR = true;
      }
      if (best.maxEstimated1RM > 0 && e1rm > best.maxEstimated1RM) {
        is1RMPR = true;
      }
      // Also mark first-ever recorded lift only if there is prior history; avoids noisy PRs on day 1
      const catalogEx = exercisesCatalog.find((e) => e.id === setItem.exerciseId);
      const restSec = catalogEx?.defaultRestSec ?? profile.defaultRestTimerSec;
      timer.start(restSec);
    }

    await repositories.workouts.saveSet({
      ...setItem,
      completed: nextCompleted,
      estimated1RM: e1rm,
      isWeightPR,
      is1RMPR,
      completedAt: nextCompleted ? new Date().toISOString() : undefined,
    });
  }

  async function addSetToExercise(groupSets: WorkoutSet[]) {
    const last = groupSets[groupSets.length - 1];
    if (!last) return;
    await repositories.workouts.saveSet({
      id: crypto.randomUUID(),
      sessionId: session.id,
      date: session.date,
      exerciseId: last.exerciseId,
      exerciseName: last.exerciseName,
      muscleGroup: last.muscleGroup,
      setNumber: last.setNumber + 1,
      weightKg: last.weightKg,
      reps: last.reps,
      rir: last.rir,
      completed: false,
      estimated1RM: calculateEpley1RM(last.weightKg, last.reps),
      isWeightPR: false,
      is1RMPR: false,
    });
  }

  async function openPreviewForExercise(exerciseId: string, exerciseName: string, muscleGroup: WorkoutSet['muscleGroup']) {
    const localItem = exercisesCatalog.find((e) => e.id === exerciseId) ?? {
      id: exerciseId,
      name: exerciseName,
      muscleGroup,
      isCustom: false,
    };
    let mk = undefined;
    try {
      const list = await loadMoveKitExercises();
      mk = findMoveKitForCatalogItem(localItem, list);
    } catch {
      // Fallback to stored metadata
    }

    if (mk) {
      setPreviewExercise({
        id: mk.id,
        name: localItem.name,
        nameEn: mk.nameEn,
        muscleGroup: localItem.muscleGroup,
        primaryMuscles: mk.primaryMuscles,
        secondaryMuscles: mk.secondaryMuscles,
        equipment: mk.equipment,
        description: mk.description ?? localItem.description,
        difficulty: mk.difficulty,
        mechanic: mk.mechanic,
        isUnilateral: mk.isUnilateral,
        met: mk.met,
        posterUrl: localItem.posterUrl ?? mk.poster,
        previewUrl: localItem.previewUrl ?? mk.preview,
        source: 'movekit',
      });
      return;
    }

    setPreviewExercise({
      id: localItem.id,
      name: localItem.name,
      muscleGroup: localItem.muscleGroup,
      secondaryMuscles: localItem.secondaryMuscles,
      equipment: localItem.equipment
        ? localItem.equipment.split(',').map((s) => s.trim())
        : undefined,
      description: localItem.description,
      posterUrl: localItem.posterUrl,
      previewUrl: localItem.previewUrl,
      source: localItem.source ?? 'local',
    });
  }

  async function addExerciseToSession(ex: ExerciseCatalogItem) {
    const exists = exercisesCatalog.some((e) => e.id === ex.id);
    if (!exists || ex.source === 'movekit') {
      await repositories.workouts.saveExercise(ex);
    }
    const prev = await repositories.workouts.getLastCompletedSetsForExercise(
      ex.id,
      session.id,
    );
    const defaultW = prev[0]?.weightKg ?? 20;
    const defaultR = prev[0]?.reps ?? 10;

    const initialSets: WorkoutSet[] = [1, 2, 3].map((n) => ({
      id: crypto.randomUUID(),
      sessionId: session.id,
      date: session.date,
      exerciseId: ex.id,
      exerciseName: ex.name,
      muscleGroup: ex.muscleGroup,
      setNumber: n,
      weightKg: prev[n - 1]?.weightKg ?? defaultW,
      reps: prev[n - 1]?.reps ?? defaultR,
      completed: false,
      estimated1RM: calculateEpley1RM(
        prev[n - 1]?.weightKg ?? defaultW,
        prev[n - 1]?.reps ?? defaultR,
      ),
      isWeightPR: false,
      is1RMPR: false,
    }));
    await repositories.workouts.saveSetsBulk(initialSets);
    setShowAddExercise(false);
  }

  function openFinishModal() {
    const elapsedMin = Math.max(
      10,
      Math.round((Date.now() - new Date(session.startedAt).getTime()) / 60000),
    );
    setFinishDuration(session.durationMin > 0 ? session.durationMin : elapsedMin);
    setFinishKcalOverride(
      session.kcalOverride !== undefined ? String(session.kcalOverride) : '',
    );
    setShowFinishModal(true);
  }

  async function handleQuickDurationUpdate(nextMinutes: number) {
    const clean = Math.max(1, Math.round(nextMinutes) || 1);
    const estimatedKcal = calculateActivityKcal({
      durationMin: clean,
      weightKg: currentWeightKg,
      met: profile.metValues.weights,
      intensity: 'moderate',
    });
    await repositories.workouts.saveSession({
      ...session,
      durationMin: clean,
      estimatedKcal,
    });
  }

  async function handleFinishSession() {
    const allSets = sets ?? [];
    const completedSets = allSets.filter((s) => s.completed);
    const totalVolumeKg = Math.round(
      completedSets.reduce((sum, s) => sum + s.weightKg * s.reps, 0),
    );
    const estimatedKcal = calculateActivityKcal({
      durationMin: finishDuration,
      weightKg: currentWeightKg,
      met: profile.metValues.weights,
      intensity: 'moderate',
    });
    const overrideNum = finishKcalOverride.trim()
      ? Number(finishKcalOverride)
      : undefined;

    await repositories.workouts.saveSession({
      ...session,
      endedAt: session.endedAt ?? new Date().toISOString(),
      durationMin: Math.max(1, finishDuration),
      estimatedKcal,
      kcalOverride:
        overrideNum !== undefined && Number.isFinite(overrideNum)
          ? Math.max(0, overrideNum)
          : undefined,
      totalVolumeKg,
      totalSets: completedSets.length,
      status: 'completed',
    });
    timer.skip();
    setShowFinishModal(false);
    onFinished();
  }

  async function handleDiscardSession() {
    if (!window.confirm('¿Descartar esta sesión en curso y sus series?')) return;
    await db.transaction('rw', [db.workoutSessions, db.workoutSets], async () => {
      await db.workoutSets.where('sessionId').equals(session.id).delete();
      await db.workoutSessions.delete(session.id);
    });
    timer.skip();
    onFinished();
  }

  const completedCount = (sets ?? []).filter((s) => s.completed).length;
  const liveVolume = Math.round(
    (sets ?? [])
      .filter((s) => s.completed)
      .reduce((sum, s) => sum + s.weightKg * s.reps, 0),
  );

  return (
    <div className="space-y-4 pb-20">
      {/* Active Session Header */}
      <section className="rounded-2xl border border-emerald-500/35 bg-gradient-to-br from-emerald-500/15 via-zinc-900 to-zinc-900 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-300">
              Sesión en curso
            </span>
            <h2 className="mt-1 truncate text-base font-black text-zinc-50">
              {session.name}
            </h2>
            <p className="mt-0.5 text-xs tabular-nums text-zinc-400">
              {completedCount} series listas · {liveVolume.toLocaleString('es-CL')} kg vol
            </p>
            <div className="mt-2 flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-emerald-400" />
              <span className="text-[11px] text-zinc-400">Tiempo (min):</span>
              <input
                type="number"
                min={1}
                placeholder="Auto"
                value={session.durationMin > 0 ? session.durationMin : ''}
                onFocus={(e) => selectInputOnFocus(e.currentTarget)}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val) && val > 0) {
                    void handleQuickDurationUpdate(val);
                  } else if (e.target.value === '') {
                    void repositories.workouts.saveSession({
                      ...session,
                      durationMin: 0,
                    });
                  }
                }}
                aria-label="Duración de la rutina en minutos"
                className="h-7 w-16 rounded-lg border border-zinc-700 bg-zinc-950 px-2 text-center text-xs font-bold tabular-nums text-zinc-100"
              />
            </div>
          </div>
          <div className="flex shrink-0 gap-1.5">
            <button
              type="button"
              onClick={() => void handleDiscardSession()}
              aria-label="Descartar sesión"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-rose-400"
            >
              <Trash2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={openFinishModal}
              className="flex h-10 items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400 active:scale-95"
            >
              <CheckCircle2 className="h-4 w-4" />
              Finalizar
            </button>
          </div>
        </div>
      </section>

      {/* Exercises & Set-by-Set Logger */}
      {exerciseGroups.map((group, groupIdx) => {
        const first = group.sets[0];
        const prevSets = previousMap[group.exerciseId] ?? [];
        const catalogEx = exercisesCatalog.find((e) => e.id === group.exerciseId);
        const mkMatch = findMoveKitForCatalogItem(
          catalogEx ?? {
            id: first.exerciseId,
            name: first.exerciseName,
          },
          movekitCatalog,
        );
        const posterUrl = catalogEx?.posterUrl ?? mkMatch?.poster;
        const previewUrl = catalogEx?.previewUrl ?? mkMatch?.preview;
        const isFirst = groupIdx === 0;
        const isLast = groupIdx === exerciseGroups.length - 1;

        return (
          <section
            key={group.exerciseId}
            className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-3.5"
          >
            <div className="flex items-start gap-2.5">
              <InlineExerciseExample
                name={first.exerciseName}
                posterUrl={posterUrl}
                previewUrl={previewUrl}
                onClick={() =>
                  void openPreviewForExercise(
                    first.exerciseId,
                    first.exerciseName,
                    first.muscleGroup,
                  )
                }
              />

              <div className="min-w-0 flex-1">
                <h3 className="truncate text-sm font-bold text-zinc-100">
                  <span className="mr-1 text-xs tabular-nums text-zinc-500">
                    {groupIdx + 1}.
                  </span>
                  {first.exerciseName}
                </h3>
                <p className="text-[11px] text-zinc-400">
                  {MUSCLE_GROUP_LABELS[first.muscleGroup]}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      void openPreviewForExercise(
                        first.exerciseId,
                        first.exerciseName,
                        first.muscleGroup,
                      )
                    }
                    aria-label={`Ver ejemplo de ${first.exerciseName}`}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 text-[11px] font-semibold text-zinc-300 hover:text-sky-300"
                  >
                    <Eye className="h-3 w-3 text-sky-400" />
                    Ejemplo
                  </button>
                  <button
                    type="button"
                    onClick={() => timer.start(profile.defaultRestTimerSec)}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 text-[11px] font-semibold text-zinc-300"
                  >
                    <Clock className="h-3 w-3 text-emerald-400" />
                    {profile.defaultRestTimerSec}s
                  </button>
                </div>
              </div>

              <div className="flex shrink-0 flex-col gap-1">
                <button
                  type="button"
                  disabled={isFirst}
                  onClick={() => void moveExercise(groupIdx, -1)}
                  aria-label={`Subir ${first.exerciseName}`}
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-emerald-500/40 hover:text-emerald-300 disabled:opacity-30 disabled:hover:border-zinc-800 disabled:hover:text-zinc-300"
                >
                  <ChevronUp className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={isLast}
                  onClick={() => void moveExercise(groupIdx, 1)}
                  aria-label={`Bajar ${first.exerciseName}`}
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-emerald-500/40 hover:text-emerald-300 disabled:opacity-30 disabled:hover:border-zinc-800 disabled:hover:text-zinc-300"
                >
                  <ChevronDown className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="mt-3 space-y-2">
              <div className="grid grid-cols-[22px_minmax(52px,1fr)_54px_48px_40px_36px] items-center gap-1 px-1 text-[10px] font-semibold uppercase text-zinc-500">
                <span className="text-center">#</span>
                <span>Ant.</span>
                <span className="text-center">Kg</span>
                <span className="text-center">Reps</span>
                <span className="text-center">RIR</span>
                <span className="text-center">OK</span>
              </div>

              {group.sets.map((s, idx) => {
                const prev = prevSets[idx] ?? prevSets[prevSets.length - 1];
                return (
                  <div
                    key={s.id}
                    className={`rounded-xl border p-1.5 transition-colors ${
                      s.completed
                        ? 'border-emerald-500/35 bg-emerald-500/10'
                        : 'border-zinc-800/80 bg-zinc-950'
                    }`}
                  >
                    <div className="grid grid-cols-[22px_minmax(52px,1fr)_54px_48px_40px_36px] items-center gap-1">
                      <span className="text-center text-xs font-bold tabular-nums text-zinc-400">
                        {s.setNumber}
                      </span>
                      <span className="truncate text-[11px] tabular-nums text-zinc-400">
                        {prev ? `${prev.weightKg}×${prev.reps}` : '—'}
                      </span>
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        value={s.weightKg}
                        onFocus={(e) => selectInputOnFocus(e.currentTarget)}
                        onChange={(e) =>
                          void updateSetField(s, {
                            weightKg: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="h-9 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-1.5 text-center text-xs font-bold tabular-nums text-zinc-100"
                      />
                      <input
                        type="number"
                        min={0}
                        value={s.reps}
                        onFocus={(e) => selectInputOnFocus(e.currentTarget)}
                        onChange={(e) =>
                          void updateSetField(s, {
                            reps: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="h-9 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-1.5 text-center text-xs font-bold tabular-nums text-zinc-100"
                      />
                      <input
                        type="number"
                        min={0}
                        max={10}
                        placeholder="—"
                        value={s.rir ?? ''}
                        onFocus={(e) => selectInputOnFocus(e.currentTarget)}
                        onChange={(e) =>
                          void updateSetField(s, {
                            rir: e.target.value.trim()
                              ? Number(e.target.value)
                              : undefined,
                          })
                        }
                        className="h-9 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-1 text-center text-xs tabular-nums text-zinc-300"
                      />
                      <button
                        type="button"
                        onClick={() => void toggleSetCompleted(s)}
                        aria-label="Completar serie"
                        className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-colors active:scale-95 ${
                          s.completed
                            ? 'border-emerald-400 bg-emerald-400 text-zinc-950'
                            : 'border-zinc-700 bg-zinc-900 text-zinc-500'
                        }`}
                      >
                        <Check className="h-4 w-4" strokeWidth={3} />
                      </button>
                    </div>

                    {(s.isWeightPR || s.is1RMPR) && s.completed && (
                      <div className="mt-1.5 flex items-center gap-1.5 px-1 text-[10px] font-bold text-amber-300">
                        <Trophy className="h-3.5 w-3.5 text-amber-400" />
                        <span>
                          ¡Nuevo PR!
                          {s.isWeightPR ? ' Peso máximo' : ''}
                          {s.isWeightPR && s.is1RMPR ? ' + ' : ''}
                          {s.is1RMPR ? ` 1RM est. ${s.estimated1RM} kg` : ''}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="mt-2.5 flex items-center justify-between">
              <button
                type="button"
                onClick={() => void addSetToExercise(group.sets)}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-zinc-300 hover:border-zinc-700"
              >
                <Plus className="h-3.5 w-3.5 text-emerald-400" />
                Agregar serie
              </button>
              {group.sets.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    void repositories.workouts.deleteSet(
                      group.sets[group.sets.length - 1].id,
                    )
                  }
                  className="text-[11px] text-zinc-500 hover:text-rose-400"
                >
                  Quitar última
                </button>
              )}
            </div>
          </section>
        );
      })}

      {/* Add Exercise Mid-Session */}
      <button
        type="button"
        onClick={() => setShowAddExercise(true)}
        className="flex h-12 w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-zinc-700 bg-zinc-900/40 text-xs font-bold text-zinc-300 hover:border-emerald-500/40 hover:text-emerald-300"
      >
        <Search className="h-4 w-4" />
        Añadir otro ejercicio (biblioteca 850+)
      </button>

      {/* Finish Session Modal */}
      {showFinishModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-3 sm:items-center">
          <div className="w-full max-w-md space-y-3 rounded-3xl border border-zinc-800 bg-zinc-950 p-5">
            <h3 className="text-base font-bold text-zinc-100">
              Finalizar entrenamiento
            </h3>
            <p className="text-xs text-zinc-400">
              {completedCount} series completadas ·{' '}
              {liveVolume.toLocaleString('es-CL')} kg de volumen total.
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="text-[11px] text-zinc-400">Duración (min)</span>
                <input
                  type="number"
                  min={1}
                  value={finishDuration}
                  onFocus={(e) => selectInputOnFocus(e.currentTarget)}
                  onChange={(e) => setFinishDuration(Number(e.target.value) || 1)}
                  className="mt-1 h-11 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-sm font-bold tabular-nums text-zinc-100"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-zinc-400">
                  Kcal manual (opcional)
                </span>
                <input
                  type="number"
                  min={0}
                  value={finishKcalOverride}
                  onFocus={(e) => selectInputOnFocus(e.currentTarget)}
                  onChange={(e) => setFinishKcalOverride(e.target.value)}
                  placeholder={`Auto (~${Math.round(
                    calculateActivityKcal({
                      durationMin: finishDuration,
                      weightKg: currentWeightKg,
                      met: profile.metValues.weights,
                    }),
                  )})`}
                  className="mt-1 h-11 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-xs tabular-nums text-zinc-100"
                />
              </label>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowFinishModal(false)}
                className="h-11 rounded-xl border border-zinc-800 bg-zinc-900 px-4 text-xs font-bold text-zinc-300"
              >
                Seguir
              </button>
              <button
                type="button"
                onClick={() => void handleFinishSession()}
                className="h-11 flex-1 rounded-xl bg-emerald-500 text-sm font-bold text-zinc-950"
              >
                Guardar sesión
              </button>
            </div>
          </div>
        </div>
      )}

      <RestTimerBanner timer={timer} />

      {showAddExercise && (
        <ExerciseLibraryModal
          title="Añadir ejercicio a la sesión"
          addLabel="Agregar (3 series)"
          localExercises={exercisesCatalog}
          existingIds={new Set(exerciseGroups.map((g) => g.exerciseId))}
          defaultRestSec={profile.defaultRestTimerSec}
          onSelect={addExerciseToSession}
          onClose={() => setShowAddExercise(false)}
        />
      )}

      {previewExercise && (
        <ExercisePreviewModal
          exercise={previewExercise}
          onClose={() => setPreviewExercise(null)}
        />
      )}
    </div>
  );
}
