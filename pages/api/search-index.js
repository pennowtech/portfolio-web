import { getPublishedBlogPosts } from '@utils/notion';
import { withDummyArticle } from '@utils/dummyArticle';

// The header search (CommandPalette) loads this on first open. Small and
// public: title, slug, category and tags of every published article.
export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).end();
  }
  try {
    const posts = withDummyArticle(await getPublishedBlogPosts());
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
    return res.status(200).json({
      articles: posts.map((post) => ({
        slug: post.slug,
        title: post.title ?? '',
        category: post.categories?.name ?? '',
        tags: (post.tags ?? []).map((tag) => tag.name),
        date: post.date ?? ''
      }))
    });
  } catch {
    return res.status(502).json({ articles: [], error: 'Articles could not be loaded.' });
  }
}
