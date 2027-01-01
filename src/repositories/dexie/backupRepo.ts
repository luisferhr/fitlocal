import { db, FITLOCAL_SCHEMA_VERSION } from '../../db/dexie';
import type { FitLocalBackup } from '../../domain/types';
import type { BackupRestoreMode, IBackupRepository } from '../interfaces';

export class DexieBackupRepository implements IBackupRepository {
  async exportFullBackup(): Promise<FitLocalBackup> {
    const [
      userProfile,
      dailyLogs,
      foods,
      mealEntries,
      mealTemplates,
      exercises,
      workoutTemplates,
      workoutSessions,
      workoutSets,
      cardioSessions,
      bodyMeasurements,
      fastingSessions,
    ] = await Promise.all([
      db.userProfile.toArray(),
      db.dailyLogs.toArray(),
      db.foods.toArray(),
      db.mealEntries.toArray(),
      db.mealTemplates.toArray(),
      db.exercises.toArray(),
      db.workoutTemplates.toArray(),
      db.workoutSessions.toArray(),
      db.workoutSets.toArray(),
      db.cardioSessions.toArray(),
      db.bodyMeasurements.toArray(),
      db.fastingSessions.toArray(),
    ]);

    return {
      schemaVersion: FITLOCAL_SCHEMA_VERSION,
      app: 'FitLocal',
      exportedAt: new Date().toISOString(),
      data: {
        userProfile,
        dailyLogs,
        foods,
        mealEntries,
        mealTemplates,
        exercises,
        workoutTemplates,
        workoutSessions,
        workoutSets,
        cardioSessions,
        bodyMeasurements,
        fastingSessions,
      },
    };
  }

  async importBackup(
    backup: FitLocalBackup,
    mode: BackupRestoreMode,
  ): Promise<void> {
    const tables = [
      db.userProfile,
      db.dailyLogs,
      db.foods,
      db.mealEntries,
      db.mealTemplates,
      db.exercises,
      db.workoutTemplates,
      db.workoutSessions,
      db.workoutSets,
      db.cardioSessions,
      db.bodyMeasurements,
      db.fastingSessions,
    ];

    await db.transaction('rw', tables, async () => {
      if (mode === 'replace') {
        await Promise.all(tables.map((t) => t.clear()));
      }

      const d = backup.data;
      if (d.userProfile?.length) await db.userProfile.bulkPut(d.userProfile);
      if (d.dailyLogs?.length) await db.dailyLogs.bulkPut(d.dailyLogs);
      if (d.foods?.length) await db.foods.bulkPut(d.foods);
      if (d.mealEntries?.length) await db.mealEntries.bulkPut(d.mealEntries);
      if (d.mealTemplates?.length) await db.mealTemplates.bulkPut(d.mealTemplates);
      if (d.exercises?.length) await db.exercises.bulkPut(d.exercises);
      if (d.workoutTemplates?.length)
        await db.workoutTemplates.bulkPut(d.workoutTemplates);
      if (d.workoutSessions?.length)
        await db.workoutSessions.bulkPut(d.workoutSessions);
      if (d.workoutSets?.length) await db.workoutSets.bulkPut(d.workoutSets);
      if (d.cardioSessions?.length)
        await db.cardioSessions.bulkPut(d.cardioSessions);
      if (d.bodyMeasurements?.length)
        await db.bodyMeasurements.bulkPut(d.bodyMeasurements);
      if (d.fastingSessions?.length)
        await db.fastingSessions.bulkPut(d.fastingSessions);
    });
  }

  async hasDemoData(): Promise<boolean> {
    const [logs, meals, workouts, cardio, measurements] = await Promise.all([
      db.dailyLogs.filter((r) => r.isDemo === true).count(),
      db.mealEntries.filter((r) => r.isDemo === true).count(),
      db.workoutSessions.filter((r) => r.isDemo === true).count(),
      db.cardioSessions.filter((r) => r.isDemo === true).count(),
      db.bodyMeasurements.filter((r) => r.isDemo === true).count(),
    ]);
    return logs + meals + workouts + cardio + measurements > 0;
  }

  async clearDemoData(): Promise<void> {
    await db.transaction(
      'rw',
      [
        db.dailyLogs,
        db.mealEntries,
        db.workoutSessions,
        db.workoutSets,
        db.cardioSessions,
        db.bodyMeasurements,
      ],
      async () => {
        await Promise.all([
          db.dailyLogs.filter((r) => r.isDemo === true).delete(),
          db.mealEntries.filter((r) => r.isDemo === true).delete(),
          db.workoutSessions.filter((r) => r.isDemo === true).delete(),
          db.workoutSets.filter((r) => r.isDemo === true).delete(),
          db.cardioSessions.filter((r) => r.isDemo === true).delete(),
          db.bodyMeasurements.filter((r) => r.isDemo === true).delete(),
        ]);
      },
    );
  }
}
