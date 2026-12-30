// Tools the book assistant's agent loop can call, mirroring the architecture
// doc's arch_sections.py pattern (list_sections/add_section/update_section)
// but scoped to the books_library table via bookRepository.js.
//
// Each tool has a JSON-Schema `parameters` object (shared shape works for
// both OpenAI-style `function.parameters` and Anthropic's `input_schema`,
// see utils/aiProviders.js). `mutating: true` tools are gated by the chat's
// permission mode in pages/api/admin/books/ai-chat.js; read-only tools
// always run immediately. `execute` returns `{ before, after }` for mutating
// tools so the UI can render a diff and offer Undo.
import { listBooks, findBook, insertBook, patchBook, removeBook } from './bookRepository';
import { listCollections } from './collectionsRepository';
import { isSafeRemoteCoverUrl, mirrorRemoteCover } from './coverStorage';
import { readUrl, WebReadError } from './webReader';

// Collections are user-defined (see collectionsRepository.js), so their ids can't be a static
// enum here; call list_collections first to see the real ones. "wishlist" is never a shelf --
// it's one of STATUSES, a book's reading status, independent of which collection it's in.
const STATUSES = ['wishlist', 'shelved', 'queued', 'reading', 'completed', 'reference'];
const FORMATS = ['physical', 'ebook', 'audio'];

const bookFieldsSchema = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    author: { type: 'string' },
    shelf: { type: 'string', description: "A collection id from list_collections, e.g. 'technical'." },
    status: {
      type: 'string',
      enum: STATUSES,
      description:
        'shelved = in the library, no reading plans yet (the default for books you add); queued = picked to read next; wishlist = wanted but not owned.'
    },
    format: { type: 'string', enum: FORMATS },
    bookKind: {
      type: 'string',
      enum: ['library', 'study_book'],
      description: 'Use "study_book" when creating a study notes book for the Study Shelf; default is "library".'
    },
    description: { type: 'string', description: 'Synopsis / overview.' },
    whyRead: { type: 'string', description: 'Why this book is worth reading / its core value.' },
    notes: { type: 'string', description: "The reader's personal notes." },
    legacy: { type: 'string', description: 'Legacy / cultural impact.' },
    keyThemes: { type: 'array', items: { type: 'string' } },
    targetAudience: { type: 'array', items: { type: 'string' } },
    notableQuotes: { type: 'array', items: { type: 'string' } },
    publisher: { type: 'string' },
    publishedYear: { type: 'integer' },
    genre: { type: 'string' },
    language: { type: 'string' },
    isbn: { type: 'string' },
    rating: { type: 'number', minimum: 0, maximum: 5 },
    currentPage: { type: 'integer', minimum: 0 },
    totalPages: { type: 'integer', minimum: 1 },
    coverUrl: {
      type: 'string',
      description:
        'Direct https:// image URL (e.g. Amazon, Open Library, Google Books) to download and attach as the book cover.'
    }
  },
  additionalProperties: false
};

const withMirroredCover = async (fields, fallbackTitle = '') => {
  if (!fields?.coverUrl) return fields || {};
  const url = String(fields.coverUrl).trim();
  if (!isSafeRemoteCoverUrl(url)) throw new Error('Cover URL must be a public https:// image link.');
  try {
    const mirrored = await mirrorRemoteCover(url, { title: fields.title || fallbackTitle });
    if (mirrored?.url) return { ...fields, coverUrl: url, coverImage: mirrored.url };
  } catch {
    // Keep remote coverUrl as fallback if remote mirroring is blocked.
  }
  return { ...fields, coverUrl: url };
};

const compactBook = (book) => ({
  id: book.id,
  title: book.title,
  author: book.author,
  shelf: book.shelf,
  status: book.status,
  bookKind: book.bookKind || 'library',
  rating: book.rating,
  publishedYear: book.publishedYear,
  genre: book.genre
});

const matches = (haystack, needle) =>
  String(haystack || '')
    .toLowerCase()
    .includes(needle);

