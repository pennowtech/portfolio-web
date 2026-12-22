// Tools the article assistant can call (see pages/api/admin/article-ai-chat.js).
// The article lives in the browser's editor, not the database, so every
// editing tool is `clientSide`: the server only proposes it, and the editor
// applies it (utils/admin/articleBlocks.js) once the user approves -- or
// straight away when the chat is set to apply changes without asking.
import { BOOK_TOOLS_BY_NAME } from '@utils/books/bookAiTools';

const blockId = {
  type: 'string',
  description: 'A block id from the article listing, e.g. "B7".'
};

const markdown = {
  type: 'string',
  description:
    'GitHub-flavoured Markdown. One or more blocks separated by blank lines. ' +
    'Diagrams go in a ```mermaid fenced block.'
};

export const ARTICLE_TOOLS = [
  {
    name: 'insert_blocks',
    mutating: true,
    clientSide: true,
    description:
      'Insert new content -- a section with its heading, paragraphs, a list, a code block or a diagram -- ' +
      'after a given block, or at the start or end of the article.',
    parameters: {
      type: 'object',
      properties: {
        after: {
          type: 'string',
          description: 'The block id to insert after, or "start" / "end".'
        },
        markdown
      },
      required: ['after', 'markdown'],
      additionalProperties: false
    }
  },
  {
    name: 'replace_block',
    mutating: true,
    clientSide: true,
    description:
      'Replace one block with new Markdown: rewrite a paragraph, rename a heading, or change a diagram ' +
      '(send the whole new ```mermaid block). Only the block given changes.',
    parameters: {
      type: 'object',
      properties: { block: blockId, markdown },
      required: ['block', 'markdown'],
      additionalProperties: false
    }
  },
  {
    name: 'delete_block',
    mutating: true,
    clientSide: true,
    description: 'Delete one block (a paragraph, heading, code block or diagram).',
    parameters: {
      type: 'object',
      properties: { block: blockId },
      required: ['block'],
      additionalProperties: false
    }
  },
  BOOK_TOOLS_BY_NAME.read_url
].filter(Boolean);
