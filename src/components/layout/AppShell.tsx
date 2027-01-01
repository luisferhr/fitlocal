import {
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudOff,
  RefreshCw,
  Settings,
  ShieldCheck,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type { ReactNode } from 'react';
import {
  formatLocalDateKey,
  formatSpanishDateLabel,
} from '../../domain/logicalDate';
import type { AppTab } from '../../domain/types';
import type { CloudSyncState } from '../../services/cloudSync';
import { BottomNav } from './BottomNav';
import { DesktopSidebar } from './DesktopSidebar';

interface AppShellProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenAssistant: () => void;
  selectedDate: string;
  logicalToday: string;
  dayCutoffHour: number;
  onShiftDate: (deltaDays: number) => void;
  onJumpToday: () => void;
  storagePersisted: boolean | null;
  syncState?: CloudSyncState;
  userEmail?: string | null;
  isAdmin?: boolean;
  children: ReactNode;
}

const TAB_TITLES: Record<AppTab, string> = {
  today: 'FitLocal',
  nutrition: 'Comidas',
  workout: 'Entrenamiento',
  measurements: 'Medidas',
  stats: 'Estadísticas',
  settings: 'Ajustes',
};

const DESKTOP_SUBTITLES: Record<AppTab, string> = {
  today: 'Balance energético, hábitos y progreso del día',
  nutrition: 'Control de calorías, macros, comidas y ayuno intermitente',
  workout: 'Rutinas PPL, progresión de cargas y cardio híbrido',
  measurements: 'Evolución corporal, báscula inteligente y media móvil 7d',
  stats: 'Analítica de calorías, peso y volumen de entrenamiento',
  settings: 'Perfil, objetivos calóricos, claves API y respaldos locales',
};

