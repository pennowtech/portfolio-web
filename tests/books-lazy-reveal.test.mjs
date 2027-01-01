import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const hookSource = fs.readFileSync('utils/books/useLazyReveal.js', 'utf8');
const pageSource = fs.readFileSync('pages/admin/books/index.jsx', 'utf8');

test('useLazyReveal resets the revealed count when resetKey changes', () => {
  assert.match(hookSource, /useEffect\(\(\) => \{\s*setCount\(pageSize\);\s*\}, \[resetKey, pageSize\]\);/);
});

test('useLazyReveal never reveals past the real total', () => {
  assert.match(hookSource, /const revealed = Math\.min\(count, total\);/);
  assert.match(hookSource, /setCount\(\(c\) => Math\.min\(total, c \+ pageSize\)\)/);
});

test('shelf, grid and table views each reveal lazily instead of mapping the full filtered list', () => {
  assert.match(pageSource, /const gridLazy = useLazyReveal\(filteredBooks\.length, filterSignature\);/);
  assert.match(
    pageSource,
    /const tableLazy = useLazyReveal\(sortedTableBooks\.length, `\$\{filterSignature\}\|\$\{tableSort\.key\}\|\$\{tableSort\.dir\}`\);/
  );
  assert.match(pageSource, /filteredBooks\s*\.slice\(0, gridLazy\.revealed\)/);
  assert.match(pageSource, /sortedTableBooks\.slice\(0, tableLazy\.revealed\)\.map\(\(book\) => \{/);
  assert.match(pageSource, /const \{ revealed, hasMore, sentinelRef, showMore \} = useLazyReveal\(shelfBooks\.length, resetKey\);/);
});

test('grid and table lazy reveal restart from the top when the filter/sort signature changes', () => {
  assert.match(pageSource, /const filterSignature = `\$\{activeShelf\}\|\$\{status\}\|\$\{formatFilter\}\|\$\{term\}`;/);
});
