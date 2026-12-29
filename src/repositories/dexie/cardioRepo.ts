import { db } from '../../db/dexie';
import type { CardioSession } from '../../domain/types';
import type { ICardioRepository } from '../interfaces';

export class DexieCardioRepository implements ICardioRepository {
  async getByDate(date: string): Promise<CardioSession[]> {
    const rows = await db.cardioSessions.where('date').equals(date).toArray();
    return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async getByRange(startDate: string, endDate: string): Promise<CardioSession[]> {
    return db.cardioSessions
      .where('date')
      .between(startDate, endDate, true, true)
      .sortBy('date');
  }

  async save(session: CardioSession): Promise<void> {
    await db.cardioSessions.put(session);
  }

  async delete(id: string): Promise<void> {
    await db.cardioSessions.delete(id);
  }
}
