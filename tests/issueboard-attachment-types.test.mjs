import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ACCEPTED_ATTACHMENT_MIME_TYPES,
  ATTACHMENT_INPUT_ACCEPT,
  MIME_EXTENSION,
  normalizeAttachmentMime
} from '../utils/issueboard/attachmentTypes.js';

test('Markdown is an accepted attachment type stored with an .md extension', () => {
  assert.ok(ACCEPTED_ATTACHMENT_MIME_TYPES.includes('text/markdown'));
  assert.equal(MIME_EXTENSION['text/markdown'], 'md');
  assert.ok(ATTACHMENT_INPUT_ACCEPT.split(',').includes('.md'));
});

test('Markdown files map to text/markdown however the browser labels them', () => {
  assert.equal(normalizeAttachmentMime('text/markdown', 'notes.md'), 'text/markdown');
  assert.equal(normalizeAttachmentMime('text/x-markdown', 'notes.md'), 'text/markdown');
  assert.equal(normalizeAttachmentMime('text/markdown; charset=UTF-8', 'notes.md'), 'text/markdown');
  assert.equal(normalizeAttachmentMime('', 'README.md'), 'text/markdown');
  assert.equal(normalizeAttachmentMime(undefined, 'CHANGELOG.MARKDOWN'), 'text/markdown');
  assert.equal(normalizeAttachmentMime('application/octet-stream', 'spec.md'), 'text/markdown');
});

test('known aliases and missing types resolve to accepted types', () => {
  assert.equal(normalizeAttachmentMime('image/jpg', 'a.jpg'), 'image/jpeg');
  assert.equal(normalizeAttachmentMime('application/x-zip-compressed', 'a.zip'), 'application/zip');
  assert.equal(normalizeAttachmentMime('', 'photo.PNG'), 'image/png');
  assert.equal(normalizeAttachmentMime('IMAGE/PNG', 'x'), 'image/png');
});

test('unsupported types stay unsupported', () => {
  // A declared type wins over the extension, so a renamed file can't sneak through.
  assert.equal(normalizeAttachmentMime('image/svg+xml', 'logo.md'), 'image/svg+xml');
  assert.equal(normalizeAttachmentMime('', 'logo.svg'), 'application/octet-stream');
  assert.equal(normalizeAttachmentMime('', 'no-extension'), 'application/octet-stream');
  for (const mime of ['image/svg+xml', 'application/octet-stream', 'text/html']) {
    assert.equal(ACCEPTED_ATTACHMENT_MIME_TYPES.includes(mime), false, mime);
  }
});
