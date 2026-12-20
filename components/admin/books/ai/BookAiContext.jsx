import React, { createContext, useContext, useMemo } from 'react';

// Read-only: lets the book pages tell the panel what it's looking at --
// the single focused book on the detail page, the whole list on the shelf
// page, or (Study Studio) an optional onSaveMessage callback that adds a
// "Save to Study Book" action to every assistant reply -- without
// threading props through AdminLayout. Panel open/close and which chat is
// active live in chatStore.js instead (plain module state), since those
// need to be triggered from buttons that render outside this provider's
// subtree (e.g. a book page's own "Ask AI" button).
const BookAiContext = createContext({ focusedBook: null, books: [], onSaveMessage: null });

export const BookAiProvider = ({ focusedBook = null, books = [], onSaveMessage = null, children }) => {
  const value = useMemo(() => ({ focusedBook, books, onSaveMessage }), [focusedBook, books, onSaveMessage]);
  return <BookAiContext.Provider value={value}>{children}</BookAiContext.Provider>;
};

export const useBookAiContext = () => useContext(BookAiContext);

export default BookAiContext;
