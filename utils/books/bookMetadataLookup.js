import { toIsbn13 } from '@utils/books/isbnCheck';

// Free, keyless lookups used to autofill bibliographic fields.
// Primary source: Google Books API (https://www.googleapis.com/books/v1/volumes)
// Secondary/fallback source: Open Library API (https://openlibrary.org & https://covers.openlibrary.org)
const GOOGLE_BOOKS_API = 'https://www.googleapis.com/books/v1/volumes';
const OPENLIBRARY_COVERS_API = 'https://covers.openlibrary.org';
const OPENLIBRARY_SEARCH_API = 'https://openlibrary.org/search.json';

export class BookLookupError extends Error {}

const normalizeIsbn = (value) =>
  String(value || '')
    .replace(/[^0-9Xx]/g, '')
    .toUpperCase();

const pickIsbn = (identifiers = []) => {
  const isbn13 = identifiers.find((id) => id.type === 'ISBN_13')?.identifier || '';
  const isbn10 = identifiers.find((id) => id.type === 'ISBN_10')?.identifier || '';
  return { isbn13, isbn: isbn13 || isbn10 };
};

const fromVolume = (volume) => {
  const info = volume?.volumeInfo;
  if (!info?.title) return null;
  const { isbn13, isbn } = pickIsbn(info.industryIdentifiers);
  const publishedYear = info.publishedDate ? Number.parseInt(info.publishedDate.slice(0, 4), 10) : null;
  return {
    title: info.title,
    author: (info.authors || []).join(', '),
    totalPages: info.pageCount || undefined,
    publishedYear: Number.isFinite(publishedYear) ? publishedYear : null,
    genre: (info.categories || [])[0] || '',
    language: info.language === 'en' ? 'English' : info.language || '',
    publisher: info.publisher || '',
    isbn,
    isbn13,
    description: (info.description || '').replace(/<[^>]+>/g, ''),
    coverUrl: (info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail || '').replace(/^http:/, 'https:'),
    rating: typeof info.averageRating === 'number' ? info.averageRating : undefined
  };
};

const completenessScore = (book) =>
  (book.totalPages ? 1 : 0) +
  (book.genre ? 1 : 0) +
  (book.publisher ? 1 : 0) +
  (book.isbn13 ? 1 : 0) +
  (book.coverUrl ? 1 : 0) +
  (book.description ? 1 : 0) +
  (book.publishedYear ? 1 : 0);

const searchGoogleBooks = async (query, apiKey, wantedTitle = '') => {
  const keyParam = apiKey ? `&key=${encodeURIComponent(apiKey)}` : '';
  const url = `${GOOGLE_BOOKS_API}?q=${encodeURIComponent(query)}&maxResults=5${keyParam}`;
  let response;
  try {
    response = await fetch(url);
  } catch {
    throw new BookLookupError('Could not reach Google Books to look this up.');
  }
  if (!response.ok) {
    if (response.status === 429) {
      throw new BookLookupError('Google Books rate-limited this request. Try again in a moment.');
    }
    throw new BookLookupError('Google Books lookup is temporarily unavailable.');
  }
  const data = await response.json();
  const items = Array.isArray(data.items) ? data.items : [];
  // Google answers loose title searches with unrelated books (a spelling workbook for "Die Sumpfloch-Saga"):
  // keep only results whose title shares enough words with the one asked for.
  const candidates = items
    .map(fromVolume)
    .filter(Boolean)
    .filter((candidate) => !wantedTitle || titleSimilarity(wantedTitle, candidate.title) >= MIN_TITLE_SIMILARITY);
  if (candidates.length === 0) return null;
  // Closest title first (so "Effective Modern C++" doesn't become "Effective C++"), then the most complete record.
  const score = (candidate) =>
    (wantedTitle ? titleSimilarity(wantedTitle, candidate.title) * 100 : 0) + completenessScore(candidate);
  return candidates.reduce((best, candidate) => (score(candidate) > score(best) ? candidate : best));
};

const MIN_TITLE_SIMILARITY = 0.25;

const titleWords = (text) =>
  String(text || '')
    .toLowerCase()
    // "(German Edition)", "[Series 1]": store and series labels, not part of the title.
    .replace(/[([][^)\]]*[)\]]/g, ' ')
    .split(':')[0]
    .replace(/c\+\+/g, 'cpp')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 2 && !['the', 'a', 'an'].includes(w));

/** Jaccard similarity of the main-title words (subtitles ignored), 0..1. */
const titleSimilarity = (a, b) => {
  const x = new Set(titleWords(a));
  const y = new Set(titleWords(b));
  if (!x.size || !y.size) return 0;
  const shared = [...x].filter((w) => y.has(w)).length;
  return shared / (x.size + y.size - shared);
};

