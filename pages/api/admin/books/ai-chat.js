import { z } from 'zod';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { findBook } from '@utils/books/bookRepository';
import { BOOK_TOOLS } from '@utils/books/bookAiTools';
import { extractUrls, readUrl, WebReadError } from '@utils/books/webReader';
import { agentChatRequestFields, hasUsableProvider, runAgentChat } from '@utils/ai/agentChatLoop';

// The book assistant: the shared agent loop (utils/ai/agentChatLoop.js)
// grounded in one book, or in the whole library when no book is focused.
export const config = { api: { bodyParser: { sizeLimit: '8mb' } } };

const requestSchema = z.object({
  bookId: z.string().nullable().optional(),
  readingPosition: z.string().max(200).nullable().optional(),
  ...agentChatRequestFields
});

const bookDossier = (book) => {
  const themes = book.keyThemes?.length ? book.keyThemes.join(', ') : 'None listed';
  const audience = book.targetAudience?.length ? book.targetAudience.join(', ') : 'General readers';
  const quotes = book.notableQuotes?.length ? book.notableQuotes.map((q) => `"${q}"`).join('\n') : '';
  return `BOOK DOSSIER (id: ${book.id}):
- Title: "${book.title}"
- Author: "${book.author || 'Unknown'}"
- Published Year: ${book.publishedYear || 'Unknown'}
- Publisher: ${book.publisher || 'Unknown'}
- Shelf: ${book.shelf} · Status: ${book.status}
${book.description ? `- Synopsis: ${book.description}` : ''}
${book.whyRead ? `- Why Read: ${book.whyRead}` : ''}
- Key Themes: ${themes}
- Audience: ${audience}
${quotes ? `- Notable Quotes:\n${quotes}` : ''}
${book.legacy ? `- Legacy: ${book.legacy}` : ''}
${book.notes ? `- Reader's Notes: ${book.notes}` : ''}`;
};

const buildSystemPrompt = ({ book, urlContext, readingPosition }) => {
  const base = book
    ? `You are a scholarly, deeply knowledgeable reading companion grounded in one specific book from the user's personal library.\n\n${bookDossier(book)}\n\nGround your answers in this book's arguments, frameworks and examples.`
    : `You are the librarian assistant for the user's personal book collection ("the bookshelf"). Use your tools to look up, compare, and -- when asked -- edit any book's details, shelf, status, tags or notes.`;
  const positionBlock =
    book && readingPosition
      ? `\n\nThe user currently has this book open at: "${readingPosition}". When they ask about "this chapter", "this page", "where I am" or similar without naming a different part of the book, assume they mean this spot -- don't default to the book's opening or a different chapter.`
      : '';
  const urlsBlock = urlContext?.length
    ? `\n\nThe user referenced these URLs -- here is their content:\n${urlContext
        .map((u) => (u.error ? `${u.url}: (could not read -- ${u.error})` : `${u.url}:\n${u.text}`))
        .join('\n\n')}`
    : '';
  const photoBlock = `\n\nWhen a photo of books is attached: look at the whole image and list every distinct book you can identify from its spine or cover, not just the first or clearest one. For each, fill in real details from what you know (author, published year, genre, a short description, key themes, target audience) rather than leaving fields blank or guessing wildly -- if you aren't sure of a detail, say so in the description rather than inventing it. Call list_books or search_quotes first to check whether a book is already on the shelf before calling create_book for it, so photos don't create duplicates. After adding what you can, give a short summary: what you added, what you skipped (e.g. already owned, or the cover was unreadable), and why.`;
  return `${base}${positionBlock}${urlsBlock}${photoBlock}\n\nWhen the user asks you to change something, call update_book/create_book/delete_book rather than only describing the change in words. Reply in concise GitHub-flavored Markdown.`;
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: { message: 'Method not allowed.' } });
  }
  const actor = await requireIssueboardAdminApi(req, res);
  if (!actor) return;
  if (!requireSameOriginMutation(req, res)) return;

  const parsed = requestSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: { message: 'Invalid chat request.' } });

  const { bookId, readingPosition } = parsed.data;
  if (!hasUsableProvider(parsed.data)) {
    return res
      .status(400)
      .json({ ok: false, error: { message: 'Configure an active AI provider in Settings first.' } });
  }

  return runAgentChat({
    req,
    res,
    tools: BOOK_TOOLS,
    request: parsed.data,
    buildSystemPrompt: async ({ messages, isAborted }) => {
      const book = bookId ? await findBook(bookId) : null;
      const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user');
      const urls = extractUrls(typeof lastUserMessage?.content === 'string' ? lastUserMessage.content : '');
      const urlContext = [];
      for (const url of urls) {
        if (isAborted()) return null;
        try {
          urlContext.push(await readUrl(url));
        } catch (error) {
          urlContext.push({ url, error: error instanceof WebReadError ? error.message : 'Could not read that URL.' });
        }
      }
      return buildSystemPrompt({ book, urlContext, readingPosition });
    }
  });
}
