import { useLiveQuery } from 'dexie-react-hooks';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Play,
  Square,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FastingSession } from '../../domain/types';
import { repositories } from '../../repositories';

function toLocalInputValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

function formatShortDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('es-CL', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
}

function formatDurationMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(
    s,
  ).padStart(2, '0')}`;
}

export function FastingTimerCard() {
  const sessions = useLiveQuery(() => repositories.fasting.getAll(), []);
  const activeFast = sessions?.find((s) => !s.endedAt);
  const history = (sessions ?? []).filter((s) => Boolean(s.endedAt)).slice(0, 6);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [targetHours, setTargetHours] = useState(16);
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    if (!activeFast) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activeFast?.id]);

  async function startFast() {
    const nowIso = new Date().toISOString();
    const session: FastingSession = {
      id: `fast-${crypto.randomUUID()}`,
      startedAt: nowIso,
      targetHours,
      createdAt: nowIso,
    };
    await repositories.fasting.save(session);
    setNowMs(Date.now());
  }

  async function stopFast() {
    if (!activeFast) return;
    await repositories.fasting.save({
      ...activeFast,
      endedAt: new Date().toISOString(),
    });
  }

  async function updateActiveStart(localValue: string) {
    if (!activeFast || !localValue) return;
    const parsed = new Date(localValue);
    if (Number.isNaN(parsed.getTime())) return;
    await repositories.fasting.save({
      ...activeFast,
      startedAt: parsed.toISOString(),
    });
  }

  async function updateActiveTarget(hours: number) {
    setTargetHours(hours);
    if (activeFast) {
      await repositories.fasting.save({
        ...activeFast,
        targetHours: hours,
      });
    }
  }

  const startMs = activeFast ? new Date(activeFast.startedAt).getTime() : 0;
  const elapsedMs = activeFast ? Math.max(0, nowMs - startMs) : 0;
  const activeGoalHours = activeFast?.targetHours ?? targetHours;
  const estimatedEndIso = activeFast
    ? new Date(startMs + activeGoalHours * 3600_000).toISOString()
    : null;
  const progressPct = activeFast
    ? Math.min(100, Math.round((elapsedMs / (activeGoalHours * 3600_000)) * 100))
    : 0;
  const goalReached = activeFast && elapsedMs >= activeGoalHours * 3600_000;

  return (
    <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Clock
            className={`h-4 w-4 ${
              activeFast ? 'text-emerald-400' : 'text-zinc-400'
            }`}
          />
          <h2 className="text-sm font-bold text-zinc-100">
            Cronómetro de Ayuno
          </h2>
        </div>

        <div className="flex items-center gap-1">
          {[14, 16, 18, 20].map((h) => (
            <button
              key={h}
              type="button"
              onClick={() => void updateActiveTarget(h)}
              className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                activeGoalHours === h
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                  : 'bg-zinc-950 text-zinc-400'
              }`}
            >
              {h}h
            </button>
          ))}
        </div>
      </div>

      {activeFast ? (
        <div className="mt-3 space-y-3">
          <div className="flex items-end justify-between gap-2">
            <div>
              <p className="text-[11px] text-zinc-400">
                {goalReached
                  ? '¡Meta de ayuno alcanzada!'
                  : `En ayuno · meta ${activeGoalHours}h`}
              </p>
              <p className="text-3xl font-black tracking-tight tabular-nums text-emerald-400">
                {formatDurationMs(elapsedMs)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void stopFast()}
              className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-rose-500 px-3.5 text-xs font-bold text-zinc-50 hover:bg-rose-400 active:scale-95"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Finalizar ayuno
            </button>
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                goalReached ? 'bg-amber-400' : 'bg-emerald-400'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <label className="rounded-xl bg-zinc-950 p-2.5">
              <span className="block text-[10px] font-semibold uppercase text-zinc-400">
                Ayuno inicio (editable)
              </span>
              <input
                type="datetime-local"
                value={toLocalInputValue(activeFast.startedAt)}
                onChange={(e) => void updateActiveStart(e.target.value)}
                className="mt-1 w-full bg-transparent text-xs font-bold text-zinc-100 outline-none"
              />
            </label>
            <div className="rounded-xl bg-zinc-950 p-2.5">
              <span className="block text-[10px] font-semibold uppercase text-zinc-400">
                Ayuno final ({activeGoalHours}h)
              </span>
              <p className="mt-1.5 text-xs font-bold tabular-nums text-emerald-300">
                {estimatedEndIso ? formatShortDateTime(estimatedEndIso) : '—'}
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2 rounded-xl bg-zinc-950 px-3 py-2.5">
            <div>
              <p className="text-xs font-semibold text-zinc-200">
                {history[0]
                  ? `Último ayuno: ${formatDurationMs(
                      new Date(history[0].endedAt!).getTime() -
                        new Date(history[0].startedAt).getTime(),
                    ).slice(0, 5)} h`
                  : 'Sin ayuno activo'}
              </p>
              {history[0] && (
                <p className="mt-0.5 text-[10px] text-zinc-400">
                  Inicio: {formatShortDateTime(history[0].startedAt)} · Final:{' '}
                  {formatShortDateTime(history[0].endedAt!)}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void startFast()}
              className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400 active:scale-95"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Iniciar ayuno
            </button>
          </div>
        </div>
      )}

      {history.length > 0 && (
        <div className="mt-2.5 border-t border-zinc-800/80 pt-2">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="flex w-full items-center justify-center gap-1 py-1 text-[11px] font-medium text-zinc-400 hover:text-zinc-200"
          >
            {showHistory ? (
              <>
                Ocultar historial de ayunos <ChevronUp className="h-3.5 w-3.5" />
              </>
            ) : (
              <>
                Historial de ayunos ({history.length}){' '}
                <ChevronDown className="h-3.5 w-3.5" />
              </>
            )}
          </button>
          {showHistory && (
            <div className="mt-2 space-y-1.5">
              {history.map((f) => {
                const dur =
                  new Date(f.endedAt!).getTime() -
                  new Date(f.startedAt).getTime();
                const hrs = Math.floor(Math.max(0, dur) / 3600_000);
                const mins = Math.floor((Math.max(0, dur) % 3600_000) / 60_000);
                return (
                  <div
                    key={f.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-zinc-950 px-3 py-2 text-[11px]"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-emerald-300">
                        {hrs}h {String(mins).padStart(2, '0')}m{' '}
                        <span className="font-normal text-zinc-500">
                          (meta {f.targetHours}h)
                        </span>
                      </p>
                      <p className="truncate text-[10px] text-zinc-400">
                        Inicio {formatShortDateTime(f.startedAt)} → Final{' '}
                        {formatShortDateTime(f.endedAt!)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void repositories.fasting.delete(f.id)}
                      aria-label="Eliminar ayuno"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
