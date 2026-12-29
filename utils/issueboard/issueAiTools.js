// Tools the Issueboard assistant's agent loop can call, mirroring
// utils/books/bookAiTools.js and backed by the existing issueboard services.
import { createIssue, getIssueByKey, listIssues, listSubtasks, updateIssue } from './issueService';
import { addChecklistItem, createChecklist, listChecklists } from './checklistService';
import { listProjects, listStatuses } from './projectService';
import { createComment } from './commentService';
import { createCategory, listCategories, setIssueCategory } from './categoryService';
import { attachLabel, findOrCreateLabel } from './labelService';
import { ISSUE_TYPE_VALUES } from './validation';

const ISSUE_TYPES = ['task', 'bug', 'story', 'epic'];
const PRIORITIES = ['highest', 'high', 'medium', 'low', 'lowest'];

export const parseIssueKey = (raw) => {
  const match = String(raw || '')
    .trim()
    .toUpperCase()
    .match(/^([A-Z][A-Z0-9]{1,9})-(\d{1,10})$/);
  if (!match) return null;
  return { projectKey: match[1], issueNumber: Number(match[2]), key: `${match[1]}-${match[2]}` };
};

const compactIssue = (issue) => ({
  key: issue.key,
  title: issue.title,
  type: issue.issueType || issue.type || 'task',
  priority: issue.priority || 'medium',
  status: issue.status?.name || issue.statusName || issue.status || '',
  storyPoints: issue.storyPoints ?? null,
  assignee: issue.assignee || null,
  parentIssueId: issue.parentIssueId || null,
  category: issue.category?.name || null,
  labels: Array.isArray(issue.labels) ? issue.labels.map((l) => l.name || l) : []
});

const resolveOrCreateCategoryId = async (projectKey, projectId, rawCategory, actor) => {
  const trimmed = String(rawCategory || '').trim();
  if (!trimmed || trimmed.toLowerCase() === 'none') return null;
  const existing = await listCategories(projectId);
  const needle = trimmed.toLowerCase();
  const match = existing.find((c) => c.id === trimmed || c.name.toLowerCase() === needle);
  if (match) return match.id;
  const created = await createCategory(projectKey, { name: trimmed }, actor);
  return created?.id || null;
};

const attachLabelsByName = async (projectId, issueId, rawLabels, actor) => {
  if (!Array.isArray(rawLabels) || !rawLabels.length) return [];
  const attached = [];
  for (const entry of rawLabels) {
    const name = String(entry || '').trim();
    if (!name) continue;
    const label = await findOrCreateLabel(projectId, name, actor);
    if (label?.id) {
      await attachLabel(issueId, label.id, actor);
      attached.push(label);
    }
  }
  return attached;
};

const resolveStatusId = async (projectKey, desiredStatus) => {
  if (!desiredStatus) return undefined;
  const projects = await listProjects();
  const project = projects.find((p) => p.key === projectKey);
  if (!project) return undefined;
  const statuses = await listStatuses(project.id);
  const needle = String(desiredStatus).trim().toLowerCase();
  const exact = statuses.find((s) => s.id === desiredStatus || s.name.toLowerCase() === needle);
  if (exact) return exact.id;
  const byCategory = statuses.find((s) => s.category?.toLowerCase() === needle);
  return byCategory?.id;
};

const resolveDefaultActor = (ctx) => ctx?.actor || 'admin';

