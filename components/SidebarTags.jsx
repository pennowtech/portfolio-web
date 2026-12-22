import React from 'react';
import Link from 'next/link';

// Tags as plain links with their article counts. (Was a random-colour tag
// cloud: some colours fell to 1.1:1 on white, and the tags weren't links.)
const SidebarTags = ({ tags }) => {
  const entries = Object.entries(tags ?? {}).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (entries.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby='sidebar-tags-heading' className='mt-8'>
      <h3
        id='sidebar-tags-heading'
        className='mb-3 mt-0 border-b border-slate-200 pb-2 font-Monda text-base font-semibold text-slate-900 dark:border-graphite-700 dark:text-white'
      >
        Tags
      </h3>
      <ul className='m-0 flex list-none flex-wrap gap-x-1 p-0'>
        {entries.map(([name, count]) => (
          <li key={name}>
            <Link
              href={`/tag/${encodeURIComponent(name)}`}
              className='group inline-flex min-h-11 items-center focus-visible:outline-none'
            >
              <span className='rounded-full border border-slate-300 px-3 py-1 font-Monda text-sm text-slate-700 transition group-hover:border-green-700 group-hover:text-green-800 group-focus-visible:ring-2 group-focus-visible:ring-green-600 dark:border-graphite-600 dark:text-slate-200 dark:group-hover:border-green-400 dark:group-hover:text-green-300'>
                {name} <span className='text-slate-500 dark:text-slate-400'>{count}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default SidebarTags;
