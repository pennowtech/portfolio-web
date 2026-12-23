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
// compactOnMobile: below lg the card becomes a list row (square thumbnail,
// title, date) with no excerpt or tags, so a short list fits on one screen.
const VerticalCard = ({
  post,
  showExcerpt = false,
  className = '',
  headingLevel = 'h3',
  coverStyle = 'photo',
  compactOnMobile = false
}) => {
  const Heading = headingLevel;
  const compact = compactOnMobile;
  return (
    <article
      className={`not-prose group relative h-full min-w-0 flex-col overflow-hidden transition-[border-color,box-shadow] duration-200 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-green-600 ${
        compact
          ? 'max-lg:flex-row max-lg:items-start max-lg:gap-4 max-lg:border-b max-lg:border-slate-200 max-lg:py-4 max-lg:dark:border-graphite-700 lg:rounded-2xl lg:border lg:border-slate-200 lg:bg-white lg:shadow-sm lg:hover:border-green-700/40 lg:hover:shadow-md lg:dark:border-graphite-700 lg:dark:bg-graphite-900 lg:dark:hover:border-green-500/40'
          : 'rounded-2xl border border-slate-200 bg-white shadow-sm hover:border-green-700/40 hover:shadow-md dark:border-graphite-700 dark:bg-graphite-900 dark:hover:border-green-500/40'
      } ${className || 'flex'}`}
    >
      <div
        className={`relative block overflow-hidden ${compact ? 'aspect-square w-24 shrink-0 rounded-xl lg:aspect-[2/1] lg:w-auto lg:rounded-none max-lg:[&_.typeset-meta]:hidden' : 'aspect-[2/1]'}`}
      >
        <CardMedia post={post} coverStyle={coverStyle} />
      </div>

      <div className={`flex flex-1 flex-col ${compact ? 'max-lg:p-0 lg:p-6' : 'p-5 sm:p-6'}`}>
        <Heading
          className={`mb-2 mt-0 font-Neuton font-semibold ${compact ? 'text-xl lg:text-2xl' : 'text-2xl'} leading-tight text-slate-900 transition-colors duration-200 group-hover:text-green-800 dark:text-white dark:group-hover:text-green-300`}
        >
          <Link
            href={`/blog/${post.slug}`}
            className='after:absolute after:inset-0 after:content-[""] focus-visible:outline-none'
          >
            {post.title}
          </Link>
        </Heading>

        {showExcerpt && (
          <PostExcerpt
            className={`mb-4 ${compact ? 'max-lg:hidden!' : ''} line-clamp-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:line-clamp-3`}
            excerpt={post.description}
            showReadNow={false}
          />
        )}

        <div
          className={`mt-auto ${compact ? 'max-lg:mt-0 lg:border-t lg:pt-3' : 'border-t pt-3'} border-slate-100 dark:border-graphite-700`}
        >
          <PostDate date={post.date} variant='card' />
          <div className={`relative z-10 ${compact ? 'max-lg:hidden' : ''}`}>
            <PostTags tags={post.tags} variant='card' maxMobile={2} excludeName={post.categories?.name} />
          </div>
        </div>
      </div>
    </article>
  );
};
export default VerticalCard;
