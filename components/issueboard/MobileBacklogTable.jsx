import { useEffect, useMemo, useState } from 'react';
import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react';
import {
  FiArchive,
  FiArrowDown,
  FiArrowRight,
  FiArrowUp,
  FiCheck,
  FiCheckCircle,
  FiChevronDown,
  FiChevronRight,
  FiGitBranch,
  FiInfo,
  FiMove,
  FiPlus,
  FiSearch,
  FiUser,
  FiX
} from 'react-icons/fi';
import { FOCUS_RING } from './IssueboardShell';
import { CategoryCodeCapsule } from './CategoryCodeCapsule';
import { BACKLOG_SORT_OPTIONS } from '@utils/issueboard/backlogSort';
import { isClauseActive, toggleFilterClause } from '@utils/issueboard/backlogFilter';

const QUICK_FILTERS = [
  { label: 'Hide archived', clause: '!archived' },
  { label: 'Hide done', clause: '!done' },
  { label: 'Backlog only', clause: '!sprint && !archived' },
  { label: 'In sprint', clause: 'sprint' },
  { label: 'Done', clause: 'done' },
  { label: 'Archived', clause: 'archived' }
];

const priorityDotClass = (priority) => {
  if (priority === 'Highest') return 'bg-[#9f1239] dark:bg-[#fda4af]';
  if (priority === 'High') return 'bg-[#8d422b] dark:bg-[#f5c5a3]';
  return '';
};

const isIssueDone = (issue) =>
  issue.status === 'Done' ||
  issue.statusCategory === 'done' ||
  String(issue.status || '').toLowerCase() === 'done' ||
  String(issue.workState || '').toLowerCase() === 'done';

const initials = (name) => {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return '';
  return (parts[0][0] + (parts[1]?.[0] || '')).toUpperCase();
};

const shortSprintLabel = (sprint) => {
  if (!sprint) return '—';
  const match = String(sprint.name || '').match(/(\d+)/);
  if (match && /sprint/i.test(sprint.name)) return `S${match[1]}`;
  return String(sprint.name || '').slice(0, 6);
};

const shortChildKey = (key) => {
  const parts = String(key || '').split('-');
  return parts.length > 1 ? parts[parts.length - 1] : key;
};

const capitalize = (val) => (val ? val.charAt(0).toUpperCase() + val.slice(1) : '');

const BottomSheet = ({ open, onClose, title, subtitle, children }) => (
  <Dialog open={open} onClose={onClose} className='relative z-[75]'>
    <div className='fixed inset-0 bg-[#191a18]/55 backdrop-blur-[1px] transition-opacity' aria-hidden='true' />
    <div className='fixed inset-0 flex items-end justify-center'>
      <DialogPanel className='flex max-h-[85dvh] w-full max-w-lg flex-col rounded-t-3xl border-t border-[#dfd7c8] bg-[#fcf8ef] font-sans text-[#302821] shadow-2xl pb-[calc(16px+env(safe-area-inset-bottom))] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]'>
        <div className='flex justify-center pt-2.5 pb-1' aria-hidden='true'>
          <span className='h-1 w-10 rounded-full bg-[#8c7d68]/45 dark:bg-[#7a6e5f]/60' />
        </div>
        <div className='flex items-start justify-between gap-3 border-b border-[#dfd7c8]/80 px-5 pb-3 pt-1 dark:border-[#463f37]'>
          <div className='min-w-0 flex-1'>
            <DialogTitle className='truncate text-base font-bold tracking-tight text-[#302821] dark:text-[#faf3e6]'>
              {title}
            </DialogTitle>
            {subtitle && <p className='mt-0.5 truncate text-xs text-[#635648] dark:text-[#c9bbaa]'>{subtitle}</p>}
          </div>
          <button
            type='button'
            onClick={onClose}
            aria-label='Close'
            className={`-mr-2 -mt-1 grid size-11 shrink-0 place-items-center rounded-full text-[#635648] hover:bg-[#f7f1e3] hover:text-[#302821] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] dark:hover:text-white ${FOCUS_RING}`}
          >
            <FiX className='size-5' aria-hidden='true' />
          </button>
        </div>
        <div className='min-h-0 flex-1 overflow-y-auto px-5 pt-3'>{children}</div>
      </DialogPanel>
    </div>
  </Dialog>
);

