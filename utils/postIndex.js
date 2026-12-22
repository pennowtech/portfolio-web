// Shapes the post list for list pages and search: newest first, each post
// numbered in publishing order ("No. 09"), trimmed to the fields a list needs.

const yearOf = (date) => {
  const time = Date.parse(date);
  return Number.isNaN(time) ? null : new Date(time).getFullYear();
};

export const toListPost = (post, issue) => ({
  id: post.id ?? post.slug,
  slug: post.slug,
  title: post.title ?? '',
  description: post.description ?? '',
  date: post.date ?? '',
  year: yearOf(post.date),
  categories: post.categories?.name ? { name: post.categories.name } : null,
  tags: (post.tags ?? []).map((tag) => ({ id: tag.id ?? tag.name, name: tag.name })),
  thumbnailUrl: post.thumbnailUrl ?? '',
  issue
});

// posts must already be sorted newest first.
export const toListPosts = (posts = []) => posts.map((post, index) => toListPost(post, posts.length - index));

export const ARTICLES_META = {
  title: 'Software Architecture and Engineering Articles | SinghBuildsTech',
  metaKeywords: 'Software Architecture, Embedded Systems, Rust, C++, Python, Distributed Systems',
  metaDesc:
    'Practical articles on software architecture, embedded systems, distributed platforms, programming, and engineering decisions.'
};
