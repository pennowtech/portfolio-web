// Short codenames for issue categories ("Book Library" -> "BL", "Articles" -> "ART"), so
// rows and cards can show a category without spending the width of its full name.

const MAX_CODE_LENGTH = 3;

const words = (name) =>
  String(name || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    // Split camelCase ("IssueBoard") before dropping punctuation.
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);

// The preferred code: initials for several words, the first three letters for one word.
export const categoryCode = (name) => {
  const parts = words(name);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0].slice(0, MAX_CODE_LENGTH).toUpperCase();
  return parts
    .slice(0, MAX_CODE_LENGTH)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
};

// Codes to try, in order, when the preferred code is taken by another category.
const fallbackCodes = (name) => {
  const letters = words(name).join('').toUpperCase();
  const candidates = [];
  for (let i = 1; i < letters.length; i += 1) {
    for (let j = i + 1; j < letters.length; j += 1) candidates.push(letters[0] + letters[i] + letters[j]);
  }
  return candidates;
};

// Maps category id -> code. Codes stay unique within the list; categories are processed
// alphabetically so a given set of names always gets the same codes.
export const categoryCodeMap = (categories = []) => {
  const map = new Map();
  const taken = new Set();
  const sorted = [...categories]
    .filter((category) => category?.id)
    .sort(
      (a, b) => String(a.name || '').localeCompare(String(b.name || '')) || String(a.id).localeCompare(String(b.id))
    );
  for (const category of sorted) {
    const preferred = categoryCode(category.name) || '?';
    let code = taken.has(preferred)
      ? fallbackCodes(category.name).find((candidate) => !taken.has(candidate))
      : preferred;
    if (!code) {
      let n = 2;
      while (taken.has(`${preferred.slice(0, MAX_CODE_LENGTH - 1)}${n}`)) n += 1;
      code = `${preferred.slice(0, MAX_CODE_LENGTH - 1)}${n}`;
    }
    taken.add(code);
    map.set(category.id, code);
  }
  return map;
};