export const lookupCoverFromOpenLibrary = async ({ isbn, title, author }) => {
  const clean = normalizeIsbn(isbn);
  if (clean) {
    try {
      const url = `${OPENLIBRARY_COVERS_API}/b/isbn/${encodeURIComponent(clean)}-L.jpg?default=false`;
      const res = await fetch(url, { method: 'HEAD' });
      if (res.ok) return url;
    } catch {
      // Fall through to title+author search
    }
  }

  const t = String(title || '').trim();
  const a = String(author || '').trim();
  if (!t) return null;

  try {
    const q = a ? `title=${encodeURIComponent(t)}&author=${encodeURIComponent(a)}` : `title=${encodeURIComponent(t)}`;
    const res = await fetch(`${OPENLIBRARY_SEARCH_API}?${q}&limit=1`);
    if (!res.ok) return null;
    const data = await res.json();
    const doc = data?.docs?.[0];
    const coverId = doc?.cover_i || doc?.cover_id;
    if (coverId) {
      const coverUrl = `${OPENLIBRARY_COVERS_API}/b/id/${coverId}-L.jpg`;
      const verify = await fetch(coverUrl, { method: 'HEAD' });
      if (verify.ok) return coverUrl;
    }
  } catch {
    // Graceful fallback
  }
  return null;
};

// The search API no longer returns isbn/ratings unless asked for explicitly.
const OPENLIBRARY_SEARCH_FIELDS =
  'key,title,author_name,number_of_pages_median,first_publish_year,subject,language,publisher,isbn,cover_i,ratings_average';

// Search results carry no synopsis; the work record usually does.
const fetchOpenLibraryDescription = async (workKey) => {
  try {
    const res = await fetch(`https://openlibrary.org${workKey}.json`);
    if (!res.ok) return '';
    const work = await res.json();
    const text = typeof work.description === 'string' ? work.description : work.description?.value || '';
    return text.replace(/\r\n/g, '\n').trim().slice(0, 5000);
  } catch {
    return '';
  }
};

const searchOpenLibrary = async ({ isbn, title, author }) => {
  try {
    let url;
    if (isbn) {
      url = `${OPENLIBRARY_SEARCH_API}?isbn=${encodeURIComponent(isbn)}&limit=1`;
    } else {
      const t = String(title || '').trim();
      const a = String(author || '').trim();
      if (!t) return null;
      url = `${OPENLIBRARY_SEARCH_API}?title=${encodeURIComponent(t)}${a ? `&author=${encodeURIComponent(a)}` : ''}&limit=1`;
    }
    const res = await fetch(`${url}&fields=${OPENLIBRARY_SEARCH_FIELDS}`);
    if (!res.ok) return null;
    const data = await res.json();
    const doc = data?.docs?.[0];
    if (!doc || !doc.title) return null;
    const description = doc.key ? await fetchOpenLibraryDescription(doc.key) : '';

    const coverId = doc.cover_i || doc.cover_id;
    const coverUrl = coverId ? `${OPENLIBRARY_COVERS_API}/b/id/${coverId}-L.jpg` : '';
    const isbn13 = (doc.isbn || []).find((id) => id.length === 13) || '';
    const isbn10 = (doc.isbn || []).find((id) => id.length === 10) || '';

    return {
      title: doc.title,
      author: Array.isArray(doc.author_name) ? doc.author_name.join(', ') : doc.author_name || '',
      totalPages: doc.number_of_pages_median || undefined,
      publishedYear: doc.first_publish_year || null,
      genre: (doc.subject || [])[0] || '',
      language: Array.isArray(doc.language) ? (doc.language[0] === 'eng' ? 'English' : doc.language[0]) : '',
      publisher: Array.isArray(doc.publisher) ? doc.publisher[0] : doc.publisher || '',
      isbn: isbn13 || isbn10,
      isbn13,
      description,
      coverUrl,
      rating: doc.ratings_average ? Number(doc.ratings_average.toFixed(1)) : undefined
    };
  } catch {
    return null;
  }
};

export const lookupByIsbn = async (isbn, apiKey) => {
  const clean = normalizeIsbn(isbn);
  if (!clean) return null;
  let book = null;
  try {
    book = await searchGoogleBooks(`isbn:${clean}`, apiKey);
    // Google answers an unknown ISBN with the nearest one it has (a different book): only accept an exact match.
    const wanted = toIsbn13(clean);
    if (book && wanted && ![book.isbn13, book.isbn].map(toIsbn13).includes(wanted)) book = null;
  } catch (err) {
    // Google Books often refuses keyless requests (rate limits, blocked networks): Open Library still knows most books.
    if (!(err instanceof BookLookupError)) throw err;
    book = await searchOpenLibrary({ isbn: clean });
    if (!book) throw err;
  }

  if (!book) {
    book = await searchOpenLibrary({ isbn: clean });
  }

  if (book && !book.coverUrl) {
    const olCover = await lookupCoverFromOpenLibrary({ isbn: clean, title: book.title, author: book.author });
    if (olCover) book.coverUrl = olCover;
  }

  return book;
};

export const lookupByTitleAuthor = async (title, author, apiKey) => {
  const t = String(title || '').trim();
  const a = String(author || '').trim();
  if (!t) return null;
  const query = a ? `intitle:${t} inauthor:${a}` : `intitle:${t}`;
  let book = null;
  try {
    book = await searchGoogleBooks(query, apiKey, t);
  } catch (err) {
    if (!(err instanceof BookLookupError)) throw err;
    book = await searchOpenLibrary({ title: t, author: a });
    if (!book) throw err;
  }

  if (!book) {
    book = await searchOpenLibrary({ title: t, author: a });
  }

  if (book && !book.coverUrl) {
    const olCover = await lookupCoverFromOpenLibrary({
      isbn: book.isbn13 || book.isbn,
      title: book.title,
      author: book.author
    });
    if (olCover) book.coverUrl = olCover;
  }

  return book;
};
