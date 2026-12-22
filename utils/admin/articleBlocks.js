// Splits an article's Markdown into numbered blocks (B1, B2, ...) so the
// article assistant can point at "the paragraph B7" or "the diagram B12",
// and applies its edits back onto the CodeMirror editor.
//
// A block is a heading, a fenced code block (kept whole, blank lines and all,
// so a ```mermaid diagram is one block), or a run of non-blank lines (a
// paragraph, list, table, quote, MDX component). Edits are applied by finding
// the block's text as it was when the assistant read it, not by position, so
// the user can keep typing while the assistant thinks and several edits from
// one reply can be applied one after another.

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const HEADING = /^ {0,3}#{1,6}\s/;

export const splitArticleBlocks = (markdown = '') => {
  const text = String(markdown);
  const blocks = [];
  let start = -1;
  let fence = null;
  let pos = 0;
  const close = (end) => {
    if (start < 0) return;
    const raw = text.slice(start, end).replace(/\s+$/, '');
    if (raw.trim()) blocks.push({ from: start, to: start + raw.length, text: raw });
    start = -1;
  };
  for (const line of text.split('\n')) {
    const lineEnd = pos + line.length;
    if (fence) {
      if (line.trim().startsWith(fence) && !line.trim().slice(fence.length).trim()) {
        fence = null;
        close(lineEnd);
      }
    } else {
      const opener = FENCE.exec(line);
      if (opener) {
        close(pos);
        start = pos;
        fence = opener[1];
      } else if (!line.trim()) {
        close(pos);
      } else if (HEADING.test(line)) {
        close(pos);
        start = pos;
        close(lineEnd);
      } else if (start < 0) {
        start = pos;
      }
    }
    pos = lineEnd + 1;
  }
  close(text.length);
  return blocks.map((block, index) => ({ id: `B${index + 1}`, ...block }));
};

