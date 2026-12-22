import React from 'react';

import { getPublishedBlogPosts } from '@utils/notion';
import { withDummyArticle } from '@utils/dummyArticle';
import { ARTICLES_META, toListPosts } from '@utils/postIndex';
import PostsLayout from '@components/PostsLayout';
import ArticleIndex from '@components/Post/ArticleIndex';
import { PER_PAGE_BLOGS } from '@utils/consts';

const Index = ({ postsToShow, allPosts, totalPosts }) => (
  <PostsLayout pageTitle='Articles' metaInfo={ARTICLES_META} count={totalPosts}>
    <ArticleIndex posts={postsToShow} allPosts={allPosts} totalPosts={totalPosts} currentPage={1} />
  </PostsLayout>
);

// The layout's <main> comes from this page (see _app.jsx), so the site header sits outside it.
Index.ownMain = true;

export const getStaticProps = async () => {
  const allPosts = toListPosts(withDummyArticle(await getPublishedBlogPosts()));

  return {
    props: {
      postsToShow: allPosts.slice(0, PER_PAGE_BLOGS),
      allPosts,
      totalPosts: allPosts.length
    },
    revalidate: 60
  };
};

export default Index;
