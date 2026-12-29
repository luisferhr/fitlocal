import { db } from '../../db/dexie';
import type { FoodItem } from '../../domain/types';
import type { IFoodRepository } from '../interfaces';

export class DexieFoodRepository implements IFoodRepository {
  async getAll(): Promise<FoodItem[]> {
    const all = await db.foods.toArray();
    return sortFoodsByPriority(all);
  }

  async searchLocal(query: string, limit = 30): Promise<FoodItem[]> {
    const normalized = query.trim().toLowerCase();
    const all = await db.foods.toArray();
    const filtered = normalized
      ? all.filter(
          (item) =>
            item.name.toLowerCase().includes(normalized) ||
            (item.brand?.toLowerCase().includes(normalized) ?? false) ||
            (item.barcode?.includes(normalized) ?? false),
        )
      : all;
    return sortFoodsByPriority(filtered).slice(0, limit);
  }

  async getByBarcode(barcode: string): Promise<FoodItem | undefined> {
    return db.foods.where('barcode').equals(barcode.trim()).first();
  }

  async getById(id: string): Promise<FoodItem | undefined> {
    return db.foods.get(id);
  }

  async upsert(food: FoodItem): Promise<void> {
    await db.foods.put({
      ...food,
      updatedAt: new Date().toISOString(),
    });
  }

  async incrementUseCount(id: string): Promise<void> {
    const item = await db.foods.get(id);
    if (!item) return;
    await db.foods.put({
      ...item,
      useCount: (item.useCount || 0) + 1,
      updatedAt: new Date().toISOString(),
    });
  }

  async toggleFavorite(id: string): Promise<boolean> {
    const item = await db.foods.get(id);
    if (!item) return false;
    const next = !item.isFavorite;
    await db.foods.put({
      ...item,
      isFavorite: next,
      updatedAt: new Date().toISOString(),
    });
    return next;
  }

  async delete(id: string): Promise<void> {
    await db.foods.delete(id);
  }
}

function sortFoodsByPriority(items: FoodItem[]): FoodItem[] {
  return [...items].sort((a, b) => {
    if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
    if (a.useCount !== b.useCount) return b.useCount - a.useCount;
    return a.name.localeCompare(b.name, 'es');
  });
}
