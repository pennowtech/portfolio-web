import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import PostDate from './Post/PostDate';
import { sizedImageUrl } from '../utils/imageUrl';

const normalizeImageUrl = (thumbnailUrl) => {
  if (!thumbnailUrl) return '/blank.jpg';
  if (/^https?:\/\//.test(thumbnailUrl) || thumbnailUrl.startsWith('/')) return thumbnailUrl;
  return `/${thumbnailUrl}`;
};

const MOBILE_TAG_LIMIT = 3;

const BlogTitleBar = ({ postMeta }) => {
  if (!postMeta) return null;

  const tags = postMeta.tags ?? [];
  const hiddenTagCount = Math.max(0, tags.length - MOBILE_TAG_LIMIT);
  const readingTime = postMeta.readingTime?.minutes ?? postMeta.readingTime;

  return (
    <div className='relative isolate min-h-[19rem] w-full overflow-hidden md:min-h-[28rem]'>
      <Image
        src={sizedImageUrl(normalizeImageUrl(postMeta.thumbnailUrl))}
        alt=''
        role='presentation'
        fill
        priority
        sizes='100vw'
        className='object-cover object-center'
      />
      <div className='absolute inset-0 bg-gradient-to-b from-slate-950/25 via-slate-950/55 to-slate-950/95' />

      <div className='relative mx-auto flex min-h-[19rem] w-full max-w-[1048px] flex-col justify-end px-4 pb-8 pt-16 text-white md:min-h-[28rem] md:px-6 md:pb-14 lg:px-8'>
        {tags.length > 0 && (
          <ul className='mb-4 flex list-none flex-wrap gap-x-1 gap-y-0 p-0 font-Monda text-xs font-semibold md:mb-5'>
            {tags.map((tag, index) => (
              <li key={tag.id || tag.name} className={index >= MOBILE_TAG_LIMIT ? 'hidden md:block' : ''}>
                {/* The pill is small; the link around it is a full 44px touch target. */}
                <Link
                  href={`/tag/${encodeURIComponent(tag.name)}`}
                  className='group inline-flex min-h-11 items-center focus-visible:outline-none'
                >
                  <span className='rounded-full border border-white/50 bg-slate-950/30 px-3 py-1 text-white backdrop-blur-sm transition group-hover:border-white group-focus-visible:ring-2 group-focus-visible:ring-green-400'>
                    {tag.name}
                  </span>
                </Link>
              </li>
            ))}
            {hiddenTagCount > 0 && (
              <li className='inline-flex min-h-11 items-center px-1 text-white/80 md:hidden'>+{hiddenTagCount}</li>
            )}
          </ul>
        )}

        <h1 className='mb-4 max-w-4xl font-Neuton text-[2.125rem] font-semibold leading-[1.08] text-white drop-shadow md:mb-5 md:text-6xl md:leading-[1.05]'>
          {postMeta.title}
        </h1>

        {postMeta.description && (
          <p className='mb-5 line-clamp-3 max-w-2xl text-base leading-relaxed text-white/90 md:line-clamp-none md:text-lg'>
            {postMeta.description}
          </p>
        )}

        <PostDate date={postMeta.date} readingTime={readingTime} author={postMeta.author} variant='photoHero' />
      </div>
    </div>
  );
};

export default BlogTitleBar;
