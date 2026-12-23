import React from 'react';
import Link from 'next/link';

// excludeName drops a tag that only repeats the card's category.
const PostTags = ({ tags, limitedTags = true, maxMobile = null, variant = 'default', excludeName = '' }) => {
  const visible = (tags ?? []).filter((tag) => tag?.name && tag.name.toLowerCase() !== excludeName.toLowerCase());
  if (visible.length === 0) {
    return '';
  }
  const newTags = limitedTags ? visible.slice(0, 3) : visible;
  // The chip is small; the link around it is a full 44px touch target.
  const cardStyles = 'group/tag inline-flex min-h-11 max-w-full items-center focus-visible:outline-none';
  const chipStyles =
    'max-w-[12rem] truncate rounded-full border border-slate-300 px-2.5 py-1 text-xs font-medium leading-none text-slate-600 transition group-hover/tag:border-green-700 group-hover/tag:text-green-800 group-focus-visible/tag:ring-2 group-focus-visible/tag:ring-green-600 dark:border-graphite-600 dark:text-slate-300 dark:group-hover/tag:border-green-400 dark:group-hover/tag:text-green-300';

  return (
    <div
      className={
        variant === 'card'
          ? 'mt-1 flex flex-wrap gap-x-2 font-Monda'
          : 'my-2 flex flex-wrap gap-x-4 font-Comic text-sm font-semibold text-slate-500'
      }
    >
      {newTags?.map((tag, index) => (
        <Link
          href={`/tag/${encodeURIComponent(tag.name)}`}
          key={tag.name}
          className={`${
            variant === 'card'
              ? cardStyles
              : 'my-1 overflow-hidden rounded-full bg-gray-200 px-2 py-1 text-center dark:bg-slate-500 dark:text-slate-300 md:px-2'
          } ${maxMobile && index >= maxMobile ? 'hidden sm:inline-flex' : ''}`.trim()}
        >
          {variant === 'card' ? (
            <span className={chipStyles} title={tag.name}>
              {tag.name}
            </span>
          ) : (
            tag.name
          )}
        </Link>
      ))}
    </div>
  );
};

export default PostTags;
