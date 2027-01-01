import { useCallback, useEffect, useRef, useState } from 'react';
import { getActiveProviderCreds, loadAiConfig } from '@utils/admin/aiConfigStore';

const API = '/api/admin/books/annotations';

const request = async (url, options) => {
  const response = await fetch(url, {
    ...options,
    // Codespaces' tunnel can rewrite Origin; the server also accepts this header (see utils/requestSecurity.js).
    mode: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      'X-Admin-Origin': window.location.origin,
      ...(options?.headers || {})
    }
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.ok === false) throw new Error(payload?.error?.message || 'Request failed.');
  return payload;
};

/**
 * Loads every annotation of the opened file once, then keeps local state in
 * sync optimistically: changes show immediately and roll back if the save fails.
 */
export const useAnnotations = (filePath, bookId = '') => {
  const [state, setState] = useState({ status: 'loading', fileKey: '', book: null, error: '' });
  const [items, setItems] = useState([]);
  const [saveError, setSaveError] = useState('');
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!filePath && !bookId) return undefined;
    let cancelled = false;
    setState({ status: 'loading', fileKey: '', book: null, error: '' });
    const qs = bookId ? `bookId=${encodeURIComponent(bookId)}` : `path=${encodeURIComponent(filePath)}`;
    // The database occasionally answers slowly and the request times out; that passes, so retry before giving up.
    const load = async () => {
      let lastError;
      for (const wait of [0, 1500, 4000]) {
        if (wait) await new Promise((r) => setTimeout(r, wait));
        if (cancelled) return;
        try {
          return await request(`${API}?${qs}`);
        } catch (error) {
          lastError = error;
          // A missing book won't appear on a retry.
          if (/could not be resolved|not found/i.test(error.message)) break;
        }
      }
      throw lastError;
    };
    load()
      .then((data) => {
        if (cancelled || !data) return;
        setItems(data.annotations);
        setState({ status: 'ready', fileKey: data.fileKey, book: data.book, error: '' });
      })
      .catch((error) => !cancelled && setState({ status: 'error', fileKey: '', book: null, error: error.message }));
    return () => {
      cancelled = true;
    };
  }, [filePath, bookId, attempt]);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  const create = useCallback(
    async (annotation) => {
      const tempId = `tmp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const optimistic = { ...annotation, id: tempId, createdAt: new Date().toISOString(), pending: true };
      setItems((current) => [...current, optimistic]);
      try {
        const { annotation: saved } = await request(API, {
          method: 'POST',
          body: JSON.stringify({ ...annotation, fileKey: state.fileKey, bookId: state.book?.id || null })
        });
        setItems((current) => current.map((a) => (a.id === tempId ? saved : a)));
        setSaveError('');
        return saved;
      } catch (error) {
        setItems((current) => current.filter((a) => a.id !== tempId));
        setSaveError(error.message);
        return null;
      }
    },
    [state.fileKey, state.book]
  );

  const update = useCallback(async (id, patch) => {
    const previous = itemsRef.current.find((a) => a.id === id);
    if (!previous) return null;
    setItems((current) => current.map((a) => (a.id === id ? { ...a, ...patch } : a)));
    try {
      const { annotation } = await request(`${API}/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
      setItems((current) => current.map((a) => (a.id === id ? annotation : a)));
      setSaveError('');
      return annotation;
    } catch (error) {
      setItems((current) => current.map((a) => (a.id === id ? previous : a)));
      setSaveError(error.message);
      return null;
    }
  }, []);

  const remove = useCallback(async (id) => {
    const previous = itemsRef.current.find((a) => a.id === id);
    setItems((current) => current.filter((a) => a.id !== id));
    try {
      await request(`${API}/${id}`, { method: 'DELETE' });
      setSaveError('');
      return true;
    } catch (error) {
      if (previous) setItems((current) => [...current, previous]);
      setSaveError(error.message);
    }
  }, []);

  return { ...state, items, reload, create, update, remove, saveError, clearSaveError: () => setSaveError('') };
};

const TRANSLATE_PROVIDER_KEY = 'sb_reader_translate_provider';
// 'untested': key never tried since it was last set. 'verified'/'invalid': the
// last "Test connection" call succeeded/failed, see lastTestedAt/lastTestError.
const KEY_STATUSES = ['untested', 'verified', 'invalid'];

