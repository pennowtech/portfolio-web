import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const read = (path) => fs.readFileSync(path, 'utf8');

test('IssueDetail resolves parentIssue from all projectIssues so nested subtask levels work', () => {
  const source = read('components/issueboard/IssueDetail.jsx');
  assert.match(source, /const \[projectIssues, setProjectIssues\] = useState\(\[\]\);/);
  assert.match(
    source,
    /const parentIssue = issue\?\.parentIssueId\s*\?\s*projectIssues\.find\(\(entry\) => entry\.id === issue\.parentIssueId\) \|\| null\s*:\s*null;/
  );
  assert.match(
    source,
    /const parentCandidates = useMemo\(\s*\(\) => projectIssues\.filter\(\(entry\) => entry\.key !== issueKey && entry\.type !== 'subtask'\)/
  );
});

test('Relationships section renders an accessible, clickable parent issue link', () => {
  const source = read('components/issueboard/IssueDetail.jsx');
  const start = source.indexOf("data-testid='parent-relationship'");
  assert.ok(start > -1, 'expected parent-relationship test id inside Relationships section');
  const snippet = source.slice(Math.max(0, start - 350), start + 650);
  assert.match(snippet, /href=\{issueHref\(parentIssue\.key, `\/admin\/issues\/\$\{issueKey\}`\)\}/);
  assert.match(snippet, /onClick=\{\(event\) => openLinkedIssue\(parentIssue\.key, event\)\}/);
  assert.match(snippet, /aria-label=\{`Open parent issue \$\{parentIssue\.key\}: \$\{parentIssue\.title\}`\}/);
  assert.match(snippet, /has parent/);
  assert.match(snippet, /parentIssue\.key/);
  assert.match(snippet, /parentIssue\.title/);
});

test('empty relationships message stays hidden when a parent relationship is shown', () => {
  const source = read('components/issueboard/IssueDetail.jsx');
  assert.match(source, /!parentIssue && \(\s*<p[^>]*>No linked relationships yet\.<\/p>\s*\)/);
});
