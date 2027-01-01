import {
  Check,
  Dumbbell,
  Eye,
  Loader2,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { MUSCLE_GROUP_LABELS } from '../../domain/defaults';
import type { ExerciseCatalogItem, MuscleGroup } from '../../domain/types';
import {
  loadMoveKitExercises,
  moveKitToCatalogItem,
  searchMoveKitExercises,
  type MoveKitExercise,
} from '../../services/exerciseLibrary';
import {
  ExercisePreviewModal,
  type ExercisePreviewData,
} from './ExercisePreviewModal';

interface ExerciseLibraryModalProps {
  title?: string;
  addLabel?: string;
  localExercises: ExerciseCatalogItem[];
  existingIds?: Set<string>;
  defaultRestSec?: number;
  onSelect: (exercise: ExerciseCatalogItem) => void | Promise<void>;
  onClose: () => void;
}

const MUSCLE_FILTERS: Array<{ id: MuscleGroup | 'all'; label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'chest', label: 'Pecho' },
  { id: 'back', label: 'Espalda' },
  { id: 'shoulders', label: 'Hombros' },
  { id: 'biceps', label: 'Bíceps' },
  { id: 'triceps', label: 'Tríceps' },
  { id: 'quads', label: 'Cuádriceps' },
  { id: 'hamstrings', label: 'Femoral' },
  { id: 'glutes', label: 'Glúteos' },
  { id: 'calves', label: 'Pantorrillas' },
  { id: 'core', label: 'Core' },
];

const PAGE_SIZE = 50;

function toPreviewData(ex: MoveKitExercise): ExercisePreviewData {
  return {
    id: ex.id,
    name: ex.name,
    nameEn: ex.nameEn,
    muscleGroup: ex.muscleGroup,
    primaryMuscles: ex.primaryMuscles,
    secondaryMuscles: ex.secondaryMuscles,
    equipment: ex.equipment,
    description: ex.description,
    difficulty: ex.difficulty,
    mechanic: ex.mechanic,
    isUnilateral: ex.isUnilateral,
    met: ex.met,
    posterUrl: ex.poster,
    previewUrl: ex.preview,
    source: 'movekit',
  };
}

function localToPreviewData(ex: ExerciseCatalogItem): ExercisePreviewData {
  return {
    id: ex.id,
    name: ex.name,
    muscleGroup: ex.muscleGroup,
    secondaryMuscles: ex.secondaryMuscles,
    equipment: ex.equipment ? ex.equipment.split(',').map((s) => s.trim()) : undefined,
    description: ex.description,
    posterUrl: ex.posterUrl,
    previewUrl: ex.previewUrl,
    source: ex.source ?? 'local',
  };
}

function ExerciseThumb({ src, alt }: { src?: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className="flex h-12 w-16 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-600">
        <Dumbbell className="h-5 w-5" />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className="h-12 w-16 shrink-0 rounded-xl border border-zinc-800 bg-zinc-950 object-cover"
    />
  );
}

