import Dexie, { type EntityTable } from 'dexie';
import type {
  BodyMeasurement,
  CardioSession,
  DailyLog,
  ExerciseCatalogItem,
  FastingSession,
  FoodItem,
  MealEntry,
  MealTemplate,
  UserProfile,
  WorkoutSession,
  WorkoutSet,
  WorkoutTemplate,
} from '../domain/types';

export const FITLOCAL_DB_NAME = 'FitLocalDB';
export const FITLOCAL_SCHEMA_VERSION = 2;

export class FitLocalDatabase extends Dexie {
  userProfile!: EntityTable<UserProfile, 'id'>;
  dailyLogs!: EntityTable<DailyLog, 'date'>;
  foods!: EntityTable<FoodItem, 'id'>;
  mealEntries!: EntityTable<MealEntry, 'id'>;
  mealTemplates!: EntityTable<MealTemplate, 'id'>;
  exercises!: EntityTable<ExerciseCatalogItem, 'id'>;
  workoutTemplates!: EntityTable<WorkoutTemplate, 'id'>;
  workoutSessions!: EntityTable<WorkoutSession, 'id'>;
  workoutSets!: EntityTable<WorkoutSet, 'id'>;
  cardioSessions!: EntityTable<CardioSession, 'id'>;
  bodyMeasurements!: EntityTable<BodyMeasurement, 'id'>;
  fastingSessions!: EntityTable<FastingSession, 'id'>;

  constructor(dbName: string = FITLOCAL_DB_NAME) {
    super(dbName);

    this.version(1).stores({
      userProfile: 'id',
      dailyLogs: 'date, shift, stepsClosed',
      foods: 'id, name, barcode, source, state, isFavorite, useCount',
      mealEntries: 'id, date, blockId, [date+blockId], foodId, createdAt',
      mealTemplates: 'id, name, defaultBlockId, updatedAt',
      exercises: 'id, name, muscleGroup, isCustom',
      workoutTemplates: 'id, name, order',
      workoutSessions: 'id, date, templateId, status, startedAt',
      workoutSets: 'id, sessionId, date, exerciseId, [exerciseId+date], muscleGroup, completed',
      cardioSessions: 'id, date, type, createdAt',
      bodyMeasurements: 'id, date, createdAt',
    });

    this.version(2).stores({
      userProfile: 'id',
      dailyLogs: 'date, shift, stepsClosed',
      foods: 'id, name, barcode, source, state, isFavorite, useCount',
      mealEntries: 'id, date, blockId, [date+blockId], foodId, createdAt',
      mealTemplates: 'id, name, defaultBlockId, updatedAt',
      exercises: 'id, name, muscleGroup, isCustom',
      workoutTemplates: 'id, name, order',
      workoutSessions: 'id, date, templateId, status, startedAt',
      workoutSets: 'id, sessionId, date, exerciseId, [exerciseId+date], muscleGroup, completed',
      cardioSessions: 'id, date, type, createdAt',
      bodyMeasurements: 'id, date, createdAt',
      fastingSessions: 'id, startedAt, endedAt',
    });
  }
}

/**
 * Active per-user IndexedDB instance.
 * - Admin keeps 'FitLocalDB' so existing local history is preserved seamlessly.
 * - Every other authorized user gets an isolated 'FitLocalDB_<uid>' database.
 * Zero fitness data ever leaves the user's device.
 */
export let db = new FitLocalDatabase(FITLOCAL_DB_NAME);
let activeDbName = FITLOCAL_DB_NAME;

export function getActiveDbName(): string {
  return activeDbName;
}

export function switchUserDatabase(targetDbName: string): FitLocalDatabase {
  if (activeDbName === targetDbName) {
    return db;
  }
  try {
    db.close();
  } catch {
    // Ignore close errors
  }
  activeDbName = targetDbName;
  db = new FitLocalDatabase(targetDbName);
  return db;
}
