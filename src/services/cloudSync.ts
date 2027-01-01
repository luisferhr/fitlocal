import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  db,
  FITLOCAL_SCHEMA_VERSION,
  runWithoutSyncTracking,
  subscribeLocalDbChanges,
  type TrackedTableName,
} from '../db/dexie';
import type {
  BodyMeasurement,
  CardioSession,
  DailyLog,
  ExerciseCatalogItem,
  FastingSession,
  FoodItem,
  MealEntry,
  MealTemplate,
  UserProfile,
  WorkoutSession,
  WorkoutSet,
  WorkoutTemplate,
} from '../domain/types';
import {
  applySyncedApiKeys,
  getStoredApiKeys,
  subscribeApiKeyChanges,
  type ApiKeysState,
} from './apiKeys';
import { firestoreDb, OperationType } from './firebase';

export type SyncChunkId =
  | 'profile'
  | 'dailyLogs'
  | 'foods'
  | 'meals'
  | 'workouts'
  | 'measurements'
  | 'fasting'
  | 'apiKeys';

const ALL_CHUNKS: ReadonlyArray<SyncChunkId> = [
  'profile',
  'dailyLogs',
  'foods',
  'meals',
  'workouts',
  'measurements',
  'fasting',
  'apiKeys',
];

const TABLE_TO_CHUNK: Record<TrackedTableName, SyncChunkId> = {
  userProfile: 'profile',
  dailyLogs: 'dailyLogs',
  foods: 'foods',
  mealEntries: 'meals',
  mealTemplates: 'meals',
  exercises: 'workouts',
  workoutTemplates: 'workouts',
  workoutSessions: 'workouts',
  workoutSets: 'workouts',
  cardioSessions: 'workouts',
  bodyMeasurements: 'measurements',
  fastingSessions: 'fasting',
};

const MAX_PAYLOAD_BYTES = 500_000;
const DEBOUNCE_MS = 1_200;

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

export interface CloudSyncState {
  status: SyncStatus;
  lastSyncedAt: string | null;
  pendingCount: number;
  errorMessage: string | null;
}

interface ChunkPayloads {
  profile: { userProfile: UserProfile[] };
  dailyLogs: { dailyLogs: DailyLog[] };
  foods: { foods: FoodItem[] };
  meals: { mealEntries: MealEntry[]; mealTemplates: MealTemplate[] };
  workouts: {
    exercises: ExerciseCatalogItem[];
    workoutTemplates: WorkoutTemplate[];
    workoutSessions: WorkoutSession[];
    workoutSets: WorkoutSet[];
    cardioSessions: CardioSession[];
  };
  measurements: { bodyMeasurements: BodyMeasurement[] };
  fasting: { fastingSessions: FastingSession[] };
  apiKeys: ApiKeysState;
}

interface RemoteChunkDoc {
  uid: string;
  chunkId: SyncChunkId;
  payloadJson: string;
  deviceId: string;
  clientUpdatedAtMs: number;
  schemaVersion: number;
}

type SyncStateListener = (state: CloudSyncState) => void;

const stateListeners = new Set<SyncStateListener>();
let currentState: CloudSyncState = {
  status: 'idle',
  lastSyncedAt: null,
  pendingCount: 0,
  errorMessage: null,
};

let activeUid: string | null = null;
let unsubSnapshot: Unsubscribe | null = null;
let unsubDbChanges: (() => void) | null = null;
let unsubApiKeys: (() => void) | null = null;
let onlineHandler: (() => void) | null = null;
let offlineHandler: (() => void) | null = null;
let flushTimer: number | null = null;
let isFlushing = false;
const dirtyChunks = new Set<SyncChunkId>();
const lastAppliedRemoteMs: Partial<Record<SyncChunkId, number>> = {};

function updateState(partial: Partial<CloudSyncState>): void {
  currentState = { ...currentState, ...partial };
  for (const listener of stateListeners) {
    listener(currentState);
  }
}

