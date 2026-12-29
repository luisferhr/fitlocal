import { db } from '../../db/dexie';
import type { BodyMeasurement } from '../../domain/types';
import type { IBodyMeasurementRepository } from '../interfaces';

export class DexieBodyMeasurementRepository implements IBodyMeasurementRepository {
  async getAll(): Promise<BodyMeasurement[]> {
    const all = await db.bodyMeasurements.toArray();
    return all.sort((a, b) =>
      a.date === b.date
        ? a.createdAt.localeCompare(b.createdAt)
        : a.date.localeCompare(b.date),
    );
  }

  async getLatest(): Promise<BodyMeasurement | undefined> {
    const all = await this.getAll();
    return all.length > 0 ? all[all.length - 1] : undefined;
  }

  async getLatestOnOrBefore(date: string): Promise<BodyMeasurement | undefined> {
    const all = await this.getAll();
    for (let i = all.length - 1; i >= 0; i -= 1) {
      if (all[i].date <= date) return all[i];
    }
    return undefined;
  }

  async getByRange(
    startDate: string,
    endDate: string,
  ): Promise<BodyMeasurement[]> {
    return db.bodyMeasurements
      .where('date')
      .between(startDate, endDate, true, true)
      .sortBy('date');
  }

  async save(measurement: BodyMeasurement): Promise<void> {
    await db.bodyMeasurements.put(measurement);
  }

  async delete(id: string): Promise<void> {
    await db.bodyMeasurements.delete(id);
  }
}
