import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FiList, FiX } from 'react-icons/fi';

// Heading text without the "#" self-link Article.jsx appends to it.
const headingText = (heading) =>
  [...heading.childNodes]
    .filter((node) => !(node.nodeType === 1 && node.classList.contains('heading-anchor')))
    .map((node) => node.textContent)
    .join('')
    .trim();

const readHeadings = () => {
  const article = document.getElementById('post');
  if (!article) return [];
  const found = [...article.querySelectorAll('h2, h3, h4, h5')].filter((heading) => heading.id);
  // Indent by rank among the levels this article actually uses, so an h3
  // followed straight by h5s still nests one step, not two.
  const levels = [...new Set(found.map((heading) => Number(heading.tagName.slice(1))))].sort();
  return found.map((heading) => ({
    id: heading.id,
    title: headingText(heading),
    depth: levels.indexOf(Number(heading.tagName.slice(1)))
  }));
};

// The heading the reader is currently in (the last one scrolled past), and
// how far through the article they are.
const useReadingPosition = (headings) => {
  const [position, setPosition] = useState({ activeId: '', progress: 0, pastStart: false });

  useEffect(() => {
    if (!headings.length) return undefined;
    let frame = 0;
    const read = () => {
      frame = 0;
      const article = document.getElementById('post');
      if (!article) return;
      const offset = 140;
      let activeId = '';
      for (const heading of headings) {
        const element = document.getElementById(heading.id);
        if (element && element.getBoundingClientRect().top <= offset) activeId = heading.id;
        else if (element) break;
      }
      const rect = article.getBoundingClientRect();
      const total = rect.height - window.innerHeight * 0.6;
      const progress = Math.min(1, Math.max(0, total > 0 ? -rect.top / total : 0));
      const inlineContents = document.getElementById('article-contents-inline');
      const pastStart = inlineContents ? inlineContents.getBoundingClientRect().bottom < 0 : rect.top < 0;
      setPosition((current) =>
        current.activeId === activeId &&
        Math.abs(current.progress - progress) < 0.005 &&
        current.pastStart === pastStart
          ? current
          : { activeId, progress, pastStart }
      );
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(read);
    };
    read();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [headings]);

  return position;
};

const ContentsList = ({ headings, activeId, onPick }) => (
  <ol className='m-0 list-none space-y-0.5 p-0'>
    {headings.map((heading) => {
      const active = heading.id === activeId;
      return (
        <li key={heading.id} style={{ paddingLeft: `${heading.depth * 0.85}rem` }}>
          <a
            href={`#${heading.id}`}
            onClick={onPick}
            aria-current={active ? 'location' : undefined}
            className={`block rounded-md px-2 py-2 text-sm leading-snug transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 ${
              active
                ? 'bg-green-50 font-semibold text-green-800 dark:bg-green-950/50 dark:text-green-200'
                : 'text-slate-600 hover:text-green-700 dark:text-slate-300 dark:hover:text-green-300'
            }`}
          >
            {heading.title}
          </a>
        </li>
      );
    })}
  </ol>
);

function ToC({ content }) {
  const [headings, setHeadings] = useState([]);
  const inlineRef = useRef(null);
  const sheetRef = useRef(null);
  const { activeId, progress, pastStart } = useReadingPosition(headings);
  const activeTitle = headings.find((heading) => heading.id === activeId)?.title || 'Introduction';

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setHeadings(readHeadings()));
    return () => window.cancelAnimationFrame(frame);
  }, [content]);

  // Jumping to a section closes whichever list was used, so coming back to
  // the top doesn't meet a 600px-tall open list.
  const closeInline = useCallback(() => {
    if (inlineRef.current) inlineRef.current.open = false;
  }, []);
  const closeSheet = useCallback(() => sheetRef.current?.close(), []);

  if (!headings.length) return null;

  return (
    <>
      <details
        id='article-contents-inline'
        ref={inlineRef}
        className='rounded-lg border border-slate-200 bg-white dark:border-graphite-700 dark:bg-graphite-800/70 xl:hidden'
      >
        <summary className='flex min-h-11 cursor-pointer items-center gap-2 px-4 py-3 font-Monda font-semibold marker:text-slate-500'>
          On this page
          <span className='font-normal text-slate-500 dark:text-slate-400'>· {headings.length} sections</span>
        </summary>
        <nav aria-label='Article contents' className='border-t border-slate-200 px-2 py-2 dark:border-graphite-700'>
          <ContentsList headings={headings} activeId={activeId} onPick={closeInline} />
        </nav>
      </details>

      {/* Phones and tablets: once the reader is past the top, a slim bar keeps their place in view --
          the section they're in, how far through they are, and the contents one tap away. */}
      <div
        aria-hidden={!pastStart}
        className={`fixed inset-x-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur transition-[top,opacity,transform] duration-300 ease-out motion-reduce:transition-none dark:border-graphite-700 dark:bg-graphite-900/95 xl:hidden ${
          pastStart ? 'translate-y-0 opacity-100' : 'pointer-events-none -translate-y-2 opacity-0'
        }`}
        style={{ top: 'var(--site-header-offset, 0px)' }}
      >
        <div className='mx-auto flex max-w-3xl items-center gap-2 px-4'>
          <p className='m-0 min-w-0 flex-1 truncate py-2.5 font-Monda text-[0.8125rem] font-semibold text-slate-700 dark:text-slate-200'>
            <span className='sr-only'>Current section: </span>
            {activeTitle}
          </p>
          <button
            type='button'
            tabIndex={pastStart ? 0 : -1}
            onClick={() => sheetRef.current?.showModal()}
            className='inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md px-2.5 font-Monda text-[0.8125rem] font-semibold text-green-800 hover:bg-green-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 dark:text-green-300 dark:hover:bg-green-950/50'
          >
            <FiList aria-hidden='true' /> Contents
          </button>
        </div>
        <div className='h-0.5 bg-slate-100 dark:bg-graphite-800' aria-hidden='true'>
          <div
            className='h-full origin-left bg-green-700 dark:bg-green-400'
            style={{ transform: `scaleX(${progress})` }}
          />
        </div>
      </div>

      <dialog
        ref={sheetRef}
        aria-label='Article contents'
        onClick={(event) => {
          if (event.target === event.currentTarget) closeSheet();
        }}
        className='m-0 mt-auto max-h-[75vh] w-full max-w-none rounded-t-2xl border-0 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50 dark:bg-graphite-900 dark:text-slate-100 xl:hidden'
      >
        <div className='flex items-center justify-between border-b border-slate-200 px-4 py-1 dark:border-graphite-700'>
          <h2 className='m-0 font-Monda text-sm font-semibold'>On this page</h2>
          <button
            type='button'
            onClick={closeSheet}
            aria-label='Close contents'
            className='inline-flex size-11 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 dark:hover:bg-graphite-800'
          >
            <FiX aria-hidden='true' />
          </button>
        </div>
        <nav
          aria-label='Article contents'
          className='overflow-y-auto px-2 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]'
        >
          <ContentsList headings={headings} activeId={activeId} onPick={closeSheet} />
        </nav>
      </dialog>

      <nav
        aria-label='Article contents'
        className='sticky top-24 hidden max-h-[calc(100vh-7rem)] overflow-y-auto border-l border-slate-300 pl-5 dark:border-slate-600 xl:block'
      >
        <p className='mb-3 mt-0 font-Monda text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-300'>
          On this page
        </p>
        <ContentsList headings={headings} activeId={activeId} />
      </nav>
    </>
  );
}

export default ToC;