export function getSyncState(): CloudSyncState {
  return currentState;
}

export function subscribeSyncState(listener: SyncStateListener): () => void {
  stateListeners.add(listener);
  listener(currentState);
  return () => {
    stateListeners.delete(listener);
  };
}

function getDeviceId(): string {
  const key = 'fitlocal_sync_device_id';
  try {
    const existing = window.localStorage.getItem(key);
    if (existing && existing.length <= 64) return existing;
    const generated =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(key, generated);
    return generated;
  } catch {
    return `dev-${Date.now()}`;
  }
}

function getSyncMetaKey(uid: string): string {
  return `fitlocal_sync_meta_${uid}`;
}

interface StoredSyncMeta {
  lastSyncedAt: string | null;
  appliedMs: Partial<Record<SyncChunkId, number>>;
  dirty: SyncChunkId[];
}

function loadSyncMeta(uid: string): StoredSyncMeta {
  try {
    const raw = window.localStorage.getItem(getSyncMetaKey(uid));
    if (!raw) return { lastSyncedAt: null, appliedMs: {}, dirty: [] };
    const parsed = JSON.parse(raw) as Partial<StoredSyncMeta>;
    return {
      lastSyncedAt:
        typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null,
      appliedMs: parsed.appliedMs ?? {},
      dirty: Array.isArray(parsed.dirty) ? parsed.dirty : [],
    };
  } catch {
    return { lastSyncedAt: null, appliedMs: {}, dirty: [] };
  }
}

