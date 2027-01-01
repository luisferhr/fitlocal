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

  constructor() {
    super(FITLOCAL_DB_NAME);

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

export const db = new FitLocalDatabase();
