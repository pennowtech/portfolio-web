import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const source = fs.readFileSync('components/admin/books/ai/BookAiPanel.jsx', 'utf8');

test('sent messages are recorded in an in-memory, non-persisted history ref', () => {
  assert.match(source, /const sentHistoryRef = useRef\(\[\]\);/);
  assert.doesNotMatch(source.slice(source.indexOf('sentHistoryRef'), source.indexOf('sentHistoryRef') + 600), /localStorage/);
  assert.match(source, /history\[history\.length - 1\] !== rawText\) history\.push\(rawText\);/);
});

test('ArrowUp/ArrowDown recall history only at the first/last line of the textarea', () => {
  assert.match(source, /const isOnFirstLine = \(el\) => !el\.value\.slice\(0, el\.selectionStart\)\.includes\('\\n'\);/);
  assert.match(source, /const isOnLastLine = \(el\) => !el\.value\.slice\(el\.selectionEnd\)\.includes\('\\n'\);/);
  assert.match(source, /e\.key === 'ArrowUp' && isOnFirstLine\(e\.currentTarget\) && moveHistory\('up'\)/);
  assert.match(source, /e\.key === 'ArrowDown' && isOnLastLine\(e\.currentTarget\) && moveHistory\('down'\)/);
});

test('history recall does not hijack the #skill suggestion list', () => {
  assert.match(source, /if \(matchingSkills\.length > 0\) return; \/\/ leave arrows for the #skill suggestion list/);
});

test('moveHistory returns false at the history boundaries and restores the pre-recall draft going past the newest entry', () => {
  const body = source.slice(source.indexOf('const moveHistory ='), source.indexOf('const handleKeyDown ='));
  assert.match(body, /if \(!history\.length\) return false;/);
  assert.match(body, /if \(historyIndex === 0\) return false;/);
  assert.match(body, /setInput\(draftBeforeHistoryRef\.current\);/);
});

test('editing the textarea by hand ends history recall', () => {
  assert.match(source, /if \(historyIndex !== -1\) setHistoryIndex\(-1\); \/\/ typing ends history recall/);
});
