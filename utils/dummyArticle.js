// TODO(dummy-content): Remove this fixture and its guarded imports once a real article source is available.
export const DUMMY_ARTICLE_SLUG = 'designing-resilient-software-systems';

export const DUMMY_ARTICLE = {
  id: 'dummy-resilient-systems',
  slug: DUMMY_ARTICLE_SLUG,
  title: 'Designing resilient software systems',
  description:
    'A practical, conversational guide to timeouts, retries, idempotency, backpressure, graceful degradation, observability, and recovery.',
  thumbnailUrl: 'top-back-4.webp',
  date: 'July 25, 2026',
  author: 'Sukhdeep Singh',
  categories: { name: 'Architecture', color: 'green' },
  tags: [
    { id: 'architecture', name: 'Architecture', color: 'green' },
    { id: 'engineering', name: 'Engineering', color: 'stone' }
  ],
  readingTime: { minutes: 10 },
  infoPrevNextPost: {}
};

// The fixture used to be prepended to every list, so it sat first (and became
// the featured post) whatever its date. Merge it in by date instead, newest first.
export const withDummyArticle = (posts = []) =>
  [{ ...DUMMY_ARTICLE, thumbnailUrl: `/${DUMMY_ARTICLE.thumbnailUrl}` }, ...posts]
    .map((post, index) => ({ post, index, time: Date.parse(post.date) || 0 }))
    .sort((a, b) => b.time - a.time || a.index - b.index)
    .map(({ post }) => post);
