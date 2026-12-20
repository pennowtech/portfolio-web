// Looks a book's details up again, the same way "Look up book" does in Add Book: the AI lookup
// (which also checks Google Books / Open Library) when an AI provider is set up, otherwise the
// keyless Google Books / Open Library lookup on its own.
import { getActiveProviderCreds, getActiveProviderInstance, loadAiConfig } from '@utils/admin/aiConfigStore';
import { loadBookSettings } from '@utils/books/bookSettingsStore';
import { aiConnOpts } from '@utils/admin/aiConnOpts';
import { isValidIsbn } from '@utils/books/isbnCheck';

const postJson = async (url, body) => {
  const res = await fetch(url, {
    method: 'POST',
    mode: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Admin-Origin': window.location.origin },
    body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) throw new Error(data.message || data.error?.message || 'The lookup failed.');
  return data;
};

const cleanIsbn = (value) =>
  String(value || '')
    .replace(/[^0-9X]/gi, '')
    .toUpperCase();

export const hasAiProvider = () => Boolean(getActiveProviderInstance(loadAiConfig()));

const lookupWithAi = async ({ title, author, isbn }) => {
  const creds = getActiveProviderCreds(loadAiConfig());
  // An invalid (often AI-invented) ISBN would find some other book: look up by title instead.
  const isbnOk = isValidIsbn(isbn);
  const data = await postJson('/api/admin/books/ai-autofill', {
    mode: isbnOk ? 'isbn' : 'title-author',
    ...(isbnOk ? { isbn: cleanIsbn(isbn) } : { title, ...(author ? { author } : {}) }),
    provider: creds.provider,
    apiKey: creds.apiKey,
    baseUrl: creds.baseUrl,
    model: creds.model,
    connOpts: aiConnOpts(creds),
    googleBooksApiKey: loadBookSettings().googleBooksApiKey,
    // The book is already in the library: look it up anyway instead of answering "already exists".
    forceRefetch: true
  });
  return { book: data.book || data, aiError: data.aiError || '' };
};

const lookupOnline = async ({ title, author, isbn }) => {
  const data = await postJson('/api/admin/books/library/enrich', {
    googleBooksApiKey: loadBookSettings().googleBooksApiKey || undefined,
    items: [{ key: 'book', title: title || '', author: author || '', isbn: isValidIsbn(isbn) ? cleanIsbn(isbn) : '' }]
  });
  const result = data.results?.book;
  if (!result?.ok) throw new Error(result?.message || 'No match found online.');
  return result.book;
};

/**
 * Returns { book, source: 'ai' | 'online', warning? }. Throws with a readable message when nothing was found.
 * `warning` says the AI step failed, so descriptions, themes and the like are missing.
 */
export const lookupBookDetails = async (query) => {
  if (hasAiProvider()) {
    try {
      const { book, aiError } = await lookupWithAi(query);
      if (!aiError) return { book, source: 'ai' };
      const warning = `The AI didn't answer (${aiError}), so descriptions, themes and audience couldn't be filled.`;
      // Keep the catalogue details the server did find, topped up by the keyless lookup where it has more.
      const online = await lookupOnline(query).catch(() => null);
      return { book: online ? { ...book, ...online } : book, source: online ? 'online' : 'ai', warning };
    } catch (error) {
      // The AI may be offline or out of quota: the keyless sources still often know the book. Say so, though,
      // or it looks as if the AI simply found nothing.
      try {
        const warning = `The AI lookup failed (${error.message}), so descriptions, themes and audience couldn't be filled.`;
        return { book: await lookupOnline(query), source: 'online', warning };
      } catch {
        throw error;
      }
    }
  }
  return { book: await lookupOnline(query), source: 'online' };
};

// Lookup sources answer "de" or "en"; the library stores language names.
const LANGUAGES = {
  en: 'English',
  de: 'German',
  fr: 'French',
  es: 'Spanish',
  it: 'Italian',
  pt: 'Portuguese',
  nl: 'Dutch',
  hi: 'Hindi',
  pa: 'Punjabi',
  ur: 'Urdu',
  ja: 'Japanese',
  zh: 'Chinese',
  ru: 'Russian',
  ar: 'Arabic',
  ko: 'Korean',
  pl: 'Polish',
  sv: 'Swedish',
  tr: 'Turkish'
};
const languageName = (value) => {
  const v = String(value || '').trim();
  return LANGUAGES[v.toLowerCase().slice(0, 2)] && v.length <= 5 ? LANGUAGES[v.toLowerCase().slice(0, 2)] : v;
};

const list = (value) => (Array.isArray(value) ? value.map((v) => String(v).trim()).filter(Boolean) : []);
const text = (value) => (value === null || value === undefined ? '' : String(value).trim());

// Fields a lookup may fill, in display order. Your own data (status, progress, rating, notes, shelf) is never touched.
export const REFRESH_FIELDS = [
  { key: 'title', label: 'Title', from: (b) => text(b.title) },
  { key: 'author', label: 'Author', from: (b) => text(b.author) },
  { key: 'coverUrl', label: 'Cover', from: (b) => text(b.coverUrl), kind: 'cover' },
  { key: 'description', label: 'Description', from: (b) => text(b.description), kind: 'long' },
  { key: 'whyRead', label: 'Why read it', from: (b) => text(b.whyRead), kind: 'long' },
  // Never suggest an ISBN with a wrong check digit (AI-invented ones usually have one).
  { key: 'isbn', label: 'ISBN', from: (b) => (isValidIsbn(b.isbn13 || b.isbn) ? cleanIsbn(b.isbn13 || b.isbn) : '') },
  { key: 'publisher', label: 'Publisher', from: (b) => text(b.publisher) },
  { key: 'publishedYear', label: 'Year', from: (b) => (Number(b.publishedYear) > 0 ? Number(b.publishedYear) : '') },
  {
    key: 'totalPages',
    label: 'Pages',
    from: (b) => (Number(b.totalPages || b.pages) > 0 ? Math.round(Number(b.totalPages || b.pages)) : '')
  },
  { key: 'genre', label: 'Genre', from: (b) => text(b.genre) },
  { key: 'language', label: 'Language', from: (b) => languageName(b.language) },
  { key: 'keyThemes', label: 'Key themes', from: (b) => list(b.keyThemes), kind: 'list' },
  { key: 'targetAudience', label: 'Who it’s for', from: (b) => list(b.targetAudience), kind: 'list' },
  { key: 'similarBooks', label: 'Similar books', from: (b) => list(b.similarBooks), kind: 'list' },
  { key: 'notableQuotes', label: 'Quotes', from: (b) => list(b.notableQuotes || b.quotes), kind: 'list' }
];

const currentValue = (book, field) => {
  if (field.key === 'totalPages') return Number(book.totalPages || book.pages) || '';
  if (field.key === 'notableQuotes') return list(book.notableQuotes || book.quotes);
  if (field.kind === 'list') return list(book[field.key]);
  if (field.key === 'isbn') return cleanIsbn(book.isbn13 || book.isbn);
  return book[field.key] ?? '';
};

const same = (a, b) =>
  Array.isArray(a) ? JSON.stringify(a) === JSON.stringify(b) : String(a).toLowerCase() === String(b).toLowerCase();
const isEmpty = (v) => (Array.isArray(v) ? v.length === 0 : v === '' || v === null || v === undefined || v === 0);

/**
 * What a lookup would change on a book: [{ key, label, kind, before, after, empty }].
 * `empty` marks fields the book doesn't have yet. Placeholder defaults (300 pages, "General", English)
 * count as empty, since they were never real data.
 */
export const diffLookup = (book, found) =>
  REFRESH_FIELDS.map((field) => {
    const after = field.from(found);
    const before = currentValue(book, field);
    const placeholder =
      (field.key === 'totalPages' && Number(before) === 300) ||
      (field.key === 'genre' && /^general$/i.test(before)) ||
      (field.key === 'coverUrl' && !before && !book.coverImage && !book.coverLocalPath);
    return { ...field, before, after, empty: isEmpty(before) || placeholder };
  }).filter((change) => !isEmpty(change.after) && !same(change.before, change.after));

/** The PATCH body for the chosen changes. */
export const updatesFromChanges = (changes) =>
  Object.fromEntries(
    changes.flatMap((c) => {
      if (c.key === 'totalPages') return [['totalPages', c.after]];
      if (c.key === 'notableQuotes')
        return [
          ['notableQuotes', c.after],
          ['quotes', c.after]
        ];
      // The record prefers isbn13 over isbn when both exist, so set both.
      if (c.key === 'isbn')
        return [
          ['isbn', c.after],
          ['isbn13', c.after]
        ];
      return [[c.key, c.after]];
    })
  );
