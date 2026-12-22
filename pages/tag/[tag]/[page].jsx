import React from 'react';
import { getPublishedBlogPosts, getAllTagsFromPosts } from '@utils/notion';
import Pagination from '@components/Pagination';
import PostsLayout from '../../../components/PostsLayout';
import { PER_PAGE_BLOGS, RECENT_POSTS_COUNT } from '../../../utils/consts';
import PostList from '../../../components/PostList';
import { toListPosts } from '@utils/postIndex';
import { withDummyArticle } from '@utils/dummyArticle';

function TagsPages({ postsToShow, currentTag, tags, totalPosts, recentPosts }) {
  const metaInfo = {
    title: `${currentTag} articles | SinghBuildsTech`,
    metaKeywords: `${currentTag}, Software Architecture, Engineering`,
    metaDesc: `Browse SinghBuildsTech articles filed under ${currentTag}.`
  };

  const posts = postsToShow;
  return (
    <PostsLayout
      pageTitle={`Articles on ${currentTag}`}
      tags={tags}
      metaInfo={metaInfo}
      recentPosts={recentPosts}
      count={totalPosts}
    >
      {posts && <PostList posts={posts} />}
      <Pagination totalPosts={totalPosts} postName={`tag/${currentTag}`} />
    </PostsLayout>
  );
}

TagsPages.ownMain = true;
export default TagsPages;

export async function getStaticProps({ params }) {
  const currentTag = params.tag;

  const posts = await getPublishedBlogPosts();
  const filteredPosts = toListPosts(withDummyArticle(posts)).filter(
    (post) => post && post.tags && post.tags.some((tag) => tag.name.toUpperCase() === currentTag.toUpperCase())
  );

  const pageNumber = params.page; // Get Current Page No.

  const startIndex = (pageNumber - 1) * PER_PAGE_BLOGS;
  const postsToShow = filteredPosts?.slice(startIndex, startIndex + PER_PAGE_BLOGS);
  const totalPosts = filteredPosts.length;
  if (!(startIndex >= 0) || !postsToShow.length) {
    return { notFound: true, revalidate: 60 };
  }
  const tags = await getAllTagsFromPosts(posts);

  return {
    props: {
      postsToShow,
      currentTag,
      totalPosts,
      tags,
      recentPosts: posts.slice(0, RECENT_POSTS_COUNT)
    },
    revalidate: 60
  };
}

export async function getStaticPaths() {
  const posts = await getPublishedBlogPosts();
  const tags = await getAllTagsFromPosts(posts);

  const paths = Object.keys(tags).map((tag) => ({ params: { tag, page: (tags[tag] / PER_PAGE_BLOGS).toString() } }));
  return {
    paths,
    fallback: 'blocking'
  };
}
