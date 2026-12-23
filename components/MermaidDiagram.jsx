import React, { useEffect, useId, useRef, useState } from 'react';
import { FiCheck, FiCode, FiCopy, FiImage } from 'react-icons/fi';

// A ```mermaid block drawn as a diagram, with its code one click away and a
// Copy button -- used by the published article renderer (components/Code.jsx)
// and every AI chat (components/admin/books/ai/MarkdownMessage.jsx).
// Loads Mermaid from its prebuilt browser bundle in /public/vendor/mermaid.min.js
// (copied from node_modules/mermaid/dist/mermaid.min.js) instead of importing
// `mermaid` through the bundler, which forces Turbopack dev to compile 290+
// @mermaid-js/* diagram chunks even on pages that never show a diagram.
let mermaidPromise;
const loadMermaid = () => {
  if (typeof window === 'undefined') return Promise.reject(new Error('Mermaid requires a browser.'));
  if (window.mermaid) return Promise.resolve(window.mermaid);
  if (!mermaidPromise) {
    mermaidPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-mermaid-vendor]');
      const onLoad = () => {
        if (window.mermaid) resolve(window.mermaid);
        else {
          mermaidPromise = null;
          reject(new Error('Mermaid loaded without exposing window.mermaid.'));
        }
      };
      const onError = () => {
        mermaidPromise = null;
        reject(new Error('Could not load Mermaid script.'));
      };
      if (existing) {
        existing.addEventListener('load', onLoad, { once: true });
        existing.addEventListener('error', onError, { once: true });
        return;
      }
      const script = document.createElement('script');
      script.src = '/vendor/mermaid.min.js';
      script.async = true;
      script.dataset.mermaidVendor = 'true';
      script.addEventListener('load', onLoad, { once: true });
      script.addEventListener('error', onError, { once: true });
      document.head.appendChild(script);
    });
  }
  return mermaidPromise;
};

// Mermaid's config is global, so renders are queued: each sets its own theme
// right before drawing, without racing another diagram's render.
let renderQueue = Promise.resolve();
let renderSeq = 0;
const renderDiagram = (code, theme) => {
  const run = renderQueue.then(async () => {
    const mermaid = await loadMermaid();
    mermaid.initialize({ startOnLoad: false, theme, securityLevel: 'strict' });
    renderSeq += 1;
    return mermaid.render(`mmd-${renderSeq}`, code);
  });
  renderQueue = run.catch(() => {});
  return run;
};

const MermaidDiagram = ({ code, dark = false, compact = false, renderCode }) => {
  const containerRef = useRef(null);
  const toggleId = useId();
  const [view, setView] = useState('diagram');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setError('');
    renderDiagram(code, dark ? 'dark' : 'neutral')
      .then((result) => {
        if (!cancelled && result && containerRef.current) containerRef.current.innerHTML = result.svg;
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || 'Could not draw this diagram.');
      });
    return () => {
      cancelled = true;
    };
  }, [code, dark]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard unavailable -- the button just doesn't flip to "Copied"
    }
  };

  const showCode = view === 'code' || Boolean(error);
  const tab = (id, label, Icon) => (
    <button
      type='button'
      role='tab'
      aria-selected={view === id}
      aria-controls={toggleId}
      onClick={() => setView(id)}
      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold transition-colors ${
        view === id
          ? 'bg-white text-slate-800 shadow-sm dark:bg-slate-700 dark:text-slate-100'
          : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
      }`}
    >
      <Icon className='size-3' aria-hidden='true' /> {label}
    </button>
  );

  return (
    <figure
      className={`not-prose overflow-hidden rounded-xl border border-slate-200 bg-white font-sans dark:border-slate-700 dark:bg-slate-900 ${
        compact ? 'my-2.5' : 'my-6'
      }`}
    >
      <div className='flex items-center gap-2 border-b border-slate-100 bg-slate-50/80 px-2 py-1.5 text-[11px] dark:border-slate-800 dark:bg-slate-950/40'>
        <div
          role='tablist'
          aria-label='Diagram view'
          className='flex gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800'
        >
          {tab('diagram', 'Diagram', FiImage)}
          {tab('code', 'Code', FiCode)}
        </div>
        <span className='flex-1' />
        <button
          type='button'
          onClick={handleCopy}
          className='inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
        >
          {copied ? <FiCheck className='size-3 text-emerald-500' /> : <FiCopy className='size-3' />}
          {copied ? 'Copied' : 'Copy code'}
        </button>
      </div>
      <div id={toggleId} role='tabpanel'>
        {error && (
          <p className='border-b border-rose-100 bg-rose-50 px-3 py-1.5 text-[11px] text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300'>
            This diagram has an error, so its code is shown: {error.split('\n')[0]}
          </p>
        )}
        <div
          hidden={showCode}
          ref={containerRef}
          className={`overflow-x-auto ${compact ? 'p-2' : 'p-4'} [&_svg]:mx-auto`}
        />
        {showCode &&
          (renderCode ? (
            renderCode(code)
          ) : (
            <pre className='overflow-x-auto bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-800 dark:bg-slate-950 dark:text-slate-200'>
              <code>{code}</code>
            </pre>
          ))}
      </div>
    </figure>
  );
};

export default MermaidDiagram;
