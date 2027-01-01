import { useLiveQuery } from 'dexie-react-hooks';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Dumbbell,
  Edit3,
  Eye,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { db } from '../../db/dexie';
import { calculateEpley1RM } from '../../domain/calculations';
import { MUSCLE_GROUP_LABELS } from '../../domain/defaults';
import type {
  ExerciseCatalogItem,
  MuscleGroup,
  UserProfile,
  WorkoutSession,
  WorkoutSet,
  WorkoutTemplate,
} from '../../domain/types';
import { repositories } from '../../repositories';
import { DarkSelect } from '../../components/ui/DarkSelect';
import {
  findMoveKitForCatalogItem,
  loadMoveKitExercises,
} from '../../services/exerciseLibrary';
import { ActiveWorkoutView } from './ActiveWorkoutView';
import { CardioPanel } from './CardioPanel';
import { ExerciseLibraryModal } from './ExerciseLibraryModal';
import {
  ExercisePreviewModal,
  type ExercisePreviewData,
} from './ExercisePreviewModal';

interface WorkoutPageProps {
  date: string;
  profile: UserProfile;
}

export function WorkoutPage({ date, profile }: WorkoutPageProps) {
  const [subTab, setSubTab] = useState<'strength' | 'cardio'>('strength');
  const [editingTemplate, setEditingTemplate] = useState<WorkoutTemplate | null>(
    null,
  );
  const [showLibraryForEditor, setShowLibraryForEditor] = useState(false);
  const [showLibraryBrowser, setShowLibraryBrowser] = useState(false);
  const [previewExercise, setPreviewExercise] =
    useState<ExercisePreviewData | null>(null);
  const [showNewExercise, setShowNewExercise] = useState(false);
  const [newExName, setNewExName] = useState('');
  const [newExMuscle, setNewExMuscle] = useState<MuscleGroup>('chest');

  const activeSession = useLiveQuery(() => repositories.workouts.getActiveSession(), []);
  const templates = useLiveQuery(() => repositories.workouts.getTemplates(), []);
  const exercises = useLiveQuery(() => repositories.workouts.getExercises(), []);
  const todaySessions = useLiveQuery(
    () => db.workoutSessions.where('date').equals(date).toArray(),
    [date],
  );
  const latestMeasurement = useLiveQuery(() => repositories.measurements.getLatest(), []);
  const currentWeightKg = latestMeasurement?.weightKg ?? profile.initialWeightKg;

  async function openPreviewForCatalogItem(item: ExerciseCatalogItem) {
    let mk = undefined;
    try {
      const list = await loadMoveKitExercises();
      mk = findMoveKitForCatalogItem(item, list);
    } catch {
      // Fall back to whatever metadata is stored locally
    }

    if (mk) {
      setPreviewExercise({
        id: mk.id,
        name: item.name,
        nameEn: mk.nameEn,
        muscleGroup: item.muscleGroup,
        primaryMuscles: mk.primaryMuscles,
        secondaryMuscles: mk.secondaryMuscles,
        equipment: mk.equipment,
        description: mk.description ?? item.description,
        difficulty: mk.difficulty,
        mechanic: mk.mechanic,
        isUnilateral: mk.isUnilateral,
        met: mk.met,
        posterUrl: item.posterUrl ?? mk.poster,
        previewUrl: item.previewUrl ?? mk.preview,
        source: 'movekit',
      });
      return;
    }

    setPreviewExercise({
      id: item.id,
      name: item.name,
      muscleGroup: item.muscleGroup,
      secondaryMuscles: item.secondaryMuscles,
      equipment: item.equipment
        ? item.equipment.split(',').map((s) => s.trim())
        : undefined,
      description: item.description,
      posterUrl: item.posterUrl,
      previewUrl: item.previewUrl,
      source: item.source ?? 'local',
    });
  }

  async function ensureCatalogExercise(item: ExerciseCatalogItem) {
    const exists = (exercises ?? []).some((e) => e.id === item.id);
    if (!exists || item.source === 'movekit') {
      await repositories.workouts.saveExercise(item);
    }
  }

  async function handleAddExerciseToTemplate(item: ExerciseCatalogItem) {
    await ensureCatalogExercise(item);
    setEditingTemplate((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        exercises: [
          ...prev.exercises,
          {
            exerciseId: item.id,
            targetSets: 3,
            targetRepsMin: 8,
            targetRepsMax: 12,
            restSec: item.defaultRestSec ?? profile.defaultRestTimerSec,
          },
        ],
      };
    });
  }

  function moveTemplateExercise(index: number, direction: -1 | 1) {
    setEditingTemplate((prev) => {
      if (!prev) return prev;
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= prev.exercises.length) return prev;
      const next = [...prev.exercises];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return { ...prev, exercises: next };
    });
  }

  async function startFromTemplate(tpl: WorkoutTemplate) {
    const sessionId = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const session: WorkoutSession = {
      id: sessionId,
      date,
      templateId: tpl.id,
      name: tpl.name,
      startedAt: nowIso,
      durationMin: 0,
      estimatedKcal: 0,
      totalVolumeKg: 0,
      totalSets: 0,
      status: 'in_progress',
    };

    const catalogMap = new Map((exercises ?? []).map((e) => [e.id, e]));
    const setsToCreate: WorkoutSet[] = [];

    for (const item of tpl.exercises) {
      const ex = catalogMap.get(item.exerciseId);
      if (!ex) continue;
      const prevSets = await repositories.workouts.getLastCompletedSetsForExercise(
        ex.id,
      );
      const count = Math.max(1, item.targetSets);
      for (let i = 0; i < count; i += 1) {
        const prev = prevSets[i] ?? prevSets[prevSets.length - 1];
        const w = prev?.weightKg ?? 20;
        const r = prev?.reps ?? item.targetRepsMin;
        setsToCreate.push({
          id: crypto.randomUUID(),
          sessionId,
          date,
          exerciseId: ex.id,
          exerciseName: ex.name,
          muscleGroup: ex.muscleGroup,
          setNumber: i + 1,
          weightKg: w,
          reps: r,
          completed: false,
          estimated1RM: calculateEpley1RM(w, r),
          isWeightPR: false,
          is1RMPR: false,
        });
      }
    }

    await repositories.workouts.saveSession(session);
    if (setsToCreate.length > 0) {
      await repositories.workouts.saveSetsBulk(setsToCreate);
    }
  }

  async function startEmptySession() {
    const name = window.prompt('Nombre de la sesión libre:', 'Entrenamiento libre');
    if (!name?.trim()) return;
    await repositories.workouts.saveSession({
      id: crypto.randomUUID(),
      date,
      name: name.trim(),
      startedAt: new Date().toISOString(),
      durationMin: 0,
      estimatedKcal: 0,
      totalVolumeKg: 0,
      totalSets: 0,
      status: 'in_progress',
    });
  }

  async function handleCreateCustomExercise(e: FormEvent) {
    e.preventDefault();
    if (!newExName.trim()) return;
    await repositories.workouts.saveExercise({
      id: `ex-custom-${crypto.randomUUID()}`,
      name: newExName.trim(),
      muscleGroup: newExMuscle,
      defaultRestSec: profile.defaultRestTimerSec,
      isCustom: true,
      source: 'local',
    });
    setNewExName('');
    setShowNewExercise(false);
  }

  async function handleSaveTemplate() {
    if (!editingTemplate) return;
    await repositories.workouts.saveTemplate(editingTemplate);
    setEditingTemplate(null);
  }

  function createNewTemplate() {
    const nextOrder = (templates?.length ?? 0) + 1;
    setEditingTemplate({
      id: `tpl-${crypto.randomUUID()}`,
      name: `Rutina ${nextOrder}`,
      description: 'Personalizada',
      order: nextOrder,
      exercises: [],
      updatedAt: new Date().toISOString(),
    });
  }

  const catalogById = new Map((exercises ?? []).map((e) => [e.id, e]));

  return (
    <div className="space-y-4">
      {/* Sub-navigation: Fuerza vs Cardio Híbrido */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-1 lg:max-w-md">
        <button
          type="button"
          onClick={() => setSubTab('strength')}
          className={`flex h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition-colors ${
            subTab === 'strength'
              ? 'bg-emerald-500 text-zinc-950'
              : 'text-zinc-400 hover:text-zinc-100'
          }`}
        >
          <Dumbbell className="h-4 w-4" />
          Fuerza / PPL
        </button>
        <button
          type="button"
          onClick={() => setSubTab('cardio')}
          className={`flex h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition-colors ${
            subTab === 'cardio'
              ? 'bg-amber-500 text-zinc-950'
              : 'text-zinc-400 hover:text-zinc-100'
          }`}
        >
          <Activity className="h-4 w-4" />
          Cardio híbrido
        </button>
      </div>

      {subTab === 'cardio' ? (
        <CardioPanel
          date={date}
          profile={profile}
          currentWeightKg={currentWeightKg}
        />
      ) : activeSession ? (
        <ActiveWorkoutView
          session={activeSession}
          profile={profile}
          currentWeightKg={currentWeightKg}
          exercisesCatalog={exercises ?? []}
          onFinished={() => {}}
        />
      ) : (
        <>
          {/* Routines / PPL Templates */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-zinc-100">
                Rutinas y Plantillas
              </h2>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowLibraryBrowser(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1.5 text-[11px] font-bold text-sky-300 hover:bg-sky-500/20"
                >
                  <Search className="h-3.5 w-3.5" />
                  Biblioteca (850)
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewExercise((v) => !v)}
                  className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-300"
                >
                  + Ejercicio
                </button>
                <button
                  type="button"
                  onClick={createNewTemplate}
                  className="rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-bold text-emerald-300"
                >
                  + Rutina
                </button>
              </div>
            </div>

            {showNewExercise && (
              <form
                onSubmit={(e) => void handleCreateCustomExercise(e)}
                className="space-y-2 rounded-2xl border border-emerald-500/30 bg-zinc-900 p-3.5 lg:max-w-lg"
              >
                <p className="text-xs font-bold text-emerald-300">
                  Nuevo ejercicio personalizado
                </p>
                <input
                  type="text"
                  required
                  value={newExName}
                  onChange={(e) => setNewExName(e.target.value)}
                  placeholder="Ej. Sentadilla búlgara con mancuernas"
                  className="h-10 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-zinc-100"
                />
                <div className="flex gap-2">
                  <DarkSelect<MuscleGroup>
                    title="Grupo muscular"
                    value={newExMuscle}
                    onChange={setNewExMuscle}
                    options={Object.entries(MUSCLE_GROUP_LABELS).map(
                      ([k, v]) => ({
                        value: k as MuscleGroup,
                        label: v,
                      }),
                    )}
                    className="h-10 flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 text-xs text-zinc-100"
                  />
                  <button
                    type="submit"
                    className="h-10 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-zinc-950"
                  >
                    Crear
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-2.5 lg:grid lg:grid-cols-3 lg:items-stretch lg:gap-4 lg:space-y-0">
              {(templates ?? []).map((tpl) => (
                <div
                  key={tpl.id}
                  className="flex flex-col rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-zinc-100">
                        {tpl.name}
                      </h3>
                      {tpl.description && (
                        <p className="text-[11px] text-zinc-400">
                          {tpl.description}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingTemplate(tpl)}
                      aria-label="Editar rutina"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-100"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <ul className="mt-2.5 flex-1 space-y-1 text-xs text-zinc-400">
                    {tpl.exercises.map((item, idx) => {
                      const exObj = catalogById.get(item.exerciseId);
                      const label = exObj?.name ?? item.exerciseId;
                      return (
                        <li
                          key={`${item.exerciseId}-${idx}`}
                          className="flex items-center justify-between gap-2"
                        >
                          {exObj ? (
                            <button
                              type="button"
                              onClick={() => void openPreviewForCatalogItem(exObj)}
                              className="flex min-w-0 items-center gap-1.5 truncate text-left hover:text-emerald-300"
                            >
                              <span className="text-[10px] tabular-nums text-zinc-600">
                                {idx + 1}.
                              </span>
                              <span className="truncate">{label}</span>
                            </button>
                          ) : (
                            <span className="truncate">
                              {idx + 1}. {label}
                            </span>
                          )}
                          <span className="shrink-0 tabular-nums text-zinc-500">
                            {item.targetSets} × {item.targetRepsMin}–
                            {item.targetRepsMax}
                          </span>
                        </li>
                      );
                    })}
                  </ul>

                  <button
                    type="button"
                    onClick={() => void startFromTemplate(tpl)}
                    className="mt-3 flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 text-xs font-bold text-zinc-950 hover:bg-emerald-400 active:scale-[0.98]"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Iniciar {tpl.name}
                  </button>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void startEmptySession()}
              className="flex h-11 w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-zinc-700 bg-zinc-900/40 text-xs font-bold text-zinc-300 hover:border-emerald-500/40"
            >
              <Plus className="h-4 w-4" />
              Iniciar sesión libre (sin plantilla)
            </button>
          </section>

          {/* Completed Sessions for Selected Day */}
          {(todaySessions ?? []).filter((s) => s.status === 'completed').length >
            0 && (
            <section className="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                Sesiones completadas hoy
              </h3>
              {(todaySessions ?? [])
                .filter((s) => s.status === 'completed')
                .map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-zinc-950 px-3 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-zinc-100">
                        {s.name}
                      </p>
                      <p className="text-[11px] tabular-nums text-zinc-400">
                        {s.totalSets} series · {s.totalVolumeKg.toLocaleString('es-CL')}{' '}
                        kg · {s.durationMin} min · +
                        {Math.round(s.kcalOverride ?? s.estimatedKcal)} kcal
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          void repositories.workouts.saveSession({
                            ...s,
                            status: 'in_progress',
                          })
                        }
                        aria-label={`Editar sesión ${s.name}`}
                        className="flex h-8 items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-[11px] font-semibold text-zinc-300 hover:border-emerald-500/40 hover:text-emerald-300"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => void repositories.workouts.deleteSession(s.id)}
                        aria-label={`Eliminar sesión ${s.name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
            </section>
          )}
        </>
      )}

      {/* Template Editor Modal */}
      {editingTemplate && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 sm:items-center sm:p-4">
          <div className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-zinc-800 bg-zinc-950 sm:rounded-3xl lg:max-w-xl">
            <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
              <div>
                <h3 className="text-sm font-bold text-zinc-100">Editar rutina</h3>
                <p className="text-[11px] text-zinc-400">
                  Usa las flechas para subir o bajar el orden de los ejercicios
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingTemplate(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-zinc-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-4 modal-safe-bottom">
              <input
                type="text"
                value={editingTemplate.name}
                onChange={(e) =>
                  setEditingTemplate({ ...editingTemplate, name: e.target.value })
                }
                placeholder="Nombre de la rutina"
                className="h-11 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-sm font-bold text-zinc-100"
              />
              <input
                type="text"
                value={editingTemplate.description ?? ''}
                onChange={(e) =>
                  setEditingTemplate({
                    ...editingTemplate,
                    description: e.target.value,
                  })
                }
                placeholder="Descripción (opcional)"
                className="h-10 w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-xs text-zinc-200"
              />

              <div className="space-y-2">
                {editingTemplate.exercises.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/40 px-3 py-5 text-center text-xs text-zinc-500">
                    Todavía no hay ejercicios en esta rutina.
                  </p>
                ) : (
                  editingTemplate.exercises.map((item, idx) => {
                    const exObj = catalogById.get(item.exerciseId);
                    const exName = exObj?.name ?? item.exerciseId;
                    const isFirst = idx === 0;
                    const isLast = idx === editingTemplate.exercises.length - 1;
                    return (
                      <div
                        key={`${item.exerciseId}-${idx}`}
                        className="rounded-xl border border-zinc-800 bg-zinc-900 p-2.5"
                      >
                        <div className="flex items-center gap-1.5">
                          <div className="flex shrink-0 flex-col gap-0.5">
                            <button
                              type="button"
                              disabled={isFirst}
                              onClick={() => moveTemplateExercise(idx, -1)}
                              aria-label="Subir ejercicio"
                              className="flex h-6 w-6 items-center justify-center rounded-md border border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-emerald-500/40 hover:text-emerald-300 disabled:opacity-30 disabled:hover:border-zinc-800 disabled:hover:text-zinc-300"
                            >
                              <ChevronUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isLast}
                              onClick={() => moveTemplateExercise(idx, 1)}
                              aria-label="Bajar ejercicio"
                              className="flex h-6 w-6 items-center justify-center rounded-md border border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-emerald-500/40 hover:text-emerald-300 disabled:opacity-30 disabled:hover:border-zinc-800 disabled:hover:text-zinc-300"
                            >
                              <ChevronDown className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-zinc-100">
                              <span className="mr-1 tabular-nums text-zinc-500">
                                {idx + 1}.
                              </span>
                              {exName}
                            </p>
                            {exObj && (
                              <p className="truncate text-[10px] text-zinc-500">
                                {MUSCLE_GROUP_LABELS[exObj.muscleGroup]}
                              </p>
                            )}
                          </div>

                          {exObj && (
                            <button
                              type="button"
                              onClick={() => void openPreviewForCatalogItem(exObj)}
                              aria-label={`Ver ejemplo de ${exName}`}
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-sky-300"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              setEditingTemplate({
                                ...editingTemplate,
                                exercises: editingTemplate.exercises.filter(
                                  (_, i) => i !== idx,
                                ),
                              })
                            }
                            aria-label="Quitar ejercicio"
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:text-rose-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center gap-2 pl-7 text-[11px] text-zinc-400">
                          <label className="flex items-center gap-1">
                            <span>Series</span>
                            <input
                              type="number"
                              min={1}
                              max={12}
                              value={item.targetSets}
                              onChange={(e) => {
                                const next = [...editingTemplate.exercises];
                                next[idx] = {
                                  ...item,
                                  targetSets: Math.max(
                                    1,
                                    Number(e.target.value) || 1,
                                  ),
                                };
                                setEditingTemplate({
                                  ...editingTemplate,
                                  exercises: next,
                                });
                              }}
                              className="h-7 w-11 rounded-md border border-zinc-700 bg-zinc-950 text-center text-xs tabular-nums text-zinc-100"
                            />
                          </label>
                          <label className="flex items-center gap-1">
                            <span>Reps</span>
                            <input
                              type="number"
                              min={1}
                              max={100}
                              value={item.targetRepsMin}
                              onChange={(e) => {
                                const next = [...editingTemplate.exercises];
                                next[idx] = {
                                  ...item,
                                  targetRepsMin: Math.max(
                                    1,
                                    Number(e.target.value) || 1,
                                  ),
                                };
                                setEditingTemplate({
                                  ...editingTemplate,
                                  exercises: next,
                                });
                              }}
                              className="h-7 w-11 rounded-md border border-zinc-700 bg-zinc-950 text-center text-xs tabular-nums text-zinc-100"
                            />
                            <span>–</span>
                            <input
                              type="number"
                              min={1}
                              max={100}
                              value={item.targetRepsMax}
                              onChange={(e) => {
                                const next = [...editingTemplate.exercises];
                                next[idx] = {
                                  ...item,
                                  targetRepsMax: Math.max(
                                    1,
                                    Number(e.target.value) || 1,
                                  ),
                                };
                                setEditingTemplate({
                                  ...editingTemplate,
                                  exercises: next,
                                });
                              }}
                              className="h-7 w-11 rounded-md border border-zinc-700 bg-zinc-950 text-center text-xs tabular-nums text-zinc-100"
                            />
                          </label>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowLibraryForEditor(true)}
                className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-emerald-500/40 bg-emerald-500/10 text-xs font-bold text-emerald-300 hover:bg-emerald-500/20"
              >
                <Search className="h-4 w-4" />
                Buscar y agregar ejercicio (850+ con ejemplo)
              </button>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={async () => {
                    await repositories.workouts.deleteTemplate(editingTemplate.id);
                    setEditingTemplate(null);
                  }}
                  className="h-11 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 text-xs font-bold text-rose-300"
                >
                  Eliminar
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveTemplate()}
                  className="h-11 flex-1 rounded-xl bg-emerald-500 text-sm font-bold text-zinc-950"
                >
                  Guardar rutina
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Library modal when adding to the routine currently being edited */}
      {showLibraryForEditor && editingTemplate && (
        <ExerciseLibraryModal
          title={`Agregar a ${editingTemplate.name}`}
          addLabel="Agregar a la rutina"
          localExercises={exercises ?? []}
          existingIds={new Set(editingTemplate.exercises.map((e) => e.exerciseId))}
          defaultRestSec={profile.defaultRestTimerSec}
          onSelect={handleAddExerciseToTemplate}
          onClose={() => setShowLibraryForEditor(false)}
        />
      )}

      {/* Standalone library browser (save favorite / preview) */}
      {showLibraryBrowser && (
        <ExerciseLibraryModal
          title="Biblioteca MoveKit (850 ejercicios)"
          addLabel="Guardar en mis ejercicios"
          localExercises={exercises ?? []}
          existingIds={new Set((exercises ?? []).map((e) => e.id))}
          defaultRestSec={profile.defaultRestTimerSec}
          onSelect={async (item) => {
            await ensureCatalogExercise(item);
          }}
          onClose={() => setShowLibraryBrowser(false)}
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
