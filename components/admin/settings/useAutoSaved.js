import { useCallback, useEffect, useRef, useState } from 'react';

// Keeps a settings object in state and writes it back through `save` a short
// moment after each change, so nothing is lost when the dialog closes, a tab
// switches, or the page reloads. `flush` writes any pending change right away
// (used on unmount and on Ctrl/Cmd+S). `savedTick` changes on every write so
// the caller can show a "Saved" status.
export const useAutoSaved = (load, save, delay = 400) => {
  const [value, setValue] = useState(load);
  const [savedTick, setSavedTick] = useState(0);
  const pendingRef = useRef(null);
  const timerRef = useRef(null);
  const saveRef = useRef(save);

  useEffect(() => {
    saveRef.current = save;
  }, [save]);

  const flush = useCallback(() => {
    clearTimeout(timerRef.current);
    timerRef.current = null;
    if (pendingRef.current === null) return false;
    const next = pendingRef.current;
    pendingRef.current = null;
    saveRef.current(next);
    setSavedTick((n) => n + 1);
    return true;
  }, []);

  const update = useCallback(
    (updater) => {
      setValue((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        if (next === prev) return prev;
        pendingRef.current = next;
        return next;
      });
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(flush, delay);
    },
    [delay, flush]
  );

  useEffect(() => {
    const onUnload = () => flush();
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      flush();
    };
  }, [flush]);

  return { value, update, flush, savedTick };
};

export default useAutoSaved;
