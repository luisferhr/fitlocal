import { SkipForward, Timer, X } from 'lucide-react';
import type { RestTimerState } from '../../hooks/useRestTimer';

interface RestTimerBannerProps {
  timer: RestTimerState;
}

export function RestTimerBanner({ timer }: RestTimerBannerProps) {
  if (!timer.running && !timer.finished) return null;

  const mins = Math.floor(timer.remainingSec / 60);
  const secs = timer.remainingSec % 60;
  const formatted = `${mins}:${String(secs).padStart(2, '0')}`;
  const pct =
    timer.totalSec > 0
      ? Math.max(0, Math.min(100, (timer.remainingSec / timer.totalSec) * 100))
      : 0;

  return (
    <div className="fixed inset-x-0 bottom-[calc(4.5rem+var(--fl-safe-bottom,0px))] z-30 mx-auto max-w-md px-3 lg:inset-x-auto lg:right-6 lg:bottom-6 lg:mx-0 lg:w-96 lg:px-0">
      <div
        className={`overflow-hidden rounded-2xl border shadow-xl backdrop-blur-md ${
          timer.finished
            ? 'border-emerald-400 bg-emerald-950/95'
            : 'border-emerald-500/40 bg-zinc-900/95'
        }`}
      >
        <div className="h-1 w-full bg-zinc-800">
          <div
            className="h-full bg-emerald-400 transition-all duration-200"
            style={{ width: `${timer.finished ? 100 : pct}%` }}
          />
        </div>
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <Timer className="h-5 w-5 text-emerald-400" />
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
                {timer.finished ? '¡Descanso terminado!' : 'Descanso entre series'}
              </p>
              <p className="text-lg font-black tabular-nums text-zinc-50">
                {timer.finished ? '0:00' : formatted}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {!timer.finished && (
              <>
                <button
                  type="button"
                  onClick={() => timer.adjust(-15)}
                  className="h-9 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs font-bold text-zinc-200 active:scale-95"
                >
                  -15s
                </button>
                <button
                  type="button"
                  onClick={() => timer.adjust(15)}
                  className="h-9 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs font-bold text-zinc-200 active:scale-95"
                >
                  +15s
                </button>
              </>
            )}
            <button
              type="button"
              onClick={timer.skip}
              className="flex h-9 items-center gap-1 rounded-lg bg-emerald-500 px-3 text-xs font-bold text-zinc-950 active:scale-95"
            >
              {timer.finished ? (
                <X className="h-4 w-4" />
              ) : (
                <>
                  <SkipForward className="h-3.5 w-3.5" />
                  Saltar
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
