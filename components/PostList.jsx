import React from 'react';

import VerticalCard from './Post/VerticalCard';

// List pages carry the page title as h1, so each card title is an h2.
const PostList = ({ posts, headingLevel = 'h2' }) => (
  <div className='grid grid-cols-1 gap-6 md:grid-cols-2 xl:gap-8'>
    {posts.map((post) => (
      <VerticalCard key={post.id} post={post} showExcerpt headingLevel={headingLevel} />
    ))}
  </div>
);
export default PostList;
