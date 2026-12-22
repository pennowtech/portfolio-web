import React from 'react';
import fs from 'node:fs/promises';
import path from 'node:path';

import { getPublishedBlogPosts, getSingleBlogPost } from '@utils/notion';
import dynamic from 'next/dynamic';
import HeaderMain from '@components/HeaderMain';
import PrevNextPosts from '@components/Post/PrevNextPosts';
import ArticleEndNav from '@components/Post/ArticleEndNav';
import BlogTitleBar from '@components/BlogTitleBar';
import Article from '@components/Article';
import FullLayout from '@components/FullLayout';
import { DUMMY_ARTICLE, DUMMY_ARTICLE_SLUG } from '@utils/dummyArticle';

/* import for this particular component should be done in following
 way. otherwise you'll get:
 Must use import to load ES Module: ...\mdast-util-from-markdown\index.js require()
 of ES modules is not supported
*/
const ToC = dynamic(() => import('@components/ToC'), {
  ssr: false
});

// Notion pages often open with the title again as a heading; the hero already
// shows it, so drop a leading heading that matches the title.
const normalizeTitle = (text) =>
  String(text || '')
    .replace(/[*_`#]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

const stripLeadingTitle = (markdown, title) => {
  const match = /^\s*#{1,3}\s+(.+?)\s*#*\s*(?:\n|$)/.exec(markdown || '');
  if (!match || !title || normalizeTitle(match[1]) !== normalizeTitle(title)) return markdown;
  return markdown.slice(match[0].length).replace(/^\s+/, '');
};

const RELATED_LIMIT = 3;

// Up to three other posts sharing the article's first tag.
const findRelated = async (postMeta) => {
  const tag = postMeta.tags?.[0]?.name;
  if (!tag) return { relatedTag: '', related: [] };
  try {
    const posts = await getPublishedBlogPosts();
    const related = posts
      .filter((post) => post.slug !== postMeta.slug && post.tags?.some((postTag) => postTag.name === tag))
      .slice(0, RELATED_LIMIT)
      .map((post) => ({ slug: post.slug, title: post.title, date: post.date || '' }));
    return { relatedTag: tag, related };
  } catch {
    return { relatedTag: tag, related: [] };
  }
};

const PostPage = ({ postMeta, markdown, compiledMDSource, relatedTag = '', related = [] }) => {
  const metaInfo = {
    title: postMeta.title,
    metaKeywords: postMeta.tags?.map((tag) => tag.name) ?? [],
    metaDesc: postMeta.description,
    image: postMeta.thumbnailUrl,
    type: 'article'
  };

  return (
    <FullLayout metaInfo={metaInfo}>
      <HeaderMain />
      <main id='main-content' tabIndex={-1} className='outline-none'>
        <BlogTitleBar postMeta={postMeta} />

        <div className='reading-surface bg-white text-slate-800 dark:bg-graphite-900 dark:text-slate-200'>
          <div className='mx-auto grid w-full max-w-[1180px] min-w-0 gap-8 px-4 py-8 md:px-6 md:py-12 xl:grid-cols-[minmax(0,46rem)_17rem] xl:gap-12 xl:px-8'>
            <div className='min-w-0'>
              <Article mdxSource={compiledMDSource} />
              <ArticleEndNav title={postMeta.title} tag={relatedTag} related={related} />
              <PrevNextPosts postsNextPrevInfo={postMeta.infoPrevNextPost} />
            </div>
            <aside className='order-first min-w-0 xl:order-last'>
              <ToC content={markdown} />
            </aside>
          </div>
        </div>
      </main>
    </FullLayout>
  );
};

PostPage.ownMain = true;

export const getStaticProps = async (context) => {
  const { blog } = context.params;

  // TODO(dummy-content): Remove this branch with the local Markdown fixture.
  if (blog === DUMMY_ARTICLE_SLUG) {
    try {
      const markdown = await fs.readFile(path.join(process.cwd(), 'posts', `${DUMMY_ARTICLE_SLUG}.md`), 'utf8');
      const [firstPublishedPost] = await getPublishedBlogPosts(1);
      const postMeta = {
        ...DUMMY_ARTICLE,
        infoPrevNextPost: firstPublishedPost
          ? {
              prevPostLink: firstPublishedPost.slug,
              prevPostTitle: firstPublishedPost.title,
              prevPostImg: firstPublishedPost.thumbnailUrl
            }
          : {}
      };

      const body = stripLeadingTitle(markdown, postMeta.title);
      return {
        props: {
          markdown: body,
          postMeta,
          compiledMDSource: body,
          ...(await findRelated(postMeta))
        },
        revalidate: 60
      };
    } catch {
      return { notFound: true, revalidate: 60 };
    }
  }

  let post;
  try {
    post = await getSingleBlogPost(blog);
  } catch {
    return { notFound: true, revalidate: 60 };
  }

  const body = stripLeadingTitle(post.markdown, post.postMeta.title);

  return {
    props: {
      markdown: body,
      postMeta: post.postMeta,
      compiledMDSource: body,
      ...(await findRelated(post.postMeta))
    },
    revalidate: 60
  };
};

export async function getStaticPaths() {
  const posts = await getPublishedBlogPosts();

  // Because we are generating static paths, you will have to redeploy your site whenever
  // you make a change in Notion.
  const paths = posts.map((post) => ({
    params: {
      blog: post.slug
    }
  }));

  // TODO(dummy-content): Remove this path with the local Markdown fixture.
  paths.push({ params: { blog: DUMMY_ARTICLE_SLUG } });
  return {
    paths,
    fallback: 'blocking'
  };
}

export default PostPage;
