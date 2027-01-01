import {
  ChevronLeft,
  ChevronRight,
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
import { BottomNav } from './BottomNav';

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
  children,
}: AppShellProps) {
  const isToday = selectedDate === logicalToday;
  const calendarToday = formatLocalDateKey(new Date());
  const inAfterMidnightCutoff =
    isToday && dayCutoffHour > 0 && logicalToday !== calendarToday;
  const showDateNavigator =
    activeTab === 'today' || activeTab === 'nutrition' || activeTab === 'workout';

  return (
    <div className="flex min-h-dvh flex-col bg-zinc-950 text-zinc-50">
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/95 backdrop-blur-md safe-top">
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
                {storagePersisted === true ? (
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

      <main className="mx-auto w-full max-w-md flex-1 px-3.5 pt-3 main-safe-bottom">
        {children}
      </main>

      <BottomNav activeTab={activeTab} onSelectTab={onSelectTab} />
    </div>
  );
}