export const ISSUE_TOOLS = [
  {
    name: 'list_projects',
    mutating: false,
    description: 'List all Issueboard projects with their keys, names, and default issue types.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    execute: async () => {
      const projects = await listProjects();
      return {
        projects: projects.map((p) => ({
          key: p.key,
          name: p.name,
          description: p.description || '',
          defaultIssueType: p.defaultIssueType || 'task',
          defaultPriority: p.defaultPriority || 'medium'
        }))
      };
    }
  },
  {
    name: 'list_project_statuses',
    mutating: false,
    description: 'List the workflow statuses (names, categories, ids) available in a project.',
    parameters: {
      type: 'object',
      properties: { projectKey: { type: 'string' } },
      required: ['projectKey'],
      additionalProperties: false
    },
    execute: async ({ projectKey }) => {
      const key = String(projectKey || '')
        .trim()
        .toUpperCase();
      const projects = await listProjects();
      const project = projects.find((p) => p.key === key);
      if (!project) return { error: `Project "${key}" not found.` };
      const statuses = await listStatuses(project.id);
      return {
        projectKey: key,
        statuses: statuses.map((s) => ({ id: s.id, name: s.name, category: s.category }))
      };
    }
  },
  {
    name: 'list_issues',
    mutating: false,
    description: 'List issues in a project, optionally filtered by keyword, type, or priority.',
    parameters: {
      type: 'object',
      properties: {
        projectKey: { type: 'string' },
        query: { type: 'string' },
        issueType: { type: 'string', enum: ISSUE_TYPES },
        priority: { type: 'string', enum: PRIORITIES },
        limit: { type: 'integer', minimum: 1, maximum: 50 }
      },
      required: ['projectKey'],
      additionalProperties: false
    },
    execute: async ({ projectKey, query, issueType, priority, limit = 20 }) => {
      const key = String(projectKey || '')
        .trim()
        .toUpperCase();
      const issues = await listIssues({ projectKey: key });
      const needle = String(query || '')
        .trim()
        .toLowerCase();
      const filtered = issues
        .filter((issue) => !issueType || (issue.issueType || issue.type) === issueType)
        .filter((issue) => !priority || issue.priority === priority)
        .filter(
          (issue) =>
            !needle ||
            String(issue.title || '')
              .toLowerCase()
              .includes(needle) ||
            String(issue.description || '')
              .toLowerCase()
              .includes(needle) ||
            String(issue.key || '')
              .toLowerCase()
              .includes(needle)
        )
        .slice(0, limit);
      return { projectKey: key, count: filtered.length, issues: filtered.map(compactIssue) };
    }
  },
  {
    name: 'get_issue',
    mutating: false,
    description: 'Read one issue in full, including its description, checklists, items, and subtasks.',
    parameters: {
      type: 'object',
      properties: { issueKey: { type: 'string', description: 'e.g. LEM-1' } },
      required: ['issueKey'],
      additionalProperties: false
    },
    execute: async ({ issueKey }) => {
      const parsed = parseIssueKey(issueKey);
      if (!parsed) return { error: `Invalid issue key "${issueKey}".` };
      const issue = await getIssueByKey(parsed.projectKey, parsed.issueNumber);
      if (!issue) return { error: `Issue "${parsed.key}" not found.` };
      const [checklists, subtasks] = await Promise.all([
        listChecklists(parsed.projectKey, parsed.issueNumber),
        listSubtasks(parsed.projectKey, parsed.issueNumber)
      ]);
      return { issue: { ...compactIssue(issue), description: issue.description || '' }, checklists, subtasks };
    }
  },
  {
    name: 'create_issue',
    mutating: true,
    description:
      'Create a new task, bug, story, or epic in a project. Fill smart defaults (issueType, priority, storyPoints, structured markdown description with acceptance criteria) directly from the user’s task description.',
    parameters: {
      type: 'object',
      properties: {
        projectKey: { type: 'string' },
        title: { type: 'string' },
        description: {
          type: 'string',
          description: 'Clear markdown description with context and acceptance criteria.'
        },
        issueType: { type: 'string', enum: ISSUE_TYPES },
        priority: { type: 'string', enum: PRIORITIES },
        storyPoints: { type: 'integer', minimum: 1, maximum: 21 },
        statusName: { type: 'string', description: 'Optional status name or category (todo, in_progress, done).' },
        assignee: { type: 'string' },
        category: {
          type: 'string',
          description:
            'Project category name (e.g. "Book Library", "Issueboard", "Admin Dashboard"). Created automatically if missing.'
        },
        labels: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Optional list of label names (e.g. ["ebook-reader", "ai-provider"]). Created automatically if missing.'
        }
      },
      required: ['projectKey', 'title'],
      additionalProperties: false
    },
    execute: async (args, ctx) => {
      const projectKey = String(args.projectKey || '')
        .trim()
        .toUpperCase();
      const projects = await listProjects();
      const project = projects.find((p) => p.key === projectKey);
      if (!project) return { error: `Project "${projectKey}" not found.` };
      const actor = resolveDefaultActor(ctx);
      const statusId = await resolveStatusId(projectKey, args.statusName);
      const categoryId =
        args.category != null ? await resolveOrCreateCategoryId(projectKey, project.id, args.category, actor) : null;
      const created = await createIssue(
        {
          projectKey,
          issueType: args.issueType || project.defaultIssueType || 'task',
          title: String(args.title).trim(),
          description: String(args.description || '').trim(),
          priority: args.priority || project.defaultPriority || 'medium',
          assignee: args.assignee || null,
          storyPoints: args.storyPoints ?? null,
          statusId
        },
        actor
      );
      if (categoryId) await setIssueCategory(created.id, categoryId);
      if (Array.isArray(args.labels) && args.labels.length) {
        await attachLabelsByName(project.id, created.id, args.labels, actor);
      }
      const hydrated = (await getIssueByKey(projectKey, created.issueNumber)) || created;
      return { after: compactIssue(hydrated), issue: compactIssue(hydrated) };
    }
  },
  {
    name: 'update_issue',
    mutating: true,
    description:
      'Update an existing issue’s title, description, priority, status, assignee, issue type, or parent (e.g. link a task to an epic). Changing the type or parent keeps the key, comments, checklists, subtasks and history.',
    parameters: {
      type: 'object',
      properties: {
        issueKey: { type: 'string' },
        title: { type: 'string' },
        description: { type: 'string' },
        priority: { type: 'string', enum: PRIORITIES },
        statusName: { type: 'string', description: 'Status name or category (todo, in_progress, done).' },
        assignee: { type: 'string' },
        issueType: { type: 'string', enum: ISSUE_TYPE_VALUES, description: 'New issue type, e.g. task, story, bug.' },
        parentIssueKey: {
          type: 'string',
          description: 'Key of the new parent issue, usually an epic (e.g. PORT-146). Use "none" to unlink.'
        },
        category: {
          type: 'string',
          description: 'Category name to assign (created automatically if missing). Use "none" to clear.'
        },
        labels: {
          type: 'array',
          items: { type: 'string' },
          description: 'Label names to attach to this issue (created automatically if missing).'
        }
      },
      required: ['issueKey'],
      additionalProperties: false
    },
    execute: async (args, ctx) => {
      const parsed = parseIssueKey(args.issueKey);
      if (!parsed) return { error: `Invalid issue key "${args.issueKey}".` };
      const current = await getIssueByKey(parsed.projectKey, parsed.issueNumber);
      if (!current) return { error: `Issue "${parsed.key}" not found.` };
      const actor = resolveDefaultActor(ctx);
      let parentIssueId;
      if (args.parentIssueKey != null) {
        const raw = String(args.parentIssueKey).trim();
        if (!raw || raw.toLowerCase() === 'none') parentIssueId = null;
        else {
          const parentKey = parseIssueKey(raw);
          if (!parentKey) return { error: `Invalid parent issue key "${raw}".` };
          const parent = await getIssueByKey(parentKey.projectKey, parentKey.issueNumber);
          if (!parent) return { error: `Parent issue "${parentKey.key}" not found.` };
          parentIssueId = parent.id;
        }
      }
      const statusId =
        args.statusName != null
          ? await resolveStatusId(parsed.projectKey, args.statusName)
          : current.statusId || current.status?.id;
      const updated = await updateIssue(
        parsed.projectKey,
        parsed.issueNumber,
        {
          title: args.title != null ? String(args.title).trim() : current.title,
          description: args.description != null ? String(args.description).trim() : current.description || '',
          priority: args.priority != null ? args.priority : current.priority,
          assignee: args.assignee != null ? String(args.assignee).trim() || null : current.assignee,
          statusId: statusId ?? current.statusId ?? current.status?.id,
          ...(args.issueType != null ? { issueType: args.issueType } : {}),
          ...(parentIssueId !== undefined ? { parentIssueId } : {}),
          expectedUpdatedAt: current.updatedAt
        },
        actor
      );
      if (args.category !== undefined) {
        const projectId = current.projectId || updated.projectId;
        const categoryId = await resolveOrCreateCategoryId(parsed.projectKey, projectId, args.category, actor);
        await setIssueCategory(current.id, categoryId);
      }
      if (Array.isArray(args.labels) && args.labels.length) {
        const projectId = current.projectId || updated.projectId;
        await attachLabelsByName(projectId, current.id, args.labels, actor);
      }
      const hydrated = (await getIssueByKey(parsed.projectKey, parsed.issueNumber)) || updated;
      return { before: compactIssue(current), after: compactIssue(hydrated), issue: compactIssue(hydrated) };
    }
  },
  {
    name: 'create_checklist',
    mutating: true,
    description: 'Create a checklist on an issue and optionally populate all its items in one step.',
    parameters: {
      type: 'object',
      properties: {
        issueKey: { type: 'string' },
        title: { type: 'string', description: 'Short checklist heading, e.g. Acceptance criteria or QA checklist.' },
        items: { type: 'array', items: { type: 'string' }, description: 'Concise actionable checklist item texts.' }
      },
      required: ['issueKey', 'title'],
      additionalProperties: false
    },
    execute: async ({ issueKey, title, items = [] }, ctx) => {
      const parsed = parseIssueKey(issueKey);
      if (!parsed) return { error: `Invalid issue key "${issueKey}".` };
      const actor = resolveDefaultActor(ctx);
      const checklist = await createChecklist(parsed.projectKey, parsed.issueNumber, String(title).trim(), actor);
      if (!checklist) return { error: `Issue "${parsed.key}" not found.` };
      const createdItems = [];
      for (const rawItem of items) {
        const body = String(rawItem || '').trim();
        if (!body) continue;
        createdItems.push(await addChecklistItem(checklist.id, body, actor));
      }
      return { after: { issueKey: parsed.key, checklist: { ...checklist, items: createdItems } } };
    }
  },
  {
    name: 'add_checklist_items',
    mutating: true,
    description: 'Add one or more checklist items to an existing checklist on an issue.',
    parameters: {
      type: 'object',
      properties: {
        issueKey: { type: 'string' },
        checklistId: { type: 'string' },
        checklistTitle: { type: 'string', description: 'Matched case-insensitively when checklistId is omitted.' },
        items: { type: 'array', items: { type: 'string' } }
      },
      required: ['issueKey', 'items'],
      additionalProperties: false
    },
    execute: async ({ issueKey, checklistId, checklistTitle, items = [] }, ctx) => {
      const parsed = parseIssueKey(issueKey);
      if (!parsed) return { error: `Invalid issue key "${issueKey}".` };
      const checklists = await listChecklists(parsed.projectKey, parsed.issueNumber);
      const target =
        checklists.find((c) => checklistId && c.id === checklistId) ||
        checklists.find(
          (c) => checklistTitle && c.title.toLowerCase().includes(String(checklistTitle).trim().toLowerCase())
        ) ||
        checklists[0];
      if (!target) return { error: `No matching checklist found on "${parsed.key}". Call create_checklist first.` };
      const actor = resolveDefaultActor(ctx);
      const added = [];
      for (const rawItem of items) {
        const body = String(rawItem || '').trim();
        if (!body) continue;
        added.push(await addChecklistItem(target.id, body, actor));
      }
      return { after: { issueKey: parsed.key, checklistId: target.id, checklistTitle: target.title, added } };
    }
  },
  {
    name: 'create_subtasks',
    mutating: true,
    description: 'Break an issue down by creating one or more subtasks under it with sensible default details.',
    parameters: {
      type: 'object',
      properties: {
        parentIssueKey: { type: 'string' },
        subtasks: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              description: { type: 'string' },
              priority: { type: 'string', enum: PRIORITIES },
              storyPoints: { type: 'integer', minimum: 1, maximum: 21 }
            },
            required: ['title'],
            additionalProperties: false
          }
        }
      },
      required: ['parentIssueKey', 'subtasks'],
      additionalProperties: false
    },
    execute: async ({ parentIssueKey, subtasks = [] }, ctx) => {
      const parsed = parseIssueKey(parentIssueKey);
      if (!parsed) return { error: `Invalid parent issue key "${parentIssueKey}".` };
      const parent = await getIssueByKey(parsed.projectKey, parsed.issueNumber);
      if (!parent) return { error: `Parent issue "${parsed.key}" not found.` };
      const actor = resolveDefaultActor(ctx);
      const created = [];
      for (const sub of subtasks) {
        const title = String(sub?.title || '').trim();
        if (!title) continue;
        const issue = await createIssue(
          {
            projectKey: parsed.projectKey,
            issueType: 'task',
            title,
            description: String(sub.description || '').trim(),
            priority: sub.priority || parent.priority || 'medium',
            storyPoints: sub.storyPoints ?? null,
            parentIssueId: parent.id
          },
          actor
        );
        created.push(compactIssue(issue));
      }
      return { after: { parentIssueKey: parsed.key, subtasks: created } };
    }
  },
  {
    name: 'add_comment',
    mutating: true,
    description: 'Post a concise markdown comment on an issue.',
    parameters: {
      type: 'object',
      properties: {
        issueKey: { type: 'string' },
        body: { type: 'string' }
      },
      required: ['issueKey', 'body'],
      additionalProperties: false
    },
    execute: async ({ issueKey, body }, ctx) => {
      const parsed = parseIssueKey(issueKey);
      if (!parsed) return { error: `Invalid issue key "${issueKey}".` };
      const comment = await createComment(
        parsed.projectKey,
        parsed.issueNumber,
        String(body || '').trim(),
        resolveDefaultActor(ctx)
      );
      if (!comment) return { error: `Issue "${parsed.key}" not found.` };
      return { after: { issueKey: parsed.key, comment } };
    }
  }
];
