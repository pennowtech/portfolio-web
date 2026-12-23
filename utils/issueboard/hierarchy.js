/**
 * Pure issue hierarchy and session-persistence helpers for Backlog and Sprint Board.
 * All child rows default to collapsed (hidden) when a session starts.
 */

export const issueHierarchyStorageKey = (projectKey, scope = 'backlog') =>
  `issueboard-expanded-parents:${String(projectKey || 'default').toUpperCase()}:${scope}`;

/**
 * Groups flat issue records into top-level roots and a Map of parentId -> childIssues[].
 * Prevents cycles and leaves orphaned children (whose parent is absent) at the root level.
 */
export const groupIssuesByParent = (issues = [], { excludeParentIds = new Set() } = {}) => {
  const list = Array.isArray(issues) ? issues : [];
  const byId = new Map();
  for (const issue of list) {
    if (issue?.id) byId.set(issue.id, issue);
  }

  const hasCycleToSelf = (startIssue) => {
    const seen = new Set([startIssue.id]);
    let cursor = startIssue.parentIssueId;
    while (cursor && byId.has(cursor)) {
      if (seen.has(cursor)) return true;
      seen.add(cursor);
      cursor = byId.get(cursor)?.parentIssueId;
    }
    return false;
  };

  const roots = [];
  const childrenByParentId = new Map();

  for (const issue of list) {
    const parentId = issue?.parentIssueId;
    const canAttach =
      Boolean(parentId) &&
      parentId !== issue.id &&
      !excludeParentIds.has(parentId) &&
      byId.has(parentId) &&
      !hasCycleToSelf(issue);

    if (canAttach) {
      const bucket = childrenByParentId.get(parentId) || [];
      bucket.push(issue);
      childrenByParentId.set(parentId, bucket);
    } else {
      roots.push(issue);
    }
  }

  return { roots, childrenByParentId };
};

export const loadExpandedParents = (
  storageKey,
  storage = typeof window !== 'undefined' ? window.sessionStorage : null
) => {
  if (!storage || !storageKey) return new Set();
  try {
    const raw = storage.getItem(storageKey);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((id) => typeof id === 'string')) : new Set();
  } catch {
    return new Set();
  }
};

export const saveExpandedParents = (
  storageKey,
  expandedSet,
  storage = typeof window !== 'undefined' ? window.sessionStorage : null
) => {
  if (!storage || !storageKey) return;
  try {
    storage.setItem(storageKey, JSON.stringify([...expandedSet]));
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
};
