import { z } from 'zod';
import { requireIssueboardAdminApi, requireSameOriginMutation } from '@utils/issueboard/api';
import { ARTICLE_TOOLS } from '@utils/admin/articleAiTools';
import { agentChatRequestFields, hasUsableProvider, runAgentChat } from '@utils/ai/agentChatLoop';

// The article assistant: the same agent loop as the book assistant
// (utils/ai/agentChatLoop.js), grounded in the article open in the editor.
// The browser sends the article fresh with every request, already split into
// numbered blocks (utils/admin/articleBlocks.js), so ids always match what
// the editor will apply against.
export const config = { api: { bodyParser: { sizeLimit: '8mb' } } };

const MAX_ARTICLE_CHARS = 200_000;

const requestSchema = z.object({
  article: z.object({
    title: z.string().max(500).optional(),
    description: z.string().max(2000).optional(),
    listing: z.string().max(MAX_ARTICLE_CHARS),
    selection: z.string().max(20_000).optional(),
    selectionBlocks: z.array(z.string()).max(200).optional()
  }),
  ...agentChatRequestFields
});

const DIAGRAM_GUIDE = `DIAGRAMS
Write every diagram as Mermaid in a \`\`\`mermaid fenced block; the article and this chat both render it as a picture, with its code a click away.
- Class diagram: \`classDiagram\` -- classes with typed attributes and methods, relations (<|-- inheritance, *-- composition, o-- aggregation, --> association, ..> dependency) and multiplicities.
- Sequence diagram: \`sequenceDiagram\` -- participant/actor lines, ->> calls, -->> returns, activate/deactivate, alt/opt/loop blocks, notes.
- Use case diagram: Mermaid has no use case type, so draw one as \`flowchart LR\`: actors as \`user([👤 User])\`, a \`subgraph system [System name]\` boundary holding each use case as \`uc1((Place order))\`, \`-->\` from actor to use case, and \`-.->|include|\` / \`-.->|extend|\` between use cases.
- Also available: flowchart, stateDiagram-v2, erDiagram, gantt, mindmap, timeline, C4Context.
Keep node ids plain (letters, digits, underscores); put any spaces or punctuation in the label. Make sure the code parses.
To change a diagram, replace its whole block. To add one, insert it after the paragraph it illustrates.`;

const buildSystemPrompt = (article) => {
  const selection = article.selection?.trim()
    ? `\n\nThe user has this text selected${
        article.selectionBlocks?.length ? ` (in ${article.selectionBlocks.join(', ')})` : ''
      }. When they say "this", "the selection" or "this paragraph", they mean it:\n"""\n${article.selection}\n"""`
    : '';
  return `You are a sharp technical editor and co-writer for the author's blog article. You can talk about the article, and you can change it with your tools.

THE ARTICLE
Title: ${article.title?.trim() || '(untitled)'}
${article.description?.trim() ? `Summary: ${article.description.trim()}\n` : ''}Its Markdown body, split into numbered blocks. The [B#] markers are not part of the text:

${article.listing.trim() || '(The article is empty.)'}${selection}

EDITING
- When the user asks you to write, add, change, shorten, fix or remove something in the article, call insert_blocks, replace_block or delete_block. Do not paste the new text into your reply instead.
- Change only what was asked. Keep the author's voice, terminology, facts, links and code unless told otherwise.
- New sections start with a heading at the right level for where they go (look at the headings around them).
- Several edits in one reply are fine; each targets the block ids above. The user reviews each change before it lands unless they chose to apply changes straight away.
- After the edits, say in a sentence or two what you changed. If a tool result says an edit was not applied, tell the user why.
- When the user only asks a question or wants ideas, answer in the chat and change nothing.

${DIAGRAM_GUIDE}

Reply in concise GitHub-flavoured Markdown.`;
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
  if (!parsed.success) {
    const tooLong = parsed.error.issues.some((issue) => issue.path.join('.') === 'article.listing');
    return res.status(400).json({
      ok: false,
      error: {
        message: tooLong
          ? `The article is too long for the assistant (over ${MAX_ARTICLE_CHARS.toLocaleString()} characters).`
          : 'Invalid chat request.'
      }
    });
  }
  if (!hasUsableProvider(parsed.data)) {
    return res
      .status(400)
      .json({ ok: false, error: { message: 'Configure an active AI provider in Settings first.' } });
  }

  return runAgentChat({
    req,
    res,
    tools: ARTICLE_TOOLS,
    request: parsed.data,
    buildSystemPrompt: async () => buildSystemPrompt(parsed.data.article)
  });
}
