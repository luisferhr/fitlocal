import { db } from '../../db/dexie';
import { createDefaultProfile } from '../../domain/defaults';
import type { UserProfile } from '../../domain/types';
import type { IProfileRepository } from '../interfaces';

export class DexieProfileRepository implements IProfileRepository {
  async get(): Promise<UserProfile> {
    const existing = await db.userProfile.get('default');
    if (existing) return existing;
    const fallback = createDefaultProfile();
    await db.userProfile.put(fallback);
    return fallback;
  }

  async update(patch: Partial<Omit<UserProfile, 'id'>>): Promise<UserProfile> {
    const current = await this.get();
    const updated: UserProfile = {
      ...current,
      ...patch,
      metValues: patch.metValues
        ? { ...current.metValues, ...patch.metValues }
        : current.metValues,
      id: 'default',
      updatedAt: new Date().toISOString(),
    };
    await db.userProfile.put(updated);
    return updated;
  }

  async markBackupCompleted(timestampIso = new Date().toISOString()): Promise<void> {
    await this.update({ lastBackupAt: timestampIso });
  }
}
