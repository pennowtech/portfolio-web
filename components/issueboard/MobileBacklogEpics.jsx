import { useEffect, useMemo, useState } from 'react';
import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react';
import {
  FiArchive,
  FiArrowRight,
  FiCheck,
  FiCheckCircle,
  FiChevronDown,
  FiChevronRight,
  FiEdit2,
  FiExternalLink,
  FiInfo,
  FiLayers,
  FiPlus,
  FiSearch,
  FiUser,
  FiX,
  FiZap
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

const initials = (name) => {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return '';
  return (parts[0][0] + (parts[1]?.[0] || '')).toUpperCase();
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

const MobileEpicRow = ({
  issue,
  getChildren,
  expandedKeys,
  onToggleExpand,
  returnTo,
  isChild = false,
  onOpenAssignee,
  TypeIcon,
  issueKeyColorClass,
  IssueLink
}) => {
  const children = getChildren(issue);
  const isExpanded = expandedKeys.has(issue.key);
  const priDot = priorityDotClass(issue.priority);
  const keyColor = issueKeyColorClass ? issueKeyColorClass(issue.type, isChild) : 'text-[#635648] dark:text-[#c9bbaa]';
  const isDone =
    issue.status === 'Done' ||
    issue.statusCategory === 'done' ||
    String(issue.status || '').toLowerCase() === 'done' ||
    String(issue.workState || '').toLowerCase() === 'done';
  const hasChecklist =
    Number.isFinite(issue.checklistCompletedCount) &&
    Number.isFinite(issue.checklistItemCount) &&
    issue.checklistItemCount > 0;

  return (
    <>
      <article
        data-issue-row={issue.key}
        className={`flex items-center gap-2 border-b border-[#e5dccb]/75 py-2.5 pr-2.5 last:border-b-0 dark:border-[#34302b] ${
          isChild ? 'bg-[#fcf8ef]/60 pl-7 dark:bg-[#191a18]/50' : 'pl-3.5'
        } ${issue.archivedAt ? 'opacity-70' : ''}`}
      >
        <div className='min-w-0 flex-1'>
          <IssueLink
            issue={issue}
            returnTo={returnTo}
            className={`block truncate rounded-sm text-[14px] font-medium leading-snug hover:underline ${
              isDone ? 'text-[#635648] line-through dark:text-[#c9bbaa]' : 'text-[#211b15] dark:text-[#faf3e6]'
            } ${FOCUS_RING}`}
          >
            {issue.title}
          </IssueLink>
          <div className='mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-[#635648] dark:text-[#c9bbaa]'>
            <TypeIcon type={issue.type} />
            <span className={`font-semibold ${keyColor}`}>{issue.key}</span>
            <CategoryCodeCapsule issue={issue} />
            {isDone && (
              <FiCheckCircle
                className='size-3 shrink-0 text-[#145b43] dark:text-[#88dbb6]'
                title='Done'
                aria-label='Done'
              />
            )}
            {priDot && (
              <>
                <span aria-hidden='true'>·</span>
                <span
                  className={`size-1.5 shrink-0 rounded-full ${priDot}`}
                  title={`Priority: ${issue.priority}`}
                  aria-label={`Priority: ${issue.priority}`}
                />
              </>
            )}
            {hasChecklist && (
              <>
                <span aria-hidden='true'>·</span>
                <span className='tabular-nums'>
                  {issue.checklistCompletedCount}/{issue.checklistItemCount}
                </span>
              </>
            )}
            {children.length > 0 && (
              <>
                <span aria-hidden='true'>·</span>
                <button
                  type='button'
                  onClick={() => onToggleExpand(issue.key)}
                  aria-expanded={isExpanded}
                  aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${children.length} subtasks for ${issue.key}`}
                  className={`inline-flex items-center gap-0.5 rounded bg-[#f7f1e3] px-1.5 py-0.5 font-sans text-[10px] font-semibold text-[#635648] dark:bg-[#2a2926] dark:text-[#c9bbaa] ${FOCUS_RING}`}
                >
                  {isExpanded ? (
                    <FiChevronDown className='size-2.5' aria-hidden='true' />
                  ) : (
                    <FiChevronRight className='size-2.5' aria-hidden='true' />
                  )}
                  <span>{children.length}</span>
                </button>
              </>
            )}
            {issue.archivedAt && <span className='font-sans font-semibold'>· Archived</span>}
          </div>
        </div>

        {typeof issue.estimate === 'number' && (
          <span className='shrink-0 font-mono text-[11px] font-medium tabular-nums text-[#635648] dark:text-[#c9bbaa]'>
            {issue.estimate}p
          </span>
        )}
        <button
          type='button'
          onClick={() => onOpenAssignee(issue)}
          aria-label={issue.assignee ? `Assignee: ${issue.assignee}. Tap to change` : 'Unassigned. Tap to assign'}
          className={`grid size-11 -mr-1.5 shrink-0 place-items-center rounded-full ${FOCUS_RING}`}
        >
          {issue.assignee ? (
            <span className='flex size-8 items-center justify-center rounded-full bg-[#302821] text-xs font-bold leading-none text-[#faf3e6] dark:bg-[#463f37]'>
              {initials(issue.assignee)}
            </span>
          ) : (
            <span className='flex size-8 items-center justify-center rounded-full border border-dashed border-[#8c7d68] text-[#635648] dark:border-[#7a6e5f] dark:text-[#c9bbaa]'>
              <FiUser className='size-[15px]' aria-hidden='true' />
            </span>
          )}
        </button>
      </article>

      {isExpanded &&
        children.map((child) => (
          <MobileEpicRow
            key={child.key}
            issue={child}
            getChildren={getChildren}
            expandedKeys={expandedKeys}
            onToggleExpand={onToggleExpand}
            returnTo={returnTo}
            isChild
            onOpenAssignee={onOpenAssignee}
            TypeIcon={TypeIcon}
            issueKeyColorClass={issueKeyColorClass}
            IssueLink={IssueLink}
          />
        ))}
    </>
  );
};

export default function MobileBacklogEpics({
  projectKey,
  issues = [],
  allIssues,
  rollupIssues = [],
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
  onSwitchToTable,
  onCreateIssue,
  onCreateIssueModal,
  onUpdateIssue,
  onAssigneeChange,
  assigneeOptions = [],
  issueTypes = [],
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
  const [archivedExpanded, setArchivedExpanded] = useState(false);
  const [sprintSheetOpen, setSprintSheetOpen] = useState(false);
  const [epicFormMode, setEpicFormMode] = useState(null); // null | { type: 'create' } | { type: 'edit', epic }
  const [epicTitle, setEpicTitle] = useState('');
  const [epicDescription, setEpicDescription] = useState('');
  const [epicBusy, setEpicBusy] = useState(false);
  const [epicError, setEpicError] = useState('');
  const [epicActionsTarget, setEpicActionsTarget] = useState(null);
  const [addingChildFor, setAddingChildFor] = useState(null);
  const [childTitle, setChildTitle] = useState('');
  const [childBusy, setChildBusy] = useState(false);
  const [childError, setChildError] = useState('');
  const [collapsedEpics, setCollapsedEpics] = useState({});
  const [expandedChildren, setExpandedChildren] = useState(new Set());
  const [assigneeTarget, setAssigneeTarget] = useState(null);
  const [newSprintName, setNewSprintName] = useState('');
  const [creatingNewSprint, setCreatingNewSprint] = useState(false);
  const [sprintBusy, setSprintBusy] = useState(false);

  useEffect(() => {
    const openFilter = () => setFilterSheetOpen(true);
    const openEpic = () => {
      setEpicTitle('');
      setEpicDescription('');
      setEpicError('');
      setEpicFormMode({ type: 'create' });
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

  const epics = useMemo(
    () => issues.filter((iss) => iss.issueType === 'epic' || iss.type?.toLowerCase() === 'epic'),
    [issues]
  );

  const epicIdSet = useMemo(() => new Set(epics.flatMap((e) => [e.id, e.key])), [epics]);

  const childSource = useMemo(() => {
    if (filtersActive && isClauseActive(search, 'done') && Array.isArray(allIssues) && allIssues.length > 0) {
      return allIssues;
    }
    return issues;
  }, [filtersActive, search, allIssues, issues]);

  const allChildrenByParent = useMemo(() => {
    const map = new Map();
    childSource.forEach((iss) => {
      if (!iss.parentIssueId) return;
      const list = map.get(iss.parentIssueId) || [];
      list.push(iss);
      map.set(iss.parentIssueId, list);
    });
    return map;
  }, [childSource]);

  const getChildren = (parent) => {
    const byId = allChildrenByParent.get(parent.id) || [];
    const byKey = parent.key && parent.key !== parent.id ? allChildrenByParent.get(parent.key) || [] : [];
    if (byKey.length === 0) return byId;
    const seen = new Set();
    return [...byId, ...byKey].filter((child) => {
      if (child.id === parent.id || seen.has(child.id)) return false;
      seen.add(child.id);
      return true;
    });
  };

  const issueIdSet = useMemo(() => new Set(issues.flatMap((i) => [i.id, i.key])), [issues]);

  const unassignedIssues = useMemo(
    () =>
      issues.filter((iss) => {
        if (iss.archivedAt) return false;
        if (iss.issueType === 'epic' || iss.type?.toLowerCase() === 'epic') return false;
        if (!iss.parentIssueId) return true;
        return !epicIdSet.has(iss.parentIssueId) && !issueIdSet.has(iss.parentIssueId);
      }),
    [issues, epicIdSet, issueIdSet]
  );

  const archivedIssues = useMemo(
    () =>
      issues.filter((iss) => {
        if (!iss.archivedAt) return false;
        if (iss.issueType === 'epic' || iss.type?.toLowerCase() === 'epic') return false;
        if (!iss.parentIssueId) return true;
        return !epicIdSet.has(iss.parentIssueId) && !issueIdSet.has(iss.parentIssueId);
      }),
    [issues, epicIdSet, issueIdSet]
  );

  const activeSprintOverdue = Boolean(activeSprint?.endsAt && sprintTimeLabel(activeSprint.endsAt).includes('overdue'));

  const toggleExpandChild = (key) => {
    setExpandedChildren((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const openCreateEpic = () => {
    setEpicTitle('');
    setEpicDescription('');
    setEpicError('');
    setEpicFormMode({ type: 'create' });
  };

  const openEditEpic = (epic) => {
    setEpicTitle(epic.title || '');
    setEpicDescription(epic.description || '');
    setEpicError('');
    setEpicFormMode({ type: 'edit', epic });
  };

  const handleSaveEpic = async (event) => {
    event.preventDefault();
    const title = epicTitle.trim();
    if (!title || epicBusy) return;
    setEpicBusy(true);
    setEpicError('');
    try {
      if (epicFormMode?.type === 'edit') {
        await onUpdateIssue(epicFormMode.epic, { title, description: epicDescription.trim() });
      } else {
        await onCreateIssue({
          projectKey,
          issueType: 'epic',
          title,
          description: epicDescription.trim()
        });
      }
      setEpicFormMode(null);
    } catch (err) {
      setEpicError(err?.message || 'Could not save epic.');
    } finally {
      setEpicBusy(false);
    }
  };

  const handleAddChild = async (event, epic) => {
    event.preventDefault();
    const title = childTitle.trim();
    if (title.length < 3) {
      setChildError('Enter at least 3 characters.');
      return;
    }
    if (childBusy) return;
    setChildBusy(true);
    setChildError('');
    try {
      await onCreateIssue({
        projectKey,
        issueType: 'task',
        title,
        priority: 'medium',
        parentIssueId: epic.id
      });
      setChildTitle('');
      setAddingChildFor(null);
    } catch (err) {
      setChildError(err?.message || 'Could not create issue.');
    } finally {
      setChildBusy(false);
    }
  };

  const openSprints = useMemo(() => sprints.filter((s) => s.state === 'active' || s.state === 'planned'), [sprints]);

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

  return (
    <div className='relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[#fcf8ef] dark:bg-[#191a18]'>
      {/* 1. Slim Summary Strip + Epics/Table Switcher + Info */}
      <div className='flex h-[44px] shrink-0 items-center justify-between gap-1.5 px-3'>
        <p className='min-w-0 flex-1 truncate text-xs text-[#635648] dark:text-[#c9bbaa]'>
          <span className='font-semibold tabular-nums text-[#211b15] dark:text-[#faf3e6]'>
            {readyBacklogCount} ready
          </span>
          {activeSprint ? (
            <>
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
                {activeSprint.name}
                {activeSprint.endsAt ? ` · ${sprintTimeLabel(activeSprint.endsAt)}` : ''}
              </button>
            </>
          ) : (
            <>
              <span className='mx-1' aria-hidden='true'>
                ·
              </span>
              <button
                type='button'
                onClick={() => {
                  setCreatingNewSprint(false);
                  setSprintSheetOpen(true);
                }}
                className={`inline rounded-sm underline decoration-dotted underline-offset-2 text-[#635648] dark:text-[#c9bbaa] ${FOCUS_RING}`}
              >
                Sprints
              </button>
            </>
          )}
        </p>
        <div className='flex shrink-0 items-center gap-0.5'>
          <div className='flex shrink-0 items-center rounded-full bg-[#f7f1e3] p-[3px] dark:bg-[#2a2926]'>
            <button
              type='button'
              aria-pressed='true'
              className={`whitespace-nowrap rounded-full bg-[#145b43] px-3 py-1 text-[11px] font-bold text-white dark:bg-[#88dbb6] dark:text-[#191a18] ${FOCUS_RING}`}
            >
              Epics
            </button>
            <button
              type='button'
              onClick={onSwitchToTable}
              aria-pressed='false'
              className={`whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-semibold text-[#635648] hover:text-[#211b15] dark:text-[#c9bbaa] dark:hover:text-[#faf3e6] ${FOCUS_RING}`}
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

      {/* Active filter strip (only visible when filters are active) */}
      {filtersActive && (
        <div className='flex shrink-0 flex-wrap items-center gap-1.5 border-b border-[#e5dccb] bg-[#f7f1e3]/55 px-3 py-1.5 dark:border-[#34302b] dark:bg-[#21221f]/60'>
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

      {/* 2. Scrollable Soft Paper Epic Cards */}
      <div className='min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 pb-6 pt-1'>
        {epics.length === 0 && unassignedIssues.length === 0 && archivedIssues.length === 0 ? (
          <div className='rounded-2xl border border-[#d38b30]/40 bg-[#fdf7eb] p-6 text-center dark:border-[#d38b30]/35 dark:bg-[#28241d]'>
            <p className='text-sm font-semibold text-[#302821] dark:text-[#faf3e6]'>
              {filtersActive ? 'No backlog issues match these filters.' : 'Start your backlog'}
            </p>
            {filtersActive ? (
              <button
                type='button'
                onClick={onClearFilters}
                className={`mt-3 inline-flex min-h-[44px] items-center rounded-xl border border-[#8c7d68] px-4 text-sm font-semibold text-[#302821] dark:border-[#7a6e5f] dark:text-[#faf3e6] ${FOCUS_RING}`}
              >
                Clear filters
              </button>
            ) : (
              <button
                type='button'
                onClick={openCreateEpic}
                className={`mt-3 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#8d422b] px-4 text-sm font-bold text-white ${FOCUS_RING}`}
              >
                <FiPlus className='size-4' aria-hidden='true' /> Create Epic
              </button>
            )}
          </div>
        ) : null}

        {epics.map((epic) => {
          const isCollapsed = Boolean(collapsedEpics[epic.id]);
          const children = issues.filter(
            (iss) => (iss.parentIssueId === epic.id || iss.parentIssueId === epic.key) && iss.id !== epic.id
          );
          const rollupChildren = rollupIssues.filter(
            (item) => (item.parentIssueId === epic.id || item.parentIssueId === epic.key) && item.id !== epic.id
          );
          const doneCount = rollupChildren.filter(
            (c) =>
              c.status === 'Done' ||
              c.statusCategory === 'done' ||
              String(c.status || '').toLowerCase() === 'done' ||
              ['done', 'rejected'].includes(String(c.workState || '').toLowerCase())
          ).length;
          const pct = rollupChildren.length > 0 ? Math.round((doneCount / rollupChildren.length) * 100) : 0;
          const isAdding = addingChildFor === epic.id;

          return (
            <section
              key={epic.id}
              className='overflow-hidden rounded-2xl border border-[#d38b30]/40 bg-[#fdf7eb] dark:border-[#d38b30]/35 dark:bg-[#28241d]'
            >
              {/* Soft Paper Epic Card Header */}
              <div className='px-3.5 pb-2.5 pt-3'>
                <div className='flex items-center gap-2'>
                  <span className='grid size-5 shrink-0 place-items-center rounded bg-[#d38b30]/18 text-[#8d422b] dark:text-[#f2b799]'>
                    <FiZap className='size-3' aria-hidden='true' />
                  </span>
                  <span className='font-mono text-[10px] font-bold tracking-wide text-[#8d422b] dark:text-[#f2b799]'>
                    {epic.key} · EPIC
                  </span>
                  <button
                    type='button'
                    onClick={() => setEpicActionsTarget(epic)}
                    aria-label={`Actions for epic ${epic.key}`}
                    className={`ml-auto rounded px-1 py-0.5 font-mono text-[10px] font-bold tabular-nums text-[#635648] hover:text-[#302821] dark:text-[#c9bbaa] dark:hover:text-[#faf3e6] ${FOCUS_RING}`}
                  >
                    {pct}% · {doneCount}/{rollupChildren.length}
                  </button>
                  <button
                    type='button'
                    onClick={() => setCollapsedEpics((prev) => ({ ...prev, [epic.id]: !prev[epic.id] }))}
                    aria-expanded={!isCollapsed}
                    aria-label={isCollapsed ? `Expand ${epic.key}` : `Collapse ${epic.key}`}
                    className={`-mr-1.5 grid size-7 shrink-0 place-items-center rounded-full text-[#635648] dark:text-[#c9bbaa] ${FOCUS_RING}`}
                  >
                    <FiChevronDown
                      aria-hidden='true'
                      className={`size-[14px] transition-transform ${isCollapsed ? '-rotate-90' : ''}`}
                    />
                  </button>
                </div>

                <IssueLink
                  issue={epic}
                  returnTo={returnTo}
                  className={`mt-1 block truncate rounded-sm text-[14.5px] font-bold text-[#7a3722] hover:underline dark:text-[#f9d6bc] ${FOCUS_RING}`}
                >
                  {epic.title}
                </IssueLink>
                {epic.description && (
                  <p className='mt-0.5 line-clamp-1 text-xs text-[#635648] dark:text-[#c9bbaa]'>{epic.description}</p>
                )}
                <div className='mt-2 h-[3px] w-full overflow-hidden rounded-full bg-[#e5dccb] dark:bg-[#3c3630]'>
                  <div
                    className='h-full rounded-full bg-[#8d422b] transition-[width] duration-300 dark:bg-[#f2b799]'
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>

              {/* Card Body — Uniform Compact Issue Rows */}
              {!isCollapsed && (
                <div className='border-t border-[#e5dccb]/80 bg-[#fffcf5] dark:border-[#463f37] dark:bg-[#21221f]'>
                  {isAdding && (
                    <form
                      onSubmit={(event) => handleAddChild(event, epic)}
                      className='border-b border-[#e5dccb] bg-[#fcf8ef] p-3 dark:border-[#34302b] dark:bg-[#191a18]'
                    >
                      <input
                        autoFocus
                        disabled={childBusy}
                        value={childTitle}
                        onChange={(event) => {
                          setChildTitle(event.target.value);
                          setChildError('');
                        }}
                        placeholder={`New issue in ${epic.key}…`}
                        aria-label={`New issue title in ${epic.key}`}
                        className='min-h-[44px] w-full rounded-lg border border-[#8c7d68] bg-[#fffcf5] px-3 text-base text-[#302821] placeholder:text-[#635648]/75 focus:border-[#145b43] focus:outline-none focus:ring-2 focus:ring-[#9a5a08] dark:border-[#7a6e5f] dark:bg-[#21221f] dark:text-[#faf3e6] dark:placeholder:text-[#c9bbaa]/75 dark:focus:ring-[#d38b30]'
                      />
                      {childError && (
                        <p role='alert' className='mt-1 text-xs font-semibold text-rose-700 dark:text-rose-300'>
                          {childError}
                        </p>
                      )}
                      <div className='mt-2 flex items-center justify-end gap-2'>
                        <button
                          type='button'
                          onClick={() => {
                            setAddingChildFor(null);
                            setChildError('');
                          }}
                          className={`min-h-[44px] rounded-lg px-3 text-xs font-semibold text-[#635648] dark:text-[#c9bbaa] ${FOCUS_RING}`}
                        >
                          Cancel
                        </button>
                        <button
                          type='submit'
                          disabled={childBusy}
                          className={`min-h-[44px] rounded-lg bg-[#145b43] px-4 text-xs font-bold text-white disabled:opacity-50 dark:bg-[#88dbb6] dark:text-[#191a18] ${FOCUS_RING}`}
                        >
                          {childBusy ? 'Adding…' : 'Add'}
                        </button>
                      </div>
                    </form>
                  )}

                  {children.length === 0 && !isAdding ? (
                    <div className='flex items-center justify-between px-3.5 py-2.5 text-xs text-[#635648] dark:text-[#c9bbaa]'>
                      <span className='italic'>
                        {filtersActive && rollupChildren.length > 0
                          ? 'No matching issues in this epic.'
                          : 'No linked issues yet.'}
                      </span>
                      <button
                        type='button'
                        onClick={() => {
                          setAddingChildFor(epic.id);
                          setChildTitle('');
                        }}
                        className={`min-h-[36px] shrink-0 font-semibold text-[#145b43] dark:text-[#88dbb6] ${FOCUS_RING}`}
                      >
                        + Add issue
                      </button>
                    </div>
                  ) : (
                    children.map((child) => (
                      <MobileEpicRow
                        key={child.key}
                        issue={child}
                        getChildren={getChildren}
                        expandedKeys={expandedChildren}
                        onToggleExpand={toggleExpandChild}
                        returnTo={returnTo}
                        onOpenAssignee={setAssigneeTarget}
                        TypeIcon={TypeIcon}
                        issueKeyColorClass={issueKeyColorClass}
                        IssueLink={IssueLink}
                      />
                    ))
                  )}
                </div>
              )}
            </section>
          );
        })}

        {/* Unassigned (non-epic) issues */}
        {unassignedIssues.length > 0 && (
          <section className='overflow-hidden rounded-2xl border border-[#dfd7c8] bg-[#f7f1e3]/75 dark:border-[#463f37] dark:bg-[#21221f]/80'>
            <div className='flex items-center justify-between px-3.5 py-2.5'>
              <span className='inline-flex items-center gap-1.5 text-xs font-bold text-[#635648] dark:text-[#c9bbaa]'>
                <FiLayers className='size-3.5' aria-hidden='true' />
                Unassigned ({unassignedIssues.length})
              </span>
            </div>
            <div className='border-t border-[#e5dccb]/80 bg-[#fffcf5] dark:border-[#463f37] dark:bg-[#21221f]'>
              {unassignedIssues.map((iss) => (
                <MobileEpicRow
                  key={iss.key}
                  issue={iss}
                  getChildren={getChildren}
                  expandedKeys={expandedChildren}
                  onToggleExpand={toggleExpandChild}
                  returnTo={returnTo}
                  onOpenAssignee={setAssigneeTarget}
                  TypeIcon={TypeIcon}
                  issueKeyColorClass={issueKeyColorClass}
                  IssueLink={IssueLink}
                />
              ))}
            </div>
          </section>
        )}
        {/* Archived (non-epic) issues */}
        {archivedIssues.length > 0 && (
          <section className='overflow-hidden rounded-2xl border border-[#dfd7c8] bg-[#f7f1e3]/55 dark:border-[#463f37] dark:bg-[#21221f]/60'>
            <button
              type='button'
              onClick={() => setArchivedExpanded((prev) => !prev)}
              aria-expanded={archivedExpanded}
              className={`flex min-h-[44px] w-full items-center justify-between px-3.5 py-2.5 text-left ${FOCUS_RING}`}
            >
              <span className='inline-flex items-center gap-1.5 text-xs font-bold text-[#635648] dark:text-[#c9bbaa]'>
                <FiArchive className='size-3.5' aria-hidden='true' />
                Archived ({archivedIssues.length})
              </span>
              <FiChevronDown
                aria-hidden='true'
                className={`size-[14px] text-[#635648] transition-transform dark:text-[#c9bbaa] ${
                  archivedExpanded ? '' : '-rotate-90'
                }`}
              />
            </button>
            {archivedExpanded && (
              <div className='border-t border-[#e5dccb]/80 bg-[#fffcf5] dark:border-[#463f37] dark:bg-[#21221f]'>
                {archivedIssues.map((iss) => (
                  <MobileEpicRow
                    key={iss.key}
                    issue={iss}
                    getChildren={getChildren}
                    expandedKeys={expandedChildren}
                    onToggleExpand={toggleExpandChild}
                    returnTo={returnTo}
                    onOpenAssignee={setAssigneeTarget}
                    TypeIcon={TypeIcon}
                    issueKeyColorClass={issueKeyColorClass}
                    IssueLink={IssueLink}
                  />
                ))}
              </div>
            )}
          </section>
        )}
      </div>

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

      {/* Bottom Sheet: Sprint Plan */}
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
            const sprintIssues = issues.filter((i) => i.sprintId === sprint.id && !i.archivedAt);
            const pts = sprintIssues.reduce((acc, i) => acc + (Number(i.estimate ?? i.storyPoints) || 0), 0);
            const isActive = sprint.state === 'active';
            return (
              <div
                key={sprint.id}
                className='rounded-2xl border border-[#dfd7c8] bg-[#fffcf5] p-3 dark:border-[#463f37] dark:bg-[#191a18]'
              >
                <div className='flex items-center justify-between gap-2'>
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

      {/* Bottom Sheet: Epic Actions */}
      {epicActionsTarget && (
        <BottomSheet
          open
          onClose={() => setEpicActionsTarget(null)}
          title={epicActionsTarget.key}
          subtitle={epicActionsTarget.title}
        >
          <div className='divide-y divide-[#e5dccb]/80 pb-2 dark:divide-[#34302b]'>
            <button
              type='button'
              onClick={() => {
                const epic = epicActionsTarget;
                setEpicActionsTarget(null);
                setCollapsedEpics((prev) => ({ ...prev, [epic.id]: false }));
                setAddingChildFor(epic.id);
                setChildTitle('');
              }}
              className={`flex min-h-[52px] w-full items-center gap-3 text-left text-[15px] font-medium ${FOCUS_RING}`}
            >
              <FiPlus className='size-5 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />
              <span>Add issue to epic</span>
            </button>
            <button
              type='button'
              onClick={() => {
                const epic = epicActionsTarget;
                setEpicActionsTarget(null);
                openEditEpic(epic);
              }}
              className={`flex min-h-[52px] w-full items-center gap-3 text-left text-[15px] font-medium ${FOCUS_RING}`}
            >
              <FiEdit2 className='size-5 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />
              <span>Edit epic title &amp; goal</span>
            </button>
            <IssueLink
              issue={epicActionsTarget}
              returnTo={returnTo}
              className={`flex min-h-[52px] w-full items-center gap-3 text-[15px] font-medium text-[#302821] dark:text-[#faf3e6] ${FOCUS_RING}`}
            >
              <FiExternalLink className='size-5 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />
              <span>Open epic details</span>
            </IssueLink>
          </div>
        </BottomSheet>
      )}

      {/* Bottom Sheet: Create / Edit Epic */}
      {epicFormMode && (
        <BottomSheet
          open
          onClose={() => setEpicFormMode(null)}
          title={epicFormMode.type === 'edit' ? `Edit ${epicFormMode.epic.key}` : 'New Epic'}
        >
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
              {epicFormMode.type === 'create' && (
                <button
                  type='button'
                  onClick={() => {
                    setEpicFormMode(null);
                    onCreateIssueModal?.({ issueType: 'epic' });
                  }}
                  className={`min-h-[44px] rounded-xl border border-[#8c7d68] px-3 text-xs font-semibold text-[#8d422b] dark:border-[#7a6e5f] dark:text-[#f2b799] ${FOCUS_RING}`}
                >
                  Full modal
                </button>
              )}
              <button
                type='submit'
                disabled={epicBusy || !epicTitle.trim()}
                className={`min-h-[44px] flex-1 rounded-xl bg-[#145b43] text-sm font-bold text-white disabled:opacity-50 dark:bg-[#88dbb6] dark:text-[#191a18] ${FOCUS_RING}`}
              >
                {epicBusy ? 'Saving…' : epicFormMode.type === 'edit' ? 'Save epic' : 'Create epic'}
              </button>
            </div>
          </form>
        </BottomSheet>
      )}

      {/* Bottom Sheet: Backlog Help */}
      <BottomSheet open={helpOpen} onClose={() => setHelpOpen(false)} title='Backlog planning tips'>
        <div className='space-y-3 pb-3 text-sm leading-relaxed text-[#302821] dark:text-[#faf3e6]'>
          <p>
            Choose a sprint on an issue to queue it. Categories group related work; epics collect issues under a shared
            goal. Use Table or Bulk view for moves or assignments across several issues. Open Sprint plan to review or
            complete an overdue sprint. Undo appears after a change.
          </p>
          <p className='text-xs text-[#635648] dark:text-[#c9bbaa]'>
            Tap the search icon in the top bar to search, filter with expressions, or sort issues. Archived issues live
            in their own collapsible section below Unassigned.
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
