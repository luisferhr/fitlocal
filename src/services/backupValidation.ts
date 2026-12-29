import type { FitLocalBackup } from '../domain/types';

export interface BackupValidationResult {
  valid: boolean;
  error?: string;
  backup?: FitLocalBackup;
  counts?: {
    dailyLogs: number;
    foods: number;
    mealEntries: number;
    mealTemplates: number;
    workoutSessions: number;
    workoutSets: number;
    cardioSessions: number;
    bodyMeasurements: number;
  };
}

const REQUIRED_ARRAYS = [
  'userProfile',
  'dailyLogs',
  'foods',
  'mealEntries',
  'mealTemplates',
  'exercises',
  'workoutTemplates',
  'workoutSessions',
  'workoutSets',
  'cardioSessions',
  'bodyMeasurements',
] as const;

export function validateBackupJson(rawText: string): BackupValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { valid: false, error: 'El archivo no contiene JSON válido.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, error: 'Estructura raíz inválida.' };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.app !== 'FitLocal') {
    return {
      valid: false,
      error: 'Este archivo no parece ser un respaldo generado por FitLocal.',
    };
  }

  if (typeof obj.schemaVersion !== 'number' || obj.schemaVersion < 1) {
    return { valid: false, error: 'Versión de esquema no reconocida.' };
  }

  if (!obj.data || typeof obj.data !== 'object') {
    return { valid: false, error: 'Falta el bloque "data" en el respaldo.' };
  }

  const data = obj.data as Record<string, unknown>;
  for (const key of REQUIRED_ARRAYS) {
    if (!Array.isArray(data[key])) {
      return {
        valid: false,
        error: `Tabla faltante o corrupta en el respaldo: "${key}".`,
      };
    }
  }

  const backup = parsed as FitLocalBackup;
  return {
    valid: true,
    backup,
    counts: {
      dailyLogs: backup.data.dailyLogs.length,
      foods: backup.data.foods.length,
      mealEntries: backup.data.mealEntries.length,
      mealTemplates: backup.data.mealTemplates.length,
      workoutSessions: backup.data.workoutSessions.length,
      workoutSets: backup.data.workoutSets.length,
      cardioSessions: backup.data.cardioSessions.length,
      bodyMeasurements: backup.data.bodyMeasurements.length,
    },
  };
}
