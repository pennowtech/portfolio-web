// ISBN check digits. AI models invent plausible-looking ISBNs; a wrong check digit gives most of them away,
// and an invented one can match an unrelated real book in the catalogues.
export const cleanIsbn = (value) =>
  String(value || '')
    .replace(/[^0-9X]/gi, '')
    .toUpperCase();

export const isValidIsbn = (value) => {
  const s = cleanIsbn(value);
  if (/^\d{13}$/.test(s)) {
    const sum = [...s.slice(0, 12)].reduce((n, d, i) => n + Number(d) * (i % 2 ? 3 : 1), 0);
    return (10 - (sum % 10)) % 10 === Number(s[12]);
  }
  if (/^\d{9}[\dX]$/.test(s)) {
    const sum = [...s].reduce((n, d, i) => n + (d === 'X' ? 10 : Number(d)) * (10 - i), 0);
    return sum % 11 === 0;
  }
  return false;
};

/** ISBN-10 → ISBN-13, so either form can be compared. */
export const toIsbn13 = (value) => {
  const s = cleanIsbn(value);
  if (s.length === 13) return s;
  if (s.length !== 10) return '';
  const core = `978${s.slice(0, 9)}`;
  const sum = [...core].reduce((n, d, i) => n + Number(d) * (i % 2 ? 3 : 1), 0);
  return core + ((10 - (sum % 10)) % 10);
};
