import React from 'react';

import FullLayout from '@components/FullLayout';
import Sidebar from './Sidebar';
import HeaderMain from './HeaderMain';

// Article lists: a compact title band on engineering grid paper, then the
// list. The page renders <main> itself (pages set ownMain) so the site header
// stays outside it.
const PostsLayout = ({ pageTitle, metaInfo, tags, recentPosts, count, children }) => {
  const hasSidebar = Boolean(recentPosts?.length || (tags && Object.keys(tags).length));

  return (
    <FullLayout metaInfo={metaInfo}>
      <HeaderMain />
      <main id='main-content' tabIndex={-1} className='reading-surface outline-none'>
        {pageTitle && (
          <div className='relative isolate overflow-hidden border-b border-graphite-800 bg-graphite-900 text-white'>
            <span
              aria-hidden='true'
              className='absolute inset-0 -z-10 opacity-[0.12] [background-image:linear-gradient(to_right,#d7e3dc_1px,transparent_1px),linear-gradient(to_bottom,#d7e3dc_1px,transparent_1px)] [background-size:24px_24px]'
            />
            <div className='mx-auto w-full max-w-7xl px-4 pb-7 pt-8 md:px-6 md:pb-12 md:pt-16 lg:px-8'>
              <h1 className='m-0 font-Neuton text-[2.5rem] font-semibold leading-none text-white md:text-6xl'>
                {pageTitle}
              </h1>
              <p className='mb-0 mt-3 max-w-2xl text-base leading-relaxed text-slate-300 md:text-lg'>
                Explorations in system design, embedded hardware, distributed platforms, and real-world engineering
                decisions.
              </p>
              {Number.isFinite(count) && count > 0 && (
                <p className='mb-0 mt-2 font-Monda text-sm font-semibold text-green-300'>
                  {count} {count === 1 ? 'article' : 'articles'}
                </p>
              )}
            </div>
          </div>
        )}
        <div className='bg-white dark:bg-graphite-950'>
          <div className='mx-auto w-full max-w-7xl px-4 pb-20 pt-6 md:px-6 md:pb-16 md:pt-10 lg:px-8'>
            <div
              className={`grid min-w-0 grid-cols-1 gap-10 ${
                hasSidebar ? 'lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-12' : ''
              }`}
            >
              <div className='min-w-0'>{children}</div>
              {hasSidebar && <Sidebar recentPosts={recentPosts} tags={tags} />}
            </div>
          </div>
        </div>
      </main>
    </FullLayout>
  );
};

export default PostsLayout;