export const loadTranslationSettings = () => {
  const empty = { engine: 'ai', googleApiKey: '', status: 'untested', lastTestedAt: null, lastTestError: '' };
  if (typeof window === 'undefined') return empty;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(TRANSLATE_PROVIDER_KEY) || '{}');
    return {
      engine: parsed.engine === 'google' ? 'google' : 'ai',
      googleApiKey: typeof parsed.googleApiKey === 'string' ? parsed.googleApiKey : '',
      status: KEY_STATUSES.includes(parsed.status) ? parsed.status : 'untested',
      lastTestedAt: typeof parsed.lastTestedAt === 'string' ? parsed.lastTestedAt : null,
      lastTestError: typeof parsed.lastTestError === 'string' ? parsed.lastTestError : ''
    };
  } catch {
    return empty;
  }
};

export const saveTranslationSettings = (next) => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      TRANSLATE_PROVIDER_KEY,
      JSON.stringify({
        engine: next?.engine === 'google' ? 'google' : 'ai',
        googleApiKey: String(next?.googleApiKey || '').trim(),
        status: KEY_STATUSES.includes(next?.status) ? next.status : 'untested',
        lastTestedAt: next?.lastTestedAt || null,
        lastTestError: String(next?.lastTestError || '')
      })
    );
  } catch {
    /* storage unavailable */
  }
};

/** Calls Google Translate directly with the given key, for the settings UI's "Test connection". */
export const testGoogleTranslateApiKey = async (apiKey) => {
  await request('/api/admin/books/ai-language', {
    method: 'POST',
    body: JSON.stringify({
      mode: 'translate',
      text: 'Hello',
      targetLanguage: 'english',
      provider: 'google-translate',
      apiKey: apiKey || undefined
    })
  });
};

/** Translation through Google Translate (if selected) or the active AI provider. Word meaning always uses the AI provider. */
export const requestLanguageHelp = async ({ mode, text, context, targetLanguage }) => {
  const translatePrefs = loadTranslationSettings();
  if (mode === 'translate' && translatePrefs.engine === 'google') {
    const { result } = await request('/api/admin/books/ai-language', {
      method: 'POST',
      body: JSON.stringify({
        mode,
        text,
        context,
        targetLanguage,
        provider: 'google-translate',
        apiKey: translatePrefs.googleApiKey || undefined
      })
    });
    return result;
  }
  const creds = getActiveProviderCreds(loadAiConfig());
  const { result } = await request('/api/admin/books/ai-language', {
    method: 'POST',
    body: JSON.stringify({
      mode,
      text,
      context,
      targetLanguage,
      provider: creds.provider,
      apiKey: creds.apiKey || undefined,
      baseUrl: creds.baseUrl || undefined,
      model: creds.model || undefined
    })
  });
  return result;
};

export const READER_LANGUAGES = [
  'English',
  'German',
  'French',
  'Spanish',
  'Italian',
  'Portuguese',
  'Dutch',
  'Hindi',
  'Punjabi',
  'Urdu',
  'Japanese',
  'Chinese (Simplified)',
  'Korean',
  'Russian',
  'Arabic',
  'Turkish',
  'Polish'
];

const LANGUAGE_KEY = 'sb_books_reader_target_language';
export const loadTargetLanguage = () => {
  try {
    const stored = localStorage.getItem(LANGUAGE_KEY);
    if (stored) return stored;
  } catch {
    // ignore
  }
  const browser = typeof navigator !== 'undefined' ? navigator.language?.slice(0, 2) : 'en';
  return { de: 'German', fr: 'French', es: 'Spanish', it: 'Italian', hi: 'Hindi', nl: 'Dutch' }[browser] || 'German';
};
export const saveTargetLanguage = (language) => {
  try {
    localStorage.setItem(LANGUAGE_KEY, language);
  } catch {
    // ignore
  }
};

export const HIGHLIGHT_COLORS = {
  yellow: { label: 'Yellow', swatch: '#facc15', fill: 'rgba(250, 204, 21, 0.38)' },
  green: { label: 'Green', swatch: '#4ade80', fill: 'rgba(74, 222, 128, 0.34)' },
  blue: { label: 'Blue', swatch: '#60a5fa', fill: 'rgba(96, 165, 250, 0.34)' },
  pink: { label: 'Pink', swatch: '#f472b6', fill: 'rgba(244, 114, 182, 0.32)' },
  purple: { label: 'Purple', swatch: '#a78bfa', fill: 'rgba(167, 139, 250, 0.34)' }
};
export const KIND_UNDERLINE = { translation: '#6366f1', word: '#0d9488' };
