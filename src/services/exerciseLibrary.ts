import type { ExerciseCatalogItem, MuscleGroup } from '../domain/types';

export interface MoveKitExercise {
  id: string;
  slug: string;
  name: string;
  nameEn: string;
  muscleGroup: MuscleGroup;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipment: string[];
  patterns: string[];
  aliases?: string[];
  description?: string;
  difficulty?: string;
  mechanic?: string;
  forceType?: string;
  isUnilateral?: boolean;
  met?: number;
  poster?: string;
  preview?: string;
}

interface MoveKitCatalogFile {
  count: number;
  license: string;
  source: string;
  exercises: MoveKitExercise[];
}

let cachedCatalog: MoveKitExercise[] | null = null;
let loadPromise: Promise<MoveKitExercise[]> | null = null;
let byIdMap: Map<string, MoveKitExercise> | null = null;
let bySlugMap: Map<string, MoveKitExercise> | null = null;

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim();
}

export async function loadMoveKitExercises(): Promise<MoveKitExercise[]> {
  if (cachedCatalog) return cachedCatalog;
  if (loadPromise) return loadPromise;

  const base = import.meta.env.BASE_URL || '/';
  const url = `${base}data/movekit-exercises-es.json`;

  loadPromise = fetch(url)
    .then(async (res) => {
      if (!res.ok) {
        throw new Error(`No se pudo cargar el catálogo de ejercicios (${res.status}).`);
      }
      const data = (await res.json()) as MoveKitCatalogFile;
      cachedCatalog = Array.isArray(data.exercises) ? data.exercises : [];
      byIdMap = new Map(cachedCatalog.map((ex) => [ex.id, ex]));
      bySlugMap = new Map(cachedCatalog.map((ex) => [ex.slug, ex]));
      return cachedCatalog;
    })
    .catch((err) => {
      loadPromise = null;
      throw err;
    });

  return loadPromise;
}

export function getMoveKitExerciseById(id: string): MoveKitExercise | undefined {
  return byIdMap?.get(id);
}

export function findMoveKitForCatalogItem(
  item: Pick<ExerciseCatalogItem, 'id' | 'externalId' | 'name'>,
  catalog: MoveKitExercise[] | null = cachedCatalog,
): MoveKitExercise | undefined {
  if (byIdMap?.has(item.id)) return byIdMap.get(item.id);
  if (item.externalId && bySlugMap?.has(item.externalId)) {
    return bySlugMap.get(item.externalId);
  }
  if (!catalog) return undefined;
  const target = normalizeText(item.name);
  if (!target) return undefined;
  return catalog.find(
    (ex) =>
      normalizeText(ex.name) === target ||
      normalizeText(ex.nameEn) === target ||
      (ex.aliases ?? []).some((a) => normalizeText(a) === target),
  );
}

export function moveKitToCatalogItem(
  ex: MoveKitExercise,
  defaultRestSec = 90,
): ExerciseCatalogItem {
  return {
    id: ex.id,
    name: ex.name,
    muscleGroup: ex.muscleGroup,
    equipment: ex.equipment.join(', ') || undefined,
    defaultRestSec,
    isCustom: false,
    source: 'movekit',
    externalId: ex.slug,
    description: ex.description,
    posterUrl: ex.poster,
    previewUrl: ex.preview,
    secondaryMuscles: ex.secondaryMuscles,
  };
}

export function searchMoveKitExercises(
  exercises: MoveKitExercise[],
  query: string,
  muscleFilter: MuscleGroup | 'all',
  equipmentFilter = 'all',
): MoveKitExercise[] {
  const tokens = normalizeText(query)
    .split(/\s+/)
    .filter(Boolean);

  return exercises.filter((ex) => {
    if (muscleFilter !== 'all' && ex.muscleGroup !== muscleFilter) {
      return false;
    }
    if (
      equipmentFilter !== 'all' &&
      !ex.equipment.some((eq) => eq === equipmentFilter)
    ) {
      return false;
    }
    if (tokens.length === 0) return true;

    const haystack = normalizeText(
      [
        ex.name,
        ex.nameEn,
        ...(ex.aliases ?? []),
        ...ex.primaryMuscles,
        ...ex.secondaryMuscles,
        ...ex.equipment,
        ...ex.patterns,
      ].join(' '),
    );
    return tokens.every((t) => haystack.includes(t));
  });
}

export const DIFFICULTY_LABELS_ES: Record<string, string> = {
  beginner: 'Principiante',
  intermediate: 'Intermedio',
  advanced: 'Avanzado',
};

export const MECHANIC_LABELS_ES: Record<string, string> = {
  compound: 'Compuesto',
  isolation: 'Aislado',
};
