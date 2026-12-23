export const STATUS_META = [
  { key: 'completed', label: 'Completed', color: '#145b43' },
  { key: 'reading', label: 'Reading', color: '#3b8f6e' },
  { key: 'queued', label: 'Queued', color: '#d38b30' },
  { key: 'wishlist', label: 'Wishlist', color: '#8d422b' },
  { key: 'reference', label: 'Reference', color: '#8c7d6b' },
  { key: 'shelved', label: 'On shelf', color: '#b5a894' }
];

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const monthKeyFromDate = (date) => {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
};

const monthLabelFromKey = (key) => {
  const [, monthStr] = String(key).split('-');
  const idx = Number(monthStr) - 1;
  return SHORT_MONTHS[idx] || key;
};

const buildLastSixMonths = (now = new Date()) => {
  const baseYear = now.getUTCFullYear();
  const baseMonth = now.getUTCMonth();
  const result = [];
  for (let offset = 5; offset >= 0; offset -= 1) {
    const d = new Date(Date.UTC(baseYear, baseMonth - offset, 1));
    result.push(monthKeyFromDate(d));
  }
  return result;
};

/**
 * Pure aggregation helper for the admin overview library charts.
 * Every number comes directly from the persisted book records.
 */
export const buildLibraryMetrics = (books = [], shelfLabels = {}, now = new Date()) => {
  const list = Array.isArray(books) ? books : [];
  const total = list.length;

  const statusCounts = new Map();
  const shelfCounts = new Map();
  const monthCounts = new Map();
  let cloudCount = 0;
  let totalPages = 0;
  let pagesRead = 0;
  let booksWithProgress = 0;

  for (const book of list) {
    const rawStatus = String(book?.status || 'shelved').toLowerCase();
    statusCounts.set(rawStatus, (statusCounts.get(rawStatus) || 0) + 1);

    const rawShelf = String(book?.shelf || 'other').toLowerCase();
    shelfCounts.set(rawShelf, (shelfCounts.get(rawShelf) || 0) + 1);

    if (book?.cloudKey) cloudCount += 1;

    const pages = Math.max(0, Number(book?.totalPages || book?.pages) || 0);
    const current = Math.max(0, Number(book?.currentPage) || 0);
    totalPages += pages;
    if (current > 0) {
      booksWithProgress += 1;
      pagesRead += pages > 0 ? Math.min(current, pages) : current;
    } else if (rawStatus === 'completed' && pages > 0) {
      pagesRead += pages;
    }

    const iso = book?.createdAt || book?.updatedAt || '';
    const parsed = iso ? new Date(iso) : null;
    if (parsed && !Number.isNaN(parsed.getTime())) {
      const key = monthKeyFromDate(parsed);
      monthCounts.set(key, (monthCounts.get(key) || 0) + 1);
    }
  }

  const statusBreakdown = STATUS_META.map((meta) => {
    const count = statusCounts.get(meta.key) || 0;
    return {
      ...meta,
      count,
      pct: total > 0 ? Math.round((count / total) * 100) : 0
    };
  }).filter((entry) => entry.count > 0);

  // Include any unexpected custom statuses without dropping them from totals.
  for (const [key, count] of statusCounts.entries()) {
    if (!STATUS_META.some((meta) => meta.key === key) && count > 0) {
      statusBreakdown.push({
        key,
        label: key.charAt(0).toUpperCase() + key.slice(1),
        color: '#a39582',
        count,
        pct: total > 0 ? Math.round((count / total) * 100) : 0
      });
    }
  }

  const shelfBreakdown = [...shelfCounts.entries()]
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([key, count]) => ({
      key,
      label: shelfLabels[key] || key.charAt(0).toUpperCase() + key.slice(1),
      count,
      pct: total > 0 ? Math.round((count / total) * 100) : 0
    }));

  const months = buildLastSixMonths(now);
  const firstMonth = months[0];
  let running = 0;
  for (const [key, count] of monthCounts.entries()) {
    if (key < firstMonth) running += count;
  }

  const activitySeries = months.map((month) => {
    const added = monthCounts.get(month) || 0;
    running += added;
    return {
      month,
      label: monthLabelFromKey(month),
      added,
      cumulative: running
    };
  });

  return {
    statusBreakdown,
    shelfBreakdown,
    activitySeries,
    cloudCount,
    totalPages,
    pagesRead,
    booksWithProgress
  };
};
