import { useMemo, useRef, useState } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { markdown as markdownLanguage } from '@codemirror/lang-markdown';
import { HighlightStyle, LanguageDescription, syntaxHighlighting } from '@codemirror/language';
import { EditorView, keymap } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import ReactMarkdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import remarkGfm from 'remark-gfm';
import MarkdownToolbar from '@components/MarkdownToolbar';
import { articleMarkdownComponents } from '@components/Article';
import { articleSlashCommands } from '@components/admin/articleSlashCommands';
import Code from '@components/Code';

// Avoid @codemirror/language-data, which pulls 140+ legacy modes into Turbopack dev compiles.
const editorCodeLanguages = [
  LanguageDescription.of({
    name: 'JavaScript',
    alias: ['js', 'jsx', 'mjs', 'cjs'],
    load: () => import('@codemirror/lang-javascript').then((m) => m.javascript({ jsx: true }))
  }),
  LanguageDescription.of({
    name: 'TypeScript',
    alias: ['ts', 'tsx'],
    load: () => import('@codemirror/lang-javascript').then((m) => m.javascript({ jsx: true, typescript: true }))
  }),
  LanguageDescription.of({
    name: 'Python',
    alias: ['py'],
    load: () => import('@codemirror/lang-python').then((m) => m.python())
  }),
  LanguageDescription.of({
    name: 'Rust',
    alias: ['rs'],
    load: () => import('@codemirror/lang-rust').then((m) => m.rust())
  }),
  LanguageDescription.of({
    name: 'C++',
    alias: ['c', 'cpp', 'cc', 'h', 'hpp'],
    load: () => import('@codemirror/lang-cpp').then((m) => m.cpp())
  }),
  LanguageDescription.of({
    name: 'Java',
    load: () => import('@codemirror/lang-java').then((m) => m.java())
  }),
  LanguageDescription.of({
    name: 'HTML',
    alias: ['htm'],
    load: () => import('@codemirror/lang-html').then((m) => m.html())
  }),
  LanguageDescription.of({
    name: 'CSS',
    load: () => import('@codemirror/lang-css').then((m) => m.css())
  }),
  LanguageDescription.of({
    name: 'JSON',
    load: () => import('@codemirror/lang-json').then((m) => m.json())
  }),
  LanguageDescription.of({
    name: 'SQL',
    load: () => import('@codemirror/lang-sql').then((m) => m.sql())
  }),
  LanguageDescription.of({
    name: 'XML',
    load: () => import('@codemirror/lang-xml').then((m) => m.xml())
  }),
  LanguageDescription.of({
    name: 'PHP',
    load: () => import('@codemirror/lang-php').then((m) => m.php())
  })
];

const IssuePreviewImage = ({ node, ...props }) => (
  // Issue attachments may be externally hosted, so a native lazy-loaded image is intentional.
  // eslint-disable-next-line @next/next/no-img-element
  <img
    {...props}
    className='h-auto max-w-full rounded-lg border border-[#dfd7c8] dark:border-[#463f37]'
    alt={props.alt || ''}
    loading='lazy'
  />
);

const issueMarkdownComponents = {
  ...articleMarkdownComponents,
  img: IssuePreviewImage,
  code: (props) => <Code {...props} hideCopy />
};

export const MarkdownPreview = ({ children, compact = false }) => (
  <div
    className={`issueboard-markdown-preview prose prose-sm min-w-0 max-w-none break-words overflow-x-auto font-normal [font-family:inherit] dark:prose-invert prose-code:font-mono prose-pre:border-0 prose-pre:bg-transparent prose-pre:p-0 prose-pre:font-mono prose-pre:shadow-none ${compact ? '[&>p]:m-0' : ''}`}
  >
    <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeRaw]} components={issueMarkdownComponents}>
      {children || '*Nothing to preview yet.*'}
    </ReactMarkdown>
  </div>
);

const editorHeight = {
  'min-h-48': '192px',
  min: '128px',
  'min-h-32': '128px',
  'min-h-28': '112px',
  'min-h-24': '96px',
  'min-h-20': '80px'
};

