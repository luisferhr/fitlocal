import { useCallback, useEffect, useRef, useState } from 'react';

export interface RestTimerState {
  running: boolean;
  remainingSec: number;
  totalSec: number;
  finished: boolean;
  start: (seconds: number) => void;
  adjust: (deltaSeconds: number) => void;
  skip: () => void;
}

function playCompletionCue() {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([200, 100, 200]);
    }
  } catch {
    // Ignore vibration unsupported
  }
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.18);
  } catch {
    // Ignore audio context blocked
  }
}

export function useRestTimer(): RestTimerState {
  const [totalSec, setTotalSec] = useState(0);
  const [remainingSec, setRemainingSec] = useState(0);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const endTimeRef = useRef<number | null>(null);

  const start = useCallback((seconds: number) => {
    const clean = Math.max(5, Math.round(seconds));
    setTotalSec(clean);
    setRemainingSec(clean);
    setFinished(false);
    setRunning(true);
    endTimeRef.current = Date.now() + clean * 1000;
  }, []);

  const adjust = useCallback((deltaSeconds: number) => {
    if (!endTimeRef.current) return;
    const nextEnd = Math.max(Date.now() + 1000, endTimeRef.current + deltaSeconds * 1000);
    endTimeRef.current = nextEnd;
    const nextRem = Math.max(1, Math.ceil((nextEnd - Date.now()) / 1000));
    setRemainingSec(nextRem);
    setTotalSec((prev) => Math.max(prev, nextRem));
    setFinished(false);
    setRunning(true);
  }, []);

  const skip = useCallback(() => {
    endTimeRef.current = null;
    setRunning(false);
    setFinished(false);
    setRemainingSec(0);
  }, []);

  useEffect(() => {
    if (!running) return;
    const interval = window.setInterval(() => {
      if (!endTimeRef.current) return;
      const diffMs = endTimeRef.current - Date.now();
      if (diffMs <= 0) {
        endTimeRef.current = null;
        setRemainingSec(0);
        setRunning(false);
        setFinished(true);
        playCompletionCue();
      } else {
        setRemainingSec(Math.ceil(diffMs / 1000));
      }
    }, 250);
    return () => window.clearInterval(interval);
  }, [running]);

  return { running, remainingSec, totalSec, finished, start, adjust, skip };
}
