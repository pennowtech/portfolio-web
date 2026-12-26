import { useCallback, useEffect, useRef, useState } from 'react';

const initialState = {
  status: 'loading',
  project: null,
  projects: [],
  issues: [],
  statuses: [],
  sprints: [],
  projectUsers: [],
  categories: [],
  error: null,
  partialErrors: []
};

const jsonFetch = async (url, init) => {
  const response = await fetch(url, {
    ...init,
    headers: { Accept: 'application/json', ...(init?.headers || {}) }
  });
  const payload = await response.json().catch(() => null);
  return { ok: response.ok, payload };
};

const throwFromResponse = (payload, fallbackMessage) => {
  const error = new Error(payload?.error?.message || fallbackMessage);
  error.code = payload?.error?.code;
  error.fields = payload?.error?.fields;
  throw error;
};

// Loads the selected project (by key, falling back to the first available
// one when no key is given or it doesn't match a real project), its issues,
// statuses, and sprints, alongside the full project list for the switcher.
// Distinguishes a temporarily unavailable datastore (§3.2) from a workspace
// that genuinely has no projects yet, so the UI never renders an
// unavailable board as empty.
export const useIssueboardData = (projectKey) => {
  const [state, setState] = useState(initialState);
  const loadVersion = useRef(0);
  // Key of the project whose data is loaded, so adding ?project= for that same project doesn't refetch it.
  const loadedKey = useRef(null);

  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    const commit = (next) => {
      if (version === loadVersion.current) setState(next);
    };
    setState((current) => ({ ...current, status: 'loading', error: null, partialErrors: [] }));
    try {
      const { ok: projectsOk, payload: projectsPayload } = await jsonFetch('/api/issueboard/projects');
      if (!projectsOk || !projectsPayload?.ok) {
        commit({
          status: 'unavailable',
          project: null,
          projects: [],
          issues: [],
          statuses: [],
          sprints: [],
          projectUsers: [],
          error: projectsPayload?.error?.message || 'Issue management is temporarily unavailable.'
        });
        return;
      }

      const projects = projectsPayload.projects;
      const project = projects.find((entry) => entry.key === projectKey) || projects[0] || null;
      if (!project) {
        commit({
          status: 'no-projects',
          project: null,
          projects: [],
          issues: [],
          statuses: [],
          sprints: [],
          projectUsers: [],
          error: null
        });
        return;
      }

      const [issuesResult, statusesResult, sprintsResult, usersResult, categoriesResult] = await Promise.all([
        jsonFetch(
          `/api/issueboard/issues?projectKey=${encodeURIComponent(project.key)}&includeChecklistCounts=true&includeArchived=true`
        ),
        jsonFetch(`/api/issueboard/projects/${encodeURIComponent(project.key)}/statuses`).catch(() => ({ ok: false })),
        jsonFetch(`/api/issueboard/projects/${encodeURIComponent(project.key)}/sprints`).catch(() => ({ ok: false })),
        jsonFetch(`/api/issueboard/projects/${encodeURIComponent(project.key)}/users`).catch(() => ({ ok: false })),
        jsonFetch(`/api/issueboard/projects/${encodeURIComponent(project.key)}/categories`).catch(() => ({ ok: false }))
      ]);
      if (!issuesResult.ok || !issuesResult.payload?.ok) {
        commit({
          status: 'unavailable',
          project,
          projects,
          issues: [],
          statuses: [],
          sprints: [],
          projectUsers: [],
          error: issuesResult.payload?.error?.message || 'Issue management is temporarily unavailable.'
        });
        return;
      }

      if (version === loadVersion.current) loadedKey.current = project.key;
      commit({
        status: 'ready',
        project,
        projects,
        issues: issuesResult.payload.issues,
        statuses: statusesResult.ok && statusesResult.payload?.ok ? statusesResult.payload.statuses : [],
        sprints: sprintsResult.ok && sprintsResult.payload?.ok ? sprintsResult.payload.sprints : [],
        projectUsers: usersResult.ok && usersResult.payload?.ok ? usersResult.payload.users : [],
        categories: categoriesResult.ok && categoriesResult.payload?.ok ? categoriesResult.payload.categories : [],
        error: null,
        partialErrors: [
          ['workflow statuses', statusesResult],
          ['sprints', sprintsResult],
          ['project members', usersResult]
        ]
          .filter(([, result]) => !result.ok || !result.payload?.ok)
          .map(([name]) => name),
        loadedAt: Date.now()
      });
    } catch {
      commit({
        status: 'unavailable',
        project: null,
        projects: [],
        issues: [],
        statuses: [],
        sprints: [],
        projectUsers: [],
        error: 'Issue management is temporarily unavailable.'
      });
    }
  }, [projectKey]);

  useEffect(() => {
    if (projectKey && projectKey === loadedKey.current) return undefined;
    load();
    return () => {
      loadVersion.current += 1;
    };
    // `load` changes with projectKey; skipping a same-project key is the point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  const createIssue = useCallback(
    async (input) => {
      const projectKeyToUse = input.projectKey || state.project?.key || projectKey;
      const { ok, payload } = await jsonFetch('/api/issueboard/issues', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...input, projectKey: projectKeyToUse })
      });
      if (!ok || !payload?.ok) throwFromResponse(payload, 'Could not create the issue.');
      setState((current) => ({ ...current, issues: [...current.issues, payload.issue] }));
      return payload.issue;
    },
    [projectKey, state.project?.key]
  );

  const moveIssueStatus = useCallback(async (issue, statusId) => {
    const { ok, payload } = await jsonFetch(`/api/issueboard/issues/${encodeURIComponent(issue.key)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: issue.title,
        description: issue.description,
        priority: issue.priority,
        assignee: issue.assignee || undefined,
        statusId,
        expectedUpdatedAt: issue.updatedAt
      })
    });
    if (!ok || !payload?.ok) throwFromResponse(payload, 'Could not move the issue.');
    setState((current) => ({
      ...current,
      issues: current.issues.map((entry) => {
        if (entry.id === payload.issue.id) return { ...entry, ...payload.issue };
        if (issue.status?.id === payload.issue.status?.id) return entry;
        const linked = entry.checklistLinkedItems?.find((item) => item.linkedSubtaskId === payload.issue.id);
        const isComplete = payload.issue.status?.category === 'done';
        if (!linked || linked.isComplete === isComplete) return entry;
        return {
          ...entry,
          checklistCompletedCount: entry.checklistCompletedCount + (isComplete ? 1 : -1),
          checklistLinkedItems: entry.checklistLinkedItems.map((item) =>
            item.id === linked.id ? { ...item, isComplete } : item
          )
        };
      })
    }));
    return payload.issue;
  }, []);

  const moveIssueSprint = useCallback(async (issue, sprintId) => {
    const { ok, payload } = await jsonFetch(`/api/issueboard/issues/${encodeURIComponent(issue.key)}/sprint`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sprintId })
    });
    if (!ok || !payload?.ok) throwFromResponse(payload, 'Could not move the issue.');
    setState((current) => ({
      ...current,
      issues: current.issues.map((entry) => (entry.id === payload.issue.id ? { ...entry, ...payload.issue } : entry))
    }));
    return payload.issue;
  }, []);

  const setIssueWorkState = useCallback(async (issue, workState) => {
    const { ok, payload } = await jsonFetch(`/api/issueboard/issues/${encodeURIComponent(issue.key)}/work-state`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workState })
    });
    if (!ok || !payload?.ok) throwFromResponse(payload, 'Could not update the issue state.');
    setState((current) => ({
      ...current,
      issues: current.issues.map((entry) => (entry.id === payload.issue.id ? { ...entry, ...payload.issue } : entry))
    }));
    return payload.issue;
  }, []);

  const createSprint = useCallback(
    async (input) => {
      if (!state.project) throw new Error('No project selected.');
      const { ok, payload } = await jsonFetch(
        `/api/issueboard/projects/${encodeURIComponent(state.project.key)}/sprints`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input)
        }
      );
      if (!ok || !payload?.ok) throwFromResponse(payload, 'Could not create the sprint.');
      setState((current) => ({ ...current, sprints: [payload.sprint, ...current.sprints] }));
      return payload.sprint;
    },
    [state.project]
  );

  const replaceSprint = (sprint) =>
    setState((current) => ({
      ...current,
      sprints: current.sprints.map((entry) => (entry.id === sprint.id ? sprint : entry))
    }));

  const startSprint = useCallback(async (sprintId, input) => {
    const { ok, payload } = await jsonFetch(`/api/issueboard/sprints/${sprintId}/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input)
    });
    if (!ok || !payload?.ok) throwFromResponse(payload, 'Could not start the sprint.');
    replaceSprint(payload.sprint);
    return payload.sprint;
  }, []);

  const completeSprint = useCallback(
    async (sprintId, destinationSprintId) => {
      const { ok, payload } = await jsonFetch(`/api/issueboard/sprints/${sprintId}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ destinationSprintId: destinationSprintId || null })
      });
      if (!ok || !payload?.ok) throwFromResponse(payload, 'Could not complete the sprint.');
      replaceSprint(payload.sprint);
      await load();
      return payload.sprint;
    },
    [load]
  );

  const cancelSprint = useCallback(
    async (sprintId) => {
      const { ok, payload } = await jsonFetch(`/api/issueboard/sprints/${sprintId}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      if (!ok || !payload?.ok) throwFromResponse(payload, 'Could not cancel the sprint.');
      replaceSprint(payload.sprint);
      await load();
      return payload.sprint;
    },
    [load]
  );

  const setSprintBoardLayout = useCallback(
    async (layout) => {
      if (!state.project) throw new Error('No project selected.');
      const previousLayout = state.project.sprintBoardLayout;
      setState((current) => ({
        ...current,
        project: current.project ? { ...current.project, sprintBoardLayout: layout } : current.project
      }));
      try {
        const { ok, payload } = await jsonFetch(
          `/api/issueboard/projects/${encodeURIComponent(state.project.key)}/board-layout`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ layout })
          }
        );
        if (!ok || !payload?.ok) throwFromResponse(payload, 'Could not save the board layout.');
        setState((current) => ({
          ...current,
          project: payload.project
        }));
        return payload.project;
      } catch (error) {
        setState((current) => ({
          ...current,
          project: current.project ? { ...current.project, sprintBoardLayout: previousLayout } : current.project
        }));
        throw error;
      }
    },
    [state.project]
  );

  const updateIssueAssignee = useCallback(async (issue, assignee) => {
    const { ok, payload } = await jsonFetch(`/api/issueboard/issues/${encodeURIComponent(issue.key)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: issue.title,
        description: issue.description || '',
        priority: (issue.rawPriority || issue.priority || 'medium').toLowerCase(),
        assignee: assignee || null,
        statusId: issue.status?.id || issue.statusId,
        expectedUpdatedAt: issue.updatedAt
      })
    });
    if (!ok || !payload?.ok) throwFromResponse(payload, 'Could not update assignee.');
    setState((current) => ({
      ...current,
      issues: current.issues.map((entry) => (entry.id === payload.issue.id ? { ...entry, ...payload.issue } : entry))
    }));
    return payload.issue;
  }, []);

  const updateIssue = useCallback(async (issue, updates) => {
    const { ok, payload } = await jsonFetch(`/api/issueboard/issues/${encodeURIComponent(issue.key)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: updates.title !== undefined ? updates.title : issue.title,
        description: updates.description !== undefined ? updates.description : issue.description || '',
        priority: (updates.priority || issue.rawPriority || issue.priority || 'medium').toLowerCase(),
        assignee: updates.assignee !== undefined ? updates.assignee : issue.assignee || null,
        statusId: updates.statusId || issue.status?.id || issue.statusId,
        ...(updates.categoryId !== undefined ? { categoryId: updates.categoryId || null } : {}),
        ...(updates.issueType ? { issueType: updates.issueType } : {}),
        ...(updates.parentIssueId !== undefined ? { parentIssueId: updates.parentIssueId || null } : {}),
        expectedUpdatedAt: issue.updatedAt
      })
    });
    if (!ok || !payload?.ok) throwFromResponse(payload, 'Could not update the issue.');
    setState((current) => ({
      ...current,
      issues: current.issues.map((entry) => {
        if (entry.id !== payload.issue.id) return entry;
        const nextCategory =
          payload.issue.category !== undefined
            ? payload.issue.category
            : payload.issue.categoryId
              ? entry.category
              : null;
        return { ...entry, ...payload.issue, category: nextCategory };
      })
    }));
    return payload.issue;
  }, []);

  const updateChecklistProgress = useCallback((issueKey, items) => {
    setState((current) => ({
      ...current,
      issues: current.issues.map((issue) =>
        issue.key === issueKey
          ? {
              ...issue,
              checklistItemCount: items.length,
              checklistCompletedCount: items.filter((item) => item.isComplete).length,
              checklistLinkedItems: items
                .filter((item) => item.linkedSubtaskId)
                .map(({ id, linkedSubtaskId, isComplete }) => ({ id, linkedSubtaskId, isComplete }))
            }
          : issue
      )
    }));
  }, []);

  const refreshIssue = useCallback(async (issueKey) => {
    const { ok, payload } = await jsonFetch(`/api/issueboard/issues/${encodeURIComponent(issueKey)}`);
    if (!ok || !payload?.ok) throwFromResponse(payload, 'Could not refresh issue.');
    setState((current) => ({
      ...current,
      issues: current.issues.map((issue) =>
        issue.id === payload.issue.id && Date.parse(issue.updatedAt) <= Date.parse(payload.issue.updatedAt)
          ? { ...issue, ...payload.issue }
          : issue
      )
    }));
    return payload.issue;
  }, []);

  return {
    ...state,
    reload: load,
    updateChecklistProgress,
    refreshIssue,
    createIssue,
    updateIssue,
    moveIssueStatus,
    moveIssueSprint,
    setIssueWorkState,
    updateIssueAssignee,
    setSprintBoardLayout,
    createSprint,
    startSprint,
    completeSprint,
    cancelSprint
  };
};
