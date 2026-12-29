import assert from 'node:assert/strict';
import test from 'node:test';
import { articleSlug, draftKey, emptyArticle, readArticleDraft, writeArticleDraft } from '../utils/articleDraft.js';

test('a draft round trip keeps an edited slug and a pending cover scoped to the author and article', () => {
  const entries = new Map();
  const storage = { getItem: entries.get.bind(entries), setItem: entries.set.bind(entries) };
  const key = draftKey('one:two', '3');
  const form = {
    ...emptyArticle(),
    slug: 'custom',
    coverUpload: { name: 'cover.png', dataUrl: 'data:image/png;base64,AA==' }
  };
  const saved = writeArticleDraft(storage, key, form, true);

  assert.deepEqual(readArticleDraft(storage, key), saved);
  assert.equal(readArticleDraft(storage, draftKey('one', 'two:3')), null);
  assert.equal(readArticleDraft(storage, draftKey('one:two')), null);
});

test('ignore drafts with an unknown version or incomplete cover metadata', () => {
  const valid = { version: 1, slugEdited: false, form: emptyArticle() };
  for (const draft of [
    { ...valid, version: 2 },
    { ...valid, form: { ...valid.form, coverUpload: { name: 'missing-data.png' } } },
    { ...valid, form: { ...valid.form, coverCredit: { photographer: 'Ada' } } }
  ]) {
    assert.equal(readArticleDraft({ getItem: () => JSON.stringify(draft) }, 'draft'), null);
  }
});

test('slug generation keeps meaningful symbols and distinguishes non-Latin titles', () => {
  assert.equal(articleSlug('Café & C++'), 'cafe-and-c-plus-plus');
  assert.equal(articleSlug('  '), '');
  assert.match(articleSlug('春天'), /^article-[a-z0-9]+$/);
  assert.notEqual(articleSlug('春天'), articleSlug('秋天'));
});
