import { Dumbbell, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { MUSCLE_GROUP_LABELS } from '../../domain/defaults';
import type { MuscleGroup } from '../../domain/types';
import {
  DIFFICULTY_LABELS_ES,
  MECHANIC_LABELS_ES,
} from '../../services/exerciseLibrary';

export interface ExercisePreviewData {
  id: string;
  name: string;
  nameEn?: string;
  muscleGroup: MuscleGroup;
  primaryMuscles?: string[];
  secondaryMuscles?: string[];
  equipment?: string[];
  description?: string;
  difficulty?: string;
  mechanic?: string;
  isUnilateral?: boolean;
  met?: number;
  posterUrl?: string;
  previewUrl?: string;
  source?: 'local' | 'movekit';
}

interface ExercisePreviewModalProps {
  exercise: ExercisePreviewData;
  onClose: () => void;
  onAdd?: () => void;
  addLabel?: string;
  alreadyAdded?: boolean;
}

export function ExercisePreviewModal({
  exercise,
  onClose,
  onAdd,
  addLabel = 'Agregar a la rutina',
  alreadyAdded = false,
}: ExercisePreviewModalProps) {
  const [videoFailed, setVideoFailed] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);

  const hasVideo = Boolean(exercise.previewUrl) && !videoFailed;
  const hasPoster = Boolean(exercise.posterUrl) && !posterFailed;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/80 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-zinc-800 bg-zinc-950 sm:rounded-3xl lg:max-w-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 border-b border-zinc-800 px-4 py-3">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-bold text-zinc-100">
              {exercise.name}
            </h3>
            {exercise.nameEn &&
              exercise.nameEn.toLowerCase() !== exercise.name.toLowerCase() && (
                <p className="truncate text-[11px] text-zinc-400">
                  {exercise.nameEn}
                </p>
              )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar vista previa"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-zinc-400 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4 modal-safe-bottom">
          {/* Example preview */}
          <div className="relative overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900">
            {hasVideo ? (
              <video
                src={exercise.previewUrl}
                poster={hasPoster ? exercise.posterUrl : undefined}
                autoPlay
                loop
                muted
                playsInline
                controls
                onError={() => setVideoFailed(true)}
                className="aspect-video w-full bg-zinc-950 object-contain"
              />
            ) : hasPoster ? (
              <img
                src={exercise.posterUrl}
                alt={exercise.name}
                onError={() => setPosterFailed(true)}
                className="aspect-video w-full bg-zinc-950 object-contain"
              />
            ) : (
              <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 text-zinc-500">
                <Dumbbell className="h-10 w-10" />
                <span className="text-xs">
                  {exercise.previewUrl
                    ? 'Vista previa no disponible sin conexión'
                    : 'Sin video de ejemplo para este ejercicio'}
                </span>
              </div>
            )}
          </div>

          {/* Badges */}
          <div className="flex flex-wrap gap-1.5">
            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
              {MUSCLE_GROUP_LABELS[exercise.muscleGroup]}
            </span>
            {exercise.difficulty && (
              <span className="rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-0.5 text-[11px] font-medium text-zinc-300">
                {DIFFICULTY_LABELS_ES[exercise.difficulty] ?? exercise.difficulty}
              </span>
            )}
            {exercise.mechanic && (
              <span className="rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-0.5 text-[11px] font-medium text-zinc-300">
                {MECHANIC_LABELS_ES[exercise.mechanic] ?? exercise.mechanic}
              </span>
            )}
            {exercise.isUnilateral && (
              <span className="rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-0.5 text-[11px] font-medium text-zinc-300">
                Unilateral
              </span>
            )}
            {exercise.met !== undefined && (
              <span className="rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-0.5 text-[11px] tabular-nums text-zinc-400">
                MET {exercise.met}
              </span>
            )}
          </div>

          {/* Details grid */}
          <div className="grid grid-cols-1 gap-2 rounded-2xl border border-zinc-800/80 bg-zinc-900/60 p-3 text-xs sm:grid-cols-2">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                Músculos principales
              </p>
              <p className="mt-0.5 text-zinc-200">
                {exercise.primaryMuscles && exercise.primaryMuscles.length > 0
                  ? exercise.primaryMuscles.join(', ')
                  : MUSCLE_GROUP_LABELS[exercise.muscleGroup]}
              </p>
            </div>
            {exercise.secondaryMuscles && exercise.secondaryMuscles.length > 0 && (
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                  Secundarios
                </p>
                <p className="mt-0.5 text-zinc-300">
                  {exercise.secondaryMuscles.join(', ')}
                </p>
              </div>
            )}
            {exercise.equipment && exercise.equipment.length > 0 && (
              <div className="sm:col-span-2">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                  Equipo
                </p>
                <p className="mt-0.5 text-zinc-200">
                  {exercise.equipment.join(', ')}
                </p>
              </div>
            )}
          </div>

          {/* Description */}
          {exercise.description && (
            <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/60 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                Descripción / ejecución
              </p>
              <p className="mt-1 text-xs leading-relaxed text-zinc-200">
                {exercise.description}
              </p>
            </div>
          )}

          {(exercise.source === 'movekit' || exercise.previewUrl) && (
            <p className="text-[10px] text-zinc-500">
              Datos por{' '}
              <a
                href="https://movekit.com"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-zinc-300"
              >
                MoveKit
              </a>{' '}
              (CC BY 4.0). La animación es vista previa de evaluación.
            </p>
          )}

          {onAdd && (
            <button
              type="button"
              onClick={() => {
                onAdd();
                onClose();
              }}
              className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 text-sm font-bold text-zinc-950 hover:bg-emerald-400 active:scale-[0.98]"
            >
              <Plus className="h-4 w-4" />
              {alreadyAdded ? 'Agregar otra vez' : addLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
