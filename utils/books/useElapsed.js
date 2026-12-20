// Timing for slow lookups (local AI models can take minutes): a live counter while waiting, and the final
// duration afterwards.
import { useEffect, useState } from 'react';

/** 850 ms → "0.9 s", 42 s → "42 s", 202 s → "3 min 22 s". */
export const formatDuration = (ms) => {
  if (!Number.isFinite(ms) || ms < 0) return '';
  if (ms < 10_000) return `${(ms / 1000).toFixed(1)} s`;
  const total = Math.round(ms / 1000);
  if (total < 60) return `${total} s`;
  const m = Math.floor(total / 60);
  const s = total % 60;
  return s ? `${m} min ${s} s` : `${m} min`;
};

/** Live "0:42" counter while `startedAt` (a Date.now() value) is set; '' otherwise. */
export const useElapsed = (startedAt) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startedAt) return undefined;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [startedAt]);
  if (!startedAt) return '';
  const total = Math.max(0, Math.floor((now - startedAt) / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

/** Inline live counter, for lists where each row has its own start time. */
export const Elapsed = ({ startedAt }) => useElapsed(startedAt);

/** Start/stop timestamps for event handlers. */
export const nowMs = () => Date.now();
