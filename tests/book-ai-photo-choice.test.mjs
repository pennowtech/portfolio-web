import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const source = fs.readFileSync('components/admin/books/ai/BookAiPanel.jsx', 'utf8');

test('Add books from a photo offers both Camera and Gallery choices', () => {
  assert.match(source, /aria-label='Choose photo source'/);
  assert.match(source, /onClick=\{handleAddFromCamera\}[\s\S]{0,400}>[\s\S]{0,40}Camera/);
  assert.match(source, /onClick=\{handleAddFromGallery\}[\s\S]{0,400}>[\s\S]{0,40}Gallery/);
});

test('Camera input uses capture=environment and Gallery input allows selecting existing images', () => {
  assert.match(source, /ref=\{cameraInputRef\}[\s\S]{0,120}accept='image\/\*'[\s\S]{0,80}capture='environment'/);
  assert.match(source, /ref=\{galleryInputRef\}[\s\S]{0,120}accept='image\/\*'[\s\S]{0,80}multiple/);
  assert.doesNotMatch(source.slice(source.indexOf('galleryInputRef'), source.indexOf('galleryInputRef') + 140), /capture=/);
});
