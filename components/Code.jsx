import React, { useEffect, useRef, useState } from 'react';
import { useTheme } from 'next-themes';
import SyntaxHighlighter from 'react-syntax-highlighter/dist/esm/prism-light';
import { FiCheck, FiCopy } from 'react-icons/fi';
import MermaidDiagram from './MermaidDiagram';
import bash from 'react-syntax-highlighter/dist/esm/languages/prism/bash';
import c from 'react-syntax-highlighter/dist/esm/languages/prism/c';
import cpp from 'react-syntax-highlighter/dist/esm/languages/prism/cpp';
import css from 'react-syntax-highlighter/dist/esm/languages/prism/css';
import diff from 'react-syntax-highlighter/dist/esm/languages/prism/diff';
import go from 'react-syntax-highlighter/dist/esm/languages/prism/go';
import java from 'react-syntax-highlighter/dist/esm/languages/prism/java';
import javascript from 'react-syntax-highlighter/dist/esm/languages/prism/javascript';
import json from 'react-syntax-highlighter/dist/esm/languages/prism/json';
import jsx from 'react-syntax-highlighter/dist/esm/languages/prism/jsx';
import markdown from 'react-syntax-highlighter/dist/esm/languages/prism/markdown';
import markup from 'react-syntax-highlighter/dist/esm/languages/prism/markup';
import powershell from 'react-syntax-highlighter/dist/esm/languages/prism/powershell';
import python from 'react-syntax-highlighter/dist/esm/languages/prism/python';
import rust from 'react-syntax-highlighter/dist/esm/languages/prism/rust';
import sql from 'react-syntax-highlighter/dist/esm/languages/prism/sql';
import tsx from 'react-syntax-highlighter/dist/esm/languages/prism/tsx';
import typescript from 'react-syntax-highlighter/dist/esm/languages/prism/typescript';
import yaml from 'react-syntax-highlighter/dist/esm/languages/prism/yaml';

const languageGrammars = {
  bash,
  c,
  cpp,
  css,
  diff,
  go,
  java,
  javascript,
  json,
  jsx,
  markdown,
  markup,
  powershell,
  python,
  rust,
  sql,
  tsx,
  typescript,
  yaml
};
Object.entries(languageGrammars).forEach(([name, grammar]) => SyntaxHighlighter.registerLanguage(name, grammar));

const languageAliases = {
  cs: null,
  csharp: null,
  dockerfile: null,
  html: 'markup',
  js: 'javascript',
  kotlin: null,
  plaintext: null,
  ps1: 'powershell',
  py: 'python',
  qml: null,
  rs: 'rust',
  shell: 'bash',
  sh: 'bash',
  text: null,
  ts: 'typescript',
  xml: 'markup',
  yml: 'yaml',
  zsh: 'bash'
};
const registeredLanguages = new Set(Object.keys(languageGrammars));

const SyntaxHighlighterComponent =
  typeof SyntaxHighlighter === 'function' ? SyntaxHighlighter : SyntaxHighlighter?.default || SyntaxHighlighter;

const parseLineRanges = (value = '') =>
  value.split(',').flatMap((part) => {
    const [start, end = start] = part.split('-').map(Number);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return [];
    return Array.from({ length: Math.max(0, end - start + 1) }, (_, index) => start + index);
  });

const LANGUAGE_NAMES = {
  js: 'JavaScript',
  javascript: 'JavaScript',
  jsx: 'JSX',
  ts: 'TypeScript',
  typescript: 'TypeScript',
  tsx: 'TSX',
  py: 'Python',
  python: 'Python',
  sh: 'Shell',
  bash: 'Shell',
  shell: 'Shell',
  zsh: 'Shell',
  yml: 'YAML',
  yaml: 'YAML',
  json: 'JSON',
  cpp: 'C++',
  c: 'C',
  rs: 'Rust',
  rust: 'Rust',
  go: 'Go',
  sql: 'SQL',
  html: 'HTML',
  css: 'CSS',
  text: 'Text',
  plaintext: 'Text',
  dockerfile: 'Dockerfile',
  java: 'Java',
  kotlin: 'Kotlin',
  csharp: 'C#',
  cs: 'C#',
  qml: 'QML',
  powershell: 'PowerShell',
  ps1: 'PowerShell'
};

