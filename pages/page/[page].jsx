import React from 'react';

import { getPublishedBlogPosts } from '@utils/notion';
import { withDummyArticle } from '@utils/dummyArticle';
import { ARTICLES_META, toListPosts } from '@utils/postIndex';
import PostsLayout from '@components/PostsLayout';
import ArticleIndex from '@components/Post/ArticleIndex';
import { PER_PAGE_BLOGS } from '@utils/consts';

const ArticlesPage = ({ postsToShow, allPosts, totalPosts, currentPage }) => (
  <PostsLayout pageTitle='Articles' metaInfo={ARTICLES_META} count={totalPosts}>
    <ArticleIndex posts={postsToShow} allPosts={allPosts} totalPosts={totalPosts} currentPage={currentPage} />
  </PostsLayout>
);

ArticlesPage.ownMain = true;

export const getStaticProps = async ({ params }) => {
  const currentPage = Number.parseInt(params.page, 10);
  const allPosts = toListPosts(withDummyArticle(await getPublishedBlogPosts()));
  const startIndex = (currentPage - 1) * PER_PAGE_BLOGS;

  // Page 1 lives at /page; anything past the last page is a 404, not an empty list.
  if (!Number.isInteger(currentPage) || currentPage < 2 || startIndex >= allPosts.length) {
    return { notFound: true, revalidate: 60 };
  }

  return {
    props: {
      postsToShow: allPosts.slice(startIndex, startIndex + PER_PAGE_BLOGS),
      allPosts,
      totalPosts: allPosts.length,
      currentPage
    },
    revalidate: 60
  };
};

export async function getStaticPaths() {
  const total = withDummyArticle(await getPublishedBlogPosts()).length;
  const totalPages = Math.ceil(total / PER_PAGE_BLOGS);

  return {
    paths: Array.from({ length: Math.max(0, totalPages - 1) }, (_, i) => ({ params: { page: `${i + 2}` } })),
    fallback: 'blocking'
  };
}

export default ArticlesPage;
