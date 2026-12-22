import React, { useState } from 'react';
import Link from 'next/link';
import ImageWithFallback from '../ImageWithFallback';
import PostTags from './PostTags';
import PostDate from './PostDate';
import PostExcerpt from './PostExcerpt';
import TypesetCover from './TypesetCover';
import { sizedImageUrl } from '../../utils/imageUrl';

// The post's hero photo, sized down for lists. The typeset cover sits beneath
// it, so a loading, missing or broken image shows that instead of a grey box.
export const CardMedia = ({ post, coverStyle = 'photo', size = 'card', priority = false }) => {
  const [failed, setFailed] = useState(false);
  if (coverStyle === 'typeset' || !post.thumbnailUrl || failed) return <TypesetCover post={post} size={size} />;
  return (
    <>
      <TypesetCover post={post} size={size} />
      <ImageWithFallback
        src={sizedImageUrl(post.thumbnailUrl, size === 'feature' ? 1400 : 900)}
        alt=''
        priority={priority}
        onError={() => setFailed(true)}
        className='m-0 object-cover object-top transition-transform duration-500 group-hover:scale-105'
        layout='fill'
        objectFit='cover'
        sizes={
          size === 'feature'
            ? '(max-width: 1023px) 100vw, 55vw'
            : '(max-width: 767px) 100vw, (max-width: 1279px) 50vw, 33vw'
        }
      />
      <TypesetCover post={post} size={size} overlay />
    </>
  );
};

// One link per card: the title's link is stretched over the whole card, so
// keyboard and screen-reader users meet each article once. Tags sit above it.
const VerticalCard = ({ post, showExcerpt = false, className = '', headingLevel = 'h3', coverStyle = 'photo' }) => {
  const Heading = headingLevel;
  return (
    <article
      className={`not-prose group relative h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-[border-color,box-shadow] duration-200 hover:border-green-700/40 hover:shadow-md has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-green-600 dark:border-graphite-700 dark:bg-graphite-900 dark:hover:border-green-500/40 ${className || 'flex'}`}
    >
      <div className={`relative block overflow-hidden aspect-[2/1]`}>
        <CardMedia post={post} coverStyle={coverStyle} />
      </div>

      <div className='flex flex-1 flex-col p-5 sm:p-6'>
        <Heading className='mb-2 mt-0 font-Neuton text-2xl font-semibold leading-tight text-slate-900 transition-colors duration-200 group-hover:text-green-800 dark:text-white dark:group-hover:text-green-300'>
          <Link
            href={`/blog/${post.slug}`}
            className='after:absolute after:inset-0 after:content-[""] focus-visible:outline-none'
          >
            {post.title}
          </Link>
        </Heading>

        {showExcerpt && (
          <PostExcerpt
            className='mb-4 line-clamp-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:line-clamp-3'
            excerpt={post.description}
            showReadNow={false}
          />
        )}

        <div className='mt-auto border-t border-slate-100 pt-3 dark:border-graphite-700'>
          <PostDate date={post.date} variant='card' />
          <div className='relative z-10 hidden sm:block'>
            <PostTags tags={post.tags} variant='card' excludeName={post.categories?.name} />
          </div>
        </div>
      </div>
    </article>
  );
};
export default VerticalCard;