export function AppShell({
  activeTab,
  onSelectTab,
  onOpenAssistant,
  selectedDate,
  logicalToday,
  dayCutoffHour,
  onShiftDate,
  onJumpToday,
  storagePersisted,
  syncState,
  userEmail,
  isAdmin,
  children,
}: AppShellProps) {
  const isToday = selectedDate === logicalToday;
  const calendarToday = formatLocalDateKey(new Date());
  const inAfterMidnightCutoff =
    isToday && dayCutoffHour > 0 && logicalToday !== calendarToday;
  const showDateNavigator =
    activeTab === 'today' || activeTab === 'nutrition' || activeTab === 'workout';

  return (
    <div className="flex min-h-dvh flex-col bg-zinc-950 text-zinc-50 lg:flex-row">
      {/* Desktop Persistent Sidebar (lg+) */}
      <DesktopSidebar
        activeTab={activeTab}
        onSelectTab={onSelectTab}
        onOpenAssistant={onOpenAssistant}
        storagePersisted={storagePersisted}
        syncState={syncState}
        userEmail={userEmail}
        isAdmin={isAdmin}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Header (< lg) — untouched */}
        <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/95 backdrop-blur-md safe-top lg:hidden">
          <div className="mx-auto flex max-w-md items-center justify-between gap-2 px-3.5 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 ring-1 ring-emerald-500/30">
                <span className="text-sm font-black tracking-tight text-emerald-400">
                  FL
                </span>
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-base font-bold leading-tight tracking-tight text-zinc-50">
                  {TAB_TITLES[activeTab]}
                </h1>
                <div className="flex items-center gap-1 text-[10px] text-zinc-400">
                  {syncState?.status === 'syncing' ? (
                    <>
                      <RefreshCw className="h-3 w-3 shrink-0 animate-spin text-emerald-400" />
                      <span className="truncate text-emerald-300">Sincronizando…</span>
                    </>
                  ) : syncState?.status === 'synced' ? (
                    <>
                      <Cloud className="h-3 w-3 shrink-0 text-emerald-400" />
                      <span className="truncate">Sincronizado</span>
                    </>
                  ) : syncState?.status === 'offline' ? (
                    <>
                      <CloudOff className="h-3 w-3 shrink-0 text-amber-400" />
                      <span className="truncate">Sin conexión (local)</span>
                    </>
                  ) : storagePersisted === true ? (
                    <>
                      <ShieldCheck className="h-3 w-3 shrink-0 text-emerald-400" />
                      <span className="truncate">Local-first protegido</span>
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="h-3 w-3 shrink-0 text-amber-400" />
                      <span className="truncate">Almacenamiento local</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={onOpenAssistant}
                aria-label="Abrir Asistente IA"
                className="flex h-9 items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-2.5 text-xs font-bold text-emerald-300 transition-colors hover:bg-emerald-500/25 active:scale-95"
              >
                <Sparkles className="h-4 w-4" />
                <span>IA</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onSelectTab(activeTab === 'settings' ? 'today' : 'settings')
                }
                aria-label="Abrir ajustes"
                className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors active:scale-95 ${
                  activeTab === 'settings'
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100'
                }`}
              >
                <Settings className="h-4 w-4" />
              </button>
            </div>
          </div>

          {showDateNavigator && (
            <div className="mx-auto max-w-md border-t border-zinc-900 px-3 py-1.5">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => onShiftDate(-1)}
                  aria-label="Día anterior"
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-zinc-300 active:scale-95 hover:bg-zinc-800"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={onJumpToday}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1 text-xs font-semibold capitalize text-zinc-100 hover:bg-zinc-900"
                >
                  <span>{formatSpanishDateLabel(selectedDate)}</span>
                  {isToday ? (
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-400">
                      Hoy
                    </span>
                  ) : (
                    <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                      Ir a hoy
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onShiftDate(1)}
                  aria-label="Día siguiente"
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-zinc-300 active:scale-95 hover:bg-zinc-800"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
              {inAfterMidnightCutoff && (
                <p className="mt-1 text-center text-[10px] text-amber-300/90">
                  Jornada nocturna activa (corte {String(dayCutoffHour).padStart(2, '0')}:00 h) · toca › para ir al{' '}
                  {formatSpanishDateLabel(calendarToday)}
                </p>
              )}
            </div>
          )}
        </header>

        {/* Desktop Top Bar (lg+) */}
        <header className="sticky top-0 z-30 hidden h-16 items-center justify-between gap-4 border-b border-zinc-800/80 bg-zinc-950/90 px-8 backdrop-blur-md lg:flex">
          <div className="min-w-0">
            <h1 className="text-lg font-black tracking-tight text-zinc-50">
              {activeTab === 'today' ? 'Resumen de Hoy' : TAB_TITLES[activeTab]}
            </h1>
            <p className="truncate text-xs text-zinc-400">
              {inAfterMidnightCutoff
                ? `Jornada nocturna activa (corte ${String(dayCutoffHour).padStart(2, '0')}:00 h) · pulsa › para ir al ${formatSpanishDateLabel(calendarToday)}`
                : DESKTOP_SUBTITLES[activeTab]}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            {showDateNavigator && (
              <div className="flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900/80 p-1">
                <button
                  type="button"
                  onClick={() => onShiftDate(-1)}
                  aria-label="Día anterior"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-zinc-50"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onJumpToday}
                  className="flex items-center gap-2 rounded-lg px-3 py-1 text-xs font-semibold capitalize text-zinc-100 hover:bg-zinc-800/80"
                >
                  <span>{formatSpanishDateLabel(selectedDate)}</span>
                  {isToday ? (
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-400">
                      Hoy
                    </span>
                  ) : (
                    <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                      Ir a hoy
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onShiftDate(1)}
                  aria-label="Día siguiente"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-zinc-50"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onOpenAssistant}
              className="flex h-10 items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 text-xs font-bold text-emerald-300 transition-colors hover:bg-emerald-500/25 active:scale-95"
            >
              <Sparkles className="h-4 w-4" />
              <span>Asistente IA</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-md flex-1 px-3.5 pt-3 main-safe-bottom lg:max-w-6xl lg:px-8 lg:pt-6 lg:pb-12 xl:max-w-7xl">
          {children}
        </main>
      </div>

      <BottomNav activeTab={activeTab} onSelectTab={onSelectTab} />
    </div>
  );
}
