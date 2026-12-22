import { useMemo, useRef, useState } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { markdown as markdownLanguage } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorView, keymap } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import ReactMarkdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import remarkGfm from 'remark-gfm';
import MarkdownToolbar from '@components/MarkdownToolbar';
import { articleMarkdownComponents } from '@components/Article';
import { articleSlashCommands } from '@components/admin/articleSlashCommands';
import Code from '@components/Code';

const IssuePreviewImage = ({ node, ...props }) => (
  // Issue attachments may be externally hosted, so a native lazy-loaded image is intentional.
  // eslint-disable-next-line @next/next/no-img-element
  <img {...props} className='h-auto w-1/3 max-w-full rounded-lg' alt={props.alt || ''} loading='lazy' />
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

const issueEditorTheme = EditorView.theme({
  '&': { fontFamily: 'inherit', fontSize: '14px', fontWeight: '400' },
  '.cm-scroller': { fontFamily: 'inherit', lineHeight: '20px', fontWeight: '400' },
  '.cm-content': { fontFamily: 'inherit', lineHeight: '20px', fontWeight: '400' },
  '.cm-line': { lineHeight: '20px', fontWeight: '400' }
});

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
  saveHint = 'save the description'
}) => {
  const [tab, setTab] = useState('write');
  const [showLineNumbers, setShowLineNumbers] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const editorViewRef = useRef(null);
  const extensions = useMemo(
    () => [
      markdownLanguage({ codeLanguages: languages }),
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
    <div className='issueboard-markdown editor min-w-0 max-w-full overflow-hidden rounded-xl border border-slate-300 bg-white [font-family:inherit] dark:border-slate-700 dark:bg-slate-950'>
      <div className='flex min-w-0 flex-wrap items-center border-b border-slate-200 bg-slate-50 px-1 dark:border-slate-800 dark:bg-slate-900'>
        <div className='flex shrink-0 border-r border-slate-200 dark:border-slate-800 pr-1 mr-1'>
          {['write', 'preview'].map((item) => (
            <button
              key={item}
              type='button'
              onClick={() => setTab(item)}
              aria-pressed={tab === item}
              className={`min-h-11 border-b-2 px-3 py-2 text-sm font-semibold capitalize ${tab === item ? 'border-emerald-600 text-slate-900 dark:text-white' : 'border-transparent text-slate-500'}`}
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
          }
        }}
      >
        <>
          {helpOpen && (
            <p className='border-b border-slate-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:border-slate-800 dark:bg-emerald-950 dark:text-emerald-100 font-sans'>
              Type <code className='rounded bg-emerald-200 dark:bg-emerald-900 px-1 font-mono font-bold'>/</code> in the
              editor for block commands (headings, lists, code, quotes, tables, notes, dividers, embeds).{' '}
              {onSave && `Press Ctrl/⌘+S to ${saveHint}.`} Use Bold and Italic from the toolbar or Ctrl/⌘+B and
              Ctrl/⌘+I.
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
            basicSetup={{ lineNumbers: showLineNumbers, foldGutter: false }}
            onCreateEditor={(view) => {
              editorViewRef.current = view;
              view.contentDOM.setAttribute('aria-label', ariaLabel);
            }}
            onChange={(nextValue) => onChange(nextValue)}
          />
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