function saveSyncMeta(uid: string): void {
  try {
    const meta: StoredSyncMeta = {
      lastSyncedAt: currentState.lastSyncedAt,
      appliedMs: { ...lastAppliedRemoteMs },
      dirty: Array.from(dirtyChunks),
    };
    window.localStorage.setItem(getSyncMetaKey(uid), JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors
  }
}

async function readLocalChunk<K extends SyncChunkId>(
  chunkId: K,
): Promise<ChunkPayloads[K]> {
  switch (chunkId) {
    case 'profile':
      return {
        userProfile: await db.userProfile.toArray(),
      } as ChunkPayloads[K];
    case 'dailyLogs':
      return {
        dailyLogs: await db.dailyLogs.toArray(),
      } as ChunkPayloads[K];
    case 'foods':
      return {
        foods: await db.foods.toArray(),
      } as ChunkPayloads[K];
    case 'meals': {
      const [mealEntries, mealTemplates] = await Promise.all([
        db.mealEntries.toArray(),
        db.mealTemplates.toArray(),
      ]);
      return { mealEntries, mealTemplates } as ChunkPayloads[K];
    }
    case 'workouts': {
      const [
        exercises,
        workoutTemplates,
        workoutSessions,
        workoutSets,
        cardioSessions,
      ] = await Promise.all([
        db.exercises.toArray(),
        db.workoutTemplates.toArray(),
        db.workoutSessions.toArray(),
        db.workoutSets.toArray(),
        db.cardioSessions.toArray(),
      ]);
      return {
        exercises,
        workoutTemplates,
        workoutSessions,
        workoutSets,
        cardioSessions,
      } as ChunkPayloads[K];
    }
    case 'measurements':
      return {
        bodyMeasurements: await db.bodyMeasurements.toArray(),
      } as ChunkPayloads[K];
    case 'fasting':
      return {
        fastingSessions: await db.fastingSessions.toArray(),
      } as ChunkPayloads[K];
    case 'apiKeys':
      return getStoredApiKeys() as ChunkPayloads[K];
  }
}

async function writeLocalChunk<K extends SyncChunkId>(
  chunkId: K,
  payload: ChunkPayloads[K],
): Promise<void> {
  await runWithoutSyncTracking(async () => {
    switch (chunkId) {
      case 'profile': {
        const rows = (payload as ChunkPayloads['profile']).userProfile ?? [];
        if (rows.length > 0) {
          await db.transaction('rw', db.userProfile, async () => {
            await db.userProfile.clear();
            await db.userProfile.bulkPut(rows);
          });
        }
        break;
      }
      case 'dailyLogs': {
        const rows = (payload as ChunkPayloads['dailyLogs']).dailyLogs ?? [];
        await db.transaction('rw', db.dailyLogs, async () => {
          await db.dailyLogs.clear();
          if (rows.length > 0) await db.dailyLogs.bulkPut(rows);
        });
        break;
      }
      case 'foods': {
        const rows = (payload as ChunkPayloads['foods']).foods ?? [];
        if (rows.length > 0) {
          await db.transaction('rw', db.foods, async () => {
            await db.foods.clear();
            await db.foods.bulkPut(rows);
          });
        }
        break;
      }
      case 'meals': {
        const p = payload as ChunkPayloads['meals'];
        await db.transaction('rw', [db.mealEntries, db.mealTemplates], async () => {
          await db.mealEntries.clear();
          await db.mealTemplates.clear();
          if (p.mealEntries?.length) await db.mealEntries.bulkPut(p.mealEntries);
          if (p.mealTemplates?.length)
            await db.mealTemplates.bulkPut(p.mealTemplates);
        });
        break;
      }
      case 'workouts': {
        const p = payload as ChunkPayloads['workouts'];
        await db.transaction(
          'rw',
          [
            db.exercises,
            db.workoutTemplates,
            db.workoutSessions,
            db.workoutSets,
            db.cardioSessions,
          ],
          async () => {
            if (p.exercises?.length) {
              await db.exercises.clear();
              await db.exercises.bulkPut(p.exercises);
            }
            if (p.workoutTemplates?.length) {
              await db.workoutTemplates.clear();
              await db.workoutTemplates.bulkPut(p.workoutTemplates);
            }
            await db.workoutSessions.clear();
            if (p.workoutSessions?.length)
              await db.workoutSessions.bulkPut(p.workoutSessions);
            await db.workoutSets.clear();
            if (p.workoutSets?.length)
              await db.workoutSets.bulkPut(p.workoutSets);
            await db.cardioSessions.clear();
            if (p.cardioSessions?.length)
              await db.cardioSessions.bulkPut(p.cardioSessions);
          },
        );
        break;
      }
      case 'measurements': {
        const rows =
          (payload as ChunkPayloads['measurements']).bodyMeasurements ?? [];
        await db.transaction('rw', db.bodyMeasurements, async () => {
          await db.bodyMeasurements.clear();
          if (rows.length > 0) await db.bodyMeasurements.bulkPut(rows);
        });
        break;
      }
      case 'fasting': {
        const rows =
          (payload as ChunkPayloads['fasting']).fastingSessions ?? [];
        await db.transaction('rw', db.fastingSessions, async () => {
          await db.fastingSessions.clear();
          if (rows.length > 0) await db.fastingSessions.bulkPut(rows);
        });
        break;
      }
      case 'apiKeys': {
        const p = payload as ChunkPayloads['apiKeys'];
        applySyncedApiKeys(p);
        break;
      }
    }
  });
}

function isUntouchedInitialMeasurement(m: BodyMeasurement): boolean {
  return (
    m.id === 'meas-initial' &&
    m.notes === 'Registro inicial (editable en Ajustes)' &&
    m.muscleMassKg == null &&
    m.bmi == null &&
    m.bicepsCm == null &&
    m.waistCm == null
  );
}

function hasMeaningfulLocalData<K extends SyncChunkId>(
  chunkId: K,
  payload: ChunkPayloads[K],
): boolean {
  switch (chunkId) {
    case 'measurements': {
      const rows = (payload as ChunkPayloads['measurements']).bodyMeasurements;
      return rows.some((m) => !isUntouchedInitialMeasurement(m));
    }
    case 'meals': {
      const p = payload as ChunkPayloads['meals'];
      return p.mealEntries.length > 0 || p.mealTemplates.length > 0;
    }
    case 'dailyLogs':
      return (payload as ChunkPayloads['dailyLogs']).dailyLogs.length > 0;
    case 'fasting':
      return (payload as ChunkPayloads['fasting']).fastingSessions.length > 0;
    case 'workouts': {
      const p = payload as ChunkPayloads['workouts'];
      return (
        p.workoutSessions.length > 0 ||
        p.workoutSets.length > 0 ||
        p.cardioSessions.length > 0 ||
        p.exercises.some((e) => e.isCustom)
      );
    }
    case 'foods': {
      const rows = (payload as ChunkPayloads['foods']).foods;
      return rows.some(
        (f) => f.source !== 'local' || !f.id.startsWith('food-'),
      );
    }
    case 'profile': {
      const rows = (payload as ChunkPayloads['profile']).userProfile;
      return rows.length > 0 && rows[0].lastBackupAt !== null;
    }
    case 'apiKeys': {
      const p = payload as ChunkPayloads['apiKeys'];
      return Boolean(p.geminiApiKey.trim() || p.usdaApiKey.trim());
    }
  }
}

function mergeByKey<T extends object>(
  localRows: T[],
  remoteRows: T[],
  keyFn: (row: T) => string,
  tsFn?: (row: T) => string,
): T[] {
  const map = new Map<string, T>();
  for (const r of remoteRows) {
    map.set(keyFn(r), r);
  }
  for (const l of localRows) {
    const k = keyFn(l);
    const existing = map.get(k);
    if (!existing) {
      map.set(k, l);
    } else if (tsFn && tsFn(l) > tsFn(existing)) {
      map.set(k, l);
    }
  }
  return Array.from(map.values());
}

function mergeFirstSyncChunk<K extends SyncChunkId>(
  chunkId: K,
  localPayload: ChunkPayloads[K],
  remotePayload: ChunkPayloads[K],
): { merged: ChunkPayloads[K]; needsPush: boolean } {
  // If local has no meaningful user data (only fresh seed), remote wins cleanly
  if (!hasMeaningfulLocalData(chunkId, localPayload)) {
    return { merged: remotePayload, needsPush: false };
  }

  switch (chunkId) {
    case 'measurements': {
      const l = (localPayload as ChunkPayloads['measurements']).bodyMeasurements;
      const r = (remotePayload as ChunkPayloads['measurements']).bodyMeasurements;
      let merged = mergeByKey(
        l,
        r,
        (m) => m.id,
        (m) => m.createdAt,
      );
      // Drop default untouched seed record if real measurements exist
      if (merged.some((m) => !isUntouchedInitialMeasurement(m))) {
        merged = merged.filter((m) => !isUntouchedInitialMeasurement(m));
      }
      return {
        merged: { bodyMeasurements: merged } as ChunkPayloads[K],
        needsPush: merged.length !== r.length,
      };
    }
    case 'meals': {
      const l = localPayload as ChunkPayloads['meals'];
      const r = remotePayload as ChunkPayloads['meals'];
      const mealEntries = mergeByKey(
        l.mealEntries,
        r.mealEntries,
        (e) => e.id,
        (e) => e.createdAt,
      );
      const mealTemplates = mergeByKey(
        l.mealTemplates,
        r.mealTemplates,
        (t) => t.id,
        (t) => t.updatedAt,
      );
      return {
        merged: { mealEntries, mealTemplates } as ChunkPayloads[K],
        needsPush:
          mealEntries.length !== r.mealEntries.length ||
          mealTemplates.length !== r.mealTemplates.length,
      };
    }
    case 'dailyLogs': {
      const l = (localPayload as ChunkPayloads['dailyLogs']).dailyLogs;
      const r = (remotePayload as ChunkPayloads['dailyLogs']).dailyLogs;
      const merged = mergeByKey(
        l,
        r,
        (d) => d.date,
        (d) => d.updatedAt,
      );
      return {
        merged: { dailyLogs: merged } as ChunkPayloads[K],
        needsPush: merged.length !== r.length,
      };
    }
    case 'fasting': {
      const l = (localPayload as ChunkPayloads['fasting']).fastingSessions;
      const r = (remotePayload as ChunkPayloads['fasting']).fastingSessions;
      const merged = mergeByKey(
        l,
        r,
        (f) => f.id,
        (f) => f.endedAt ?? f.startedAt,
      );
      return {
        merged: { fastingSessions: merged } as ChunkPayloads[K],
        needsPush: merged.length !== r.length,
      };
    }
    case 'foods': {
      const l = (localPayload as ChunkPayloads['foods']).foods;
      const r = (remotePayload as ChunkPayloads['foods']).foods;
      const merged = mergeByKey(
        l,
        r,
        (f) => f.id,
        (f) => f.updatedAt,
      );
      return {
        merged: { foods: merged } as ChunkPayloads[K],
        needsPush: merged.length !== r.length,
      };
    }
    case 'workouts': {
      const l = localPayload as ChunkPayloads['workouts'];
      const r = remotePayload as ChunkPayloads['workouts'];
      const exercises = mergeByKey(l.exercises, r.exercises, (e) => e.id);
      const workoutTemplates = mergeByKey(
        l.workoutTemplates,
        r.workoutTemplates,
        (t) => t.id,
        (t) => t.updatedAt,
      );
      const workoutSessions = mergeByKey(
        l.workoutSessions,
        r.workoutSessions,
        (s) => s.id,
        (s) => s.endedAt ?? s.startedAt,
      );
      const workoutSets = mergeByKey(
        l.workoutSets,
        r.workoutSets,
        (s) => s.id,
        (s) => s.completedAt ?? s.date,
      );
      const cardioSessions = mergeByKey(
        l.cardioSessions,
        r.cardioSessions,
        (c) => c.id,
        (c) => c.createdAt,
      );
      return {
        merged: {
          exercises,
          workoutTemplates,
          workoutSessions,
          workoutSets,
          cardioSessions,
        } as ChunkPayloads[K],
        needsPush:
          workoutSessions.length !== r.workoutSessions.length ||
          workoutSets.length !== r.workoutSets.length ||
          cardioSessions.length !== r.cardioSessions.length,
      };
    }
    case 'profile': {
      const l = (localPayload as ChunkPayloads['profile']).userProfile[0];
      const r = (remotePayload as ChunkPayloads['profile']).userProfile[0];
      if (!r && l) {
        return { merged: localPayload, needsPush: true };
      }
      if (!l || (r && r.updatedAt >= l.updatedAt)) {
        return { merged: remotePayload, needsPush: false };
      }
      return { merged: localPayload, needsPush: true };
    }
    case 'apiKeys': {
      const l = localPayload as ChunkPayloads['apiKeys'];
      const r = remotePayload as ChunkPayloads['apiKeys'];
      const merged: ApiKeysState = {
        geminiApiKey: l.geminiApiKey.trim() || r.geminiApiKey.trim(),
        usdaApiKey: l.usdaApiKey.trim() || r.usdaApiKey.trim(),
      };
      const needsPush =
        merged.geminiApiKey !== r.geminiApiKey.trim() ||
        merged.usdaApiKey !== r.usdaApiKey.trim();
      return {
        merged: merged as ChunkPayloads[K],
        needsPush,
      };
    }
  }
}

async function uploadChunk(uid: string, chunkId: SyncChunkId): Promise<void> {
  const payload = await readLocalChunk(chunkId);
  const payloadJson = JSON.stringify(payload);
  if (payloadJson.length > MAX_PAYLOAD_BYTES) {
    throw new Error(
      `El bloque "${chunkId}" supera el límite de sincronización gratuita (500 KB).`,
    );
  }

  const nowMs = Date.now();
  const ref = doc(firestoreDb, 'userSync', uid, 'chunks', chunkId);
  await setDoc(ref, {
    uid,
    chunkId,
    payloadJson,
    deviceId: getDeviceId(),
    clientUpdatedAtMs: nowMs,
    schemaVersion: FITLOCAL_SCHEMA_VERSION,
    updatedAt: serverTimestamp(),
  });
  lastAppliedRemoteMs[chunkId] = nowMs;
}

function scheduleFlush(): void {
  if (!activeUid) return;
  if (flushTimer !== null) {
    window.clearTimeout(flushTimer);
  }
  flushTimer = window.setTimeout(() => {
    flushTimer = null;
    void flushDirtyChunks();
  }, DEBOUNCE_MS);
}

async function flushDirtyChunks(): Promise<void> {
  const uid = activeUid;
  if (!uid || isFlushing || dirtyChunks.size === 0) return;

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    updateState({
      status: 'offline',
      pendingCount: dirtyChunks.size,
      errorMessage: null,
    });
    saveSyncMeta(uid);
    return;
  }

  isFlushing = true;
  updateState({
    status: 'syncing',
    pendingCount: dirtyChunks.size,
    errorMessage: null,
  });

  const batch = Array.from(dirtyChunks);
  try {
    for (const chunkId of batch) {
      if (activeUid !== uid) return;
      await uploadChunk(uid, chunkId);
      dirtyChunks.delete(chunkId);
    }
    const nowIso = new Date().toISOString();
    updateState({
      status: 'synced',
      lastSyncedAt: nowIso,
      pendingCount: dirtyChunks.size,
      errorMessage: null,
    });
    saveSyncMeta(uid);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`CloudSync [${OperationType.WRITE}] error:`, msg);
    updateState({
      status:
        typeof navigator !== 'undefined' && !navigator.onLine
          ? 'offline'
          : 'error',
      pendingCount: dirtyChunks.size,
      errorMessage: msg,
    });
    saveSyncMeta(uid);
  } finally {
    isFlushing = false;
    if (dirtyChunks.size > 0 && activeUid === uid && navigator.onLine) {
      scheduleFlush();
    }
  }
}

