import { useLiveQuery } from 'dexie-react-hooks';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  Bell,
  CheckCircle2,
  Cloud,
  CloudOff,
  Database,
  Download,
  FileSpreadsheet,
  KeyRound,
  LogOut,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import type { StoragePersistenceStatus } from '../../db/storagePersistence';
import type { FitLocalBackup, Sex, UserProfile } from '../../domain/types';
import { repositories } from '../../repositories';
import { DarkSelect } from '../../components/ui/DarkSelect';
import type { BackupRestoreMode } from '../../repositories/interfaces';
import {
  getBackgroundStatus,
  isNativeAndroid,
  requestBatteryOptimizationExemption,
  sendTestLocalNotification,
  startBackgroundKeepAlive,
  stopBackgroundKeepAlive,
} from '../../services/androidBackground';
import {
  getStoredApiKeys,
  saveApiKey,
  subscribeApiKeyChanges,
} from '../../services/apiKeys';
import {
  validateBackupJson,
  type BackupValidationResult,
} from '../../services/backupValidation';
import { syncNow, type CloudSyncState } from '../../services/cloudSync';
import { seedDemoData7Days } from '../../services/demoData';
import {
  downloadJsonBackup,
  exportMealsCsv,
  exportMeasurementsCsv,
  exportWorkoutsCsv,
} from '../../services/exportCsv';
import { signOutGoogle } from '../../services/firebase';
import { AdminAccessPanel } from '../admin/AdminAccessPanel';

interface SettingsPageProps {
  profile: UserProfile;
  storageStatus: StoragePersistenceStatus | null;
  syncState: CloudSyncState;
  user: FirebaseUser;
  isAdmin: boolean;
}

