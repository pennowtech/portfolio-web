import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { FiCheck, FiCopy } from 'react-icons/fi';

// Diagrams (```mermaid blocks) are rendered with the `mermaid` package,
// loaded lazily so the admin bundle only pays for it once a chat actually
// contains a diagram -- the architecture doc's bespoke archDiagram SVG
// engine is tied to its own class-diagram plugin and isn't needed here.
let mermaidPromise;
const loadMermaid = () => {
  if (!mermaidPromise) {
    mermaidPromise = import('mermaid').then((mod) => {
      const mermaid = mod.default;
      mermaid.initialize({ startOnLoad: false, theme: 'neutral', securityLevel: 'strict' });
      return mermaid;
    });
  }
  return mermaidPromise;
};

let mermaidSeq = 0;

const MermaidFigure = ({ code }) => {
  const containerRef = useRef(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadMermaid()
      .then((mermaid) => mermaid.render(`ai-mmd-${(mermaidSeq += 1)}`, code))
      .then((result) => {
        if (!cancelled && result && containerRef.current) containerRef.current.innerHTML = result.svg;
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || 'Could not render this diagram.');
      });
    return () => {
      cancelled = true;
    };
  }, [code]);

  const handleCopy = () => {
    navigator.clipboard?.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className='my-2.5 rounded-xl border border-slate-200 bg-white p-3 font-sans dark:border-slate-700 dark:bg-slate-900'>
      {error ? (
        <pre className='whitespace-pre-wrap text-xs text-rose-600 dark:text-rose-300'>{error}</pre>
      ) : (
        <div ref={containerRef} className='overflow-x-auto [&_svg]:mx-auto' />
      )}
      <div className='mt-2 flex justify-end'>
        <button
          type='button'
          onClick={handleCopy}
          className='inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
        >
          {copied ? (
            <>
              <FiCheck className='size-3 text-emerald-500' /> Copied
            </>
          ) : (
            <>
              <FiCopy className='size-3' /> Copy Mermaid
            </>
          )}
        </button>
      </div>
    </div>
  );
};

export const MarkdownMessage = ({ content }) => (
  <div className='space-y-2 font-sans'>
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        code: ({ node, inline, className, children, ...props }) => {
          const lang = /language-(\w+)/.exec(className || '')?.[1];
          const text = String(children).replace(/\n$/, '');
          if (!inline && lang === 'mermaid') return <MermaidFigure code={text} />;
          if (inline) {
            return (
              <code
                className='bg-slate-200 dark:bg-slate-900/90 text-amber-900 dark:text-amber-300 px-1.5 py-0.5 rounded text-xs font-sans font-medium'
                {...props}
              >
                {children}
              </code>
            );
          }
          return (
            <pre className='bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 rounded-xl overflow-x-auto text-xs text-slate-800 dark:text-slate-200 font-sans my-2.5'>
              <code {...props}>{children}</code>
            </pre>
          );
        },
        p: ({ children }) => <p className='mb-2 last:mb-0 leading-relaxed font-sans'>{children}</p>,
        ul: ({ children }) => <ul className='list-disc pl-5 mb-2 space-y-1 font-sans'>{children}</ul>,
        ol: ({ children }) => <ol className='list-decimal pl-5 mb-2 space-y-1 font-sans'>{children}</ol>,
        li: ({ children }) => <li className='leading-relaxed font-sans'>{children}</li>,
        h1: ({ children }) => (
          <h3 className='text-sm font-bold text-slate-900 dark:text-white mt-3 mb-1 font-sans'>{children}</h3>
        ),
        h2: ({ children }) => (
          <h3 className='text-sm font-bold text-slate-900 dark:text-white mt-3 mb-1 font-sans'>{children}</h3>
        ),
        h3: ({ children }) => (
          <h4 className='text-xs font-bold text-slate-800 dark:text-slate-200 mt-2 mb-1 font-sans'>{children}</h4>
        ),
        blockquote: ({ children }) => (
          <blockquote className='border-l-2 border-indigo-500 pl-3 py-1 my-2 text-slate-600 dark:text-slate-300 italic font-sans'>
            {children}
          </blockquote>
        ),
        del: ({ children }) => <del className='text-slate-400 dark:text-slate-500'>{children}</del>,
        a: ({ children, href }) => (
          <a
            href={href}
            target='_blank'
            rel='noopener noreferrer'
            className='font-medium text-indigo-600 underline decoration-indigo-300 underline-offset-2 hover:text-indigo-800 dark:text-indigo-400 dark:decoration-indigo-700'
          >
            {children}
          </a>
        ),
        table: ({ children }) => (
          <div className='my-2.5 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700'>
            <table className='w-full border-collapse text-left text-[12px]'>{children}</table>
          </div>
        ),
        thead: ({ children }) => <thead className='bg-slate-100 dark:bg-slate-800'>{children}</thead>,
        tbody: ({ children }) => <tbody className='divide-y divide-slate-100 dark:divide-slate-800'>{children}</tbody>,
        tr: ({ children }) => <tr>{children}</tr>,
        th: ({ children }) => (
          <th className='whitespace-nowrap px-2.5 py-1.5 font-bold text-slate-700 dark:text-slate-200'>{children}</th>
        ),
        td: ({ children }) => <td className='px-2.5 py-1.5 align-top text-slate-700 dark:text-slate-300'>{children}</td>
      }}
    >
      {content}
    </ReactMarkdown>
  </div>
);

export default MarkdownMessage;
