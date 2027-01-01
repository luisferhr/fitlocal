import { useLiveQuery } from 'dexie-react-hooks';
import type { User } from 'firebase/auth';
import { useEffect, useRef, useState } from 'react';
import { AppShell } from './components/layout/AppShell';
import { db } from './db/dexie';
import {
  requestStoragePersistence,
  type StoragePersistenceStatus,
} from './db/storagePersistence';
import { getLogicalDateKey, shiftDateKey } from './domain/logicalDate';
import type { AppTab } from './domain/types';
import { AiAssistantModal } from './features/assistant/AiAssistantModal';
import { AuthGate } from './features/auth/AuthGate';
import { MeasurementsPage } from './features/measurements/MeasurementsPage';
import { NutritionPage } from './features/nutrition/NutritionPage';
import { SettingsPage } from './features/settings/SettingsPage';
import { StatsPage } from './features/stats/StatsPage';
import { TodayPage } from './features/today/TodayPage';
import { WorkoutPage } from './features/workout/WorkoutPage';
import {
  isNativeAndroid,
  startBackgroundKeepAlive,
} from './services/androidBackground';
import {
  getSyncState,
  startCloudSync,
  stopCloudSync,
  subscribeSyncState,
  type CloudSyncState,
} from './services/cloudSync';

export function App() {
  return (
    <AuthGate>
      {({ user, isAdmin }) => (
        <AuthenticatedFitLocal key={user.uid} user={user} isAdmin={isAdmin} />
      )}
    </AuthGate>
  );
}

function AuthenticatedFitLocal({
  user,
  isAdmin,
}: {
  user: User;
  isAdmin: boolean;
}) {
  const [activeTab, setActiveTab] = useState<AppTab>('today');
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [storageStatus, setStorageStatus] =
    useState<StoragePersistenceStatus | null>(null);
  const [syncState, setSyncState] = useState<CloudSyncState>(() =>
    getSyncState(),
  );
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    getLogicalDateKey(new Date(), isAdmin ? 4 : 0),
  );
  const lastSyncedCutoffRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    requestStoragePersistence().then((persistence) => {
      if (!active) return;
      setStorageStatus(persistence);
      if (isNativeAndroid()) {
        void startBackgroundKeepAlive();
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const unsub = subscribeSyncState(setSyncState);
    void startCloudSync(user.uid);
    return () => {
      unsub();
      stopCloudSync();
    };
  }, [user.uid]);

  const profile = useLiveQuery(() => db.userProfile.get('default'), [user.uid]);
  const cutoffHour = profile?.dayCutoffHour ?? (isAdmin ? 4 : 0);
  const logicalToday = getLogicalDateKey(new Date(), cutoffHour);

  useEffect(() => {
    if (!profile) return;
    if (lastSyncedCutoffRef.current !== profile.dayCutoffHour) {
      lastSyncedCutoffRef.current = profile.dayCutoffHour;
      setSelectedDate(getLogicalDateKey(new Date(), profile.dayCutoffHour));
    }
  }, [profile?.dayCutoffHour, profile]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeTab]);

  if (!profile) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-zinc-950 text-zinc-300">
        <div className="h-9 w-9 animate-spin rounded-full border-2 border-zinc-800 border-t-emerald-400" />
        <p className="text-sm font-medium">Cargando tus registros locales…</p>
      </div>
    );
  }

  return (
    <>
      <AppShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenAssistant={() => setAssistantOpen(true)}
        selectedDate={selectedDate}
        logicalToday={logicalToday}
        dayCutoffHour={cutoffHour}
        onShiftDate={(delta) =>
          setSelectedDate((prev) => shiftDateKey(prev, delta))
        }
        onJumpToday={() => setSelectedDate(logicalToday)}
        storagePersisted={storageStatus?.persisted ?? null}
        syncState={syncState}
        userEmail={user.email}
        isAdmin={isAdmin}
      >
        {activeTab === 'today' && (
          <TodayPage
            date={selectedDate}
            profile={profile}
            onNavigate={setActiveTab}
          />
        )}
        {activeTab === 'nutrition' && (
          <NutritionPage date={selectedDate} profile={profile} />
        )}
        {activeTab === 'workout' && (
          <WorkoutPage date={selectedDate} profile={profile} />
        )}
        {activeTab === 'measurements' && (
          <MeasurementsPage logicalToday={logicalToday} profile={profile} />
        )}
        {activeTab === 'stats' && (
          <StatsPage
            logicalToday={logicalToday}
            selectedDate={selectedDate}
            profile={profile}
          />
        )}
        {activeTab === 'settings' && (
          <SettingsPage
            profile={profile}
            storageStatus={storageStatus}
            syncState={syncState}
            user={user}
            isAdmin={isAdmin}
          />
        )}
      </AppShell>

      {assistantOpen && (
        <AiAssistantModal
          selectedDate={selectedDate}
          logicalToday={logicalToday}
          onClose={() => setAssistantOpen(false)}
        />
      )}
    </>
  );
}

export default App;
