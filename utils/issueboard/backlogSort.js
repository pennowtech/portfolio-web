// Pure sorting options and comparator for the Backlog views (Epics & list and Table).

export const BACKLOG_SORT_OPTIONS = [
  { value: 'rank', label: 'Default order' },
  { value: 'key-desc', label: 'Key / ID (newest)' },
  { value: 'key-asc', label: 'Key / ID (oldest)' },
  { value: 'updated-desc', label: 'Recently updated' },
  { value: 'created-desc', label: 'Newest created' },
  { value: 'created-asc', label: 'Oldest created' },
  { value: 'due-asc', label: 'Due date (soonest)' },
  { value: 'type', label: 'Type (Epic → Subtask)' },
  { value: 'priority', label: 'Priority (Highest → Lowest)' },
  { value: 'category', label: 'Category / Area (A → Z)' },
  { value: 'sprint', label: 'Sprint (Active → Backlog)' },
  { value: 'points-desc', label: 'Story points (High → Low)' },
  { value: 'title-asc', label: 'Title (A → Z)' }
];

const TYPE_ORDER = { epic: 0, story: 1, task: 2, bug: 3, subtask: 4 };
const PRIORITY_ORDER = { highest: 0, high: 1, medium: 2, low: 3, lowest: 4 };
const SPRINT_STATE_ORDER = { active: 0, planned: 1, completed: 2, closed: 3, cancelled: 4 };

export const extractIssueNumber = (issue) => {
  if (Number.isFinite(Number(issue?.issueNumber)) && Number(issue?.issueNumber) > 0) {
    return Number(issue.issueNumber);
  }
  const match = String(issue?.key || '').match(/-(\d+)$/);
  return match ? Number(match[1]) : 0;
};

const toTime = (value, fallback) => {
  if (!value) return fallback;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? fallback : ms;
};

const tieBreak = (a, b) => {
  const rankA = String(a?.rank || '');
  const rankB = String(b?.rank || '');
  if (rankA !== rankB) return rankA.localeCompare(rankB);
  return extractIssueNumber(a) - extractIssueNumber(b);
};

export const sortBacklogIssues = (issues = [], sortBy = 'rank', sprintMap = null) => {
  const mode = String(sortBy || 'rank');

  const compareByMode = (a, b) => {
    if (mode === 'key-desc') return extractIssueNumber(b) - extractIssueNumber(a);
    if (mode === 'key-asc') return extractIssueNumber(a) - extractIssueNumber(b);
    if (mode === 'updated-desc') return toTime(b?.updatedAt, 0) - toTime(a?.updatedAt, 0);
    if (mode === 'created-desc') return toTime(b?.createdAt, 0) - toTime(a?.createdAt, 0);
    if (mode === 'created-asc') return toTime(a?.createdAt, Infinity) - toTime(b?.createdAt, Infinity);
    if (mode === 'due-asc') return toTime(a?.dueAt, Infinity) - toTime(b?.dueAt, Infinity);
    if (mode === 'type') {
      const ta = TYPE_ORDER[String(a?.issueType || a?.type || '').toLowerCase()] ?? 99;
      const tb = TYPE_ORDER[String(b?.issueType || b?.type || '').toLowerCase()] ?? 99;
      return ta - tb;
    }
    if (mode === 'type-desc') {
      const ta = TYPE_ORDER[String(a?.issueType || a?.type || '').toLowerCase()] ?? 99;
      const tb = TYPE_ORDER[String(b?.issueType || b?.type || '').toLowerCase()] ?? 99;
      return tb - ta;
    }
    if (mode === 'priority') {
      const pa = PRIORITY_ORDER[String(a?.rawPriority || a?.priority || '').toLowerCase()] ?? 99;
      const pb = PRIORITY_ORDER[String(b?.rawPriority || b?.priority || '').toLowerCase()] ?? 99;
      return pa - pb;
    }
    if (mode === 'priority-asc') {
      const pa = PRIORITY_ORDER[String(a?.rawPriority || a?.priority || '').toLowerCase()] ?? 99;
      const pb = PRIORITY_ORDER[String(b?.rawPriority || b?.priority || '').toLowerCase()] ?? 99;
      return pb - pa;
    }
    if (mode === 'category') {
      const ca = String(a?.category?.name || '')
        .trim()
        .toLowerCase();
      const cb = String(b?.category?.name || '')
        .trim()
        .toLowerCase();
      if (!ca && cb) return 1;
      if (ca && !cb) return -1;
      return ca.localeCompare(cb);
    }
    if (mode === 'sprint') {
      const sa = a?.sprintId ? sprintMap?.get(a.sprintId) : null;
      const sb = b?.sprintId ? sprintMap?.get(b.sprintId) : null;
      const oa = sa ? (SPRINT_STATE_ORDER[sa.state] ?? 5) : 99;
      const ob = sb ? (SPRINT_STATE_ORDER[sb.state] ?? 5) : 99;
      if (oa !== ob) return oa - ob;
      return String(sa?.name || '').localeCompare(String(sb?.name || ''));
    }
    if (mode === 'sprint-desc') {
      const sa = a?.sprintId ? sprintMap?.get(a.sprintId) : null;
      const sb = b?.sprintId ? sprintMap?.get(b.sprintId) : null;
      const oa = sa ? (SPRINT_STATE_ORDER[sa.state] ?? 5) : 99;
      const ob = sb ? (SPRINT_STATE_ORDER[sb.state] ?? 5) : 99;
      if (oa !== ob) return ob - oa;
      return String(sb?.name || '').localeCompare(String(sa?.name || ''));
    }
    if (mode === 'assignee-asc' || mode === 'assignee-desc') {
      const aa = String(a?.assignee || '')
        .trim()
        .toLowerCase();
      const ab = String(b?.assignee || '')
        .trim()
        .toLowerCase();
      if (!aa && ab) return 1;
      if (aa && !ab) return -1;
      return mode === 'assignee-asc' ? aa.localeCompare(ab) : ab.localeCompare(aa);
    }
    if (mode === 'points-desc') {
      const pa = Number(a?.estimate ?? a?.storyPoints ?? -1);
      const pb = Number(b?.estimate ?? b?.storyPoints ?? -1);
      return pb - pa;
    }
    if (mode === 'points-asc') {
      const pa = a?.estimate ?? a?.storyPoints;
      const pb = b?.estimate ?? b?.storyPoints;
      const na = pa === null || pa === undefined || pa === '' ? Infinity : Number(pa);
      const nb = pb === null || pb === undefined || pb === '' ? Infinity : Number(pb);
      return na - nb;
    }
    if (mode === 'title-asc') {
      return String(a?.title || '').localeCompare(String(b?.title || ''));
    }
    if (mode === 'title-desc') {
      return String(b?.title || '').localeCompare(String(a?.title || ''));
    }
    return tieBreak(a, b);
  };

  return [...issues].sort((a, b) => {
    // Keep archived items below active items across sort modes so live planning leads.
    const archDiff = Number(Boolean(a?.archivedAt)) - Number(Boolean(b?.archivedAt));
    if (archDiff !== 0) return archDiff;
    const diff = compareByMode(a, b);
    return diff !== 0 ? diff : tieBreak(a, b);
  });
};