export async function startCloudSync(uid: string): Promise<void> {
  if (activeUid === uid) return;
  stopCloudSync();

  activeUid = uid;
  const meta = loadSyncMeta(uid);
  for (const k of ALL_CHUNKS) {
    if (typeof meta.appliedMs[k] === 'number') {
      lastAppliedRemoteMs[k] = meta.appliedMs[k];
    } else {
      delete lastAppliedRemoteMs[k];
    }
  }
  dirtyChunks.clear();
  for (const d of meta.dirty) {
    dirtyChunks.add(d);
  }

  updateState({
    status:
      typeof navigator !== 'undefined' && !navigator.onLine
        ? 'offline'
        : 'syncing',
    lastSyncedAt: meta.lastSyncedAt,
    pendingCount: dirtyChunks.size,
    errorMessage: null,
  });

  // Subscribe to local Dexie mutations
  unsubDbChanges = subscribeLocalDbChanges((tableName) => {
    if (activeUid !== uid) return;
    const chunkId = TABLE_TO_CHUNK[tableName];
    dirtyChunks.add(chunkId);
    updateState({ pendingCount: dirtyChunks.size });
    saveSyncMeta(uid);
    scheduleFlush();
  });

  // Subscribe to local API key saves (synced strictly under owner's private uid)
  unsubApiKeys = subscribeApiKeyChanges((_keys, isRemote) => {
    if (activeUid !== uid || isRemote) return;
    dirtyChunks.add('apiKeys');
    updateState({ pendingCount: dirtyChunks.size });
    saveSyncMeta(uid);
    scheduleFlush();
  });

  onlineHandler = () => {
    if (activeUid === uid) {
      void flushDirtyChunks();
    }
  };
  offlineHandler = () => {
    if (activeUid === uid) {
      updateState({ status: 'offline' });
    }
  };
  window.addEventListener('online', onlineHandler);
  window.addEventListener('offline', offlineHandler);

  const chunksCol = collection(firestoreDb, 'userSync', uid, 'chunks');
  const myDeviceId = getDeviceId();
  const isFirstConnectOnDevice = meta.lastSyncedAt === null;

  // Initial pull & smart seed-aware merge
  try {
    const snap = await getDocs(chunksCol);
    if (activeUid !== uid) return;

    const remoteMap = new Map<SyncChunkId, RemoteChunkDoc>();
    for (const d of snap.docs) {
      const data = d.data() as RemoteChunkDoc;
      if (ALL_CHUNKS.includes(data.chunkId)) {
        remoteMap.set(data.chunkId, data);
      }
    }

    let anyLocalRealData = false;
    for (const chunkId of ALL_CHUNKS) {
      const localPayload = await readLocalChunk(chunkId);
      const localHasReal = hasMeaningfulLocalData(chunkId, localPayload);
      if (localHasReal) anyLocalRealData = true;

      const remoteDoc = remoteMap.get(chunkId);
      if (remoteDoc) {
        try {
          const remotePayload = JSON.parse(
            remoteDoc.payloadJson,
          ) as ChunkPayloads[typeof chunkId];
          const prevApplied = lastAppliedRemoteMs[chunkId] ?? 0;

          if (isFirstConnectOnDevice) {
            const { merged, needsPush } = mergeFirstSyncChunk(
              chunkId,
              localPayload,
              remotePayload,
            );
            await writeLocalChunk(chunkId, merged);
            lastAppliedRemoteMs[chunkId] = remoteDoc.clientUpdatedAtMs;
            if (needsPush) {
              dirtyChunks.add(chunkId);
            }
          } else if (
            remoteDoc.clientUpdatedAtMs > prevApplied &&
            !dirtyChunks.has(chunkId)
          ) {
            await writeLocalChunk(chunkId, remotePayload);
            lastAppliedRemoteMs[chunkId] = remoteDoc.clientUpdatedAtMs;
          }
        } catch (parseErr) {
          console.warn(`CloudSync parse error for ${chunkId}:`, parseErr);
        }
      } else if (localHasReal) {
        // Cloud doesn't have this chunk yet, and this device has real user data -> upload!
        dirtyChunks.add(chunkId);
      }
    }

    // Also upload profile if this device has any real data and cloud has no profile yet
    if (anyLocalRealData && !remoteMap.has('profile')) {
      dirtyChunks.add('profile');
    }

    if (dirtyChunks.size > 0) {
      await flushDirtyChunks();
    } else {
      updateState({
        status: 'synced',
        lastSyncedAt: new Date().toISOString(),
        pendingCount: 0,
        errorMessage: null,
      });
      saveSyncMeta(uid);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`CloudSync [${OperationType.LIST}] initial pull error:`, msg);
    updateState({
      status:
        typeof navigator !== 'undefined' && !navigator.onLine
          ? 'offline'
          : 'error',
      errorMessage: msg,
    });
  }

  // Real-time listener for updates from other devices (Phone <-> PC)
  if (activeUid !== uid) return;
  unsubSnapshot = onSnapshot(
    chunksCol,
    (snapshot) => {
      if (activeUid !== uid) return;
      void (async () => {
        let appliedAny = false;
        for (const change of snapshot.docChanges()) {
          if (change.type === 'removed') continue;
          const data = change.doc.data() as RemoteChunkDoc;
          if (!ALL_CHUNKS.includes(data.chunkId)) continue;
          if (data.deviceId === myDeviceId) continue;

          const prevApplied = lastAppliedRemoteMs[data.chunkId] ?? 0;
          if (data.clientUpdatedAtMs <= prevApplied) continue;

          try {
            const payload = JSON.parse(
              data.payloadJson,
            ) as ChunkPayloads[typeof data.chunkId];
            await writeLocalChunk(data.chunkId, payload);
            lastAppliedRemoteMs[data.chunkId] = data.clientUpdatedAtMs;
            dirtyChunks.delete(data.chunkId);
            appliedAny = true;
          } catch (err) {
            console.warn(
              `CloudSync realtime apply error for ${data.chunkId}:`,
              err,
            );
          }
        }
        if (appliedAny) {
          updateState({
            status: 'synced',
            lastSyncedAt: new Date().toISOString(),
            pendingCount: dirtyChunks.size,
            errorMessage: null,
          });
          saveSyncMeta(uid);
        }
      })();
    },
    (err) => {
      if (activeUid !== uid) return;
      updateState({
        status:
          typeof navigator !== 'undefined' && !navigator.onLine
            ? 'offline'
            : 'error',
        errorMessage: err.message,
      });
    },
  );
}

