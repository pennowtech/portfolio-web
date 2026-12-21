// Shared "the provider is busy" retry policy for agentic/tool-calling calls,
// ported from the architecture-doc assistant's busy-retry behaviour: 429,
// 502/503/504, and "overloaded" responses get retried with the same
// 3/8/15/30s backoff, abortable between attempts.
const BUSY_HTTP_STATUS = new Set([429, 502, 503, 504]);
const BACKOFF_SECONDS = [3, 8, 15, 30];

export class AiBusyError extends Error {
  constructor(message, { status } = {}) {
    super(message);
    this.name = 'AiBusyError';
    this.status = status;
  }
}

export const isBusyError = (error) => {
  if (!error) return false;
  if (BUSY_HTTP_STATUS.has(error.status)) return true;
  return /overloaded|rate limit|too many requests/i.test(String(error.message || ''));
};

const sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    if (!signal) return;
    if (signal.aborted) {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true }
    );
  });

// Runs `fn`, retrying on busy errors with the 3/8/15/30s backoff. `onRetry`
// is called before each wait so the caller can stream a countdown to the
// client; `isAborted` is polled so a stopped chat doesn't keep retrying.
export const withBusyRetry = async (fn, { signal, onRetry, isAborted } = {}) => {
  for (let attempt = 0; ; attempt += 1) {
    if (isAborted?.() || signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    try {
      return await fn();
    } catch (error) {
      if (!isBusyError(error) || attempt >= BACKOFF_SECONDS.length) throw error;
      const waitSeconds = BACKOFF_SECONDS[attempt];
      onRetry?.({ attempt: attempt + 1, maxAttempts: BACKOFF_SECONDS.length, waitSeconds, message: error.message });
      await sleep(waitSeconds * 1000, signal);
    }
  }
};
