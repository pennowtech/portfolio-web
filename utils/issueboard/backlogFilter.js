// Safe, zero-dependency Wireshark-style display filter parser for the Backlog view.
// Supports:
//   - Boolean logic: && / and, || / or, ! / not, parentheses (...)
//   - Comparisons: ==, =, !=, ~, contains, >, <, >=, <=
//   - Bare flags: archived, sprint, in_sprint, done, backlog, unassigned, epic, story, task, bug, subtask
//   - Quoted strings: "Sukhdeep Singh", 'Sprint 26-1'
//   - Plain free-text fallback when no filter syntax/flag is detected

export const FILTER_FIELDS = [
  { name: 'type', values: 'task | story | bug | epic | subtask' },
  { name: 'status', values: 'name or category (todo, in_progress, review, done, …)' },
  { name: 'priority', values: 'highest | high | medium | low | lowest' },
  { name: 'state', values: 'normal | active | approved | blocked | done | rejected' },
  { name: 'sprint', values: 'name (e.g. "Sprint 26-1"), active, planned, completed, none/backlog' },
  { name: 'assignee', values: 'name substring or none/unassigned' },
  { name: 'category', values: 'name substring or none/uncategorized' },
  { name: 'points', values: 'number with ==, !=, >, <, >=, <=' },
  { name: 'archived', values: 'true | false (or bare flag: archived / !archived)' },
  { name: 'done', values: 'true | false (or bare flag: done / !done)' },
  { name: 'key', values: 'issue key (e.g. PORT-118)' },
  { name: 'title / desc', values: 'substring match (use ~ or contains)' },
  { name: 'label', values: 'label name substring' },
  { name: 'parent', values: 'parent key (e.g. PORT-75) or none' }
];

export const FILTER_EXAMPLES = [
  { label: 'Active backlog', expr: '!sprint && !archived && !done' },
  { label: 'Hide archived & done', expr: '!archived && !done' },
  { label: 'In active sprint', expr: 'sprint == "active"' },
  { label: 'Sprint 26-1', expr: 'sprint == "Sprint 26-1"' },
  { label: 'Bugs or high priority', expr: '(type == bug || priority == high) && !done' },
  { label: 'Archived only', expr: 'archived' },
  { label: 'Unassigned ≥ 5 pts', expr: 'points >= 5 && assignee == unassigned' }
];

const BARE_FLAGS = new Set([
  'archived',
  'sprint',
  'in_sprint',
  'insprint',
  'done',
  'backlog',
  'unassigned',
  'epic',
  'story',
  'task',
  'bug',
  'subtask'
]);

const FIELD_ALIASES = {
  type: 'type',
  issuetype: 'type',
  status: 'status',
  priority: 'priority',
  state: 'state',
  workstate: 'state',
  assignee: 'assignee',
  owner: 'assignee',
  category: 'category',
  sprint: 'sprint',
  key: 'key',
  title: 'title',
  desc: 'description',
  description: 'description',
  label: 'label',
  labels: 'label',
  points: 'points',
  storypoints: 'points',
  archived: 'archived',
  done: 'done',
  parent: 'parent'
};

const isIssueDone = (issue) => {
  const category = String(issue.status?.category || issue.statusCategory || '').toLowerCase();
  const statusName = String(issue.status?.name || issue.status || '').toLowerCase();
  const workState = String(issue.workState || '').toLowerCase();
  return category === 'done' || statusName === 'done' || workState === 'done' || workState === 'rejected';
};