export function stopCloudSync(): void {
  if (flushTimer !== null) {
    window.clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (unsubSnapshot) {
    unsubSnapshot();
    unsubSnapshot = null;
  }
  if (unsubDbChanges) {
    unsubDbChanges();
    unsubDbChanges = null;
  }
  if (unsubApiKeys) {
    unsubApiKeys();
    unsubApiKeys = null;
  }
  if (onlineHandler) {
    window.removeEventListener('online', onlineHandler);
    onlineHandler = null;
  }
  if (offlineHandler) {
    window.removeEventListener('offline', offlineHandler);
    offlineHandler = null;
  }
  activeUid = null;
  dirtyChunks.clear();
  updateState({
    status: 'idle',
    pendingCount: 0,
    errorMessage: null,
  });
}

/**
 * Manual sync trigger (Settings -> "Sincronizar ahora"):
 * Uploads any chunks containing real data (or pending edits) and pulls remote updates.
 */
export async function syncNow(): Promise<{ ok: boolean; message: string }> {
  const uid = activeUid;
  if (!uid) {
    return { ok: false, message: 'Inicia sesión para sincronizar.' };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    updateState({ status: 'offline' });
    return { ok: false, message: 'Sin conexión a internet.' };
  }

  updateState({ status: 'syncing', errorMessage: null });

  try {
    const chunksCol = collection(firestoreDb, 'userSync', uid, 'chunks');
    const snap = await getDocs(chunksCol);
    const remoteMap = new Map<SyncChunkId, RemoteChunkDoc>();
    for (const d of snap.docs) {
      const data = d.data() as RemoteChunkDoc;
      if (ALL_CHUNKS.includes(data.chunkId)) {
        remoteMap.set(data.chunkId, data);
      }
    }

    for (const chunkId of ALL_CHUNKS) {
      const localPayload = await readLocalChunk(chunkId);
      const remoteDoc = remoteMap.get(chunkId);
      const prevApplied = lastAppliedRemoteMs[chunkId] ?? 0;

      if (dirtyChunks.has(chunkId)) {
        await uploadChunk(uid, chunkId);
        dirtyChunks.delete(chunkId);
      } else if (remoteDoc && remoteDoc.clientUpdatedAtMs > prevApplied) {
        const remotePayload = JSON.parse(
          remoteDoc.payloadJson,
        ) as ChunkPayloads[typeof chunkId];
        await writeLocalChunk(chunkId, remotePayload);
        lastAppliedRemoteMs[chunkId] = remoteDoc.clientUpdatedAtMs;
      } else if (!remoteDoc && hasMeaningfulLocalData(chunkId, localPayload)) {
        await uploadChunk(uid, chunkId);
      }
    }

    const nowIso = new Date().toISOString();
    updateState({
      status: 'synced',
      lastSyncedAt: nowIso,
      pendingCount: 0,
      errorMessage: null,
    });
    saveSyncMeta(uid);
    return { ok: true, message: 'Datos sincronizados con tu nube privada.' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    updateState({ status: 'error', errorMessage: msg });
    return { ok: false, message: `Error al sincronizar: ${msg}` };
  }
}
