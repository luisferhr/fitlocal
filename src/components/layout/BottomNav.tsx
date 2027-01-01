import {
  BarChart3,
  Dumbbell,
  Flame,
  Scale,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';
import type { AppTab } from '../../domain/types';

interface NavItem {
  id: Exclude<AppTab, 'settings'>;
  label: string;
  icon: LucideIcon;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'today', label: 'Hoy', icon: Flame },
  { id: 'nutrition', label: 'Comidas', icon: UtensilsCrossed },
  { id: 'workout', label: 'Entreno', icon: Dumbbell },
  { id: 'measurements', label: 'Medidas', icon: Scale },
  { id: 'stats', label: 'Stats', icon: BarChart3 },
];

interface BottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
}

export function BottomNav({ activeTab, onSelectTab }: BottomNavProps) {
  return (
    <nav
      aria-label="Navegación principal"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-zinc-800/90 bg-zinc-950/95 backdrop-blur-md safe-bottom lg:hidden"
    >
      <div className="mx-auto grid max-w-md grid-cols-5 px-1 pt-1.5 pb-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] font-medium transition-colors active:scale-95 ${
                isActive
                  ? 'text-emerald-400'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <span
                className={`flex h-7 w-11 items-center justify-center rounded-full transition-colors ${
                  isActive ? 'bg-emerald-500/15' : 'bg-transparent'
                }`}
              >
                <Icon className="h-5 w-5" strokeWidth={isActive ? 2.4 : 2} />
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
