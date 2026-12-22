import { getArticleTaxonomy } from '@utils/notionPublisher';
import { listProjects } from '@utils/issueboard/projectService';
import { listIssues } from '@utils/issueboard/issueService';
import { listSprints } from '@utils/issueboard/sprintService';
import { listBooks } from '@utils/books/bookRepository';

const SHELF_LABELS = {
  technical: 'Tech & Architecture',
  philosophy: 'Philosophy & Mind',
  fiction: 'Fiction & Sci-Fi',
  business: 'Product & Leadership',
  wishlist: 'Wishlist & Up Next'
};

const isEbookRecord = (book) =>
  Boolean(
    book.cloudKey ||
    book.filePath ||
    /^(ebook|pdf|epub|azw|azw3|mobi|kindle|digital)$/i.test(String(book.format || '').trim())
  );

const readerHrefForBook = (book) => {
  if (!book) return '/admin/books';
  if (book.cloudKey) return `/admin/books/read?bookId=${encodeURIComponent(book.id)}`;
  if (book.filePath && !String(book.filePath).startsWith('picked://')) {
    return `/admin/books/read?path=${encodeURIComponent(book.filePath)}`;
  }
  return `/admin/books/${encodeURIComponent(book.id)}`;
};

const loadArticlesSummary = async () => {
  const { articles = [] } = await getArticleTaxonomy();
  const drafts = articles.filter((a) => !a.published);
  const published = articles.filter((a) => a.published);

  // Already sorted by last_edited_time descending from getArticleTaxonomy(); keep recent mix of both
  const recentRows = articles.slice(0, 6).map((a) => ({
    id: a.id,
    title: a.title,
    published: Boolean(a.published),
    category: a.category || 'Uncategorized',
    updatedDate: a.updatedDate || a.publicationDate || '',
    slug: a.slug || ''
  }));

  return {
    status: 'ok',
    totalCount: articles.length,
    publishedCount: published.length,
    draftCount: drafts.length,
    rows: recentRows
  };
};

const buildProjectSummary = async (project) => {
  const [sprints, issues] = await Promise.all([
    listSprints(project.key),
    listIssues({ projectKey: project.key, includeArchived: false })
  ]);

  const activeSprint = (sprints || []).find((s) => s.state === 'active') || null;
  const list = issues || [];

  let todo = 0;
  let inProgress = 0;
  let done = 0;
  let issuesTotal = 0;
  let issuesClosed = 0;
  let featuresTotal = 0;
  let featuresImplemented = 0;

  for (const issue of list) {
    const cat = issue.status?.category;
    const isDone = cat === 'done';
    if (isDone) done += 1;
    else if (cat === 'in_progress') inProgress += 1;
    else todo += 1;

    const kind = String(issue.type || '').toLowerCase();
    if (kind === 'story' || kind === 'epic' || kind === 'feature') {
      featuresTotal += 1;
      if (isDone) featuresImplemented += 1;
    } else {
      issuesTotal += 1;
      if (isDone) issuesClosed += 1;
    }
  }

  const openPool = activeSprint
    ? list.filter((issue) => issue.sprintId === activeSprint.id && issue.status?.category !== 'done')
    : list.filter((issue) => issue.status?.category !== 'done');

  const openIssues = openPool
    .sort((a, b) => {
      const aActive = a.status?.category === 'in_progress' ? 0 : 1;
      const bActive = b.status?.category === 'in_progress' ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    })
    .slice(0, 4)
    .map((issue) => ({
      id: issue.id,
      key: issue.key,
      title: issue.title,
      type: issue.type,
      priority: issue.priority,
      statusName: issue.status?.name || 'To do',
      statusCategory: issue.status?.category || 'todo'
    }));

  return {
    project: { key: project.key, name: project.name },
    activeSprint: activeSprint
      ? {
          id: activeSprint.id,
          name: activeSprint.name,
          goal: activeSprint.goal || '',
          startsAt: activeSprint.startsAt || null,
          endsAt: activeSprint.endsAt || null
        }
      : null,
    counts: { todo, inProgress, done, total: list.length, queueOpen: openPool.length },
    issueStats: { total: issuesTotal, closed: issuesClosed, open: issuesTotal - issuesClosed },
    featureStats: {
      total: featuresTotal,
      implemented: featuresImplemented,
      remaining: featuresTotal - featuresImplemented
    },
    issues: openIssues
  };
};

