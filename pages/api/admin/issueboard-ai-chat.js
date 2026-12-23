import { z } from 'zod';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { ISSUE_TOOLS, parseIssueKey } from '@utils/issueboard/issueAiTools';
import { getIssueByKey, listSubtasks } from '@utils/issueboard/issueService';
import { listChecklists } from '@utils/issueboard/checklistService';
import { listProjects, listStatuses } from '@utils/issueboard/projectService';
import { agentChatRequestFields, hasUsableProvider, runAgentChat } from '@utils/ai/agentChatLoop';

// The Issueboard assistant: reuses the exact same agent loop as Books and
// Articles (utils/ai/agentChatLoop.js), grounded in the active project or
// focused issue.
export const config = { api: { bodyParser: { sizeLimit: '8mb' } } };

const requestSchema = z.object({
  projectKey: z.string().max(20).nullable().optional(),
  issueKey: z.string().max(30).nullable().optional(),
  ...agentChatRequestFields
});

const buildProjectContext = async (projectKey) => {
  const projects = await listProjects();
  const projectList = projects
    .map(
      (p) =>
        `- ${p.key}: ${p.name} (default type: ${p.defaultIssueType || 'task'}, priority: ${p.defaultPriority || 'medium'})`
    )
    .join('\n');
  const active = projectKey ? projects.find((p) => p.key === projectKey.toUpperCase()) : projects[0];
  let statusLine = '';
  if (active) {
    const statuses = await listStatuses(active.id);
    if (statuses.length) {
      statusLine = `\nActive project statuses (${active.key}): ${statuses.map((s) => `${s.name} [${s.category}]`).join(', ')}`;
    }
  }
  return { active, block: `PROJECTS:\n${projectList || '(none yet)'}${statusLine}` };
};

const buildIssueDossier = async (issueKey) => {
  const parsed = parseIssueKey(issueKey);
  if (!parsed) return null;
  const issue = await getIssueByKey(parsed.projectKey, parsed.issueNumber);
  if (!issue) return null;
  const [checklists, subtasks] = await Promise.all([
    listChecklists(parsed.projectKey, parsed.issueNumber),
    listSubtasks(parsed.projectKey, parsed.issueNumber)
  ]);
  const checklistBlock = checklists.length
    ? checklists
        .map(
          (c) =>
            `  - ${c.title} (id: ${c.id}):\n${
              c.items?.length
                ? c.items.map((item) => `    - [${item.isComplete ? 'x' : ' '}] ${item.body}`).join('\n')
                : '    - (empty)'
            }`
        )
        .join('\n')
    : '  (none yet)';
  const subtaskBlock = subtasks.length
    ? subtasks.map((s) => `  - ${s.key}: ${s.title} (${s.status?.name || s.status || 'todo'})`).join('\n')
    : '  (none yet)';

  return `FOCUSED ISSUE DOSSIER (${issue.key}):
- Title: ${issue.title}
- Type: ${issue.issueType || issue.type || 'task'} · Priority: ${issue.priority || 'medium'} · Status: ${issue.status?.name || issue.status || 'todo'}
- Story Points: ${issue.storyPoints ?? 'unset'}
- Assignee: ${issue.assignee || 'unassigned'}
- Description:
${issue.description?.trim() || '(empty)'}
- Checklists:
${checklistBlock}
- Subtasks:
${subtaskBlock}`;
};

const buildSystemPrompt = async ({ projectKey, issueKey }) => {
  const [{ active, block: projectBlock }, dossier] = await Promise.all([
    buildProjectContext(projectKey),
    issueKey ? buildIssueDossier(issueKey) : Promise.resolve(null)
  ]);

  const grounding = dossier
    ? `You are the Issueboard planning and engineering assistant grounded in issue ${issueKey.toUpperCase()}.\n\n${projectBlock}\n\n${dossier}`
    : `You are the Issueboard planning and engineering assistant${active ? ` for project ${active.key} (${active.name})` : ''}.\n\n${projectBlock}`;

  return `${grounding}

HOW TO HELP
- You can create/update issues, define structured checklists with items, break issues down into subtasks, and post comments using your tools.
- When creating or updating a task from a brief description, ALWAYS fill sensible default info directly from the description:
  - Infer \`issueType\` (\`bug\` for defects/regressions, \`story\` for user-facing features, \`epic\` for large multi-part initiatives, \`task\` otherwise).
  - Infer \`priority\` (\`highest\`/\`high\` for outages, security, blockers; \`medium\` for normal work; \`low\` for polish/nice-to-haves).
  - Estimate reasonable \`storyPoints\` (1, 2, 3, 5, 8) when helpful.
  - Write a clean markdown \`description\` with **Context**, **Goal**, and **Acceptance criteria** bullets.
- When asked to define a checklist, call \`create_checklist\` with concise, verifiable items (or \`add_checklist_items\` if extending an existing checklist).
- When asked to define subtasks, call \`create_subtasks\` with clear, independently shippable engineering steps.
- Use your tools directly when the user asks you to make a change rather than only pasting markdown into the chat. Reply in concise GitHub-flavored Markdown.
- Omit optional tool arguments you do not have a value for instead of passing \`null\`.`;
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: { message: 'Method not allowed.' } });
  }
  const actor = await requireIssueboardAdminApi(req, res);
  if (!actor) return;
  if (!requireSameOriginMutation(req, res)) return;

  const parsed = requestSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: { message: 'Invalid chat request.' } });

  if (!hasUsableProvider(parsed.data)) {
    return res
      .status(400)
      .json({ ok: false, error: { message: 'Configure an active AI provider in Settings first.' } });
  }

  return runAgentChat({
    req,
    res,
    tools: ISSUE_TOOLS,
    request: parsed.data,
    toolContext: { actor: actor.email || actor.id || 'admin' },
    buildSystemPrompt: async () =>
      buildSystemPrompt({ projectKey: parsed.data.projectKey, issueKey: parsed.data.issueKey })
  });
}