// theme='none' below drops CodeMirror's white default; colours come from the admin palette instead
// (text inherits, so the same editor reads correctly in light and dark).
const issueEditorTheme = EditorView.theme({
  '&': {
    fontFamily: 'inherit',
    fontSize: '16px',
    fontWeight: '400',
    backgroundColor: 'transparent',
    color: 'inherit'
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-content': { caretColor: 'currentColor' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'currentColor' },
  '&.cm-focused .cm-activeLine': { backgroundColor: 'rgba(20, 91, 67, 0.06)' },
  '.cm-activeLine': { backgroundColor: 'transparent' },
  '.cm-activeLineGutter': { backgroundColor: 'rgba(20, 91, 67, 0.06)' },
  '.cm-gutters': { backgroundColor: 'transparent', color: 'inherit', borderRight: '1px solid rgba(99, 86, 72, 0.25)' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection': {
    backgroundColor: 'rgba(20, 91, 67, 0.2)'
  },
  '.cm-placeholder': { color: 'var(--issue-editor-placeholder, #6b5d4f)' },
  '@media (min-width: 640px)': { '&': { fontSize: '14px' } },
  '.cm-scroller': { fontFamily: 'inherit', lineHeight: '22px', fontWeight: '400' },
  '.cm-content': { fontFamily: 'inherit', lineHeight: '22px', fontWeight: '400' },
  '.cm-line': { lineHeight: '22px', fontWeight: '400' }
});

// Bold, italic and link stay as buttons; lists and everything else live in "+ Insert".
const ISSUE_PRIMARY_TOOLS = [0, 1, 3];

const markdownCodeStyle = HighlightStyle.define([
  { tag: tags.monospace, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace' }
]);

const formatShortcut = (marker) => (view) => {
  const selection = view.state.selection.main;
  const selected = view.state.sliceDoc(selection.from, selection.to);
  const wrapped =
    selection.from >= marker.length &&
    view.state.sliceDoc(selection.from - marker.length, selection.from) === marker &&
    view.state.sliceDoc(selection.to, selection.to + marker.length) === marker;
  if (wrapped) {
    view.dispatch({
      changes: [
        { from: selection.from - marker.length, to: selection.from, insert: '' },
        { from: selection.to, to: selection.to + marker.length, insert: '' }
      ],
      selection: { anchor: selection.from - marker.length, head: selection.to - marker.length }
    });
  } else {
    const text = selected || 'text';
    view.dispatch({
      changes: { from: selection.from, to: selection.to, insert: `${marker}${text}${marker}` },
      selection: { anchor: selection.from + marker.length, head: selection.from + marker.length + text.length }
    });
  }
  return true;
};

const MarkdownEditor = ({
  value,
  onChange,
  placeholder,
  minHeight = 'min-h-32',
  ariaLabel = 'Markdown editor',
  studio = false,
  readOnly = false,
  autoFocus = false,
  onSave,
  onCancel,
  submitOnModEnter = false,
  saveHint = 'save the description'
}) => {
  const [tab, setTab] = useState('write');
  const [showLineNumbers, setShowLineNumbers] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const editorViewRef = useRef(null);
  const extensions = useMemo(
    () => [
      markdownLanguage({ codeLanguages: editorCodeLanguages }),
      articleSlashCommands,
      EditorView.lineWrapping,
      issueEditorTheme,
      syntaxHighlighting(markdownCodeStyle),
      keymap.of([
        { key: 'Mod-b', run: formatShortcut('**') },
        { key: 'Mod-i', run: formatShortcut('*') }
      ])
    ],
    []
  );
  const height = editorHeight[minHeight] || '128px';

  return (
    <div className='issueboard-markdown editor min-w-0 max-w-full rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] text-[#302821] [--issue-editor-placeholder:#6b5d4f] [font-family:inherit] has-[.cm-focused]:border-[#145b43] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6] dark:[--issue-editor-placeholder:#b8aa98] dark:has-[.cm-focused]:border-[#88dbb6]'>
      <div className='issueboard-markdown-head flex min-w-0 flex-wrap items-center rounded-t-[11px] border-b border-[#dfd7c8] bg-[#f7f1e3] px-1 dark:border-[#463f37] dark:bg-[#21221f]'>
        <div className='mr-1 flex shrink-0 border-r border-[#dfd7c8] pr-1 dark:border-[#463f37]'>
          {['write', 'preview'].map((item) => (
            <button
              key={item}
              type='button'
              onClick={() => setTab(item)}
              aria-pressed={tab === item}
              className={`min-h-11 border-b-2 px-3 py-2 text-sm font-semibold capitalize focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-[-2px] focus-visible:outline-[#d38b30] ${
                tab === item
                  ? 'border-[#145b43] text-[#302821] dark:border-[#88dbb6] dark:text-[#faf3e6]'
                  : 'border-transparent text-[#635648] hover:text-[#302821] dark:text-[#c9bbaa] dark:hover:text-[#faf3e6]'
              }`}
            >
              {item}
            </button>
          ))}
        </div>
        {tab === 'write' && !readOnly && (
          <MarkdownToolbar
            getEditorView={() => editorViewRef.current}
            markdown={value || ''}
            onHelp={() => setHelpOpen((open) => !open)}
            showLineNumbers={showLineNumbers}
            onToggleLineNumbers={() => setShowLineNumbers((current) => !current)}
            studio={studio}
            issue={!studio}
            primaryTools={studio ? ISSUE_PRIMARY_TOOLS : undefined}
          />
        )}
      </div>
      <div
        hidden={tab !== 'write'}
        className='min-w-0'
        onKeyDown={(event) => {
          if (onSave && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
            event.preventDefault();
            onSave();
          } else if (submitOnModEnter && onSave && (event.ctrlKey || event.metaKey) && event.key === 'Enter') {
            event.preventDefault();
            onSave();
          } else if (onCancel && event.key === 'Escape') {
            event.preventDefault();
            onCancel();
          }
        }}
      >
        <>
          {helpOpen && (
            <p className='border-b border-[#dfd7c8] bg-[#e8efe7] px-3 py-2 font-sans text-xs text-[#145b43] dark:border-[#463f37] dark:bg-[#26332b] dark:text-[#88dbb6]'>
              Type <code className='rounded bg-[#145b43]/15 px-1 font-mono font-bold dark:bg-[#88dbb6]/20'>/</code> in
              the editor for block commands (headings, lists, code, quotes, tables, notes, dividers, embeds).{' '}
              {onSave && `Press Ctrl/⌘+S${submitOnModEnter ? ' or Ctrl/⌘+Enter' : ''} to ${saveHint}.`} Use Bold and
              Italic from the toolbar or Ctrl/⌘+B and Ctrl/⌘+I.
            </p>
          )}
          <CodeMirror
            value={value}
            autoFocus={autoFocus}
            editable={!readOnly}
            readOnly={readOnly}
            placeholder={placeholder}
            minHeight={height}
            extensions={extensions}
            theme='none'
            // Tab moves focus out of the editor (keyboard users must be able to reach Save/Post).
            indentWithTab={false}
            basicSetup={{ lineNumbers: showLineNumbers, foldGutter: false }}
            onCreateEditor={(view) => {
              editorViewRef.current = view;
              view.contentDOM.setAttribute('aria-label', ariaLabel);
              // Opening an existing text should continue it, not type in front of it.
              if (autoFocus) view.dispatch({ selection: { anchor: view.state.doc.length } });
            }}
            onChange={(nextValue) => onChange(nextValue)}
          />
          {!readOnly && (
            <p className='rounded-b-[11px] border-t border-[#dfd7c8]/80 bg-[#f7f1e3]/70 px-3 py-1.5 text-xs text-[#635648] dark:border-[#463f37] dark:bg-[#21221f]/70 dark:text-[#c9bbaa]'>
              Markdown · Type <code className='font-mono font-semibold'>/</code> for blocks
              {onSave ? ` · Ctrl/⌘+${submitOnModEnter ? 'Enter' : 'S'} to ${saveHint}` : ''}
              {onCancel ? ' · Esc to cancel' : ' · Esc, then Tab, to leave'}
            </p>
          )}
        </>
      </div>
      {tab === 'preview' && (
        <div className={`${minHeight} min-w-0 overflow-x-auto p-3`}>
          <MarkdownPreview>{value}</MarkdownPreview>
        </div>
      )}
    </div>
  );
};

export default MarkdownEditor;
