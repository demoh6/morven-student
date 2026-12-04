import { useCallback, useEffect, useRef, useState } from 'react';

/** `m:ss` label used by the compact sleep-timer control. */
export function formatSleepRemaining(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export interface SleepTimer {
  active: boolean;
  remainingMs: number;
  remainingLabel: string | null;
  start: (minutes: number) => void;
  cancel: () => void;
}

/**
 * One-shot playback sleep timer.
 *
 * The timer is intentionally component-local: leaving the Quran page unmounts
 * the hook and clears its interval, so a stale timer can never fire later.
 */
export function useSleepTimer(onExpire: () => void): SleepTimer {
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const onExpireRef = useRef(onExpire);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    if (endsAt === null) return;

    setNow(Date.now());
    let fired = false;

    const tick = () => {
      const remaining = endsAt - Date.now();
      setNow(Date.now());

      if (remaining <= 0) {
        if (!fired) {
          fired = true;
          onExpireRef.current();
        }
        setEndsAt(null);
      }
    };

    tick();
    const interval = window.setInterval(tick, 1000);

    return () => window.clearInterval(interval);
  }, [endsAt]);

  const start = useCallback((minutes: number) => {
    if (!Number.isFinite(minutes) || minutes <= 0) return;

    setEndsAt(Date.now() + minutes * 60_000);
    setNow(Date.now());
  }, []);

  const cancel = useCallback(() => {
    setEndsAt(null);
  }, []);

  const remainingMs = endsAt === null ? 0 : Math.max(0, endsAt - now);

  return {
    active: endsAt !== null,
    remainingMs,
    remainingLabel:
      endsAt === null ? null : formatSleepRemaining(remainingMs),
    start,
    cancel,
  };
}
