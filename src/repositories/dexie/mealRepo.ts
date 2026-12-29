import { db } from '../../db/dexie';
import type { MealBlockId, MealEntry, MealTemplate } from '../../domain/types';
import type { IMealRepository } from '../interfaces';

export class DexieMealRepository implements IMealRepository {
  async getEntriesByDate(date: string): Promise<MealEntry[]> {
    const rows = await db.mealEntries.where('date').equals(date).toArray();
    return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async getEntriesByRange(startDate: string, endDate: string): Promise<MealEntry[]> {
    return db.mealEntries
      .where('date')
      .between(startDate, endDate, true, true)
      .sortBy('date');
  }

  async addEntry(entry: MealEntry): Promise<void> {
    await db.mealEntries.put(entry);
  }

  async addEntriesBulk(entries: MealEntry[]): Promise<void> {
    await db.mealEntries.bulkPut(entries);
  }

  async updateEntry(
    id: string,
    patch: Partial<Omit<MealEntry, 'id'>>,
  ): Promise<void> {
    await db.mealEntries.update(id, patch);
  }

  async deleteEntry(id: string): Promise<void> {
    await db.mealEntries.delete(id);
  }

  async copyBlockFromDate(
    sourceDate: string,
    targetDate: string,
    blockId?: MealBlockId,
  ): Promise<MealEntry[]> {
    const sourceEntries = blockId
      ? await db.mealEntries
          .where('[date+blockId]')
          .equals([sourceDate, blockId])
          .toArray()
      : await db.mealEntries.where('date').equals(sourceDate).toArray();

    if (sourceEntries.length === 0) return [];

    const nowIso = new Date().toISOString();
    const cloned: MealEntry[] = sourceEntries.map((entry) => ({
      ...entry,
      id: crypto.randomUUID(),
      date: targetDate,
      isDemo: false,
      createdAt: nowIso,
    }));

    await db.mealEntries.bulkPut(cloned);
    return cloned;
  }

  async getTemplates(): Promise<MealTemplate[]> {
    const list = await db.mealTemplates.toArray();
    return list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async saveTemplate(template: MealTemplate): Promise<void> {
    await db.mealTemplates.put({
      ...template,
      updatedAt: new Date().toISOString(),
    });
  }

  async deleteTemplate(id: string): Promise<void> {
    await db.mealTemplates.delete(id);
  }
}