// A fenced code block: a bar with the language and a Copy button, then the
// code in its own horizontal scroller. Colours come from CSS classes
// (styles/globals.css, .code-block), so light and dark themes switch without
// a re-render -- picking the theme in JavaScript rendered the light theme on
// the server and the dark one in the browser, which left code blocks white in
// dark mode and raised a hydration error.
function CodeBlock({ language, codeString, highlightedLines, hideCopy }) {
  const scrollRef = useRef(null);
  const [copied, setCopied] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const lineCount = codeString.split('\n').length;

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return undefined;
    const measure = () => setOverflowing(element.scrollWidth - element.clientWidth > 4);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [codeString]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(codeString);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the button just doesn't confirm.
    }
  };

  const label = LANGUAGE_NAMES[language] || language;
  const rawHighlightLanguage = language.toLowerCase();
  const highlightLanguage = Object.hasOwn(languageAliases, rawHighlightLanguage)
    ? languageAliases[rawHighlightLanguage]
    : rawHighlightLanguage;
  const canHighlight = registeredLanguages.has(highlightLanguage);

  return (
    <figure className='code-block not-prose'>
      <figcaption className='code-block__bar'>
        <span className='code-block__lang'>{label}</span>
        {!hideCopy && (
          <button type='button' onClick={handleCopy} className='code-block__copy'>
            {copied ? <FiCheck aria-hidden='true' /> : <FiCopy aria-hidden='true' />}
            <span aria-live='polite'>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        )}
      </figcaption>
      <div className='code-block__body'>
        <div
          ref={scrollRef}
          className='code-block__scroll'
          tabIndex={overflowing ? 0 : undefined}
          role={overflowing ? 'region' : undefined}
          aria-label={overflowing ? `${label} code, scrolls sideways` : undefined}
        >
          {canHighlight ? (
            <SyntaxHighlighterComponent
              language={highlightLanguage}
              useInlineStyles={false}
              PreTag='div'
              className='code-block__code'
              codeTagProps={{ className: 'code-block__text' }}
              showLineNumbers={lineCount >= 3}
              wrapLines
              wrapLongLines={false}
              lineProps={(lineNumber) => ({
                className: highlightedLines.includes(lineNumber) ? 'code-line code-line--highlight' : 'code-line'
              })}
            >
              {codeString}
            </SyntaxHighlighterComponent>
          ) : (
            <pre className='code-block__code'>
              <code className='code-block__text'>{codeString}</code>
            </pre>
          )}
        </div>
        {overflowing && <span className='code-block__fade' aria-hidden='true' />}
      </div>
    </figure>
  );
}

function Code({ node, inline, block = false, className, hideCopy = false, ...props }) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const fenceLanguage = /language-([\w+#-]+)/.exec(className || '')?.[1];
  // react-markdown no longer says whether code is inline; a fenced block
  // either has a language or is marked `block` by Article.jsx's <pre>.
  const language = fenceLanguage || (block ? 'text' : '');
  const metadata = node?.data?.meta?.replace(/\s/g, '') ?? '';
  const lineRange = /{([\d,-]+)}/.exec(metadata)?.[1] ?? '';
  const highlightedLines = parseLineRanges(lineRange);
  const codeString = String(props.children).replace(/\n$/, '');

  if (!language || inline) {
    return (
      <code
        className={`${className || ''} inline-code rounded bg-slate-100 px-1.5 py-0.5 text-slate-800 dark:bg-slate-800 dark:text-slate-100`}
        {...props}
      />
    );
  }

  // Diagrams are drawn as pictures, with their code (and Copy) one click away.
  if (language === 'mermaid') {
    return (
      <MermaidDiagram
        code={codeString}
        dark={isDark}
        renderCode={() => (
          <CodeBlock language='mermaid' codeString={codeString} highlightedLines={highlightedLines} hideCopy />
        )}
      />
    );
  }

  return (
    <CodeBlock language={language} codeString={codeString} highlightedLines={highlightedLines} hideCopy={hideCopy} />
  );
}

export default Code;
