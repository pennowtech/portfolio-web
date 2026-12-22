import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import Pagination from '@components/Pagination';
import VerticalCard, { CardMedia } from './VerticalCard';
import { DateForDateTime, DateForDisplay } from '../../utils/date';
import { PER_PAGE_BLOGS } from '@utils/consts';

const ALL = 'All';
const categoryOf = (post) => post.categories?.name || '';

// The newest article, shown large on the first page while no filter is set.
const FeaturedArticle = ({ post }) => (
  <article className='not-prose group relative mb-10 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-[border-color,box-shadow] duration-200 hover:border-green-700/40 hover:shadow-md has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-green-600 dark:border-graphite-700 dark:bg-graphite-900 dark:hover:border-green-500/40'>
    <div className='grid grid-cols-1 lg:grid-cols-[1.1fr_0.9fr]'>
      <div className='relative aspect-[2/1] self-center overflow-hidden'>
        <CardMedia post={post} size='feature' priority />
      </div>
      <div className='flex flex-col justify-center p-5 sm:p-8 lg:p-10'>
        <p className='m-0 font-Monda text-xs font-semibold text-green-800 dark:text-green-300'>
          Latest
          {post.date && (
            <>
              <span aria-hidden='true'> · </span>
              <time dateTime={DateForDateTime(post.date)} className='text-slate-600 dark:text-slate-300'>
                {DateForDisplay(post.date)}
              </time>
            </>
          )}
        </p>
        <h2 className='mb-3 mt-2 font-Neuton text-[1.875rem] font-semibold leading-tight text-slate-900 transition-colors group-hover:text-green-800 dark:text-white dark:group-hover:text-green-300 sm:text-4xl'>
          <Link
            href={`/blog/${post.slug}`}
            className='after:absolute after:inset-0 after:content-[""] focus-visible:outline-none'
          >
            {post.title}
          </Link>
        </h2>
        {post.description && (
          <p className='m-0 line-clamp-3 text-base leading-relaxed text-slate-600 dark:text-slate-300'>
            {post.description}
          </p>
        )}
      </div>
    </div>
  </article>
);

// Cards in a grid, with a quiet year marker wherever the list crosses into an
// older year, so a 2023 post doesn't read as this month's.
const CardGrid = ({ posts }) => (
  <div className='grid grid-cols-1 gap-5 md:grid-cols-2 xl:gap-8'>
    {posts.map((post, index) => {
      const previousYear = index > 0 ? posts[index - 1].year : null;
      const showYear = index > 0 && post.year && previousYear && post.year !== previousYear;
      return (
        <React.Fragment key={post.id || post.slug}>
          {showYear && (
            <p className='col-span-full m-0 flex items-center gap-3 pt-2 font-Monda text-sm font-semibold text-slate-600 dark:text-slate-300'>
              {post.year}
              <span aria-hidden='true' className='h-px flex-1 bg-slate-200 dark:bg-graphite-700' />
            </p>
          )}
          <VerticalCard post={post} showExcerpt headingLevel='h2' />
        </React.Fragment>
      );
    })}
  </div>
);

const ArticleIndex = ({ posts = [], allPosts = [], totalPosts = 0, currentPage = 1, basePath = 'page' }) => {
  const router = useRouter();
  const [selected, setSelected] = useState(ALL);

  const categories = useMemo(() => {
    const counts = new Map();
    allPosts.forEach((post) => {
      const name = categoryOf(post);
      if (name) counts.set(name, (counts.get(name) || 0) + 1);
    });
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  }, [allPosts]);

  // The chosen category lives in ?category=, so it survives a trip to an
  // article and back, and can be shared.
  useEffect(() => {
    if (!router.isReady) return;
    const fromUrl = typeof router.query.category === 'string' ? router.query.category : '';
    setSelected(fromUrl && categories.includes(fromUrl) ? fromUrl : ALL);
  }, [router.isReady, router.query.category, categories]);

  const choose = (category) => {
    setSelected(category);
    const query = { ...router.query };
    if (category === ALL) delete query.category;
    else query.category = category;
    router.replace({ pathname: router.pathname, query }, undefined, { shallow: true, scroll: false });
  };

  const filtering = selected !== ALL;
  // A filter searches every article, not just this page's ten.
  const filtered = filtering ? allPosts.filter((post) => categoryOf(post) === selected) : [];
  const featured = !filtering && currentPage === 1 ? posts[0] : null;
  const listed = filtering ? filtered : featured ? posts.slice(1) : posts;
  const status = filtering
    ? `${filtered.length} ${filtered.length === 1 ? 'article' : 'articles'} in ${selected}`
    : 'Newest first';

  return (
    <>
      {categories.length > 1 && (
        <div className='mb-6'>
          <p id='article-filter-label' className='sr-only'>
            Filter articles by category
          </p>
          <div
            role='group'
            aria-labelledby='article-filter-label'
            className='-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0'
          >
            {[ALL, ...categories].map((category) => {
              const active = selected === category;
              return (
                <button
                  key={category}
                  type='button'
                  aria-pressed={active}
                  onClick={() => choose(category)}
                  className={`inline-flex min-h-11 shrink-0 items-center rounded-full px-4 font-Monda text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-graphite-900 ${
                    active
                      ? 'bg-green-800 text-white dark:bg-green-700'
                      : 'border border-slate-300 bg-white text-slate-700 hover:border-green-700 hover:text-green-800 dark:border-graphite-600 dark:bg-graphite-900 dark:text-slate-200 dark:hover:border-green-400 dark:hover:text-green-300'
                  }`}
                >
                  {category}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <p aria-live='polite' className='mb-5 mt-0 font-Monda text-sm text-slate-600 dark:text-slate-300'>
        {status}
      </p>

      {featured && <FeaturedArticle post={featured} />}

      {listed.length > 0 ? (
        <CardGrid posts={listed} />
      ) : (
        <div className='rounded-2xl border border-dashed border-slate-300 px-6 py-10 text-center dark:border-graphite-600'>
          <p className='m-0 font-Monda text-slate-600 dark:text-slate-300'>
            {filtering ? `Nothing in ${selected} yet.` : 'No articles on this page.'}
          </p>
          <button
            type='button'
            onClick={() => (filtering ? choose(ALL) : router.push(`/${basePath}`))}
            className='mt-4 inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 font-Monda text-sm font-semibold text-green-800 hover:border-green-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 dark:border-graphite-600 dark:text-green-300'
          >
            Show all articles
          </button>
        </div>
      )}

      {!filtering && (
        <div className='mt-10'>
          <Pagination totalPosts={totalPosts} postName={basePath} />
        </div>
      )}

      {!filtering && listed.length > 0 && currentPage * PER_PAGE_BLOGS >= totalPosts && (
        <p className='mb-0 mt-10 text-center font-Monda text-sm text-slate-600 dark:text-slate-300'>
          That&apos;s all {totalPosts} articles.{' '}
          <Link
            href='/contact'
            className='inline-flex min-h-11 items-center font-semibold text-green-800 underline underline-offset-4 dark:text-green-300'
          >
            Get in touch
          </Link>
        </p>
      )}
    </>
  );
};

export default ArticleIndex;