export const BOOK_TOOLS = [
  {
    name: 'list_collections',
    mutating: false,
    description:
      "List the library's collections (what a book's `shelf` can be set to) with how many books are in each. " +
      "Call this before setting or filtering by `shelf` -- they're user-defined, not a fixed list.",
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    execute: async () => ({ collections: await listCollections() })
  },
  {
    name: 'list_books',
    mutating: false,
    description:
      'List books in the library, optionally filtered by shelf, status, or a text query over title/author/genre.',
    parameters: {
      type: 'object',
      properties: {
        shelf: { type: 'string', description: 'A collection id from list_collections.' },
        status: { type: 'string', enum: STATUSES },
        query: { type: 'string', description: 'Case-insensitive substring match over title, author and genre.' }
      },
      additionalProperties: false
    },
    execute: async ({ shelf, status, query } = {}) => {
      const books = await listBooks();
      const q = query ? String(query).toLowerCase() : '';
      const filtered = books.filter(
        (b) =>
          (!shelf || b.shelf === shelf) &&
          (!status || b.status === status) &&
          (!q || matches(b.title, q) || matches(b.author, q) || matches(b.genre, q))
      );
      return { count: filtered.length, books: filtered.slice(0, 200).map(compactBook) };
    }
  },
  {
    name: 'get_book',
    mutating: false,
    description: 'Get the full record for one book by id, including notes, quotes, themes, and why-read.',
    parameters: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
      additionalProperties: false
    },
    execute: async ({ id }) => {
      const book = await findBook(id);
      if (!book) return { error: `No book with id "${id}".` };
      return { book };
    }
  },
  {
    name: 'search_quotes',
    mutating: false,
    description: 'Search notable quotes and descriptions across the whole library for a phrase.',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string' } },
      required: ['query'],
      additionalProperties: false
    },
    execute: async ({ query }) => {
      const q = String(query || '').toLowerCase();
      if (!q) return { matches: [] };
      const books = await listBooks();
      const results = [];
      for (const book of books) {
        const quoteHits = (book.notableQuotes || []).filter((quote) => quote.toLowerCase().includes(q));
        const descHit = matches(book.description, q) ? [book.description] : [];
        if (quoteHits.length || descHit.length) {
          results.push({ id: book.id, title: book.title, author: book.author, quotes: [...quoteHits, ...descHit] });
        }
      }
      return { matches: results.slice(0, 30) };
    }
  },
  {
    name: 'read_url',
    mutating: false,
    description: 'Fetch a web page and return its text content, for a URL the user asked about mid-conversation.',
    parameters: {
      type: 'object',
      properties: { url: { type: 'string' } },
      required: ['url'],
      additionalProperties: false
    },
    execute: async ({ url }) => {
      try {
        return await readUrl(url);
      } catch (error) {
        return { url, error: error instanceof WebReadError ? error.message : 'Could not read that URL.' };
      }
    }
  },
  {
    name: 'update_book',
    mutating: true,
    description:
      "Update one book's fields (shelf, status, metadata, notes, themes, quotes, etc). Only send the fields that should change.",
    parameters: {
      type: 'object',
      properties: { id: { type: 'string' }, fields: bookFieldsSchema },
      required: ['id', 'fields'],
      additionalProperties: false
    },
    execute: async ({ id, fields }) => {
      const before = await findBook(id);
      if (!before) return { error: `No book with id "${id}".` };
      const prepared = await withMirroredCover(fields || {}, before.title);
      const after = await patchBook(id, prepared);
      return { before, after };
    }
  },
  {
    name: 'create_book',
    mutating: true,
    description: 'Add a new book to the library.',
    parameters: {
      type: 'object',
      properties: { fields: { ...bookFieldsSchema, required: ['title', 'author'] } },
      required: ['fields'],
      additionalProperties: false
    },
    execute: async ({ fields }) => {
      const prepared = await withMirroredCover(fields || {});
      const after = await insertBook(prepared);
      return { before: null, after };
    }
  },
  {
    name: 'set_book_cover',
    mutating: true,
    description:
      'Download a book cover image from a public https:// URL (e.g. Amazon, Open Library, Google Books) and attach it to an existing book record.',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        coverUrl: { type: 'string', description: 'Direct https:// image URL for the book cover.' }
      },
      required: ['id', 'coverUrl'],
      additionalProperties: false
    },
    execute: async ({ id, coverUrl }) => {
      const before = await findBook(id);
      if (!before) return { error: `No book with id "${id}".` };
      const prepared = await withMirroredCover({ coverUrl }, before.title);
      const after = await patchBook(id, prepared);
      return { before, after };
    }
  },
  {
    name: 'delete_book',
    mutating: true,
    description: 'Permanently remove a book from the library.',
    parameters: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
      additionalProperties: false
    },
    execute: async ({ id }) => {
      const before = await findBook(id);
      if (!before) return { error: `No book with id "${id}".` };
      const deleted = await removeBook(id);
      return deleted ? { before, after: null } : { error: 'Delete failed.' };
    }
  }
];

export const BOOK_TOOLS_BY_NAME = Object.fromEntries(BOOK_TOOLS.map((t) => [t.name, t]));
