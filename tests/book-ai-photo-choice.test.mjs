import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const source = fs.readFileSync('components/admin/books/ai/BookAiPanel.jsx', 'utf8');

test('the "+" composer menu offers both Camera and Gallery choices for adding books from a photo', () => {
  assert.match(source, /handleAddFromCamera\(\);[\s\S]{0,500}Add books from camera/);
  assert.match(source, /handleAddFromGallery\(\);[\s\S]{0,500}Add books from gallery/);
  // Only offered in the books context, and only while nothing is already attached.
  assert.match(source, /!isArticle && !isIssues && attachments\.length === 0 &&[\s\S]{0,600}handleAddFromCamera/);
});

test('Camera input uses capture=environment and Gallery input allows selecting existing images', () => {
  assert.match(source, /ref=\{cameraInputRef\}[\s\S]{0,120}accept='image\/\*'[\s\S]{0,80}capture='environment'/);
  assert.match(source, /ref=\{galleryInputRef\}[\s\S]{0,120}accept='image\/\*'[\s\S]{0,80}multiple/);
  assert.doesNotMatch(source.slice(source.indexOf('galleryInputRef'), source.indexOf('galleryInputRef') + 140), /capture=/);
});
