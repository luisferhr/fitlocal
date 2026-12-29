import { db } from '../../db/dexie';
import type {
  ExerciseCatalogItem,
  WorkoutSession,
  WorkoutSet,
  WorkoutTemplate,
} from '../../domain/types';
import type { IWorkoutRepository } from '../interfaces';

export class DexieWorkoutRepository implements IWorkoutRepository {
  async getExercises(): Promise<ExerciseCatalogItem[]> {
    const items = await db.exercises.toArray();
    return items.sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }

  async saveExercise(exercise: ExerciseCatalogItem): Promise<void> {
    await db.exercises.put(exercise);
  }

  async deleteExercise(id: string): Promise<void> {
    await db.exercises.delete(id);
  }

  async getTemplates(): Promise<WorkoutTemplate[]> {
    return db.workoutTemplates.orderBy('order').toArray();
  }

  async saveTemplate(template: WorkoutTemplate): Promise<void> {
    await db.workoutTemplates.put({
      ...template,
      updatedAt: new Date().toISOString(),
    });
  }

  async deleteTemplate(id: string): Promise<void> {
    await db.workoutTemplates.delete(id);
  }

  async getSessionById(id: string): Promise<WorkoutSession | undefined> {
    return db.workoutSessions.get(id);
  }

  async getSessionsByDate(date: string): Promise<WorkoutSession[]> {
    return db.workoutSessions.where('date').equals(date).toArray();
  }

  async getSessionsByRange(
    startDate: string,
    endDate: string,
  ): Promise<WorkoutSession[]> {
    return db.workoutSessions
      .where('date')
      .between(startDate, endDate, true, true)
      .sortBy('date');
  }

  async getActiveSession(): Promise<WorkoutSession | undefined> {
    return db.workoutSessions.where('status').equals('in_progress').first();
  }

  async saveSession(session: WorkoutSession): Promise<void> {
    await db.workoutSessions.put(session);
  }

  async deleteSession(id: string): Promise<void> {
    await db.transaction('rw', [db.workoutSessions, db.workoutSets], async () => {
      await db.workoutSets.where('sessionId').equals(id).delete();
      await db.workoutSessions.delete(id);
    });
  }

  async getSetsBySession(sessionId: string): Promise<WorkoutSet[]> {
    const sets = await db.workoutSets.where('sessionId').equals(sessionId).toArray();
    return sets.sort((a, b) => a.setNumber - b.setNumber);
  }

  async getSetsByDate(date: string): Promise<WorkoutSet[]> {
    return db.workoutSets.where('date').equals(date).toArray();
  }

  async getSetsByRange(startDate: string, endDate: string): Promise<WorkoutSet[]> {
    return db.workoutSets
      .where('date')
      .between(startDate, endDate, true, true)
      .sortBy('date');
  }

  async getSetsByExercise(exerciseId: string): Promise<WorkoutSet[]> {
    const sets = await db.workoutSets.where('exerciseId').equals(exerciseId).toArray();
    return sets.sort((a, b) =>
      a.date === b.date ? a.setNumber - b.setNumber : a.date.localeCompare(b.date),
    );
  }

  async getLastCompletedSetsForExercise(
    exerciseId: string,
    beforeSessionId?: string,
  ): Promise<WorkoutSet[]> {
    const allSets = await db.workoutSets
      .where('exerciseId')
      .equals(exerciseId)
      .toArray();

    const completed = allSets.filter(
      (s) => s.completed && (!beforeSessionId || s.sessionId !== beforeSessionId),
    );
    if (completed.length === 0) return [];

    // Find the most recent date/session
    completed.sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      return (b.completedAt ?? '').localeCompare(a.completedAt ?? '');
    });

    const latestSessionId = completed[0].sessionId;
    return completed
      .filter((s) => s.sessionId === latestSessionId)
      .sort((a, b) => a.setNumber - b.setNumber);
  }

  async getBestRecordsForExercise(
    exerciseId: string,
    excludeSetId?: string,
  ): Promise<{ maxWeightKg: number; maxEstimated1RM: number }> {
    const sets = await db.workoutSets.where('exerciseId').equals(exerciseId).toArray();
    let maxWeightKg = 0;
    let maxEstimated1RM = 0;

    for (const s of sets) {
      if (!s.completed || s.id === excludeSetId) continue;
      if (s.weightKg > maxWeightKg) maxWeightKg = s.weightKg;
      if (s.estimated1RM > maxEstimated1RM) maxEstimated1RM = s.estimated1RM;
    }

    return { maxWeightKg, maxEstimated1RM };
  }

  async saveSet(set: WorkoutSet): Promise<void> {
    await db.workoutSets.put(set);
  }

  async saveSetsBulk(sets: WorkoutSet[]): Promise<void> {
    await db.workoutSets.bulkPut(sets);
  }

  async deleteSet(id: string): Promise<void> {
    await db.workoutSets.delete(id);
  }
}
