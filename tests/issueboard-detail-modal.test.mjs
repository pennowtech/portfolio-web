import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('IssueDetailModal embeds the full editable IssueDetail view responsively', () => {
  const src = read('components/issueboard/IssueDetailModal.jsx');
  assert.match(src, /dynamic\(\(\) => import\('\.\/IssueDetail'\), \{/);
  assert.match(src, /embedded/);
  assert.match(src, /requestCloseRef=\{requestCloseRef\}/);
  assert.match(src, /onOpenIssue=\{onOpenIssue\}/);
  assert.match(src, /onIssueChanged=\{onIssueChanged\}/);
  // Full-screen on mobile, centered dialog on desktop.
  assert.match(src, /h-dvh w-full max-w-none/);
  assert.match(src, /sm:h-auto sm:max-h-\[92dvh\] sm:max-w-5xl sm:rounded-2xl/);
});

test('IssueDetailModal supports close button, backdrop click, and Escape without fighting nested dialogs', () => {
  const src = read('components/issueboard/IssueDetailModal.jsx');
  assert.match(src, /aria-label='Close issue popup'/);
  assert.match(src, /event\.target === event\.currentTarget/);
  assert.match(src, /event\.key !== 'Escape' \|\| event\.defaultPrevented/);
  assert.match(src, /querySelectorAll\('\[role="dialog"\]'\)\.length > 1/);
  assert.match(src, /document\.body\.style\.overflow = 'hidden'/);
});

test('IssueDetail supports embedded mode, unsaved-draft close guard, and live change callbacks', () => {
  const src = read('components/issueboard/IssueDetail.jsx');
  assert.match(src, /embedded = false/);
  assert.match(src, /returnTo: returnToProp/);
  assert.match(src, /onOpenIssue/);
  assert.match(src, /onIssueChanged/);
  assert.match(src, /requestCloseRef/);
  assert.match(src, /kind: 'close'/);
  assert.match(src, /kind: 'open'/);
  assert.match(src, /onIssueChanged\?\.\(payload\.issue\)/);
  // Embedded desktop modal uses lg: breakpoint for the two-column layout inside max-w-5xl.
  assert.match(src, /lg:grid-cols-\[minmax\(0,1\.7fr\)_19rem\]/);
});

test('IssueboardWorkspace wires adminEmail and in-popup navigation into IssueDetailModal', () => {
  const src = read('components/issueboard/IssueboardWorkspace.jsx');
  assert.match(src, /<IssueDetailModal[\s\S]*adminEmail=\{adminEmail\}[\s\S]*onOpenIssue=\{\(nextKey\) => setModalIssueKey\(nextKey\)\}/);
});

test('Sprint Board StoryPod, Backlog Epic, and Backlog row titles are clickable IssueLinks', () => {
  const src = read('components/issueboard/IssueboardWorkspace.jsx');
  assert.match(
    src,
    /<IssueLink[\s\S]{0,220}issue=\{issue\}[\s\S]{0,900}<h2 className='[^']*text-\[15px\] font-bold/
  );
  assert.match(
    src,
    /issue=\{epic\}[\s\S]{0,300}>\s*\{epic\.title\}\s*<\/IssueLink>/
  );
  assert.match(
    src,
    /<IssueLink[\s\S]{0,300}issue=\{issue\}[\s\S]{0,300}<span title=\{issue\.title\}[^>]*>\s*\{issue\.title\}\s*<\/span>/
  );
});
