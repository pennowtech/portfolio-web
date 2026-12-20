// Looks scanned files up in Google Books / Open Library (the same keyless
// sources the Add Book form uses). The AI enrichment path stays on
// /api/admin/books/ai-autofill, which the scanner calls per book when the
// user asks for it.
import { z } from 'zod';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { lookupByIsbn, lookupByTitleAuthor } from '@utils/books/bookMetadataLookup';

const enrichSchema = z.object({
  items: z
    .array(
      z.object({
        key: z.string().min(1).max(2000),
        title: z.string().trim().max(300).optional().default(''),
        author: z.string().trim().max(300).optional().default(''),
        isbn: z.string().trim().max(32).optional().default('')
      })
    )
    .min(1)
    .max(20),
  googleBooksApiKey: z.string().trim().max(200).optional()
});

const STOP_WORDS = new Set(['the', 'and', 'for', 'with', 'from', 'book', 'books', 'ebook', 'guide', 'edition']);
const words = (text) =>
  String(text || '')
    .toLowerCase()
    .replace(/c\+\+/g, 'cpp')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));

// Lookups run automatically after a scan, so a loose hit must not silently fill in another book's details.
// "(German Edition)", "[Kindle Edition]" and series notes like "(Sumpfloch-Saga-Sammelband 1)" are labels
// from the store, not part of the title the lookup sources know.
const coreTitle = (title) =>
  String(title || '')
    .replace(/[([][^)\]]*\b(?:edition|ausgabe|series|reihe|band|volume|vol\.?|book|sammelband)\b[^)\]]*[)\]]/gi, ' ')
    .trim();
const uniqueWords = (text) => [...new Set(words(text))];

const sameAuthor = (item, book) => {
  const surname = words(String(item.author || '').split(',')[0]).pop();
  return Boolean(surname && book.author && words(book.author).includes(surname));
};

const isConfidentMatch = (item, book) => {
  const wanted = uniqueWords(coreTitle(item.title) || item.title);
  const found = new Set(words(book.title));
  // The source has our main title (before any ":", " - " or bracket) and the same author; ours only adds a
  // subtitle or series name. "Effective Modern C++" still doesn't accept "Effective C++".
  const mainTitle = uniqueWords(String(item.title || '').split(/\s*[:([]|\s[-–—]\s/)[0]);
  if (
    mainTitle.length >= 2 &&
    sameAuthor(item, book) &&
    mainTitle.every((w) => found.has(w)) &&
    [...found].every((w) => wanted.includes(w))
  )
    return true;
  // File names lose the colon: "The Lean CEO Leading the Way" is "Lean CEO" + subtitle. Accept when the
  // source title is the first words of ours, in order, by the same author ("Effective C++" isn't the start
  // of "Effective Modern C++").
  const foundInOrder = words(book.title);
  if (foundInOrder.length >= 2 && sameAuthor(item, book) && foundInOrder.every((w, i) => wanted[i] === w)) return true;
  // ISBN sources occasionally return an unrelated book (978-0812985849 came back as a Lady Bird Johnson
  // biography), so an ISBN hit must still share a title word when we know the title.
  if (item.isbn) return !wanted.length || wanted.some((w) => found.has(w));
  if (!wanted.length) return false;
  const matched = wanted.filter((w) => found.has(w)).length;
  const overlap = matched / wanted.length;
  // Short titles must match every word ("Effective Modern C++" is not "Effective C++"); long ones may miss one in five.
  if (wanted.length - matched > Math.floor(wanted.length / 5)) return false;
  // "Rust Book" with no author is too vague to trust whatever comes back first.
  if (!item.author && wanted.length < 2) return false;
  // Without an author, a much longer title is another book that merely contains our words
  // ("Docker Notes" is not "Notes on the Docker Family of Westmorland").
  if (!item.author && found.size - matched > 1) return false;
  if (item.author) {
    const surname = words(item.author.split(',')[0]).pop();
    // A different author is fine for a long, exactly-matching title (embedded authors are sometimes the typesetter).
    if (surname && book.author && !words(book.author).includes(surname) && !(overlap === 1 && wanted.length >= 3))
      return false;
  }
  return true;
};

export default async function handler(req, res) {
  const actor = await requireIssueboardAdminApi(req, res);
  if (!actor) return;
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: { message: 'Method not allowed.' } });
  }
  if (!requireSameOriginMutation(req, res)) return;
  const parsed = enrichSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: { message: 'Invalid lookup request.' } });

  const apiKey = parsed.data.googleBooksApiKey || process.env.GOOGLE_BOOKS_API_KEY?.trim() || undefined;
  const results = {};
  // Sequential on purpose: the keyless Google Books quota rate-limits bursts.
  for (const item of parsed.data.items) {
    try {
      // Try each strategy until one returns a confident match. Embedded "authors" are sometimes the
      // typesetter or uploader, hence the title-only retry.
      const strategies = [
        item.isbn && (() => lookupByIsbn(item.isbn, apiKey)),
        item.title && (() => lookupByTitleAuthor(item.title, item.author, apiKey)),
        item.title && item.author && (() => lookupByTitleAuthor(item.title, '', apiKey))
      ].filter(Boolean);
      let accepted = null;
      let rejected = null;
      for (const run of strategies) {
        const book = await run();
        if (!book) continue;
        if (isConfidentMatch(item, book)) {
          accepted = book;
          break;
        }
        rejected ||= book;
      }
      if (accepted) results[item.key] = { ok: true, book: accepted };
      else if (rejected)
        results[item.key] = {
          ok: false,
          message: `Uncertain match skipped ("${rejected.title}" by ${rejected.author || 'unknown'}). Fix the title/author or try AI enrich.`
        };
      else results[item.key] = { ok: false, message: 'No match found online.' };
    } catch (error) {
      results[item.key] = { ok: false, message: error?.message || 'Lookup failed.' };
    }
  }
  return res.status(200).json({ ok: true, results });
}
