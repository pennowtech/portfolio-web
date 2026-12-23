export const ISSUE_STATUS_COLORS = {
  done: '#145b43',
  in_progress: '#d38b30',
  todo: '#8c7d6b',
  backlog: '#b5a894'
};

export const PRIORITY_META = [
  { key: 'highest', label: 'Highest', barClass: 'bg-[#8d422b] dark:bg-[#f2b799]' },
  { key: 'high', label: 'High', barClass: 'bg-[#d38b30] dark:bg-[#f6b868]' },
  { key: 'medium', label: 'Medium', barClass: 'bg-[#145b43] dark:bg-[#88dbb6]' },
  { key: 'low', label: 'Low', barClass: 'bg-[#8c7d6b] dark:bg-[#c9bbaa]' },
  { key: 'lowest', label: 'Lowest', barClass: 'bg-[#b5a894] dark:bg-[#8d8274]' }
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

const FALLBACK_STATUS_COLORS = ['#145b43', '#d38b30', '#3b8f6e', '#8d422b', '#8c7d6b', '#b5a894'];

/**
 * Pure aggregation helper for the admin overview Issueboard charts.
 * Every number comes directly from the persisted issue records.
 */
export const buildIssueboardMetrics = (issues = [], now = new Date()) => {
  const list = Array.isArray(issues) ? issues : [];
  const total = list.length;

  const statusMap = new Map();
  const priorityCounts = new Map();
  const createdMonthCounts = new Map();
  const completedMonthCounts = new Map();

  for (const issue of list) {
    const statusName = String(issue?.status?.name || 'To do').trim() || 'To do';
    const statusCategory = String(issue?.status?.category || 'todo').toLowerCase();
    const existing = statusMap.get(statusName) || { name: statusName, category: statusCategory, count: 0 };
    existing.count += 1;
    statusMap.set(statusName, existing);

    const priority = String(issue?.priority || 'medium').toLowerCase();
    priorityCounts.set(priority, (priorityCounts.get(priority) || 0) + 1);

    const createdIso = issue?.createdAt || issue?.updatedAt || '';
    const createdDate = createdIso ? new Date(createdIso) : null;
    if (createdDate && !Number.isNaN(createdDate.getTime())) {
      const key = monthKeyFromDate(createdDate);
      createdMonthCounts.set(key, (createdMonthCounts.get(key) || 0) + 1);
    }

    const completedIso = issue?.completedAt || (statusCategory === 'done' ? issue?.updatedAt : '') || '';
    const completedDate = completedIso ? new Date(completedIso) : null;
    if (completedDate && !Number.isNaN(completedDate.getTime())) {
      const key = monthKeyFromDate(completedDate);
      completedMonthCounts.set(key, (completedMonthCounts.get(key) || 0) + 1);
    }
  }

  const categoryOrder = { done: 0, in_progress: 1, todo: 2, backlog: 3 };
  const statusBreakdown = [...statusMap.values()]
    .sort((a, b) => {
      const orderDiff = (categoryOrder[a.category] ?? 9) - (categoryOrder[b.category] ?? 9);
      if (orderDiff !== 0) return orderDiff;
      return b.count - a.count;
    })
    .map((entry, idx) => ({
      key: entry.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      label: entry.name,
      category: entry.category,
      count: entry.count,
      pct: total > 0 ? Math.round((entry.count / total) * 100) : 0,
      color: ISSUE_STATUS_COLORS[entry.category] || FALLBACK_STATUS_COLORS[idx % FALLBACK_STATUS_COLORS.length]
    }));

  // Ensure distinct colors when multiple statuses share the same category (e.g. In progress / Review / Testing).
  const seenColors = new Set();
  const distinctStatusBreakdown = statusBreakdown.map((entry, idx) => {
    if (!seenColors.has(entry.color)) {
      seenColors.add(entry.color);
      return entry;
    }
    const altColor =
      FALLBACK_STATUS_COLORS.find((c) => !seenColors.has(c)) ||
      FALLBACK_STATUS_COLORS[idx % FALLBACK_STATUS_COLORS.length];
    seenColors.add(altColor);
    return { ...entry, color: altColor };
  });

  const priorityBreakdown = PRIORITY_META.map((meta) => {
    const count = priorityCounts.get(meta.key) || 0;
    return {
      ...meta,
      count,
      pct: total > 0 ? Math.round((count / total) * 100) : 0
    };
  }).filter((entry) => entry.count > 0);

  for (const [key, count] of priorityCounts.entries()) {
    if (!PRIORITY_META.some((meta) => meta.key === key) && count > 0) {
      priorityBreakdown.push({
        key,
        label: key.charAt(0).toUpperCase() + key.slice(1),
        barClass: 'bg-[#8c7d6b] dark:bg-[#c9bbaa]',
        count,
        pct: total > 0 ? Math.round((count / total) * 100) : 0
      });
    }
  }

  const months = buildLastSixMonths(now);
  const firstMonth = months[0];
  let runningTotal = 0;
  let runningDone = 0;
  for (const [key, count] of createdMonthCounts.entries()) {
    if (key < firstMonth) runningTotal += count;
  }
  for (const [key, count] of completedMonthCounts.entries()) {
    if (key < firstMonth) runningDone += count;
  }

  const activitySeries = months.map((month) => {
    const added = createdMonthCounts.get(month) || 0;
    const completed = completedMonthCounts.get(month) || 0;
    runningTotal += added;
    runningDone += completed;
    return {
      month,
      label: monthLabelFromKey(month),
      added,
      completed,
      cumulativeTotal: runningTotal,
      cumulativeDone: runningDone
    };
  });

  return {
    statusBreakdown: distinctStatusBreakdown,
    priorityBreakdown,
    activitySeries
  };
};
