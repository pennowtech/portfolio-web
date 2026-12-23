import React from 'react';

// The article's place in the archive -- its field, its issue number and its
// year. As a cover it sits on engineering grid paper (shown while the photo
// loads, or when there is none); as an overlay it's set over the hero photo
// with scrims for legibility. Decorative: the title and meta carry the content.
const TypesetCover = ({ post, size = 'card', overlay = false }) => {
  const label = post.categories?.name || post.tags?.[0]?.name || 'Article';
  const issue = post.issue ? String(post.issue).padStart(2, '0') : null;
  const year = post.year || (Date.parse(post.date) ? new Date(Date.parse(post.date)).getFullYear() : null);
  const large = size === 'feature';

  return (
    <span
      aria-hidden='true'
      className={`absolute inset-0 overflow-hidden text-white ${overlay ? 'z-[1] [text-shadow:0_1px_3px_rgb(0_0_0/0.6)]' : 'bg-graphite-900'}`}
    >
      {overlay ? (
        <>
          <span className='absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-graphite-950/75 to-transparent' />
          <span className='absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-graphite-950/85 via-graphite-950/35 to-transparent' />
        </>
      ) : (
        <>
          <span className='absolute inset-0 opacity-[0.14] [background-image:linear-gradient(to_right,#d7e3dc_1px,transparent_1px),linear-gradient(to_bottom,#d7e3dc_1px,transparent_1px)] [background-size:24px_24px]' />
          <span className='absolute inset-0 opacity-[0.07] [background-image:linear-gradient(to_right,#d7e3dc_1px,transparent_1px),linear-gradient(to_bottom,#d7e3dc_1px,transparent_1px)] [background-size:6px_6px]' />
        </>
      )}
      <span
        className={`typeset-meta absolute inset-x-0 top-0 flex items-start justify-between gap-3 font-Monda font-semibold ${
          large ? 'p-5 text-sm md:p-7' : 'p-4 text-xs md:p-5'
        }`}
      >
        <span className='truncate text-green-300'>{label}</span>
        {year && <span className='shrink-0 text-white/80'>{year}</span>}
      </span>
      {(issue || !overlay) && (
        <span className={`absolute bottom-0 left-0 flex items-end gap-2 ${large ? 'p-5 md:p-7' : 'p-4 md:p-5'}`}>
          {issue && (
            <span className={`font-Monda font-semibold text-white/80 ${large ? 'mb-2 text-sm' : 'mb-1.5 text-xs'}`}>
              No.
            </span>
          )}
          <span
            className={`font-Neuton font-semibold leading-[0.8] text-white/90 ${
              large ? 'text-[5.5rem] md:text-[8rem]' : 'text-[4rem] md:text-[5rem]'
            }`}
          >
            {issue || '—'}
          </span>
        </span>
      )}
    </span>
  );
};

export default TypesetCover;