const tokenize = (input) => {
  const tokens = [];
  let i = 0;
  const len = input.length;

  while (i < len) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'LPAREN', value: '(', pos: i });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'RPAREN', value: ')', pos: i });
      i += 1;
      continue;
    }
    const two = input.slice(i, i + 2);
    if (two === '&&') {
      tokens.push({ type: 'AND', value: '&&', pos: i });
      i += 2;
      continue;
    }
    if (two === '||') {
      tokens.push({ type: 'OR', value: '||', pos: i });
      i += 2;
      continue;
    }
    if (two === '==' || two === '!=' || two === '>=' || two === '<=') {
      tokens.push({ type: 'OP', value: two, pos: i });
      i += 2;
      continue;
    }
    if (ch === '!') {
      tokens.push({ type: 'NOT', value: '!', pos: i });
      i += 1;
      continue;
    }
    if (ch === '=' || ch === '~' || ch === '>' || ch === '<') {
      tokens.push({ type: 'OP', value: ch === '=' ? '==' : ch, pos: i });
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      const start = i;
      i += 1;
      let val = '';
      let closed = false;
      while (i < len) {
        if (input[i] === '\\' && i + 1 < len) {
          val += input[i + 1];
          i += 2;
          continue;
        }
        if (input[i] === quote) {
          closed = true;
          i += 1;
          break;
        }
        val += input[i];
        i += 1;
      }
      if (!closed) {
        return { ok: false, error: 'Unterminated quoted string.', position: start };
      }
      tokens.push({ type: 'STRING', value: val, pos: start });
      continue;
    }

    const start = i;
    while (i < len && !/[\s()&|!=~<>"]/.test(input[i]) && input[i] !== "'") {
      i += 1;
    }
    const raw = input.slice(start, i);
    const lower = raw.toLowerCase();
    if (lower === 'and') tokens.push({ type: 'AND', value: raw, pos: start });
    else if (lower === 'or') tokens.push({ type: 'OR', value: raw, pos: start });
    else if (lower === 'not') tokens.push({ type: 'NOT', value: raw, pos: start });
    else if (lower === 'contains') tokens.push({ type: 'OP', value: 'contains', pos: start });
    else tokens.push({ type: 'WORD', value: raw, pos: start });
  }

  return { ok: true, tokens };
};