const kindOf = (blockText) => {
  if (HEADING.test(blockText)) return 'heading';
  const fence = /^ {0,3}(?:`{3,}|~{3,})\s*([\w-]*)/.exec(blockText);
  if (fence) return fence[1] === 'mermaid' ? 'diagram' : 'code';
  return 'text';
};

// What the model reads: every block with its id, so it can target one.
export const describeArticleForModel = (blocks) => blocks.map((b) => `[${b.id}]\n${b.text}`).join('\n\n');

export const blockLabel = (block) => {
  if (!block) return '';
  const kind = kindOf(block.text);
  if (kind === 'heading') return `heading “${block.text.replace(/^ {0,3}#+\s*/, '').slice(0, 48)}”`;
  if (kind === 'diagram') return 'diagram';
  if (kind === 'code') return 'code block';
  const words = block.text.replace(/\s+/g, ' ').trim();
  return `“${words.slice(0, 48)}${words.length > 48 ? '…' : ''}”`;
};

// Finds where a block (as the assistant saw it) sits in the document now:
// the occurrence of its text nearest to where it used to be.
const locate = (doc, block) => {
  let best = -1;
  for (let at = doc.indexOf(block.text); at !== -1; at = doc.indexOf(block.text, at + 1)) {
    if (best === -1 || Math.abs(at - block.from) < Math.abs(best - block.from)) best = at;
  }
  return best === -1 ? null : { from: best, to: best + block.text.length };
};

const cleanMarkdown = (value) =>
  String(value ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/^\n+|\s+$/g, '');

export class ArticleEditError extends Error {}

/**
 * Works out the change one article tool call makes to `doc`, given the
 * blocks the assistant was shown. Returns { from, to, insert, before, after }
 * or throws ArticleEditError with a message the assistant can act on.
 */
export const planArticleEdit = (doc, call, blocks) => {
  const args = call.args || {};
  const byId = (id) => {
    const block = blocks.find(
      (b) =>
        b.id ===
        String(id || '')
          .trim()
          .toUpperCase()
    );
    if (!block) throw new ArticleEditError(`There is no block "${id}" in the article.`);
    const at = locate(doc, block);
    if (!at)
      throw new ArticleEditError(
        `Block ${block.id} has been edited since you read it, so the change was not applied. Ask again to retry.`
      );
    return { block, ...at };
  };

  if (call.name === 'replace_block') {
    const markdown = cleanMarkdown(args.markdown);
    if (!markdown) throw new ArticleEditError('replace_block needs the new Markdown; use delete_block to remove.');
    const { block, from, to } = byId(args.block);
    return { from, to, insert: markdown, before: block.text, after: markdown };
  }

  if (call.name === 'delete_block') {
    const { block, from, to } = byId(args.block);
    // Take the blank lines after it too (or before it, at the end of the
    // article) so no gap is left behind.
    const after = /^\n*/.exec(doc.slice(to))[0].length;
    const before = after ? 0 : /\n*$/.exec(doc.slice(0, from))[0].length;
    return { from: from - before, to: to + after, insert: '', before: block.text, after: '' };
  }

  if (call.name === 'insert_blocks') {
    const markdown = cleanMarkdown(args.markdown);
    if (!markdown) throw new ArticleEditError('insert_blocks needs the Markdown to insert.');
    const where = String(args.after || 'end').trim();
    if (where.toLowerCase() === 'start') {
      const rest = doc.replace(/^\n+/, '');
      return {
        from: 0,
        to: doc.length - rest.length,
        insert: rest ? `${markdown}\n\n` : markdown,
        before: '',
        after: markdown
      };
    }
    if (where.toLowerCase() === 'end') {
      const body = doc.replace(/\s+$/, '');
      return {
        from: body.length,
        to: doc.length,
        insert: body ? `\n\n${markdown}\n` : `${markdown}\n`,
        before: '',
        after: markdown
      };
    }
    const { to } = byId(where);
    // Keep a blank line after the new content too when the next block
    // follows straight on (e.g. a list right under a code fence).
    const rest = doc.slice(to);
    const tail = rest.trim() && !rest.startsWith('\n\n') ? '\n' : '';
    return { from: to, to, insert: `\n\n${markdown}${tail}`, before: '', after: markdown };
  }

  throw new ArticleEditError(`Unknown article tool "${call.name}".`);
};

/**
 * Applies one tool call to a CodeMirror EditorView as a normal, undoable
 * edit and returns the tool result the assistant gets back.
 */
export const applyArticleEdit = (view, call, blocks) => {
  if (!view) return { error: 'The article editor is not open, so the change was not applied.' };
  try {
    const plan = planArticleEdit(view.state.doc.toString(), call, blocks);
    const start = plan.from + (plan.insert.startsWith('\n\n') ? 2 : 0);
    view.dispatch({
      changes: { from: plan.from, to: plan.to, insert: plan.insert },
      selection: { anchor: start },
      scrollIntoView: true,
      userEvent: 'input.ai'
    });
    return { applied: true, before: plan.before, after: plan.after };
  } catch (error) {
    if (error instanceof ArticleEditError) return { error: error.message };
    throw error;
  }
};

/**
 * Reverts one applied change if the text it wrote is still in the editor
 * unchanged. Returns true when it did.
 */
export const undoArticleEdit = (view, change) => {
  if (!view || !change) return false;
  const doc = view.state.doc.toString();
  if (change.after) {
    const at = doc.indexOf(change.after);
    if (at === -1) return false;
    let from = at;
    let to = at + change.after.length;
    if (!change.before) {
      // An insertion: take back its separating blank line too.
      if (doc.slice(from - 2, from) === '\n\n') from -= 2;
      else if (doc.slice(to, to + 2) === '\n\n') to += 2;
    }
    view.dispatch({ changes: { from, to, insert: change.before || '' }, userEvent: 'input.ai' });
    return true;
  }
  return false;
};