export function ExerciseLibraryModal({
  title = 'Biblioteca de ejercicios',
  addLabel = 'Agregar a la rutina',
  localExercises,
  existingIds,
  defaultRestSec = 90,
  onSelect,
  onClose,
}: ExerciseLibraryModalProps) {
  const [sourceTab, setSourceTab] = useState<'movekit' | 'local'>('movekit');
  const [query, setQuery] = useState('');
  const [muscleFilter, setMuscleFilter] = useState<MuscleGroup | 'all'>('all');
  const [movekitList, setMovekitList] = useState<MoveKitExercise[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [previewTarget, setPreviewTarget] = useState<{
    data: ExercisePreviewData;
    catalogItem: ExerciseCatalogItem;
  } | null>(null);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    loadMoveKitExercises()
      .then((list) => {
        if (active) setMovekitList(list);
      })
      .catch((err: unknown) => {
        if (active) {
          setLoadError(
            err instanceof Error
              ? err.message
              : 'No se pudo cargar la biblioteca MoveKit.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [query, muscleFilter, sourceTab]);

  const filteredMoveKit = useMemo(
    () => searchMoveKitExercises(movekitList, query, muscleFilter),
    [movekitList, query, muscleFilter],
  );

  const filteredLocal = useMemo(() => {
    const q = query
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .trim();
    return localExercises.filter((ex) => {
      if (muscleFilter !== 'all' && ex.muscleGroup !== muscleFilter) {
        return false;
      }
      if (!q) return true;
      const hay = `${ex.name} ${ex.equipment ?? ''} ${MUSCLE_GROUP_LABELS[ex.muscleGroup]}`
        .toLowerCase()
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '');
      return hay.includes(q);
    });
  }, [localExercises, query, muscleFilter]);

  function handleQuickAdd(item: ExerciseCatalogItem) {
    void onSelect(item);
    setJustAddedId(item.id);
    window.setTimeout(() => {
      setJustAddedId((curr) => (curr === item.id ? null : curr));
    }, 1200);
  }

  const shownMoveKit = filteredMoveKit.slice(0, visibleCount);
  const shownLocal = filteredLocal.slice(0, visibleCount);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-zinc-800 bg-zinc-950 sm:rounded-3xl lg:max-w-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <div>
            <h3 className="text-sm font-bold text-zinc-100">{title}</h3>
            <p className="text-[11px] text-zinc-400">
              Toca un ejercicio para ver el ejemplo o + para agregarlo
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar biblioteca"
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-zinc-400 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Source tabs + search + muscle filters */}
        <div className="space-y-2.5 border-b border-zinc-800/80 px-4 py-3">
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-zinc-800 bg-zinc-900 p-1">
            <button
              type="button"
              onClick={() => setSourceTab('movekit')}
              className={`h-8 rounded-lg text-[11px] font-bold transition-colors ${
                sourceTab === 'movekit'
                  ? 'bg-emerald-500 text-zinc-950'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              MoveKit ({movekitList.length || 850})
            </button>
            <button
              type="button"
              onClick={() => setSourceTab('local')}
              className={`h-8 rounded-lg text-[11px] font-bold transition-colors ${
                sourceTab === 'local'
                  ? 'bg-emerald-500 text-zinc-950'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              Mis ejercicios ({localExercises.length})
            </button>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar ejercicio, músculo o equipo (ej. press banca, dumbbell)…"
              className="h-10 w-full rounded-xl border border-zinc-700 bg-zinc-900 pl-9 pr-9 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {MUSCLE_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setMuscleFilter(f.id)}
                className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                  muscleFilter === f.id
                    ? 'bg-emerald-500 text-zinc-950'
                    : 'border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto p-3 modal-safe-bottom">
          {sourceTab === 'movekit' ? (
            loading ? (
              <div className="flex flex-col items-center justify-center gap-2 py-12 text-xs text-zinc-400">
                <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
                Cargando 850 ejercicios de MoveKit…
              </div>
            ) : loadError ? (
              <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-center text-xs text-rose-200">
                {loadError}
              </div>
            ) : filteredMoveKit.length === 0 ? (
              <div className="py-12 text-center text-xs text-zinc-500">
                Sin resultados para “{query}”. Prueba otro término o músculo.
              </div>
            ) : (
              <div className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-2.5 lg:space-y-0">
                {shownMoveKit.map((ex) => {
                  const catalogItem = moveKitToCatalogItem(ex, defaultRestSec);
                  const inRoutine = existingIds?.has(ex.id) ?? false;
                  const added = justAddedId === ex.id;
                  return (
                    <div
                      key={ex.id}
                      className="flex items-center gap-2.5 rounded-2xl border border-zinc-800/90 bg-zinc-900/70 p-2 hover:border-zinc-700"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewTarget({
                            data: toPreviewData(ex),
                            catalogItem,
                          })
                        }
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
                        <ExerciseThumb src={ex.poster} alt={ex.name} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-zinc-100">
                            {ex.name}
                          </p>
                          <p className="truncate text-[10px] text-zinc-400">
                            {MUSCLE_GROUP_LABELS[ex.muscleGroup]}
                            {ex.equipment.length > 0
                              ? ` · ${ex.equipment[0]}`
                              : ''}
                          </p>
                        </div>
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewTarget({
                              data: toPreviewData(ex),
                              catalogItem,
                            })
                          }
                          aria-label={`Ver ejemplo de ${ex.name}`}
                          className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-100"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickAdd(catalogItem)}
                          aria-label={`Agregar ${ex.name}`}
                          className={`flex h-9 w-9 items-center justify-center rounded-xl font-bold transition-colors active:scale-95 ${
                            added
                              ? 'bg-emerald-400 text-zinc-950'
                              : inRoutine
                                ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                                : 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
                          }`}
                        >
                          {added || inRoutine ? (
                            <Check className="h-4 w-4" strokeWidth={2.5} />
                          ) : (
                            <Plus className="h-4 w-4" strokeWidth={2.5} />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : filteredLocal.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-500">
              No tienes ejercicios guardados que coincidan con el filtro.
            </div>
          ) : (
            <div className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-2.5 lg:space-y-0">
              {shownLocal.map((ex) => {
                const inRoutine = existingIds?.has(ex.id) ?? false;
                const added = justAddedId === ex.id;
                return (
                  <div
                    key={ex.id}
                    className="flex items-center gap-2.5 rounded-2xl border border-zinc-800/90 bg-zinc-900/70 p-2 hover:border-zinc-700"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewTarget({
                          data: localToPreviewData(ex),
                          catalogItem: ex,
                        })
                      }
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <ExerciseThumb src={ex.posterUrl} alt={ex.name} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-zinc-100">
                          {ex.name}
                        </p>
                        <p className="truncate text-[10px] text-zinc-400">
                          {MUSCLE_GROUP_LABELS[ex.muscleGroup]}
                          {ex.equipment ? ` · ${ex.equipment}` : ''}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickAdd(ex)}
                      aria-label={`Agregar ${ex.name}`}
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-bold transition-colors active:scale-95 ${
                        added
                          ? 'bg-emerald-400 text-zinc-950'
                          : inRoutine
                            ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                            : 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
                      }`}
                    >
                      {added || inRoutine ? (
                        <Check className="h-4 w-4" strokeWidth={2.5} />
                      ) : (
                        <Plus className="h-4 w-4" strokeWidth={2.5} />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {sourceTab === 'movekit' && filteredMoveKit.length > visibleCount && (
            <button
              type="button"
              onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
              className="mt-3 h-10 w-full rounded-xl border border-zinc-800 bg-zinc-900 text-xs font-semibold text-zinc-300 hover:border-zinc-700"
            >
              Mostrar más ({filteredMoveKit.length - visibleCount} restantes)
            </button>
          )}

          <p className="mt-4 text-center text-[10px] text-zinc-500">
            Base de datos de ejercicios por{' '}
            <a
              href="https://movekit.com"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-zinc-300"
            >
              MoveKit
            </a>{' '}
            (CC BY 4.0)
          </p>
        </div>

        {/* Footer close/done */}
        <div className="border-t border-zinc-800 px-4 py-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-10 w-full rounded-xl bg-zinc-800 text-xs font-bold text-zinc-100 hover:bg-zinc-700"
          >
            Listo
          </button>
        </div>
      </div>

      {previewTarget && (
        <ExercisePreviewModal
          exercise={previewTarget.data}
          addLabel={addLabel}
          alreadyAdded={existingIds?.has(previewTarget.catalogItem.id)}
          onAdd={() => handleQuickAdd(previewTarget.catalogItem)}
          onClose={() => setPreviewTarget(null)}
        />
      )}
    </div>
  );
}