const shouldParseAsExpression = (raw, tokens) => {
  if (!tokens.length) return false;
  if (
    tokens.some(
      (t) =>
        t.type === 'OP' ||
        t.type === 'AND' ||
        t.type === 'OR' ||
        t.type === 'NOT' ||
        t.type === 'LPAREN' ||
        t.type === 'RPAREN'
    )
  ) {
    return true;
  }
  if (tokens.length === 1 && tokens[0].type === 'WORD' && BARE_FLAGS.has(tokens[0].value.toLowerCase())) {
    return true;
  }
  if (/^\s*[!(]/.test(raw)) return true;
  return false;
};

const parseBool = (value) => {
  const v = String(value ?? '')
    .trim()
    .toLowerCase();
  if (v === 'true' || v === 'yes' || v === '1') return true;
  if (v === 'false' || v === 'no' || v === '0') return false;
  return null;
};

const matchesFlag = (flag, issue, sprintMap) => {
  const f = flag.toLowerCase();
  const type = String(issue.issueType || issue.type || '').toLowerCase();
  if (f === 'archived') return Boolean(issue.archivedAt);
  if (f === 'done') return isIssueDone(issue);
  if (f === 'sprint' || f === 'in_sprint' || f === 'insprint') return Boolean(issue.sprintId);
  if (f === 'backlog') return !issue.sprintId && !issue.archivedAt;
  if (f === 'unassigned') return !String(issue.assignee || '').trim();
  if (['epic', 'story', 'task', 'bug', 'subtask'].includes(f)) return type === f;
  // Treat unknown flag check against sprint name if none matched (won't be hit for bare flags).
  if (sprintMap?.has(issue.sprintId)) return false;
  return false;
};

const matchesComparison = (fieldRaw, op, rawValue, issue, sprintMap) => {
  const field = FIELD_ALIASES[fieldRaw.toLowerCase()];
  if (!field) return false;
  const val = String(rawValue ?? '').trim();
  const valLower = val.toLowerCase();
  const isNeg = op === '!=';
  const isSub = op === '~' || op === 'contains';

  const compareString = (actual) => {
    const a = String(actual ?? '').toLowerCase();
    if (isSub) return a.includes(valLower);
    const eq = a === valLower || (valLower !== '' && !a.includes(' ') && a === valLower);
    return isNeg ? !eq : eq;
  };

  if (field === 'archived') {
    const b = parseBool(val);
    const actual = Boolean(issue.archivedAt);
    if (b === null) return false;
    return isNeg ? actual !== b : actual === b;
  }
  if (field === 'done') {
    const b = parseBool(val);
    const actual = isIssueDone(issue);
    if (b === null) return false;
    return isNeg ? actual !== b : actual === b;
  }
  if (field === 'points') {
    const actual = Number(issue.estimate ?? issue.storyPoints ?? 0);
    const target = Number(val);
    if (Number.isNaN(target)) return false;
    if (op === '==') return actual === target;
    if (op === '!=') return actual !== target;
    if (op === '>') return actual > target;
    if (op === '<') return actual < target;
    if (op === '>=') return actual >= target;
    if (op === '<=') return actual <= target;
    return false;
  }
  if (field === 'type') {
    return compareString(issue.issueType || issue.type || '');
  }
  if (field === 'priority') {
    return compareString(issue.rawPriority || issue.priority || '');
  }
  if (field === 'state') {
    return compareString(issue.workState || 'normal');
  }
  if (field === 'status') {
    const name = String(issue.status?.name || issue.status || '').toLowerCase();
    const cat = String(issue.status?.category || issue.statusCategory || '').toLowerCase();
    if (isSub) return name.includes(valLower) || cat.includes(valLower);
    const eq = name === valLower || cat === valLower;
    return isNeg ? !eq : eq;
  }
  if (field === 'assignee') {
    const actual = String(issue.assignee || '')
      .trim()
      .toLowerCase();
    if (valLower === 'none' || valLower === 'unassigned') {
      const empty = !actual;
      return isNeg ? !empty : empty;
    }
    if (isSub || op === '==') return isNeg ? !actual.includes(valLower) : actual.includes(valLower);
    return isNeg ? actual !== valLower : actual === valLower;
  }
  if (field === 'category') {
    const actual = String(issue.category?.name || '')
      .trim()
      .toLowerCase();
    if (valLower === 'none' || valLower === 'uncategorized') {
      const empty = !actual;
      return isNeg ? !empty : empty;
    }
    return isSub ? actual.includes(valLower) : isNeg ? actual !== valLower : actual === valLower;
  }
  if (field === 'sprint') {
    const sprint = issue.sprintId ? sprintMap?.get(issue.sprintId) : null;
    if (valLower === 'none' || valLower === 'backlog' || valLower === 'false') {
      const empty = !sprint;
      return isNeg ? !empty : empty;
    }
    if (valLower === 'true' || valLower === 'any') {
      const present = Boolean(sprint);
      return isNeg ? !present : present;
    }
    if (!sprint) return isNeg;
    const name = String(sprint.name || '').toLowerCase();
    const state = String(sprint.state || '').toLowerCase();
    if (isSub) return name.includes(valLower) || state.includes(valLower);
    const eq = name === valLower || state === valLower;
    return isNeg ? !eq : eq;
  }
  if (field === 'parent') {
    const parent = String(issue.parentIssueId || '').toLowerCase();
    if (valLower === 'none') {
      const empty = !parent;
      return isNeg ? !empty : empty;
    }
    const parentKey = String(issue.parentKey || '').toLowerCase();
    const eq = parent === valLower || parentKey === valLower;
    return isSub ? parent.includes(valLower) || parentKey.includes(valLower) : isNeg ? !eq : eq;
  }
  if (field === 'key') return compareString(issue.key || '');
  if (field === 'title') {
    const actual = String(issue.title || '').toLowerCase();
    if (isSub || op === '==') return isNeg ? !actual.includes(valLower) : actual.includes(valLower);
    return isNeg ? actual !== valLower : actual === valLower;
  }
  if (field === 'description') {
    const actual = String(issue.description || '').toLowerCase();
    return isNeg ? !actual.includes(valLower) : actual.includes(valLower);
  }
  if (field === 'label') {
    const labels = (issue.labels || []).map((l) => String(l.name || l || '').toLowerCase());
    const hit = isSub ? labels.some((l) => l.includes(valLower)) : labels.includes(valLower);
    return isNeg ? !hit : hit;
  }
  return false;
};

export const compileBacklogFilter = (rawInput) => {
  const raw = String(rawInput || '').trim();
  if (!raw) {
    return { ok: true, mode: 'empty', predicate: () => true };
  }

  const lexed = tokenize(raw);
  if (!lexed.ok) return lexed;
  const { tokens } = lexed;

  if (!shouldParseAsExpression(raw, tokens)) {
    const needle = raw.toLowerCase();
    return {
      ok: true,
      mode: 'text',
      predicate: (issue) =>
        String(issue.key || '')
          .toLowerCase()
          .includes(needle) ||
        String(issue.title || '')
          .toLowerCase()
          .includes(needle) ||
        String(issue.description || '')
          .toLowerCase()
          .includes(needle)
    };
  }

  let cursor = 0;
  const peek = () => tokens[cursor];
  const consume = () => tokens[cursor++];

  const parseOr = () => {
    let left = parseAnd();
    while (peek()?.type === 'OR') {
      consume();
      const right = parseAnd();
      const prev = left;
      left = (issue, sprintMap) => prev(issue, sprintMap) || right(issue, sprintMap);
    }
    return left;
  };

  const parseAnd = () => {
    let left = parseNot();
    while (peek()?.type === 'AND') {
      consume();
      const right = parseNot();
      const prev = left;
      left = (issue, sprintMap) => prev(issue, sprintMap) && right(issue, sprintMap);
    }
    return left;
  };

  const parseNot = () => {
    if (peek()?.type === 'NOT') {
      consume();
      const operand = parseNot();
      return (issue, sprintMap) => !operand(issue, sprintMap);
    }
    return parsePrimary();
  };

  const parsePrimary = () => {
    const tok = peek();
    if (!tok) throw new Error('Expected a filter term or field comparison.');

    if (tok.type === 'LPAREN') {
      consume();
      const inner = parseOr();
      if (peek()?.type !== 'RPAREN') {
        throw new Error('Missing closing parenthesis ")".');
      }
      consume();
      return inner;
    }

    if (tok.type === 'STRING') {
      consume();
      const needle = tok.value.toLowerCase();
      return (issue) =>
        String(issue.key || '')
          .toLowerCase()
          .includes(needle) ||
        String(issue.title || '')
          .toLowerCase()
          .includes(needle) ||
        String(issue.description || '')
          .toLowerCase()
          .includes(needle);
    }

    if (tok.type === 'WORD') {
      consume();
      const next = peek();
      if (next?.type === 'OP') {
        const opTok = consume();
        const canonicalField = FIELD_ALIASES[tok.value.toLowerCase()];
        if (!canonicalField) {
          throw new Error(`Unknown filter field "${tok.value}". Click (i) to see supported fields.`);
        }
        const valTok = consume();
        if (!valTok || (valTok.type !== 'WORD' && valTok.type !== 'STRING')) {
          throw new Error(`Expected a value after "${tok.value} ${opTok.value}".`);
        }
        return (issue, sprintMap) => matchesComparison(tok.value, opTok.value, valTok.value, issue, sprintMap);
      }

      if (BARE_FLAGS.has(tok.value.toLowerCase())) {
        const flag = tok.value.toLowerCase();
        return (issue, sprintMap) => matchesFlag(flag, issue, sprintMap);
      }

      const needle = tok.value.toLowerCase();
      return (issue) =>
        String(issue.key || '')
          .toLowerCase()
          .includes(needle) ||
        String(issue.title || '')
          .toLowerCase()
          .includes(needle) ||
        String(issue.description || '')
          .toLowerCase()
          .includes(needle);
    }

    throw new Error(`Unexpected token "${tok.value}".`);
  };

  try {
    const predicate = parseOr();
    if (cursor < tokens.length) {
      throw new Error(`Unexpected token "${tokens[cursor].value}". Join terms with && or ||.`);
    }
    return { ok: true, mode: 'expression', predicate };
  } catch (err) {
    return { ok: false, error: err.message || 'Invalid filter expression.' };
  }
};

export const toggleFilterClause = (currentExpr, clause) => {
  const trimmed = String(currentExpr || '').trim();
  const escaped = clause.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const exactRegex = new RegExp(`(^|\\s*&&\\s*)${escaped}(\\s*&&\\s*|$)`, 'i');
  if (!trimmed) return clause;
  if (exactRegex.test(trimmed)) {
    return trimmed
      .replace(new RegExp(`\\s*&&\\s*${escaped}\\b`, 'gi'), '')
      .replace(new RegExp(`\\b${escaped}\\s*&&\\s*`, 'gi'), '')
      .replace(new RegExp(`^${escaped}$`, 'gi'), '')
      .trim();
  }
  return `(${trimmed}) && ${clause}`.replace(/^\(([^()]+)\) &&/, '$1 &&');
};

export const isClauseActive = (currentExpr, clause) => {
  const trimmed = String(currentExpr || '')
    .trim()
    .toLowerCase();
  const target = clause.toLowerCase();
  if (!trimmed) return false;
  return (
    trimmed === target ||
    trimmed.startsWith(`${target} &&`) ||
    trimmed.endsWith(`&& ${target}`) ||
    trimmed.includes(`&& ${target} &&`)
  );
};
