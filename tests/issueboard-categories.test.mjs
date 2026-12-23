import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CATEGORY_PALETTE,
  NEUTRAL_CATEGORY_STYLE,
  categoryColorForName,
  toCategory
} from '../utils/issueboard/categoryModel.js';

test('CATEGORY_PALETTE provides distinct accessible hex colors', () => {
  assert.ok(CATEGORY_PALETTE.length >= 6);
  const bgs = new Set(CATEGORY_PALETTE.map((c) => c.backgroundColor));
  assert.equal(bgs.size, CATEGORY_PALETTE.length);
  for (const swatch of CATEGORY_PALETTE) {
    assert.match(swatch.backgroundColor, /^#[0-9a-f]{6}$/i);
    assert.match(swatch.textColor, /^#[0-9a-f]{6}$/i);
  }
});

test('categoryColorForName is deterministic and case/whitespace-insensitive', () => {
  const first = categoryColorForName('Library');
  const second = categoryColorForName('  library  ');
  assert.deepEqual(first, second);
  assert.ok(CATEGORY_PALETTE.some((c) => c.backgroundColor === first.backgroundColor));
});

test('toCategory maps DB row columns cleanly', () => {
  const mapped = toCategory({
    id: '00000000-0000-0000-0000-000000000001',
    name: 'Issueboard',
    background_color: '#dcfce7',
    text_color: '#14532d'
  });
  assert.deepEqual(mapped, {
    id: '00000000-0000-0000-0000-000000000001',
    name: 'Issueboard',
    backgroundColor: '#dcfce7',
    textColor: '#14532d'
  });
});

test('NEUTRAL_CATEGORY_STYLE defines valid fallback hex colors', () => {
  assert.match(NEUTRAL_CATEGORY_STYLE.backgroundColor, /^#[0-9a-f]{6}$/i);
  assert.match(NEUTRAL_CATEGORY_STYLE.textColor, /^#[0-9a-f]{6}$/i);
});
