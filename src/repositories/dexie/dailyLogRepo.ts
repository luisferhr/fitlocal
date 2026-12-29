import { db } from '../../db/dexie';
import type { DailyLog } from '../../domain/types';
import type { IDailyLogRepository } from '../interfaces';

export class DexieDailyLogRepository implements IDailyLogRepository {
  async getByDate(date: string): Promise<DailyLog | undefined> {
    return db.dailyLogs.get(date);
  }

  async getOrCreate(date: string): Promise<DailyLog> {
    const existing = await db.dailyLogs.get(date);
    if (existing) return existing;
    const created: DailyLog = {
      date,
      shift: 'morning',
      steps: 0,
      stepsClosed: false,
      creatineTaken: false,
      waterDone: false,
      updatedAt: new Date().toISOString(),
    };
    await db.dailyLogs.put(created);
    return created;
  }

  async upsert(log: DailyLog): Promise<void> {
    await db.dailyLogs.put({
      ...log,
      updatedAt: new Date().toISOString(),
    });
  }

  async update(
    date: string,
    patch: Partial<Omit<DailyLog, 'date'>>,
  ): Promise<DailyLog> {
    const current = await this.getOrCreate(date);
    const updated: DailyLog = {
      ...current,
      ...patch,
      date,
      updatedAt: new Date().toISOString(),
    };
    await db.dailyLogs.put(updated);
    return updated;
  }

  async getRange(startDate: string, endDate: string): Promise<DailyLog[]> {
    return db.dailyLogs
      .where('date')
      .between(startDate, endDate, true, true)
      .sortBy('date');
  }
}
