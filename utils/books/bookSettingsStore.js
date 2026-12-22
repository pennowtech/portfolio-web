// Book-shelf-specific settings -- an optional Google Books API key, and which e-book file
// types to look for when scanning a device/folder or picking from this device. Kept separate
// from utils/admin/aiConfigStore.js since none of this is an AI provider credential.
import { DEFAULT_FILE_TYPES } from './bookFormats';

const STORAGE_KEY = 'sb_books_settings';

export const DEFAULT_BOOK_SETTINGS = { googleBooksApiKey: '', fileTypes: DEFAULT_FILE_TYPES };

export const loadBookSettings = () => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? { ...DEFAULT_BOOK_SETTINGS, ...JSON.parse(stored) } : DEFAULT_BOOK_SETTINGS;
  } catch {
    return DEFAULT_BOOK_SETTINGS;
  }
};

export const saveBookSettings = (settings) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore -- settings just won't persist across reloads
  }
};
