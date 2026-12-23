// Pure, zero-dependency category palette & mapping helpers (shared by server,
// UI, and unit tests).

export const CATEGORY_PALETTE = [
  { name: 'Forest', backgroundColor: '#dcfce7', textColor: '#14532d' },
  { name: 'Amber', backgroundColor: '#fef3c7', textColor: '#78350f' },
  { name: 'Terracotta', backgroundColor: '#ffedd5', textColor: '#9a3412' },
  { name: 'Plum', backgroundColor: '#fae8ff', textColor: '#701a75' },
  { name: 'Rose', backgroundColor: '#ffe4e6', textColor: '#881337' },
  { name: 'Slate', backgroundColor: '#e2e8f0', textColor: '#1e293b' },
  { name: 'Olive', backgroundColor: '#ecfccb', textColor: '#365314' },
  { name: 'Sand', backgroundColor: '#f5efe2', textColor: '#4a3d31' }
];

export const NEUTRAL_CATEGORY_STYLE = {
  backgroundColor: '#f7f1e3',
  textColor: '#635648'
};

export const categoryColorForName = (name) => {
  const normalized = String(name || '')
    .trim()
    .toLowerCase();
  const hash = [...normalized].reduce((total, char) => total + char.charCodeAt(0), 0);
  const picked = CATEGORY_PALETTE[hash % CATEGORY_PALETTE.length];
  return { backgroundColor: picked.backgroundColor, textColor: picked.textColor };
};

export const toCategory = (row) => ({
  id: row.id,
  name: row.name,
  backgroundColor: row.background_color,
  textColor: row.text_color
});