export function SettingsPage({
  profile,
  storageStatus,
  syncState,
  user,
  isAdmin,
}: SettingsPageProps) {
  const [form, setForm] = useState<UserProfile>(profile);
  const [syncingManual, setSyncingManual] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);

  // API keys (stored locally and synced privately only under your own account)
  const initialKeys = getStoredApiKeys();
  const [geminiKey, setGeminiKey] = useState(initialKeys.geminiApiKey);
  const [usdaKey, setUsdaKey] = useState(initialKeys.usdaApiKey);
  const [keyStatus, setKeyStatus] = useState<{
    gemini?: { ok: boolean; text: string };
    usda?: { ok: boolean; text: string };
  }>({});
  const [testingKey, setTestingKey] = useState<'gemini' | 'usda' | null>(null);

  useEffect(() => {
    setForm(profile);
  }, [profile]);

  useEffect(() => {
    return subscribeApiKeyChanges((next, isRemote) => {
      if (isRemote) {
        setGeminiKey(next.geminiApiKey);
        setUsdaKey(next.usdaApiKey);
      }
    });
  }, []);

  // Backup / Restore state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingRestore, setPendingRestore] = useState<{
    backup: FitLocalBackup;
    counts: NonNullable<BackupValidationResult['counts']>;
  } | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const hasDemoData = useLiveQuery(() => repositories.backup.hasDemoData(), []);
  const [demoBusy, setDemoBusy] = useState(false);

  function notify(msg: string) {
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage(null), 3500);
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    await repositories.profile.update({
      sex: form.sex,
      age: Number(form.age),
      heightCm: Number(form.heightCm),
      initialWeightKg: Number(form.initialWeightKg),
      initialBodyFatPct: Number(form.initialBodyFatPct),
      targetKcal: Number(form.targetKcal),
      targetKcalMin: Number(form.targetKcalMin),
      targetKcalMax: Number(form.targetKcalMax),
      targetProteinG: Number(form.targetProteinG),
      targetCarbsG: Number(form.targetCarbsG),
      targetFatG: Number(form.targetFatG),
      targetSteps: Number(form.targetSteps),
      targetCreatineG: Number(form.targetCreatineG),
      targetWaterMl: Number(form.targetWaterMl),
      weeklyFatLossMinKg: Number(form.weeklyFatLossMinKg),
      weeklyFatLossMaxKg: Number(form.weeklyFatLossMaxKg),
      defaultRestTimerSec: Number(form.defaultRestTimerSec),
      dayCutoffHour: Math.max(0, Math.min(12, Math.floor(Number(form.dayCutoffHour)))),
      stepKcalFactor: Number(form.stepKcalFactor),
      metValues: {
        weights: Number(form.metValues.weights),
        stairs: Number(form.metValues.stairs),
        running: Number(form.metValues.running),
        hiking: Number(form.metValues.hiking),
        kettlebell: Number(form.metValues.kettlebell),
        other: Number(form.metValues.other),
      },
    });
    setProfileSaved(true);
    setTimeout(() => setProfileSaved(false), 2500);
  }

  async function handleTestGemini() {
    saveApiKey('gemini', geminiKey);
    const trimmed = geminiKey.trim();
    if (!trimmed) {
      setKeyStatus((s) => ({
        ...s,
        gemini: { ok: false, text: 'Ingresa una clave de Gemini primero.' },
      }));
      return;
    }
    setTestingKey('gemini');
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(trimmed)}`,
      );
      if (res.ok) {
        setKeyStatus((s) => ({
          ...s,
          gemini: { ok: true, text: 'Conexión exitosa con Gemini API.' },
        }));
      } else {
        setKeyStatus((s) => ({
          ...s,
          gemini: { ok: false, text: `Clave rechazada (HTTP ${res.status}).` },
        }));
      }
    } catch {
      setKeyStatus((s) => ({
        ...s,
        gemini: { ok: false, text: 'Sin conexión a internet o bloqueado por red.' },
      }));
    } finally {
      setTestingKey(null);
    }
  }

  async function handleTestUsda() {
    saveApiKey('usda', usdaKey);
    const trimmed = usdaKey.trim();
    if (!trimmed) {
      setKeyStatus((s) => ({
        ...s,
        usda: { ok: false, text: 'Ingresa una clave de USDA primero.' },
      }));
      return;
    }
    setTestingKey('usda');
    try {
      const res = await fetch(
        `https://api.nal.usda.gov/fdc/v1/foods/search?query=chicken&pageSize=1&api_key=${encodeURIComponent(trimmed)}`,
      );
      if (res.ok) {
        setKeyStatus((s) => ({
          ...s,
          usda: { ok: true, text: 'Conexión exitosa con USDA FoodData Central.' },
        }));
      } else {
        setKeyStatus((s) => ({
          ...s,
          usda: { ok: false, text: `Clave rechazada (HTTP ${res.status}).` },
        }));
      }
    } catch {
      setKeyStatus((s) => ({
        ...s,
        usda: { ok: false, text: 'Sin conexión a internet o error de red.' },
      }));
    } finally {
      setTestingKey(null);
    }
  }

  async function handleExportJson() {
    const backup = await repositories.backup.exportFullBackup();
    const today = new Date().toISOString().slice(0, 10);
    downloadJsonBackup(`fitlocal-backup-${today}.json`, backup);
    await repositories.profile.markBackupCompleted();
    notify('Respaldo JSON exportado correctamente.');
  }

  async function handleBackupFileSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoreError(null);
    const text = await file.text();
    const result = validateBackupJson(text);
    if (!result.valid || !result.backup || !result.counts) {
      setPendingRestore(null);
      setRestoreError(result.error ?? 'Archivo de respaldo inválido.');
      return;
    }
    setPendingRestore({ backup: result.backup, counts: result.counts });
  }

  async function confirmRestore(mode: BackupRestoreMode) {
    if (!pendingRestore) return;
    await repositories.backup.importBackup(pendingRestore.backup, mode);
    const refreshed = await repositories.profile.get();
    setForm(refreshed);
    setPendingRestore(null);
    notify(
      mode === 'replace'
        ? 'Respaldo restaurado (reemplazando datos anteriores).'
        : 'Respaldo fusionado correctamente.',
    );
  }

  async function handleSeedDemo() {
    setDemoBusy(true);
    try {
      await seedDemoData7Days();
      notify('Datos de demostración (7 días) cargados. Ya puedes probar Hoy y Stats.');
    } finally {
      setDemoBusy(false);
    }
  }

  async function handleClearDemo() {
    setDemoBusy(true);
    try {
      await repositories.backup.clearDemoData();
      notify('Datos de demostración eliminados limpiamente.');
    } finally {
      setDemoBusy(false);
    }
  }

  return (
    <div className="space-y-4 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6 lg:space-y-0">
      {statusMessage && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-semibold text-emerald-200 lg:col-span-12">
          {statusMessage}
        </div>
      )}

      {/* 0. Active Account & Sign Out */}
      <section className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-3.5 lg:col-span-12">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <p className="truncate text-sm font-bold text-zinc-100">
              {user.displayName || user.email}
            </p>
            {isAdmin && (
              <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-300">
                Admin
              </span>
            )}
          </div>
          <p className="truncate text-[11px] text-zinc-400">{user.email}</p>
          <p className="mt-0.5 text-[10px] text-zinc-500">
            Datos fitness aislados localmente en este dispositivo
          </p>
        </div>
        <button
          type="button"
          onClick={() => void signOutGoogle()}
          className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs font-bold text-zinc-200 hover:border-rose-500/40 hover:text-rose-300"
        >
          <LogOut className="h-3.5 w-3.5" />
          Salir
        </button>
      </section>

      {/* Left Column on Desktop: Admin Access + Profile/Targets/METs */}
      <div className="space-y-4 lg:col-span-7">
        {/* Admin-Only Access Control Panel */}
        {isAdmin && <AdminAccessPanel adminUid={user.uid} onNotify={notify} />}

        {/* 1. Profile & Targets */}
        <form
        onSubmit={(e) => void handleSaveProfile(e)}
        className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-100">
            <User className="h-4 w-4 text-emerald-400" />
            Perfil, Objetivos y METs
          </h2>
          {profileSaved && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" /> Guardado
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="block">
            <span className="text-[11px] text-zinc-400">Sexo</span>
            <DarkSelect<Sex>
              title="Sexo"
              value={form.sex}
              onChange={(next) => setForm({ ...form, sex: next })}
              options={[
                { value: 'male', label: 'Hombre' },
                { value: 'female', label: 'Mujer' },
              ]}
              className="mt-1 h-11 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-zinc-100"
            />
          </div>
          <NumberField
            label="Edad (años)"
            value={form.age}
            onChange={(v) => setForm({ ...form, age: v })}
          />
          <NumberField
            label="Altura (cm)"
            value={form.heightCm}
            onChange={(v) => setForm({ ...form, heightCm: v })}
          />
          <NumberField
            label="Peso inicial (kg)"
            step="0.1"
            value={form.initialWeightKg}
            onChange={(v) => setForm({ ...form, initialWeightKg: v })}
          />
          <NumberField
            label="% Grasa inicial"
            step="0.1"
            value={form.initialBodyFatPct}
            onChange={(v) => setForm({ ...form, initialBodyFatPct: v })}
          />
          <NumberField
            label="Hora corte día (0–12 h)"
            value={form.dayCutoffHour}
            onChange={(v) => setForm({ ...form, dayCutoffHour: v })}
          />
        </div>

        <div className="border-t border-zinc-800 pt-3">
          <p className="mb-2 text-xs font-semibold text-zinc-300">
            Metas diarias
          </p>
          <div className="grid grid-cols-3 gap-2">
            <NumberField
              label="Kcal meta"
              value={form.targetKcal}
              onChange={(v) => setForm({ ...form, targetKcal: v })}
            />
            <NumberField
              label="Kcal mín"
              value={form.targetKcalMin}
              onChange={(v) => setForm({ ...form, targetKcalMin: v })}
            />
            <NumberField
              label="Kcal máx"
              value={form.targetKcalMax}
              onChange={(v) => setForm({ ...form, targetKcalMax: v })}
            />
            <NumberField
              label="Proteína (g)"
              value={form.targetProteinG}
              onChange={(v) => setForm({ ...form, targetProteinG: v })}
            />
            <NumberField
              label="Carbos (g)"
              value={form.targetCarbsG}
              onChange={(v) => setForm({ ...form, targetCarbsG: v })}
            />
            <NumberField
              label="Grasas (g)"
              value={form.targetFatG}
              onChange={(v) => setForm({ ...form, targetFatG: v })}
            />
            <NumberField
              label="Pasos / día"
              value={form.targetSteps}
              onChange={(v) => setForm({ ...form, targetSteps: v })}
            />
            <NumberField
              label="Creatina (g)"
              value={form.targetCreatineG}
              onChange={(v) => setForm({ ...form, targetCreatineG: v })}
            />
            <NumberField
              label="Descanso (s)"
              value={form.defaultRestTimerSec}
              onChange={(v) => setForm({ ...form, defaultRestTimerSec: v })}
            />
          </div>
        </div>

        <div className="border-t border-zinc-800 pt-3">
          <p className="mb-2 text-xs font-semibold text-zinc-300">
            Motor calórico y valores MET
          </p>
          <div className="grid grid-cols-2 gap-2">
            <NumberField
              label="Factor pasos (kcal/kg/paso)"
              step="0.00001"
              value={form.stepKcalFactor}
              onChange={(v) => setForm({ ...form, stepKcalFactor: v })}
            />
            <NumberField
              label="MET Pesas"
              step="0.1"
              value={form.metValues.weights}
              onChange={(v) =>
                setForm({
                  ...form,
                  metValues: { ...form.metValues, weights: v },
                })
              }
            />
            <NumberField
              label="MET Escaleras"
              step="0.1"
              value={form.metValues.stairs}
              onChange={(v) =>
                setForm({
                  ...form,
                  metValues: { ...form.metValues, stairs: v },
                })
              }
            />
            <NumberField
              label="MET Trote"
              step="0.1"
              value={form.metValues.running}
              onChange={(v) =>
                setForm({
                  ...form,
                  metValues: { ...form.metValues, running: v },
                })
              }
            />
            <NumberField
              label="MET Cerro / Senderismo"
              step="0.1"
              value={form.metValues.hiking}
              onChange={(v) =>
                setForm({
                  ...form,
                  metValues: { ...form.metValues, hiking: v },
                })
              }
            />
            <NumberField
              label="MET Kettlebell"
              step="0.1"
              value={form.metValues.kettlebell}
              onChange={(v) =>
                setForm({
                  ...form,
                  metValues: { ...form.metValues, kettlebell: v },
                })
              }
            />
          </div>
        </div>

        <button
          type="submit"
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 text-sm font-bold text-zinc-950 hover:bg-emerald-400 active:scale-[0.98]"
        >
          <Save className="h-4 w-4" />
          Guardar perfil y objetivos
        </button>
      </form>
      </div>

      {/* Right Column on Desktop: Cloud Sync, API Keys, Backup, Demo, Notifications & Storage */}
      <div className="space-y-4 lg:col-span-5">
      {/* 1.5 Private Free Cloud Sync */}
      <section className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-100">
            {syncState.status === 'offline' ? (
              <CloudOff className="h-4 w-4 text-amber-400" />
            ) : (
              <Cloud className="h-4 w-4 text-emerald-400" />
            )}
            Sincronización privada (gratis)
          </h2>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
              syncState.status === 'synced'
                ? 'bg-emerald-500/15 text-emerald-300'
                : syncState.status === 'syncing'
                  ? 'bg-sky-500/15 text-sky-300'
                  : syncState.status === 'offline'
                    ? 'bg-amber-500/15 text-amber-300'
                    : syncState.status === 'error'
                      ? 'bg-rose-500/15 text-rose-300'
                      : 'bg-zinc-800 text-zinc-400'
            }`}
          >
            {syncState.status === 'synced'
              ? 'Sincronizado'
              : syncState.status === 'syncing'
                ? 'Sincronizando…'
                : syncState.status === 'offline'
                  ? 'Sin conexión'
                  : syncState.status === 'error'
                    ? 'Error'
                    : 'Activo'}
          </span>
        </div>

        <p className="text-xs leading-relaxed text-zinc-400">
          Tus comidas, entrenos, pasos, medidas, ayunos y claves API se sincronizan
          automáticamente entre tu teléfono y tu PC bajo tu propia cuenta de Google.
          Nadie más —ni siquiera el administrador— puede leer los registros de otra
          persona.
        </p>

        {syncState.lastSyncedAt && (
          <p className="text-[11px] tabular-nums text-zinc-500">
            Última sincronización:{' '}
            {new Date(syncState.lastSyncedAt).toLocaleString('es-CL', {
              day: '2-digit',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
            })}
          </p>
        )}

        {syncState.errorMessage && (
          <p className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-300">
            {syncState.errorMessage}
          </p>
        )}

        <button
          type="button"
          disabled={syncingManual || syncState.status === 'syncing'}
          onClick={async () => {
            setSyncingManual(true);
            try {
              const res = await syncNow();
              notify(res.message);
            } finally {
              setSyncingManual(false);
            }
          }}
          className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${
              syncingManual || syncState.status === 'syncing'
                ? 'animate-spin'
                : ''
            }`}
          />
          {syncingManual || syncState.status === 'syncing'
            ? 'Sincronizando…'
            : 'Sincronizar ahora'}
        </button>
      </section>

      {/* 2. Local API Keys */}
      <section className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-amber-400" />
          <h2 className="text-sm font-bold text-zinc-100">
            Claves API personales (sincronizadas solo en tu cuenta)
          </h2>
        </div>
        <p className="text-xs leading-relaxed text-zinc-400">
          Se guardan en tu dispositivo y se sincronizan en privado únicamente bajo tu
          cuenta de Google (no se incluyen en los respaldos JSON ni las ve nadie más).
          Open Food Facts funciona gratis sin clave.
        </p>

        <div className="space-y-2">
          <label className="block text-xs font-medium text-zinc-300">
            Gemini API Key (Asistente IA de comidas y etiquetas)
          </label>
          <input
            type="password"
            value={geminiKey}
            onChange={(e) => setGeminiKey(e.target.value)}
            placeholder="AIza..."
            className="h-11 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-zinc-100 outline-none focus:border-emerald-500"
          />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                saveApiKey('gemini', geminiKey);
                notify('Clave Gemini guardada localmente.');
              }}
              className="h-10 rounded-xl border border-zinc-700 bg-zinc-800 text-xs font-semibold text-zinc-100"
            >
              Guardar
            </button>
            <button
              type="button"
              disabled={testingKey === 'gemini'}
              onClick={() => void handleTestGemini()}
              className="h-10 rounded-xl bg-emerald-500/20 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-50"
            >
              {testingKey === 'gemini' ? 'Probando…' : 'Probar conexión'}
            </button>
          </div>
          {keyStatus.gemini && (
            <p
              className={`text-[11px] font-medium ${
                keyStatus.gemini.ok ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {keyStatus.gemini.text}
            </p>
          )}
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-medium text-zinc-300">
            USDA FoodData Central API Key (alimentos crudos/básicos)
          </label>
          <input
            type="password"
            value={usdaKey}
            onChange={(e) => setUsdaKey(e.target.value)}
            placeholder="Tu clave USDA FDC..."
            className="h-11 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-zinc-100 outline-none focus:border-emerald-500"
          />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                saveApiKey('usda', usdaKey);
                notify('Clave USDA guardada localmente.');
              }}
              className="h-10 rounded-xl border border-zinc-700 bg-zinc-800 text-xs font-semibold text-zinc-100"
            >
              Guardar
            </button>
            <button
              type="button"
              disabled={testingKey === 'usda'}
              onClick={() => void handleTestUsda()}
              className="h-10 rounded-xl bg-emerald-500/20 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-50"
            >
              {testingKey === 'usda' ? 'Probando…' : 'Probar conexión'}
            </button>
          </div>
          {keyStatus.usda && (
            <p
              className={`text-[11px] font-medium ${
                keyStatus.usda.ok ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {keyStatus.usda.text}
            </p>
          )}
        </div>
      </section>

      {/* 3. Backup & Portability */}
      <section className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-100">
            <Database className="h-4 w-4 text-sky-400" />
            Respaldo y Portabilidad
          </h2>
          {profile.lastBackupAt && (
            <span className="text-[11px] text-zinc-400">
              Último: {profile.lastBackupAt.slice(0, 10)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => void handleExportJson()}
            className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-sky-500 text-xs font-bold text-zinc-950 hover:bg-sky-400 active:scale-95"
          >
            <Download className="h-4 w-4" />
            Exportar .JSON
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 text-xs font-bold text-zinc-100 hover:border-zinc-500 active:scale-95"
          >
            <Upload className="h-4 w-4" />
            Importar .JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleBackupFileSelected(e)}
            className="hidden"
          />
        </div>

        {restoreError && (
          <p className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-300">
            {restoreError}
          </p>
        )}

        {pendingRestore && (
          <div className="space-y-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
            <p className="font-bold text-amber-200">
              Respaldo válido detectado ({pendingRestore.backup.exportedAt.slice(0, 10)})
            </p>
            <p className="text-zinc-300">
              {pendingRestore.counts.mealEntries} comidas ·{' '}
              {pendingRestore.counts.workoutSessions} entrenos ·{' '}
              {pendingRestore.counts.bodyMeasurements} medidas ·{' '}
              {pendingRestore.counts.foods} alimentos.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void confirmRestore('merge')}
                className="h-10 rounded-lg bg-emerald-500 font-bold text-zinc-950"
              >
                Fusionar datos
              </button>
              <button
                type="button"
                onClick={() => void confirmRestore('replace')}
                className="h-10 rounded-lg bg-rose-500 font-bold text-zinc-50"
              >
                Reemplazar todo
              </button>
            </div>
            <button
              type="button"
              onClick={() => setPendingRestore(null)}
              className="w-full py-1 text-center text-[11px] text-zinc-400 underline"
            >
              Cancelar
            </button>
          </div>
        )}

        <div className="border-t border-zinc-800 pt-3">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" />
            Exportar CSV para Excel
          </p>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={async () => {
                const n = await exportMealsCsv();
                notify(`CSV de comidas descargado (${n} filas).`);
              }}
              className="h-10 rounded-xl border border-zinc-800 bg-zinc-950 text-xs font-semibold text-zinc-200 hover:border-zinc-700"
            >
              Comidas
            </button>
            <button
              type="button"
              onClick={async () => {
                const n = await exportWorkoutsCsv();
                notify(`CSV de entrenos descargado (${n} filas).`);
              }}
              className="h-10 rounded-xl border border-zinc-800 bg-zinc-950 text-xs font-semibold text-zinc-200 hover:border-zinc-700"
            >
              Entrenos
            </button>
            <button
              type="button"
              onClick={async () => {
                const n = await exportMeasurementsCsv();
                notify(`CSV de medidas descargado (${n} filas).`);
              }}
              className="h-10 rounded-xl border border-zinc-800 bg-zinc-950 text-xs font-semibold text-zinc-200 hover:border-zinc-700"
            >
              Medidas
            </button>
          </div>
        </div>
      </section>

      {/* 4. Demo Data 7 Days */}
      <section className="space-y-2.5 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-bold text-zinc-100">
            Datos de demostración (7 días)
          </h2>
        </div>
        <p className="text-xs text-zinc-400">
          Carga 7 días de ejemplo (comidas, pasos, PPL, escaleras/trote/kettlebell y
          peso) para probar las gráficas al instante y borrarlos luego sin afectar tus
          datos reales.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={demoBusy}
            onClick={() => void handleSeedDemo()}
            className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            Cargar datos demo (7 días)
          </button>
          {hasDemoData && (
            <button
              type="button"
              disabled={demoBusy}
              onClick={() => void handleClearDemo()}
              className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 text-xs font-bold text-rose-300 hover:bg-rose-500/25 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
              Borrar demo
            </button>
          )}
        </div>
      </section>

      {/* 5. Android Background Service & Notifications */}
      <BackgroundNotificationsCard onNotify={notify} />

      {/* 6. Storage Persistence Info & App Version */}
      <section className="space-y-2.5 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-3.5 text-xs text-zinc-400">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold text-zinc-200">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            Persistencia IndexedDB:{' '}
            {storageStatus?.persisted ? 'Protegida' : 'Estándar'}
          </div>
          <span className="rounded bg-zinc-800 px-2 py-0.5 text-[10px] font-bold text-zinc-300">
            v2.12
          </span>
        </div>
        {storageStatus?.usageBytes != null && storageStatus.quotaBytes != null && (
          <p className="text-[11px] text-zinc-500">
            Uso local: {(storageStatus.usageBytes / 1024 / 1024).toFixed(2)} MB de{' '}
            {(storageStatus.quotaBytes / 1024 / 1024).toFixed(0)} MB disponibles.
          </p>
        )}
        <button
          type="button"
          onClick={async () => {
            try {
              if ('serviceWorker' in navigator) {
                const regs = await navigator.serviceWorker.getRegistrations();
                await Promise.all(regs.map((r) => r.unregister()));
              }
              if ('caches' in window) {
                const keys = await window.caches.keys();
                await Promise.all(keys.map((k) => window.caches.delete(k)));
              }
            } finally {
              window.location.reload();
            }
          }}
          className="h-9 w-full rounded-xl border border-zinc-800 bg-zinc-950 text-[11px] font-semibold text-zinc-300 hover:border-zinc-700"
        >
          Actualizar versión de la app (conserva tus datos y claves)
        </button>
      </section>
      </div>
    </div>
  );
}

