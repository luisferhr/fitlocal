import { db } from '../../db/dexie';
import type { FastingSession } from '../../domain/types';
import type { IFastingRepository } from '../interfaces';

export class DexieFastingRepository implements IFastingRepository {
  async getAll(): Promise<FastingSession[]> {
    const rows = await db.fastingSessions.toArray();
    return rows.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  async getActive(): Promise<FastingSession | undefined> {
    const all = await this.getAll();
    return all.find((s) => !s.endedAt);
  }

  async save(session: FastingSession): Promise<void> {
    await db.fastingSessions.put(session);
  }

  async delete(id: string): Promise<void> {
    await db.fastingSessions.delete(id);
  }
}
