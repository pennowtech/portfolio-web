import React, { useState } from 'react';
import Link from 'next/link';
import { FiArrowRight, FiCheck, FiShare2 } from 'react-icons/fi';

// Where a reader goes after the last paragraph: share it, more on the same
// subject, or the full list. No author block by design.
const ArticleEndNav = ({ title, tag, related = [] }) => {
  const [copied, setCopied] = useState(false);

  const share = async () => {
    const url = window.location.href.split('#')[0];
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        if (error?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy this link', url);
    }
  };

  return (
    <section aria-label='Keep reading' className='mt-12 border-t border-slate-200 pt-8 dark:border-graphite-700'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <button
          type='button'
          onClick={share}
          className='inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-4 font-Monda text-sm font-semibold text-slate-800 transition hover:border-green-700 hover:text-green-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 dark:border-graphite-600 dark:text-slate-100 dark:hover:border-green-400 dark:hover:text-green-300'
        >
          {copied ? <FiCheck aria-hidden='true' /> : <FiShare2 aria-hidden='true' />}
          <span aria-live='polite'>{copied ? 'Link copied' : 'Share this article'}</span>
        </button>
        <Link
          href='/page'
          className='inline-flex min-h-11 items-center gap-1.5 font-Monda text-sm font-semibold text-green-800 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 dark:text-green-300'
        >
          All articles <FiArrowRight aria-hidden='true' />
        </Link>
      </div>

      {tag && related.length > 0 && (
        <div className='mt-10'>
          <h2 className='m-0 font-Neuton text-2xl font-semibold text-slate-900 dark:text-white'>More on {tag}</h2>
          <ul className='mt-4 list-none divide-y divide-slate-200 border-y border-slate-200 p-0 dark:divide-graphite-700 dark:border-graphite-700'>
            {related.map((post) => (
              <li key={post.slug}>
                <Link
                  href={`/blog/${post.slug}`}
                  className='group flex min-h-11 items-baseline justify-between gap-4 py-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600'
                >
                  <span className='font-Neuton text-lg font-semibold leading-snug text-slate-900 group-hover:text-green-800 dark:text-slate-100 dark:group-hover:text-green-300'>
                    {post.title}
                  </span>
                  {post.date && (
                    <span className='shrink-0 font-Monda text-xs text-slate-500 dark:text-slate-400'>{post.date}</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
          <Link
            href={`/tag/${encodeURIComponent(tag)}`}
            className='mt-3 inline-flex min-h-11 items-center gap-1.5 font-Monda text-sm font-semibold text-green-800 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 dark:text-green-300'
          >
            Everything tagged {tag} <FiArrowRight aria-hidden='true' />
          </Link>
        </div>
      )}
    </section>
  );
};

export default ArticleEndNav;