function BackgroundNotificationsCard({
  onNotify,
}: {
  onNotify: (msg: string) => void;
}) {
  const [status, setStatus] = useState<{
    isNative: boolean;
    running: boolean;
    ignoringBatteryOptimizations: boolean;
  }>({
    isNative: isNativeAndroid(),
    running: false,
    ignoringBatteryOptimizations: false,
  });

  useEffect(() => {
    void getBackgroundStatus().then(setStatus);
  }, []);

  async function refresh() {
    setStatus(await getBackgroundStatus());
  }

  return (
    <section className="space-y-2.5 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-100">
          <Bell className="h-4 w-4 text-emerald-400" />
          Segundo plano &amp; Notificaciones
        </h2>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
            status.running
              ? 'bg-emerald-500/15 text-emerald-300'
              : 'bg-zinc-800 text-zinc-400'
          }`}
        >
          {status.isNative
            ? status.running
              ? 'Servicio activo'
              : 'Detenido'
            : 'Modo Web / PWA'}
        </span>
      </div>

      <p className="text-xs leading-relaxed text-zinc-400">
        {status.isNative
          ? 'Servicio nativo Android (Foreground Service) con reinicio automático al encender el teléfono y exclusión de ahorro de batería para mantener FitLocal siempre activa y lista para notificaciones.'
          : 'En el APK de Android se activa el servicio permanente en segundo plano (Foreground Service + exclusión de batería). Aquí puedes probar notificaciones del navegador.'}
      </p>

      {status.isNative && (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={async () => {
              if (status.running) {
                await stopBackgroundKeepAlive();
                onNotify('Servicio en segundo plano detenido.');
              } else {
                await startBackgroundKeepAlive();
                onNotify('Servicio en segundo plano iniciado.');
              }
              await refresh();
            }}
            className={`h-10 rounded-xl text-xs font-bold ${
              status.running
                ? 'border border-zinc-700 bg-zinc-950 text-zinc-200'
                : 'bg-emerald-500 text-zinc-950'
            }`}
          >
            {status.running ? 'Detener servicio' : 'Activar segundo plano'}
          </button>
          <button
            type="button"
            onClick={async () => {
              await requestBatteryOptimizationExemption();
              setTimeout(() => void refresh(), 1200);
            }}
            className="h-10 rounded-xl border border-amber-500/40 bg-amber-500/10 text-xs font-bold text-amber-300"
          >
            {status.ignoringBatteryOptimizations
              ? 'Batería sin límite ✓'
              : 'Permitir sin límite'}
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={async () => {
          const ok = await sendTestLocalNotification();
          onNotify(
            ok
              ? 'Notificación de prueba enviada.'
              : 'Activa el permiso de notificaciones en tu dispositivo.',
          );
        }}
        className="h-10 w-full rounded-xl border border-zinc-700 bg-zinc-950 text-xs font-semibold text-zinc-200 hover:border-emerald-500/40"
      >
        Enviar notificación de prueba
      </button>
    </section>
  );
}

function NumberField({
  label,
  value,
  onChange,
  step = '1',
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  step?: string;
}) {
  return (
    <label className="block">
      <span className="text-[11px] text-zinc-400">{label}</span>
      <input
        type="number"
        step={step}
        value={Number.isFinite(value) ? value : 0}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1 h-11 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm tabular-nums text-zinc-100 outline-none focus:border-emerald-500"
      />
    </label>
  );
}