const loadIssueboardSummary = async () => {
  const projects = await listProjects();
  if (!projects || projects.length === 0) {
    return {
      status: 'ok',
      defaultProjectKey: '',
      projects: []
    };
  }

  const ordered = [...projects].sort((a, b) => {
    if (a.key === 'PORT') return -1;
    if (b.key === 'PORT') return 1;
    return a.name.localeCompare(b.name);
  });

  const summaries = await Promise.all(ordered.slice(0, 8).map(buildProjectSummary));
  return {
    status: 'ok',
    defaultProjectKey: summaries[0]?.project.key || '',
    projects: summaries
  };
};

const toBookCard = (book) => {
  const totalPages = Number(book.totalPages) || 0;
  const currentPage = Number(book.currentPage) || 0;
  const progress =
    totalPages > 0
      ? Math.min(100, Math.round((currentPage / totalPages) * 100))
      : book.status === 'completed'
        ? 100
        : 0;

  return {
    id: book.id,
    title: book.title,
    author: book.author || '',
    shelf: SHELF_LABELS[book.shelf] || book.shelf || 'Library',
    status: book.status || 'queued',
    formatLabel: isEbookRecord(book) ? 'eBook' : 'Paper',
    coverUrl: book.coverUrl || '',
    currentPage,
    totalPages,
    progress,
    readHref: readerHrefForBook(book),
    hasCloud: Boolean(book.cloudKey)
  };
};

const loadBooksSummary = async () => {
  const books = await listBooks();
  const shelfCounts = { technical: 0, philosophy: 0, fiction: 0, business: 0, wishlist: 0 };
  let paperCount = 0;
  let ebookCount = 0;
  let completedCount = 0;

  for (const book of books) {
    if (book.shelf && Object.prototype.hasOwnProperty.call(shelfCounts, book.shelf)) {
      shelfCounts[book.shelf] += 1;
    }
    if (isEbookRecord(book)) ebookCount += 1;
    else paperCount += 1;
    if (book.status === 'completed') completedCount += 1;
  }

  const topShelves = Object.entries(shelfCounts)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([key, count]) => ({
      key,
      label: SHELF_LABELS[key] || key,
      count
    }));

  const sortedByRecent = [...books].sort((a, b) =>
    String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''))
  );

  const readingBook =
    sortedByRecent.find((b) => b.status === 'reading' && (b.cloudKey || b.filePath)) ||
    sortedByRecent.find((b) => b.status === 'reading') ||
    sortedByRecent[0] ||
    null;

  const upNextBooks = sortedByRecent
    .filter((b) => b.id !== readingBook?.id)
    .sort((a, b) => {
      const rank = (s) => (s === 'queued' ? 0 : s === 'wishlist' ? 1 : 2);
      const diff = rank(a.status) - rank(b.status);
      if (diff !== 0) return diff;
      return String(b.createdAt || b.updatedAt || '').localeCompare(String(a.createdAt || a.updatedAt || ''));
    })
    .slice(0, 4)
    .map(toBookCard);

  return {
    status: 'ok',
    totalCount: books.length,
    paperCount,
    ebookCount,
    completedCount,
    topShelves,
    currentlyReading: readingBook ? toBookCard(readingBook) : null,
    upNext: upNextBooks
  };
};

export const loadAdminOverview = async () => {
  const [articlesRes, issuesRes, booksRes] = await Promise.allSettled([
    loadArticlesSummary(),
    loadIssueboardSummary(),
    loadBooksSummary()
  ]);

  if (articlesRes.status === 'rejected') console.error('Admin overview articles error:', articlesRes.reason);
  if (issuesRes.status === 'rejected') console.error('Admin overview issues error:', issuesRes.reason);
  if (booksRes.status === 'rejected') console.error('Admin overview books error:', booksRes.reason);

  return {
    generatedAt: new Date().toISOString(),
    articles:
      articlesRes.status === 'fulfilled'
        ? articlesRes.value
        : {
            status: 'error',
            error: 'Could not load articles from Notion.',
            totalCount: 0,
            publishedCount: 0,
            draftCount: 0,
            rows: []
          },
    issues:
      issuesRes.status === 'fulfilled'
        ? issuesRes.value
        : {
            status: 'error',
            error: 'Could not load Issueboard data from Supabase.',
            defaultProjectKey: '',
            projects: []
          },
    books:
      booksRes.status === 'fulfilled'
        ? booksRes.value
        : {
            status: 'error',
            error: 'Could not load bookshelf records.',
            totalCount: 0,
            paperCount: 0,
            ebookCount: 0,
            completedCount: 0,
            topShelves: [],
            currentlyReading: null,
            upNext: []
          }
  };
};