const AssigneeSheet = ({ issue, options = [], onChange, onClose }) => {
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [customConfirm, setCustomConfirm] = useState(null);

  const filtered = options.filter((name) => name.toLowerCase().includes(search.trim().toLowerCase()));
  const trimmed = search.trim();
  const exactMatch = options.some((name) => name.toLowerCase() === trimmed.toLowerCase());

  const apply = async (value) => {
    if (busy) return;
    if (value === issue.assignee || (!value && !issue.assignee)) {
      onClose();
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onChange(issue, value);
      onClose();
    } catch (err) {
      setError(err?.message || 'Could not update assignee.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet open onClose={onClose} title='Assign issue' subtitle={`${issue.key} · ${issue.title}`}>
      {error && (
        <p
          role='alert'
          className='mb-3 rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200'
        >
          {error}
        </p>
      )}
      <div className='relative mb-3'>
        <FiSearch
          aria-hidden='true'
          className='pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#635648] dark:text-[#c9bbaa]'
        />
        <input
          type='search'
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setCustomConfirm(null);
          }}
          aria-label='Search assignees'
          placeholder='Search or enter name…'
          className='min-h-[46px] w-full rounded-xl border border-[#8c7d68] bg-[#fffcf5] pl-10 pr-3 text-base text-[#302821] placeholder:text-[#635648]/80 focus:border-[#145b43] focus:outline-none focus:ring-2 focus:ring-[#9a5a08] dark:border-[#7a6e5f] dark:bg-[#191a18] dark:text-[#faf3e6] dark:placeholder:text-[#c9bbaa]/75 dark:focus:ring-[#d38b30]'
        />
      </div>
      <div className='divide-y divide-[#e5dccb]/80 pb-2 dark:divide-[#34302b]'>
        <button
          type='button'
          disabled={busy}
          onClick={() => apply(null)}
          className={`flex min-h-[50px] w-full items-center gap-3 py-2 text-left text-[15px] disabled:opacity-60 ${FOCUS_RING}`}
        >
          <span className='grid size-8 shrink-0 place-items-center rounded-full border border-dashed border-[#756757] text-[#635648] dark:border-[#8f8272] dark:text-[#c9bbaa]'>
            <FiUser className='size-4' aria-hidden='true' />
          </span>
          <span className='flex-1 font-medium'>Unassigned</span>
          {!issue.assignee && <FiCheck className='size-5 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />}
        </button>
        {filtered.map((name) => (
          <button
            key={name}
            type='button'
            disabled={busy}
            onClick={() => apply(name)}
            className={`flex min-h-[50px] w-full items-center gap-3 py-2 text-left text-[15px] disabled:opacity-60 ${FOCUS_RING}`}
          >
            <span className='grid size-8 shrink-0 place-items-center rounded-full bg-[#302821] text-xs font-semibold text-[#faf3e6] dark:bg-[#145b43]'>
              {initials(name)}
            </span>
            <span className='min-w-0 flex-1 truncate font-medium'>{name}</span>
            {issue.assignee === name && (
              <FiCheck className='size-5 shrink-0 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />
            )}
          </button>
        ))}
        {trimmed && !exactMatch && (
          <div className='pt-3'>
            {customConfirm ? (
              <div className='rounded-xl border border-[#dfd7c8] bg-[#f7f1e3] p-3 dark:border-[#463f37] dark:bg-[#191a18]'>
                <p className='text-sm'>
                  Assign to <strong>“{customConfirm}”</strong>?
                </p>
                <div className='mt-2.5 flex gap-2'>
                  <button
                    type='button'
                    disabled={busy}
                    onClick={() => apply(customConfirm)}
                    className={`min-h-[44px] flex-1 rounded-xl bg-[#145b43] text-sm font-semibold text-white dark:bg-[#88dbb6] dark:text-[#191a18] ${FOCUS_RING}`}
                  >
                    {busy ? 'Saving…' : 'Confirm'}
                  </button>
                  <button
                    type='button'
                    disabled={busy}
                    onClick={() => setCustomConfirm(null)}
                    className={`min-h-[44px] rounded-xl border border-[#8c7d68] px-4 text-sm font-semibold dark:border-[#7a6e5f] ${FOCUS_RING}`}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                type='button'
                disabled={busy}
                onClick={() => setCustomConfirm(trimmed)}
                className={`flex min-h-[48px] w-full items-center gap-2 text-left text-sm font-semibold text-[#145b43] dark:text-[#88dbb6] ${FOCUS_RING}`}
              >
                <FiPlus className='size-4' aria-hidden='true' />
                Assign to “{trimmed}”
              </button>
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
};

export default function MobileBacklogTable({
  projectKey,
  issues = [],
  allIssues,
  sprints = [],
  activeSprint,
  readyBacklogCount = 0,
  returnTo,
  search = '',
  onSearchChange,
  typeFilter = '',
  onTypeChange,
  sortBy = 'rank',
  onSortChange,
  filtersActive = false,
  onClearFilters,
  onSwitchToEpics,
  onCreateIssue,
  onCreateIssueModal,
  onUpdateIssue,
  onAssigneeChange,
  onMoveToSprint,
  cannotPlanIssue,
  assigneeOptions = [],
  issueTypes = [],
  priorities = ['highest', 'high', 'medium', 'low', 'lowest'],
  onOpenSprintBoard,
  onStartSprint,
  onCompleteSprint,
  onCreateSprint,
  sprintTimeLabel,
  formatSprintDates,
  TypeIcon,
  issueKeyColorClass,
  IssueLink
}) {
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [filterHelpOpen, setFilterHelpOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [sprintSheetOpen, setSprintSheetOpen] = useState(false);
  const [newSprintName, setNewSprintName] = useState('');
  const [creatingNewSprint, setCreatingNewSprint] = useState(false);
  const [sprintBusy, setSprintBusy] = useState(false);
  const [epicCreateOpen, setEpicCreateOpen] = useState(false);
  const [epicTitle, setEpicTitle] = useState('');
  const [epicDescription, setEpicDescription] = useState('');
  const [epicBusy, setEpicBusy] = useState(false);
  const [epicError, setEpicError] = useState('');
  const [assigneeTarget, setAssigneeTarget] = useState(null);
  const [expandedParents, setExpandedParents] = useState(() => new Set());
  const [archivedExpanded, setArchivedExpanded] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState(() => new Set());
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchNotice, setBatchNotice] = useState('');
  const [batchSheet, setBatchSheet] = useState(null); // null | 'sprint' | 'assign' | 'priority'

  useEffect(() => {
    const openFilter = () => setFilterSheetOpen(true);
    const openEpic = () => {
      setEpicTitle('');
      setEpicDescription('');
      setEpicError('');
      setEpicCreateOpen(true);
    };
    const openSprint = () => {
      setNewSprintName('');
      setCreatingNewSprint(true);
      setSprintSheetOpen(true);
    };
    window.addEventListener('issueboard:open-backlog-filter', openFilter);
    window.addEventListener('issueboard:open-create-epic', openEpic);
    window.addEventListener('issueboard:open-create-sprint', openSprint);
    return () => {
      window.removeEventListener('issueboard:open-backlog-filter', openFilter);
      window.removeEventListener('issueboard:open-create-epic', openEpic);
      window.removeEventListener('issueboard:open-create-sprint', openSprint);
    };
  }, []);

  const sprintMap = useMemo(() => new Map(sprints.map((s) => [s.id, s])), [sprints]);
  const openSprints = useMemo(() => sprints.filter((s) => s.state === 'active' || s.state === 'planned'), [sprints]);

  const nonEpicIssues = useMemo(
    () => issues.filter((iss) => iss.issueType !== 'epic' && iss.type?.toLowerCase() !== 'epic'),
    [issues]
  );

  const activeNonEpic = useMemo(() => nonEpicIssues.filter((iss) => !iss.archivedAt), [nonEpicIssues]);
  const archivedIssues = useMemo(() => nonEpicIssues.filter((iss) => Boolean(iss.archivedAt)), [nonEpicIssues]);

  const childSource = useMemo(() => {
    if (filtersActive && isClauseActive(search, 'done') && Array.isArray(allIssues) && allIssues.length > 0) {
      return allIssues;
    }
    return nonEpicIssues;
  }, [filtersActive, search, allIssues, nonEpicIssues]);

  const childrenByParent = useMemo(() => {
    const map = new Map();
    childSource.forEach((iss) => {
      if (!iss.parentIssueId) return;
      if (iss.issueType === 'epic' || iss.type?.toLowerCase() === 'epic') return;
      const list = map.get(iss.parentIssueId) || [];
      list.push(iss);
      map.set(iss.parentIssueId, list);
    });
    return map;
  }, [childSource]);

  const getChildren = (parent) => {
    const byId = childrenByParent.get(parent.id) || [];
    const byKey = parent.key && parent.key !== parent.id ? childrenByParent.get(parent.key) || [] : [];
    const seen = new Set();
    return [...byId, ...byKey].filter((child) => {
      if (child.id === parent.id || seen.has(child.id)) return false;
      seen.add(child.id);
      return true;
    });
  };

  const activeIdsAndKeys = useMemo(() => new Set(activeNonEpic.flatMap((i) => [i.id, i.key])), [activeNonEpic]);
  const topLevelRows = useMemo(
    () =>
      activeNonEpic.filter((iss) => {
        if (!iss.parentIssueId) return true;
        return !activeIdsAndKeys.has(iss.parentIssueId);
      }),
    [activeNonEpic, activeIdsAndKeys]
  );

  const archivedIdsAndKeys = useMemo(() => new Set(archivedIssues.flatMap((i) => [i.id, i.key])), [archivedIssues]);
  const topLevelArchived = useMemo(
    () =>
      archivedIssues.filter((iss) => {
        if (!iss.parentIssueId) return true;
        return !archivedIdsAndKeys.has(iss.parentIssueId) && !activeIdsAndKeys.has(iss.parentIssueId);
      }),
    [archivedIssues, archivedIdsAndKeys, activeIdsAndKeys]
  );

  const totalPoints = useMemo(
    () => activeNonEpic.reduce((acc, iss) => acc + (Number(iss.estimate ?? iss.storyPoints) || 0), 0),
    [activeNonEpic]
  );

  const activeSprintOverdue = Boolean(activeSprint?.endsAt && sprintTimeLabel(activeSprint.endsAt).includes('overdue'));

  const toggleParent = (key) => {
    setExpandedParents((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleSort = (asc, desc, defaultDir = 'asc') => {
    if (sortBy === asc) onSortChange(desc);
    else if (sortBy === desc) onSortChange(asc);
    else onSortChange(defaultDir === 'desc' ? desc : asc);
  };

  const renderSortIcon = (asc, desc) => {
    if (sortBy === asc)
      return <FiArrowUp className='size-2.5 shrink-0 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />;
    if (sortBy === desc)
      return <FiArrowDown className='size-2.5 shrink-0 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />;
    return null;
  };

  const toggleSelect = (key) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const exitSelection = () => {
    setSelectionMode(false);
    setSelectedKeys(new Set());
    setBatchSheet(null);
  };

  const selectedIssues = useMemo(
    () => activeNonEpic.filter((iss) => selectedKeys.has(iss.key)),
    [activeNonEpic, selectedKeys]
  );

  const handleBatchSprint = async (sprintId) => {
    if (batchBusy || !selectedIssues.length) return;
    setBatchBusy(true);
    setBatchNotice('');
    let moved = 0;
    let skipped = 0;
    for (const iss of selectedIssues) {
      if (sprintId && cannotPlanIssue?.(iss)) {
        skipped += 1;
        continue;
      }
      try {
        await onMoveToSprint(iss, sprintId);
        moved += 1;
      } catch {
        skipped += 1;
      }
    }
    setBatchBusy(false);
    setBatchSheet(null);
    setSelectedKeys(new Set());
    setSelectionMode(false);
    setBatchNotice(`Updated ${moved} ${moved === 1 ? 'issue' : 'issues'}${skipped ? ` · ${skipped} skipped` : ''}.`);
  };

  const handleBatchAssign = async (assignee) => {
    if (batchBusy || !selectedIssues.length) return;
    setBatchBusy(true);
    setBatchNotice('');
    let updated = 0;
    for (const iss of selectedIssues) {
      try {
        await onAssigneeChange(iss, assignee);
        updated += 1;
      } catch {
        /* continue batch */
      }
    }
    setBatchBusy(false);
    setBatchSheet(null);
    setSelectedKeys(new Set());
    setSelectionMode(false);
    setBatchNotice(`Assigned ${updated} ${updated === 1 ? 'issue' : 'issues'}.`);
  };

  const handleBatchPriority = async (priority) => {
    if (batchBusy || !selectedIssues.length) return;
    setBatchBusy(true);
    setBatchNotice('');
    let updated = 0;
    for (const iss of selectedIssues) {
      try {
        await onUpdateIssue(iss, { priority });
        updated += 1;
      } catch {
        /* continue batch */
      }
    }
    setBatchBusy(false);
    setBatchSheet(null);
    setSelectedKeys(new Set());
    setSelectionMode(false);
    setBatchNotice(`Updated priority on ${updated} ${updated === 1 ? 'issue' : 'issues'}.`);
  };

  const handleSaveEpic = async (event) => {
    event.preventDefault();
    const title = epicTitle.trim();
    if (!title || epicBusy) return;
    setEpicBusy(true);
    setEpicError('');
    try {
      await onCreateIssue({ projectKey, issueType: 'epic', title, description: epicDescription.trim() });
      setEpicCreateOpen(false);
    } catch (err) {
      setEpicError(err?.message || 'Could not create epic.');
    } finally {
      setEpicBusy(false);
    }
  };

  const handleCreateSprintSubmit = async (event) => {
    event.preventDefault();
    const name = newSprintName.trim();
    if (!name || sprintBusy) return;
    setSprintBusy(true);
    try {
      await onCreateSprint({ name });
      setNewSprintName('');
      setCreatingNewSprint(false);
    } finally {
      setSprintBusy(false);
    }
  };

  const renderIssueRows = (issue, rowIdx, depth = 0, forceArchived = false) => {
    const isChild = depth > 0;
    const isDone = isIssueDone(issue);
    const children = getChildren(issue);
    const isExpanded = expandedParents.has(issue.key);
    const isSelected = selectedKeys.has(issue.key);
    const priDot = priorityDotClass(issue.priority);
    const pts = issue.estimate ?? issue.storyPoints;
    const sprint = issue.sprintId ? sprintMap.get(issue.sprintId) : null;
    const keyColor = issueKeyColorClass
      ? issueKeyColorClass(issue.type, isChild)
      : 'text-[#635648] dark:text-[#c9bbaa]';
    const isAlt = rowIdx % 2 === 1;
    const rowBg = isSelected
      ? 'bg-[#e6f0ec] dark:bg-[#22352d]'
      : isChild
        ? 'bg-[#fcf8ef] dark:bg-[#191a18]'
        : isAlt
          ? 'bg-[#f7f1e3]/35 dark:bg-[#1f201d]'
          : 'bg-[#fffcf5] dark:bg-[#21221f]';
    const stickyBg = isSelected
      ? 'bg-[#e6f0ec] dark:bg-[#22352d]'
      : isChild
        ? 'bg-[#fcf8ef] dark:bg-[#191a18]'
        : isAlt
          ? 'bg-[#faf5ea] dark:bg-[#1f201d]'
          : 'bg-[#fffcf5] dark:bg-[#21221f]';

    return [
      <tr
        key={issue.key}
        data-issue-row={issue.key}
        data-child-row={isChild ? 'true' : undefined}
        className={`${isChild ? 'h-[40px]' : 'h-[46px]'} ${rowBg} ${forceArchived || issue.archivedAt ? 'opacity-75' : ''}`}
      >
        <td
          className={`sticky left-0 z-10 border-r border-[#e5dccb] px-2.5 py-1.5 font-mono text-[10px] font-bold dark:border-[#34302b] ${stickyBg}`}
        >
          <div className={`flex items-center gap-1 ${isChild ? 'pl-2' : ''}`}>
            {selectionMode && !forceArchived && (
              <input
                type='checkbox'
                checked={isSelected}
                onChange={() => toggleSelect(issue.key)}
                aria-label={`Select ${issue.key}`}
                className='issueboard-checkbox mr-0.5 size-4 shrink-0'
              />
            )}
            {isChild ? (
              <FiGitBranch className='size-2.5 shrink-0 text-[#635648] dark:text-[#c9bbaa]' aria-hidden='true' />
            ) : isDone ? (
              <FiCheckCircle
                className='size-3 shrink-0 text-[#145b43] dark:text-[#88dbb6]'
                title='Done'
                aria-label='Done'
              />
            ) : (
              <TypeIcon type={issue.type} />
            )}
            <IssueLink
              issue={issue}
              returnTo={returnTo}
              className={`truncate hover:underline ${isChild ? 'text-[#635648] dark:text-[#c9bbaa]' : keyColor} ${FOCUS_RING}`}
            >
              {isChild ? shortChildKey(issue.key) : issue.key}
            </IssueLink>
            {isChild && isDone && (
              <FiCheckCircle
                className='size-2.5 shrink-0 text-[#145b43] dark:text-[#88dbb6]'
                title='Done'
                aria-label='Done'
              />
            )}
          </div>
        </td>
        <td className={`px-2.5 py-1.5 ${isChild ? 'pl-5' : ''}`}>
          <div className='flex items-center gap-1.5'>
            {children.length > 0 && (
              <button
                type='button'
                onClick={() => toggleParent(issue.key)}
                aria-expanded={isExpanded}
                aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${children.length} subtasks for ${issue.key}`}
                className={`inline-flex shrink-0 items-center gap-0.5 rounded bg-[#f7f1e3] px-1 py-0.5 font-mono text-[10px] font-bold text-[#635648] dark:bg-[#2a2926] dark:text-[#c9bbaa] ${FOCUS_RING}`}
              >
                {isExpanded ? (
                  <FiChevronDown className='size-[10px]' aria-hidden='true' />
                ) : (
                  <FiChevronRight className='size-[10px]' aria-hidden='true' />
                )}
                <span>{children.length}</span>
              </button>
            )}
            <CategoryCodeCapsule issue={issue} />
            <IssueLink
              issue={issue}
              returnTo={returnTo}
              className={`block max-w-[180px] truncate rounded-sm hover:underline ${
                isChild
                  ? 'text-[12px] text-[#635648] dark:text-[#c9bbaa]'
                  : isDone
                    ? 'text-[12px] text-[#635648] line-through dark:text-[#c9bbaa]'
                    : 'text-[12px] font-medium text-[#211b15] dark:text-[#faf3e6]'
              } ${FOCUS_RING}`}
            >
              {isChild ? `↳ ${issue.title}` : issue.title}
            </IssueLink>
          </div>
        </td>
        <td className='px-2 py-1.5 text-right font-mono text-[11px] font-semibold tabular-nums text-[#302821] dark:text-[#faf3e6]'>
          {typeof pts === 'number' ? pts : '—'}
        </td>
        <td className='px-2 py-1.5 font-mono text-[10px] text-[#635648] dark:text-[#c9bbaa]'>
          {shortSprintLabel(sprint)}
        </td>
        <td className='px-2 py-1.5 text-center'>
          <button
            type='button'
            onClick={() => setAssigneeTarget(issue)}
            aria-label={issue.assignee ? `Assignee: ${issue.assignee}. Tap to change` : 'Unassigned. Tap to assign'}
            className={`mx-auto inline-grid size-9 place-items-center rounded-full ${FOCUS_RING}`}
          >
            {issue.assignee ? (
              <span
                className={`flex ${isChild ? 'size-6 text-[9px]' : 'size-7 text-[10px]'} items-center justify-center rounded-full bg-[#302821] font-bold text-[#faf3e6] dark:bg-[#463f37]`}
              >
                {initials(issue.assignee)}
              </span>
            ) : (
              <span
                className={`flex ${isChild ? 'size-6' : 'size-7'} items-center justify-center rounded-full border border-dashed border-[#8c7d68] text-[#635648] dark:border-[#7a6e5f] dark:text-[#c9bbaa]`}
              >
                <FiUser className='size-3' aria-hidden='true' />
              </span>
            )}
          </button>
        </td>
        <td className='px-2 py-1.5'>
          {priDot ? (
            <span
              className={`inline-block size-2 rounded-full ${priDot}`}
              title={`Priority: ${issue.priority}`}
              aria-label={`Priority: ${issue.priority}`}
            />
          ) : (
            <span className='text-[10px] text-[#635648] dark:text-[#c9bbaa]'>—</span>
          )}
        </td>
      </tr>,
      ...(isExpanded ? children.flatMap((child, cIdx) => renderIssueRows(child, cIdx, depth + 1, forceArchived)) : [])
    ];
  };

  return (
    <div className='relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[#fcf8ef] dark:bg-[#191a18]'>
      {/* 1. Slim Summary Strip + Epics/Table Switcher + Info */}
      <div className='flex h-[44px] shrink-0 items-center justify-between gap-1.5 px-3'>
        <p className='min-w-0 flex-1 truncate text-xs text-[#635648] dark:text-[#c9bbaa]'>
          <span className='font-semibold tabular-nums text-[#211b15] dark:text-[#faf3e6]'>
            {readyBacklogCount} ready
          </span>
          <span className='mx-1' aria-hidden='true'>
            ·
          </span>
          <button
            type='button'
            onClick={() => {
              setCreatingNewSprint(false);
              setSprintSheetOpen(true);
            }}
            className={`inline truncate rounded-sm underline decoration-dotted underline-offset-2 ${
              activeSprintOverdue
                ? 'font-semibold text-[#8d422b] dark:text-[#f5c5a3]'
                : 'text-[#635648] dark:text-[#c9bbaa]'
            } ${FOCUS_RING}`}
          >
            {activeSprint
              ? `${activeSprint.name}${activeSprint.endsAt ? ` · ${sprintTimeLabel(activeSprint.endsAt)}` : ''}`
              : 'Sprints'}
          </button>
        </p>
        <div className='flex shrink-0 items-center gap-0.5'>
          <div className='flex shrink-0 items-center rounded-full bg-[#f7f1e3] p-[3px] dark:bg-[#2a2926]'>
            <button
              type='button'
              onClick={onSwitchToEpics}
              aria-pressed='false'
              className={`whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-semibold text-[#635648] hover:text-[#211b15] dark:text-[#c9bbaa] dark:hover:text-[#faf3e6] ${FOCUS_RING}`}
            >
              Epics
            </button>
            <button
              type='button'
              aria-pressed='true'
              className={`whitespace-nowrap rounded-full bg-[#145b43] px-3 py-1 text-[11px] font-bold text-white dark:bg-[#88dbb6] dark:text-[#191a18] ${FOCUS_RING}`}
            >
              Table
            </button>
          </div>
          <button
            type='button'
            onClick={() => setHelpOpen(true)}
            aria-label='How to plan backlog issues'
            title='How to plan backlog issues'
            className={`-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-[#635648] hover:bg-[#f7f1e3] hover:text-[#145b43] dark:text-[#c9bbaa] dark:hover:bg-[#2a2926] dark:hover:text-[#88dbb6] ${FOCUS_RING}`}
          >
            <FiInfo className='size-4' aria-hidden='true' />
          </button>
        </div>
      </div>

      {/* Active Filter Chips */}
      {filtersActive && (
        <div className='flex shrink-0 flex-wrap items-center gap-1.5 border-t border-[#e5dccb] bg-[#f7f1e3]/55 px-3 py-1.5 dark:border-[#34302b] dark:bg-[#21221f]/60'>
          {search.trim() && (
            <button
              type='button'
              onClick={() => onSearchChange('')}
              className={`inline-flex min-h-[28px] items-center gap-1 rounded-full border border-[#145b43]/40 bg-[#145b43]/10 px-2.5 text-xs font-semibold text-[#145b43] dark:border-[#88dbb6]/40 dark:bg-[#88dbb6]/12 dark:text-[#88dbb6] ${FOCUS_RING}`}
            >
              <span className='max-w-[10rem] truncate'>{search.trim()}</span>
              <FiX className='size-3 shrink-0' aria-hidden='true' />
            </button>
          )}
          {typeFilter && (
            <button
              type='button'
              onClick={() => onTypeChange('')}
              className={`inline-flex min-h-[28px] items-center gap-1 rounded-full border border-[#145b43]/40 bg-[#145b43]/10 px-2.5 text-xs font-semibold text-[#145b43] dark:border-[#88dbb6]/40 dark:bg-[#88dbb6]/12 dark:text-[#88dbb6] ${FOCUS_RING}`}
            >
              <span>{capitalize(typeFilter)}</span>
              <FiX className='size-3 shrink-0' aria-hidden='true' />
            </button>
          )}
          <button
            type='button'
            onClick={onClearFilters}
            className={`px-1.5 text-xs font-semibold text-[#635648] underline dark:text-[#c9bbaa] ${FOCUS_RING}`}
          >
            Clear
          </button>
        </div>
      )}

      {/* 2. Compact Table Meta Strip */}
      <div className='flex h-[34px] shrink-0 items-center justify-between border-y border-[#e5dccb] bg-[#f7f1e3]/75 px-3 text-[11px] dark:border-[#34302b] dark:bg-[#21221f]/80'>
        <span className='inline-flex items-center gap-1.5 text-[#635648] dark:text-[#c9bbaa]'>
          <FiMove className='size-3 shrink-0' aria-hidden='true' />
          <span>
            Swipe columns ·{' '}
            <strong className='font-mono text-[#211b15] tabular-nums dark:text-[#faf3e6]'>{totalPoints}p total</strong>
          </span>
        </span>
        <button
          type='button'
          onClick={() => (selectionMode ? exitSelection() : setSelectionMode(true))}
          className={`inline-flex h-6 items-center gap-1 rounded-full border px-2.5 text-[10px] font-bold transition ${FOCUS_RING} ${
            selectionMode
              ? 'border-[#145b43] bg-[#145b43] text-white dark:border-[#88dbb6] dark:bg-[#88dbb6] dark:text-[#191a18]'
              : 'border-[#dfd7c8] bg-[#fffcf5] text-[#145b43] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#88dbb6]'
          }`}
        >
          {selectionMode ? 'Done' : 'Select'}
        </button>
      </div>

      {/* Batch Confirmation Banner */}
      {batchNotice && (
        <div
          role='status'
          className='flex shrink-0 items-center justify-between border-b border-[#145b43]/30 bg-[#145b43]/10 px-3 py-1.5 text-xs font-semibold text-[#145b43] dark:border-[#88dbb6]/30 dark:bg-[#88dbb6]/12 dark:text-[#88dbb6]'
        >
          <span>{batchNotice}</span>
          <button
            type='button'
            onClick={() => setBatchNotice('')}
            aria-label='Dismiss notice'
            className={`grid size-7 place-items-center rounded-full ${FOCUS_RING}`}
          >
            <FiX className='size-3.5' aria-hidden='true' />
          </button>
        </div>
      )}

      {/* 3. Real Sticky-Column Horizontal-Scroll Data Table */}
      <div
        className={`min-h-0 flex-1 overflow-auto bg-[#fffcf5] dark:bg-[#21221f] ${selectedKeys.size > 0 ? 'pb-24' : 'pb-6'}`}
      >
        {topLevelRows.length === 0 && topLevelArchived.length === 0 ? (
          <div className='p-6 text-center'>
            <p className='text-sm font-semibold text-[#302821] dark:text-[#faf3e6]'>
              {filtersActive ? 'No backlog issues match these filters.' : 'No backlog issues yet.'}
            </p>
            {filtersActive && (
              <button
                type='button'
                onClick={onClearFilters}
                className={`mt-3 inline-flex min-h-[44px] items-center rounded-xl border border-[#8c7d68] px-4 text-sm font-semibold text-[#302821] dark:border-[#7a6e5f] dark:text-[#faf3e6] ${FOCUS_RING}`}
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <table className='w-[540px] border-collapse text-left text-[12px]'>
            <thead className='sticky top-0 z-20 bg-[#f7f1e3] text-[10px] font-bold uppercase tracking-wider text-[#635648] dark:bg-[#191a18] dark:text-[#c9bbaa]'>
              <tr className='border-b border-[#dfd7c8] dark:border-[#463f37]'>
                <th
                  className={`sticky left-0 z-30 border-r border-[#e5dccb] bg-[#f7f1e3] px-2.5 py-2 dark:border-[#34302b] dark:bg-[#191a18] ${
                    selectionMode ? 'w-[118px]' : 'w-[96px]'
                  }`}
                >
                  <button
                    type='button'
                    onClick={() => toggleSort('key-asc', 'key-desc')}
                    className={`inline-flex items-center gap-0.5 uppercase tracking-wider ${
                      sortBy === 'key-asc' || sortBy === 'key-desc'
                        ? 'text-[#145b43] dark:text-[#88dbb6]'
                        : 'text-[#635648] dark:text-[#c9bbaa]'
                    } ${FOCUS_RING}`}
                  >
                    <span>Key</span>
                    {renderSortIcon('key-asc', 'key-desc')}
                  </button>
                </th>
                <th className='min-w-[205px] px-2.5 py-2'>
                  <button
                    type='button'
                    onClick={() => toggleSort('title-asc', 'title-desc')}
                    className={`inline-flex items-center gap-0.5 uppercase tracking-wider ${
                      sortBy === 'title-asc' || sortBy === 'title-desc'
                        ? 'text-[#145b43] dark:text-[#88dbb6]'
                        : 'text-[#635648] dark:text-[#c9bbaa]'
                    } ${FOCUS_RING}`}
                  >
                    <span>Title</span>
                    {renderSortIcon('title-asc', 'title-desc')}
                  </button>
                </th>
                <th className='w-[48px] px-2 py-2 text-right'>
                  <button
                    type='button'
                    onClick={() => toggleSort('points-asc', 'points-desc', 'desc')}
                    className={`ml-auto inline-flex items-center gap-0.5 uppercase tracking-wider ${
                      sortBy === 'points-asc' || sortBy === 'points-desc'
                        ? 'text-[#145b43] dark:text-[#88dbb6]'
                        : 'text-[#635648] dark:text-[#c9bbaa]'
                    } ${FOCUS_RING}`}
                  >
                    <span>Pts</span>
                    {renderSortIcon('points-asc', 'points-desc')}
                  </button>
                </th>
                <th className='w-[64px] px-2 py-2'>
                  <button
                    type='button'
                    onClick={() => onSortChange(sortBy === 'sprint' ? 'rank' : 'sprint')}
                    className={`inline-flex items-center gap-0.5 uppercase tracking-wider ${
                      sortBy === 'sprint' ? 'text-[#145b43] dark:text-[#88dbb6]' : 'text-[#635648] dark:text-[#c9bbaa]'
                    } ${FOCUS_RING}`}
                  >
                    <span>Sprint</span>
                  </button>
                </th>
                <th className='w-[60px] px-2 py-2 text-center'>
                  <button
                    type='button'
                    onClick={() => toggleSort('assignee-asc', 'assignee-desc')}
                    className={`mx-auto inline-flex items-center gap-0.5 uppercase tracking-wider ${
                      sortBy === 'assignee-asc' || sortBy === 'assignee-desc'
                        ? 'text-[#145b43] dark:text-[#88dbb6]'
                        : 'text-[#635648] dark:text-[#c9bbaa]'
                    } ${FOCUS_RING}`}
                  >
                    <span>Who</span>
                    {renderSortIcon('assignee-asc', 'assignee-desc')}
                  </button>
                </th>
                <th className='w-[56px] px-2 py-2'>
                  <button
                    type='button'
                    onClick={() => onSortChange(sortBy === 'priority' ? 'rank' : 'priority')}
                    className={`inline-flex items-center gap-0.5 uppercase tracking-wider ${
                      sortBy === 'priority'
                        ? 'text-[#145b43] dark:text-[#88dbb6]'
                        : 'text-[#635648] dark:text-[#c9bbaa]'
                    } ${FOCUS_RING}`}
                  >
                    <span>Pri</span>
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className='divide-y divide-[#e5dccb]/80 dark:divide-[#34302b]'>
              {topLevelRows.flatMap((issue, idx) => renderIssueRows(issue, idx, 0, false))}
            </tbody>
          </table>
        )}

        {/* Separate Collapsible Archived Section */}
        {topLevelArchived.length > 0 && (
          <div className='border-t border-[#e5dccb] dark:border-[#34302b]'>
            <button
              type='button'
              onClick={() => setArchivedExpanded((prev) => !prev)}
              aria-expanded={archivedExpanded}
              className={`sticky left-0 flex min-h-[44px] w-full items-center justify-between border-b border-[#e5dccb] bg-[#f7f1e3]/70 px-3 text-left dark:border-[#34302b] dark:bg-[#191a18] ${FOCUS_RING}`}
            >
              <span className='inline-flex items-center gap-1.5 text-[11px] font-bold text-[#635648] dark:text-[#c9bbaa]'>
                <FiArchive className='size-3.5' aria-hidden='true' />
                Archived ({topLevelArchived.length})
              </span>
              <FiChevronDown
                aria-hidden='true'
                className={`size-3.5 text-[#635648] transition-transform dark:text-[#c9bbaa] ${
                  archivedExpanded ? '' : '-rotate-90'
                }`}
              />
            </button>
            {archivedExpanded && (
              <table className='w-[540px] border-collapse text-left text-[12px]'>
                <tbody className='divide-y divide-[#e5dccb]/80 dark:divide-[#34302b]'>
                  {topLevelArchived.flatMap((issue, idx) => renderIssueRows(issue, idx, 0, true))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {/* Contextual Batch Action Bar (only when rows selected) */}
      {selectedKeys.size > 0 && (
        <div className='fixed inset-x-3 bottom-[calc(74px+env(safe-area-inset-bottom))] z-40 flex items-center gap-1.5 rounded-2xl border border-white/10 bg-[#302821] px-2.5 py-2 text-[#faf3e6] shadow-2xl md:hidden dark:border-[#5e554a] dark:bg-[#2a2c27]'>
          <span className='px-1 font-mono text-xs font-bold tabular-nums text-[#88dbb6]'>{selectedKeys.size}</span>
          <button
            type='button'
            disabled={batchBusy}
            onClick={() => setBatchSheet('sprint')}
            className={`min-h-[38px] flex-1 rounded-xl bg-white/10 px-2 text-xs font-semibold hover:bg-white/15 disabled:opacity-50 ${FOCUS_RING}`}
          >
            Sprint
          </button>
          <button
            type='button'
            disabled={batchBusy}
            onClick={() => setBatchSheet('assign')}
            className={`min-h-[38px] flex-1 rounded-xl bg-white/10 px-2 text-xs font-semibold hover:bg-white/15 disabled:opacity-50 ${FOCUS_RING}`}
          >
            Assign
          </button>
          <button
            type='button'
            disabled={batchBusy}
            onClick={() => setBatchSheet('priority')}
            className={`min-h-[38px] flex-1 rounded-xl bg-white/10 px-2 text-xs font-semibold hover:bg-white/15 disabled:opacity-50 ${FOCUS_RING}`}
          >
            Priority
          </button>
          <button
            type='button'
            onClick={exitSelection}
            aria-label='Clear selection'
            className={`grid size-[38px] shrink-0 place-items-center rounded-xl text-[#faf3e6]/80 hover:bg-white/10 ${FOCUS_RING}`}
          >
            <FiX className='size-4' aria-hidden='true' />
          </button>
        </div>
      )}

      {/* Batch Action Sheets */}
      {batchSheet === 'sprint' && (
        <BottomSheet open onClose={() => setBatchSheet(null)} title={`Move ${selectedKeys.size} to sprint`}>
          <div className='divide-y divide-[#e5dccb]/80 pb-2 dark:divide-[#34302b]'>
            <button
              type='button'
              disabled={batchBusy}
              onClick={() => handleBatchSprint(null)}
              className={`flex min-h-[50px] w-full items-center justify-between text-left text-sm font-medium ${FOCUS_RING}`}
            >
              <span>Backlog (no sprint)</span>
            </button>
            {openSprints.map((sprint) => (
              <button
                key={sprint.id}
                type='button'
                disabled={batchBusy}
                onClick={() => handleBatchSprint(sprint.id)}
                className={`flex min-h-[50px] w-full items-center justify-between text-left text-sm font-medium ${FOCUS_RING}`}
              >
                <span className='truncate'>{sprint.name}</span>
                <span className='font-mono text-xs text-[#635648] dark:text-[#c9bbaa]'>{capitalize(sprint.state)}</span>
              </button>
            ))}
          </div>
        </BottomSheet>
      )}
      {batchSheet === 'assign' && (
        <BottomSheet open onClose={() => setBatchSheet(null)} title={`Assign ${selectedKeys.size} issues`}>
          <div className='divide-y divide-[#e5dccb]/80 pb-2 dark:divide-[#34302b]'>
            <button
              type='button'
              disabled={batchBusy}
              onClick={() => handleBatchAssign(null)}
              className={`flex min-h-[50px] w-full items-center gap-3 text-left text-sm font-medium ${FOCUS_RING}`}
            >
              <FiUser className='size-4 text-[#635648] dark:text-[#c9bbaa]' aria-hidden='true' />
              <span>Unassigned</span>
            </button>
            {assigneeOptions.map((name) => (
              <button
                key={name}
                type='button'
                disabled={batchBusy}
                onClick={() => handleBatchAssign(name)}
                className={`flex min-h-[50px] w-full items-center gap-3 text-left text-sm font-medium ${FOCUS_RING}`}
              >
                <span className='grid size-8 shrink-0 place-items-center rounded-full bg-[#302821] text-xs font-semibold text-[#faf3e6] dark:bg-[#145b43]'>
                  {initials(name)}
                </span>
                <span>{name}</span>
              </button>
            ))}
          </div>
        </BottomSheet>
      )}
      {batchSheet === 'priority' && (
        <BottomSheet open onClose={() => setBatchSheet(null)} title={`Set priority for ${selectedKeys.size} issues`}>
          <div className='divide-y divide-[#e5dccb]/80 pb-2 dark:divide-[#34302b]'>
            {priorities.map((pri) => (
              <button
                key={pri}
                type='button'
                disabled={batchBusy}
                onClick={() => handleBatchPriority(pri)}
                className={`flex min-h-[50px] w-full items-center gap-3 text-left text-sm font-medium ${FOCUS_RING}`}
              >
                <span
                  className={`size-2.5 rounded-full ${priorityDotClass(capitalize(pri)) || 'bg-[#8c7d68]/45'}`}
                  aria-hidden='true'
                />
                <span>{capitalize(pri)}</span>
              </button>
            ))}
          </div>
        </BottomSheet>
      )}

      {/* Bottom Sheet: Search & Filters */}
      <BottomSheet open={filterSheetOpen} onClose={() => setFilterSheetOpen(false)} title='Search & filters'>
        <div className='space-y-3 pb-3'>
          <div className='flex items-center gap-1.5'>
            <div className='relative min-w-0 flex-1'>
              <FiSearch
                aria-hidden='true'
                className='pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#635648] dark:text-[#c9bbaa]'
              />
              <input
                type='search'
                value={search}
                onChange={(event) => onSearchChange(event.target.value)}
                aria-label='Search or filter backlog'
                placeholder='Search key, title, or filter expr…'
                className='min-h-[46px] w-full rounded-xl border border-[#8c7d68] bg-[#fffcf5] pl-10 pr-3 text-base text-[#302821] placeholder:text-[#635648]/80 focus:border-[#145b43] focus:outline-none focus:ring-2 focus:ring-[#9a5a08] dark:border-[#7a6e5f] dark:bg-[#191a18] dark:text-[#faf3e6] dark:placeholder:text-[#c9bbaa]/75 dark:focus:ring-[#d38b30]'
              />
            </div>
            <button
              type='button'
              onClick={() => setFilterHelpOpen((open) => !open)}
              aria-expanded={filterHelpOpen}
              aria-label='Filter syntax help'
              title='Filter syntax help'
              className={`grid size-[46px] shrink-0 place-items-center rounded-xl border border-[#dfd7c8] text-[#635648] hover:bg-[#f7f1e3] hover:text-[#145b43] dark:border-[#463f37] dark:text-[#c9bbaa] dark:hover:bg-[#2a2926] dark:hover:text-[#88dbb6] ${FOCUS_RING}`}
            >
              <FiInfo className='size-4' aria-hidden='true' />
            </button>
          </div>
          {filterHelpOpen && (
            <div className='rounded-xl border border-[#dfd7c8] bg-[#f7f1e3]/75 p-3 text-xs leading-relaxed text-[#635648] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#c9bbaa]'>
              <p>
                Type plain text to search key, title, or description, or combine fields with{' '}
                <code className='rounded bg-[#fffcf5] px-1 font-mono text-[#302821] dark:bg-[#21221f] dark:text-[#faf3e6]'>
                  == != ~ contains &amp;&amp; || ! ( ) &gt;= &lt;=
                </code>
                .
              </p>
              <p className='mt-1.5'>
                Bare flags:{' '}
                <code className='rounded bg-[#fffcf5] px-1 font-mono text-[#302821] dark:bg-[#21221f] dark:text-[#faf3e6]'>
                  archived sprint done backlog unassigned bug story task epic
                </code>
                .
              </p>
              <p className='mt-1.5'>
                Example:{' '}
                <button
                  type='button'
                  onClick={() => onSearchChange('sprint == "Sprint 26-1"')}
                  className={`rounded bg-[#fffcf5] px-1.5 py-0.5 font-mono text-[#145b43] underline decoration-dotted hover:bg-[#e5dccb]/60 dark:bg-[#21221f] dark:text-[#88dbb6] ${FOCUS_RING}`}
                >
                  sprint == &quot;Sprint 26-1&quot;
                </button>
              </p>
            </div>
          )}
          <div className='flex flex-wrap gap-1.5'>
            {QUICK_FILTERS.map((chip) => {
              const active = isClauseActive(search, chip.clause);
              return (
                <button
                  key={chip.clause}
                  type='button'
                  aria-pressed={active}
                  onClick={() => onSearchChange(toggleFilterClause(search, chip.clause))}
                  className={`min-h-[36px] rounded-full border px-3 text-xs font-semibold transition ${FOCUS_RING} ${
                    active
                      ? 'border-[#145b43] bg-[#145b43] text-white dark:border-[#88dbb6] dark:bg-[#88dbb6] dark:text-[#191a18]'
                      : 'border-[#8c7d68]/70 bg-[#fffcf5] text-[#302821] dark:border-[#7a6e5f]/70 dark:bg-[#191a18] dark:text-[#faf3e6]'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
          <div className='grid grid-cols-2 gap-2.5'>
            <label className='block text-xs font-semibold text-[#635648] dark:text-[#c9bbaa]'>
              Type
              <select
                value={typeFilter}
                onChange={(event) => onTypeChange(event.target.value)}
                className={`mt-1 min-h-[44px] w-full rounded-xl border border-[#8c7d68] bg-[#fffcf5] px-2.5 text-base text-[#302821] dark:border-[#7a6e5f] dark:bg-[#191a18] dark:text-[#faf3e6] ${FOCUS_RING}`}
              >
                <option value=''>All types</option>
                {issueTypes.map((value) => (
                  <option key={value} value={value}>
                    {capitalize(value)}
                  </option>
                ))}
              </select>
            </label>
            <label className='block text-xs font-semibold text-[#635648] dark:text-[#c9bbaa]'>
              Sort
              <select
                value={sortBy}
                onChange={(event) => onSortChange(event.target.value)}
                className={`mt-1 min-h-[44px] w-full rounded-xl border border-[#8c7d68] bg-[#fffcf5] px-2.5 text-base text-[#302821] dark:border-[#7a6e5f] dark:bg-[#191a18] dark:text-[#faf3e6] ${FOCUS_RING}`}
              >
                {BACKLOG_SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className='flex items-center gap-2 pt-1'>
            {filtersActive && (
              <button
                type='button'
                onClick={onClearFilters}
                className={`min-h-[44px] rounded-xl border border-[#8c7d68] px-4 text-sm font-semibold text-[#302821] dark:border-[#7a6e5f] dark:text-[#faf3e6] ${FOCUS_RING}`}
              >
                Clear
              </button>
            )}
            <button
              type='button'
              onClick={() => setFilterSheetOpen(false)}
              className={`min-h-[44px] flex-1 rounded-xl bg-[#145b43] text-sm font-semibold text-white dark:bg-[#88dbb6] dark:text-[#191a18] ${FOCUS_RING}`}
            >
              Done
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* Bottom Sheet: Sprints */}
      <BottomSheet
        open={sprintSheetOpen}
        onClose={() => {
          setSprintSheetOpen(false);
          setCreatingNewSprint(false);
        }}
        title='Sprints'
      >
        <div className='space-y-2.5 pb-3'>
          {openSprints.length === 0 && (
            <p className='py-4 text-center text-sm text-[#635648] dark:text-[#c9bbaa]'>
              No active or planned sprints yet.
            </p>
          )}
          {openSprints.map((sprint) => {
            const sprintIssues = (allIssues || issues).filter((i) => i.sprintId === sprint.id && !i.archivedAt);
            const pts = sprintIssues.reduce((acc, i) => acc + (Number(i.estimate ?? i.storyPoints) || 0), 0);
            const isActive = sprint.state === 'active';
            return (
              <div
                key={sprint.id}
                className='rounded-2xl border border-[#dfd7c8] bg-[#fffcf5] p-3 dark:border-[#463f37] dark:bg-[#191a18]'
              >
                <div className='min-w-0'>
                  <div className='flex items-center gap-1.5'>
                    <span
                      aria-hidden='true'
                      className={`size-2 rounded-full ${isActive ? 'bg-emerald-600 dark:bg-emerald-400' : 'bg-amber-600 dark:bg-amber-400'}`}
                    />
                    <strong className='truncate text-sm font-bold text-[#302821] dark:text-[#faf3e6]'>
                      {sprint.name}
                    </strong>
                  </div>
                  <p className='mt-0.5 text-xs text-[#635648] dark:text-[#c9bbaa]'>
                    {formatSprintDates(sprint.startsAt, sprint.endsAt)} · {sprintIssues.length} issues · {pts}p
                  </p>
                </div>
                <div className='mt-2.5 flex flex-wrap gap-2'>
                  <button
                    type='button'
                    onClick={() => {
                      setSprintSheetOpen(false);
                      onOpenSprintBoard?.(sprint.id);
                    }}
                    className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#145b43] px-3 text-xs font-bold text-white dark:bg-[#88dbb6] dark:text-[#191a18] ${FOCUS_RING}`}
                  >
                    <span>Open board</span>
                    <FiArrowRight className='size-3.5' aria-hidden='true' />
                  </button>
                  {isActive && onCompleteSprint && (
                    <button
                      type='button'
                      onClick={() => {
                        setSprintSheetOpen(false);
                        onCompleteSprint(sprint);
                      }}
                      className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#8c7d68] px-3 text-xs font-semibold text-[#302821] dark:border-[#7a6e5f] dark:text-[#faf3e6] ${FOCUS_RING}`}
                    >
                      <FiCheckCircle className='size-3.5' aria-hidden='true' />
                      <span>Complete</span>
                    </button>
                  )}
                  {!isActive && onStartSprint && (
                    <button
                      type='button'
                      onClick={() => {
                        setSprintSheetOpen(false);
                        onStartSprint(sprint.id);
                      }}
                      className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#8c7d68] px-3 text-xs font-semibold text-[#302821] dark:border-[#7a6e5f] dark:text-[#faf3e6] ${FOCUS_RING}`}
                    >
                      Start sprint
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {creatingNewSprint ? (
            <form onSubmit={handleCreateSprintSubmit} className='rounded-2xl border border-dashed border-[#8c7d68] p-3'>
              <input
                autoFocus
                value={newSprintName}
                onChange={(event) => setNewSprintName(event.target.value)}
                placeholder='Sprint name (e.g. Sprint 13)…'
                className='min-h-[44px] w-full rounded-xl border border-[#8c7d68] bg-[#fffcf5] px-3 text-base text-[#302821] dark:border-[#7a6e5f] dark:bg-[#191a18] dark:text-[#faf3e6]'
              />
              <div className='mt-2 flex justify-end gap-2'>
                <button
                  type='button'
                  onClick={() => setCreatingNewSprint(false)}
                  className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold text-[#635648] dark:text-[#c9bbaa] ${FOCUS_RING}`}
                >
                  Cancel
                </button>
                <button
                  type='submit'
                  disabled={sprintBusy || !newSprintName.trim()}
                  className={`min-h-[44px] rounded-xl bg-[#145b43] px-4 text-xs font-bold text-white disabled:opacity-50 dark:bg-[#88dbb6] dark:text-[#191a18] ${FOCUS_RING}`}
                >
                  {sprintBusy ? 'Creating…' : 'Create'}
                </button>
              </div>
            </form>
          ) : (
            <button
              type='button'
              onClick={() => setCreatingNewSprint(true)}
              className={`flex min-h-[46px] w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#8c7d68] text-xs font-bold text-[#145b43] dark:border-[#7a6e5f] dark:text-[#88dbb6] ${FOCUS_RING}`}
            >
              <FiPlus className='size-4' aria-hidden='true' /> New Sprint
            </button>
          )}
        </div>
      </BottomSheet>

      {/* Bottom Sheet: New Epic */}
      {epicCreateOpen && (
        <BottomSheet open onClose={() => setEpicCreateOpen(false)} title='New Epic'>
          <form onSubmit={handleSaveEpic} className='space-y-3 pb-3'>
            <label className='block text-xs font-semibold text-[#635648] dark:text-[#c9bbaa]'>
              Title
              <input
                autoFocus
                value={epicTitle}
                onChange={(event) => setEpicTitle(event.target.value)}
                placeholder='Epic title…'
                className='mt-1 min-h-[46px] w-full rounded-xl border border-[#8c7d68] bg-[#fffcf5] px-3 text-base text-[#302821] placeholder:text-[#635648]/75 focus:border-[#145b43] focus:outline-none focus:ring-2 focus:ring-[#9a5a08] dark:border-[#7a6e5f] dark:bg-[#191a18] dark:text-[#faf3e6] dark:focus:ring-[#d38b30]'
              />
            </label>
            <label className='block text-xs font-semibold text-[#635648] dark:text-[#c9bbaa]'>
              Goal / description (optional)
              <input
                value={epicDescription}
                onChange={(event) => setEpicDescription(event.target.value)}
                placeholder='Strategic goal or milestone…'
                className='mt-1 min-h-[46px] w-full rounded-xl border border-[#8c7d68] bg-[#fffcf5] px-3 text-base text-[#302821] placeholder:text-[#635648]/75 focus:border-[#145b43] focus:outline-none focus:ring-2 focus:ring-[#9a5a08] dark:border-[#7a6e5f] dark:bg-[#191a18] dark:text-[#faf3e6] dark:focus:ring-[#d38b30]'
              />
            </label>
            {epicError && (
              <p role='alert' className='text-xs font-semibold text-rose-700 dark:text-rose-300'>
                {epicError}
              </p>
            )}
            <div className='flex items-center gap-2 pt-1'>
              <button
                type='button'
                onClick={() => {
                  setEpicCreateOpen(false);
                  onCreateIssueModal?.({ issueType: 'epic' });
                }}
                className={`min-h-[44px] rounded-xl border border-[#8c7d68] px-3 text-xs font-semibold text-[#8d422b] dark:border-[#7a6e5f] dark:text-[#f2b799] ${FOCUS_RING}`}
              >
                Full modal
              </button>
              <button
                type='submit'
                disabled={epicBusy || !epicTitle.trim()}
                className={`min-h-[44px] flex-1 rounded-xl bg-[#145b43] text-sm font-bold text-white disabled:opacity-50 dark:bg-[#88dbb6] dark:text-[#191a18] ${FOCUS_RING}`}
              >
                {epicBusy ? 'Saving…' : 'Create epic'}
              </button>
            </div>
          </form>
        </BottomSheet>
      )}

      {/* Bottom Sheet: Backlog Help */}
      <BottomSheet open={helpOpen} onClose={() => setHelpOpen(false)} title='Backlog planning tips'>
        <div className='space-y-3 pb-3 text-sm leading-relaxed text-[#302821] dark:text-[#faf3e6]'>
          <p>
            Swipe horizontally to view Points, Sprint, Assignee, and Priority while the Key column stays pinned. Tap any
            column header to sort, or tap Select to batch-move, assign, or reprioritize multiple issues.
          </p>
          <p className='text-xs text-[#635648] dark:text-[#c9bbaa]'>
            Tap the search icon above to filter issues, tap the active sprint label to open Sprint plan, and use the +
            button to create a new issue, epic, or sprint.
          </p>
          <button
            type='button'
            onClick={() => setHelpOpen(false)}
            className={`min-h-[44px] w-full rounded-xl bg-[#145b43] text-sm font-semibold text-white dark:bg-[#88dbb6] dark:text-[#191a18] ${FOCUS_RING}`}
          >
            Got it
          </button>
        </div>
      </BottomSheet>

      {/* Bottom Sheet: Assignee */}
      {assigneeTarget && (
        <AssigneeSheet
          issue={assigneeTarget}
          options={assigneeOptions}
          onChange={onAssigneeChange}
          onClose={() => setAssigneeTarget(null)}
        />
      )}
    </div>
  );
}
