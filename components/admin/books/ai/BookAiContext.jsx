import React, { createContext, useContext, useMemo } from 'react';

// Read-only: lets the book pages tell the panel what it's looking at --
// the single focused book on the detail page, the whole list on the shelf
// page, (Study Studio) an optional onSaveMessage callback that adds a
// "Save to Study Book" action to every assistant reply, or (a reader page)
// getReadingPosition, a () => string|null called fresh on every send so the
// assistant always grounds on wherever the user has scrolled/paged to by
// then, not wherever they were when the chat opened -- without threading
// props through AdminLayout. Panel open/close and which chat is active live
// in chatStore.js instead (plain module state), since those need to be
// triggered from buttons that render outside this provider's subtree (e.g.
// a book page's own "Ask AI" button).
//
// `scope` / `article`: the article editor reuses this same chat for the
// article it has open -- scope 'article', and `article` = { key, title }, a
// key per article (or per unsaved draft) so each keeps its own chats.
const BookAiContext = createContext({
  focusedBook: null,
  books: [],
  onSaveMessage: null,
  getReadingPosition: null,
  scope: 'books',
  article: null,
  issue: null,
  project: null
});

export const BookAiProvider = ({
  focusedBook = null,
  books = [],
  onSaveMessage = null,
  getReadingPosition = null,
  scope = 'books',
  article = null,
  issue = null,
  project = null,
  children
}) => {
  const value = useMemo(
    () => ({ focusedBook, books, onSaveMessage, getReadingPosition, scope, article, issue, project }),
    [focusedBook, books, onSaveMessage, getReadingPosition, scope, article, issue, project]
  );
  return <BookAiContext.Provider value={value}>{children}</BookAiContext.Provider>;
};

export const useBookAiContext = () => useContext(BookAiContext);

export default BookAiContext;
