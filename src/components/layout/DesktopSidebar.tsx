import {
  BarChart3,
  Cloud,
  CloudOff,
  Dumbbell,
  Flame,
  RefreshCw,
  Scale,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';
import type { AppTab } from '../../domain/types';
import type { CloudSyncState } from '../../services/cloudSync';

interface SidebarNavItem {
  id: AppTab;
  label: string;
  description: string;
  icon: LucideIcon;
}

const PRIMARY_ITEMS: SidebarNavItem[] = [
  { id: 'today', label: 'Hoy', description: 'Resumen y déficit diario', icon: Flame },
  {
    id: 'nutrition',
    label: 'Comidas',
    description: 'Macros, ayuno y registros',
    icon: UtensilsCrossed,
  },
  {
    id: 'workout',
    label: 'Entreno',
    description: 'Rutinas PPL y cardio',
    icon: Dumbbell,
  },
  {
    id: 'measurements',
    label: 'Medidas',
    description: 'Peso, composición y evolución',
    icon: Scale,
  },
  {
    id: 'stats',
    label: 'Estadísticas',
    description: 'Gráficas y progresión',
    icon: BarChart3,
  },
];

interface DesktopSidebarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenAssistant: () => void;
  storagePersisted: boolean | null;
  syncState?: CloudSyncState;
  userEmail?: string | null;
  isAdmin?: boolean;
}

export function DesktopSidebar({
  activeTab,
  onSelectTab,
  onOpenAssistant,
  storagePersisted,
  syncState,
  userEmail,
  isAdmin,
}: DesktopSidebarProps) {
  return (
    <aside
      aria-label="Navegación de escritorio"
      className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-zinc-800/80 bg-zinc-950/95 px-4 py-5 lg:flex xl:w-72"
    >
      {/* Brand */}
      <div className="flex items-center gap-3 px-2">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 ring-1 ring-emerald-500/35">
          <span className="text-base font-black tracking-tight text-emerald-400">
            FL
          </span>
        </div>
        <div className="min-w-0">
          <p className="text-base font-black tracking-tight text-zinc-50">
            FitLocal
          </p>
          <div className="flex items-center gap-1 text-[11px] text-zinc-400">
            {syncState?.status === 'syncing' ? (
              <>
                <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin text-emerald-400" />
                <span className="truncate text-emerald-300">Sincronizando…</span>
              </>
            ) : syncState?.status === 'synced' ? (
              <>
                <Cloud className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span className="truncate">Nube privada sincronizada</span>
              </>
            ) : syncState?.status === 'offline' ? (
              <>
                <CloudOff className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span className="truncate">Sin conexión (local)</span>
              </>
            ) : storagePersisted === true ? (
              <>
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span className="truncate">Local-first protegido</span>
              </>
            ) : (
              <>
                <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span className="truncate">Almacenamiento local</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Primary Navigation */}
      <nav className="mt-7 flex-1 space-y-1.5">
        <p className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
          Panel principal
        </p>
        {PRIMARY_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                isActive
                  ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                  : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100'
              }`}
            >
              <Icon
                className={`h-5 w-5 shrink-0 ${
                  isActive
                    ? 'text-emerald-400'
                    : 'text-zinc-400 group-hover:text-zinc-200'
                }`}
                strokeWidth={isActive ? 2.3 : 1.9}
              />
              <div className="min-w-0">
                <span className="block text-sm font-bold leading-tight">
                  {item.label}
                </span>
                <span
                  className={`block truncate text-[11px] ${
                    isActive ? 'text-emerald-300/75' : 'text-zinc-500'
                  }`}
                >
                  {item.description}
                </span>
              </div>
            </button>
          );
        })}

        <div className="my-4 border-t border-zinc-800/80" />

        <button
          type="button"
          onClick={() => onSelectTab('settings')}
          aria-current={activeTab === 'settings' ? 'page' : undefined}
          className={`group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
            activeTab === 'settings'
              ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
              : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100'
          }`}
        >
          <Settings
            className={`h-5 w-5 shrink-0 ${
              activeTab === 'settings'
                ? 'text-emerald-400'
                : 'text-zinc-400 group-hover:text-zinc-200'
            }`}
          />
          <div className="min-w-0">
            <span className="block text-sm font-bold leading-tight">
              Ajustes
            </span>
            <span
              className={`block truncate text-[11px] ${
                activeTab === 'settings'
                  ? 'text-emerald-300/75'
                  : 'text-zinc-500'
              }`}
            >
              Perfil, API keys y respaldos
            </span>
          </div>
        </button>
      </nav>

      {/* AI Assistant CTA */}
      <button
        type="button"
        onClick={onOpenAssistant}
        className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 text-xs font-bold text-emerald-300 transition-colors hover:bg-emerald-500/25 active:scale-[0.98]"
      >
        <Sparkles className="h-4 w-4" />
        <span>Abrir Asistente IA</span>
      </button>

      {/* Account Footer */}
      {userEmail && (
        <div className="mt-4 rounded-xl border border-zinc-800/80 bg-zinc-900/60 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Cuenta local
            </span>
            {isAdmin && (
              <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-300">
                Admin
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate text-xs font-medium text-zinc-300">
            {userEmail}
          </p>
        </div>
      )}
    </aside>
  );
}
