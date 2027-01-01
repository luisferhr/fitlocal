import type {
  BodyMeasurement,
  CardioSession,
  DailyLog,
  ExerciseCatalogItem,
  FastingSession,
  FitLocalBackup,
  FoodItem,
  MealBlockId,
  MealEntry,
  MealTemplate,
  UserProfile,
  WorkoutSession,
  WorkoutSet,
  WorkoutTemplate,
} from '../domain/types';

export interface IProfileRepository {
  get(): Promise<UserProfile>;
  update(patch: Partial<Omit<UserProfile, 'id'>>): Promise<UserProfile>;
  markBackupCompleted(timestampIso?: string): Promise<void>;
}

export interface IDailyLogRepository {
  getByDate(date: string): Promise<DailyLog | undefined>;
  getOrCreate(date: string): Promise<DailyLog>;
  upsert(log: DailyLog): Promise<void>;
  update(date: string, patch: Partial<Omit<DailyLog, 'date'>>): Promise<DailyLog>;
  getRange(startDate: string, endDate: string): Promise<DailyLog[]>;
}

export interface IFoodRepository {
  getAll(): Promise<FoodItem[]>;
  searchLocal(query: string, limit?: number): Promise<FoodItem[]>;
  getByBarcode(barcode: string): Promise<FoodItem | undefined>;
  getById(id: string): Promise<FoodItem | undefined>;
  upsert(food: FoodItem): Promise<void>;
  incrementUseCount(id: string): Promise<void>;
  toggleFavorite(id: string): Promise<boolean>;
  delete(id: string): Promise<void>;
}

export interface IMealRepository {
  getEntriesByDate(date: string): Promise<MealEntry[]>;
  getEntriesByRange(startDate: string, endDate: string): Promise<MealEntry[]>;
  addEntry(entry: MealEntry): Promise<void>;
  addEntriesBulk(entries: MealEntry[]): Promise<void>;
  updateEntry(id: string, patch: Partial<Omit<MealEntry, 'id'>>): Promise<void>;
  deleteEntry(id: string): Promise<void>;
  copyBlockFromDate(
    sourceDate: string,
    targetDate: string,
    blockId?: MealBlockId,
  ): Promise<MealEntry[]>;

  getTemplates(): Promise<MealTemplate[]>;
  saveTemplate(template: MealTemplate): Promise<void>;
  deleteTemplate(id: string): Promise<void>;
}

export interface IWorkoutRepository {
  // Exercises catalog
  getExercises(): Promise<ExerciseCatalogItem[]>;
  saveExercise(exercise: ExerciseCatalogItem): Promise<void>;
  deleteExercise(id: string): Promise<void>;

  // Routines / templates
  getTemplates(): Promise<WorkoutTemplate[]>;
  saveTemplate(template: WorkoutTemplate): Promise<void>;
  deleteTemplate(id: string): Promise<void>;

  // Sessions
  getSessionById(id: string): Promise<WorkoutSession | undefined>;
  getSessionsByDate(date: string): Promise<WorkoutSession[]>;
  getSessionsByRange(startDate: string, endDate: string): Promise<WorkoutSession[]>;
  getActiveSession(): Promise<WorkoutSession | undefined>;
  saveSession(session: WorkoutSession): Promise<void>;
  deleteSession(id: string): Promise<void>;

  // Sets & progression
  getSetsBySession(sessionId: string): Promise<WorkoutSet[]>;
  getSetsByDate(date: string): Promise<WorkoutSet[]>;
  getSetsByRange(startDate: string, endDate: string): Promise<WorkoutSet[]>;
  getSetsByExercise(exerciseId: string): Promise<WorkoutSet[]>;
  getLastCompletedSetsForExercise(
    exerciseId: string,
    beforeSessionId?: string,
  ): Promise<WorkoutSet[]>;
  getBestRecordsForExercise(
    exerciseId: string,
    excludeSetId?: string,
  ): Promise<{ maxWeightKg: number; maxEstimated1RM: number }>;
  saveSet(set: WorkoutSet): Promise<void>;
  saveSetsBulk(sets: WorkoutSet[]): Promise<void>;
  deleteSet(id: string): Promise<void>;
}

export interface ICardioRepository {
  getByDate(date: string): Promise<CardioSession[]>;
  getByRange(startDate: string, endDate: string): Promise<CardioSession[]>;
  save(session: CardioSession): Promise<void>;
  delete(id: string): Promise<void>;
}

export interface IBodyMeasurementRepository {
  getAll(): Promise<BodyMeasurement[]>;
  getLatest(): Promise<BodyMeasurement | undefined>;
  getLatestOnOrBefore(date: string): Promise<BodyMeasurement | undefined>;
  getByRange(startDate: string, endDate: string): Promise<BodyMeasurement[]>;
  save(measurement: BodyMeasurement): Promise<void>;
  delete(id: string): Promise<void>;
}

export interface IFastingRepository {
  getAll(): Promise<FastingSession[]>;
  getActive(): Promise<FastingSession | undefined>;
  save(session: FastingSession): Promise<void>;
  delete(id: string): Promise<void>;
}

export type BackupRestoreMode = 'replace' | 'merge';

export interface IBackupRepository {
  exportFullBackup(): Promise<FitLocalBackup>;
  importBackup(backup: FitLocalBackup, mode: BackupRestoreMode): Promise<void>;
  hasDemoData(): Promise<boolean>;
  clearDemoData(): Promise<void>;
}

export interface FitLocalRepositories {
  profile: IProfileRepository;
  dailyLogs: IDailyLogRepository;
  foods: IFoodRepository;
  meals: IMealRepository;
  workouts: IWorkoutRepository;
  cardio: ICardioRepository;
  measurements: IBodyMeasurementRepository;
  fasting: IFastingRepository;
  backup: IBackupRepository;
}
