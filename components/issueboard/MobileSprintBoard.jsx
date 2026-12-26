import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react';
import {
  FiArrowRight,
  FiCheck,
  FiCheckCircle,
  FiCheckSquare,
  FiChevronDown,
  FiClock,
  FiExternalLink,
  FiFlag,
  FiInfo,
  FiMoreHorizontal,
  FiPlus,
  FiSearch,
  FiSliders,
  FiUser,
  FiX
} from 'react-icons/fi';
import { FOCUS_RING } from './IssueboardShell';
import { CategoryCodeCapsule } from './CategoryCodeCapsule';
import { workspaceHref } from '@utils/issueboardNavigation';

const PARENT_STATES = ['Active', 'Approved', 'Blocked', 'Done', 'Rejected'];

const STATE_META = {
  Approved: { dot: 'bg-emerald-600 dark:bg-emerald-400', label: 'Approved' },
  Active: { dot: 'bg-amber-600 dark:bg-amber-400', label: 'Active' },
  Blocked: { dot: 'bg-[#9f1239] dark:bg-[#fda4af]', label: 'Blocked' },
  Done: { dot: 'bg-[#145b43] dark:bg-[#88dbb6]', label: 'Done' },
  Rejected: { dot: 'bg-[#635648] dark:bg-[#c9bbaa]', label: 'Rejected' }
};

const compactLaneLabel = (name) => {
  const raw = String(name || '').trim();
  const lower = raw.toLowerCase();
  if (lower === 'in progress') return 'In prog';
  if (lower === 'review' || lower === 'in review') return 'Rev';
  if (lower === 'to do' || lower === 'todo') return 'To do';
  if (lower === 'done' || lower === 'completed') return 'Done';
  if (raw.length > 7) return raw.slice(0, 7);
  return raw;
};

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

const ChecklistSheet = ({ issue, readOnly, useBoardChecklist, onClose }) => {
  const checklist = useBoardChecklist(issue.key, issue.checklistCount, issue.checklistLinkedItems);
  const loadedRef = useRef(false);

  useEffect(() => {
    if (!loadedRef.current && issue.checklistCount > 0 && checklist.items === null) {
      loadedRef.current = true;
      checklist.load();
    }
  }, [issue.checklistCount, checklist]);

  const items = checklist.items;
  const doneCount = items?.filter((item) => item.isComplete).length ?? issue.checklistCompletedCount ?? 0;
  const totalCount = items?.length ?? issue.checklistItemCount ?? 0;
  const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  return (
    <BottomSheet open onClose={onClose} title='Checklist' subtitle={`${issue.key} · ${issue.title}`}>
      {totalCount > 0 && (
        <div className='mb-3 flex items-center gap-3'>
          <div className='h-1.5 flex-1 overflow-hidden rounded-full bg-[#e5dccb] dark:bg-[#34302b]'>
            <div
              className='h-full rounded-full bg-[#145b43] transition-[width] duration-200 dark:bg-[#88dbb6]'
              style={{ width: `${pct}%` }}
            />
          </div>
          <span className='shrink-0 font-mono text-xs font-semibold tabular-nums text-[#635648] dark:text-[#c9bbaa]'>
            {doneCount}/{totalCount}
          </span>
        </div>
      )}

      {checklist.loading && (
        <p role='status' className='py-6 text-center text-sm text-[#635648] dark:text-[#c9bbaa]'>
          Loading checklist…
        </p>
      )}
      {checklist.busy && (
        <p role='status' className='sr-only'>
          Saving checklist…
        </p>
      )}
      {checklist.error && (
        <div
          role='alert'
          className='mb-3 rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200'
        >
          <p>{checklist.error}</p>
          <button
            type='button'
            onClick={checklist.retry}
            className={`mt-2 inline-flex min-h-[44px] items-center rounded-lg border border-current/30 px-3 text-xs font-bold ${FOCUS_RING}`}
          >
            Retry
          </button>
        </div>
      )}
      {items?.length === 0 && !checklist.loading && !checklist.error && (
        <p className='py-6 text-center text-sm text-[#635648] dark:text-[#c9bbaa]'>No checklist items yet.</p>
      )}
      <ul
        className='divide-y divide-[#e5dccb]/80 pb-2 dark:divide-[#34302b]'
        aria-busy={checklist.loading || checklist.busy}
      >
        {(items || []).map((item) => (
          <li key={item.id}>
            <label className='flex min-h-[50px] cursor-pointer items-center gap-3 py-2.5'>
              <input
                type='checkbox'
                checked={Boolean(item.isComplete)}
                disabled={readOnly || checklist.busy}
                onChange={() => {
                  if (!readOnly) checklist.toggle(item);
                }}
                className={`size-5 shrink-0 rounded border-[#635648] accent-[#145b43] disabled:opacity-50 dark:border-[#c9bbaa] dark:accent-[#88dbb6] ${FOCUS_RING}`}
              />
              <span
                className={`min-w-0 flex-1 break-words text-[15px] leading-snug ${
                  item.isComplete
                    ? 'line-through text-[#635648] dark:text-[#c9bbaa]'
                    : 'text-[#302821] dark:text-[#faf3e6]'
                }`}
              >
                {item.body}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </BottomSheet>
  );
};

const AssigneeSheet = ({ issue, options = [], onChange, readOnly, onClose }) => {
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [customConfirm, setCustomConfirm] = useState(null);

  const filtered = options.filter((name) => name.toLowerCase().includes(search.trim().toLowerCase()));
  const trimmed = search.trim();
  const exactMatch = options.some((name) => name.toLowerCase() === trimmed.toLowerCase());

  const apply = async (value) => {
    if (busy || readOnly) return;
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
      setError(err?.message || 'Could not update assignee. Try again.');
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
          disabled={busy || readOnly}
          onClick={() => apply(null)}
          className={`flex min-h-[50px] w-full items-center gap-3 py-2 text-left text-[15px] disabled:opacity-60 ${FOCUS_RING}`}
        >
          <span className='grid size-8 shrink-0 place-items-center rounded-full border border-dashed border-[#756757] text-[#635648] dark:border-[#8f8272] dark:text-[#c9bbaa]'>
            <FiUser className='size-4' aria-hidden='true' />
          </span>
          <span className='flex-1 font-medium text-[#302821] dark:text-[#faf3e6]'>Unassigned</span>
          {!issue.assignee && <FiCheck className='size-5 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />}
        </button>

        {filtered.map((name) => {
          const active = issue.assignee === name;
          return (
            <button
              key={name}
              type='button'
              disabled={busy || readOnly}
              onClick={() => apply(name)}
              className={`flex min-h-[50px] w-full items-center gap-3 py-2 text-left text-[15px] disabled:opacity-60 ${FOCUS_RING}`}
            >
              <span className='grid size-8 shrink-0 place-items-center rounded-full bg-[#302821] text-xs font-semibold text-[#faf3e6] dark:bg-[#145b43]'>
                {initials(name)}
              </span>
              <span className='min-w-0 flex-1 truncate font-medium text-[#302821] dark:text-[#faf3e6]'>{name}</span>
              {active && <FiCheck className='size-5 shrink-0 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />}
            </button>
          );
        })}

        {trimmed && !exactMatch && !readOnly && (
          <div className='pt-3'>
            {customConfirm ? (
              <div className='rounded-xl border border-[#dfd7c8] bg-[#f7f1e3] p-3 dark:border-[#463f37] dark:bg-[#191a18]'>
                <p className='text-sm text-[#302821] dark:text-[#faf3e6]'>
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

// 1:1 Ultra-Compact Linear/Things Mobile Triage Task Row
const TriageTaskRow = ({
  issue,
  rawIssue,
  readOnly,
  movePending,
  moveFailure,
  selectionMode,
  selected,
  onSelect,
  onMove,
  onRefresh,
  onDismissMoveFailure,
  onOpenChecklist,
  onOpenAssignee,
  onOpenStatusPicker,
  TypeIcon,
  issueKeyColorClass,
  IssueLink,
  returnTo
}) => {
  const isDone = issue.statusCategory === 'done' || String(issue.status || '').toLowerCase() === 'done';
  const isInProgress =
    issue.statusCategory === 'in_progress' ||
    String(issue.status || '')
      .toLowerCase()
      .includes('progress');
  const hasChecklist = issue.checklistCount > 0;
  const doneCount = issue.checklistCompletedCount;
  const totalCount = issue.checklistItemCount;
  const hasProgress = Number.isFinite(doneCount) && Number.isFinite(totalCount);
  const priDot = priorityDotClass(issue.priority);
  const keyColor = issueKeyColorClass ? issueKeyColorClass(issue.type, true) : 'text-[#635648] dark:text-[#c9bbaa]';

  const handleStatusCircleTap = () => {
    if (readOnly || movePending) return;
    if (selectionMode) {
      onSelect(issue.key);
      return;
    }
    onOpenStatusPicker(rawIssue, issue);
  };

  return (
    <article
      data-board-issue={issue.key}
      className={`border-b border-[#e5dccb] transition-colors dark:border-[#34302b] ${
        selected
          ? 'bg-[#145b43]/10 dark:bg-[#88dbb6]/12'
          : 'bg-[#fcf8ef] hover:bg-[#f7f1e3]/50 dark:bg-[#191a18] dark:hover:bg-[#21221f]/60'
      }`}
    >
      <div className='flex items-start py-1.5 pl-1 pr-3'>
        {/* Left 44×44 circular status button — opens Status picker sheet */}
        <button
          type='button'
          role={selectionMode ? 'checkbox' : undefined}
          aria-checked={selectionMode ? selected : undefined}
          disabled={movePending || (!selectionMode && readOnly)}
          onClick={handleStatusCircleTap}
          aria-label={
            selectionMode ? `Select ${issue.key}` : `Change status for ${issue.key} (currently ${issue.status})`
          }
          className={`-mt-[2px] grid size-11 shrink-0 place-items-center rounded-full disabled:cursor-default ${FOCUS_RING}`}
        >
          {selectionMode ? (
            <span
              className={`grid size-[18px] place-items-center rounded-full border-2 transition ${
                selected
                  ? 'border-[#145b43] bg-[#145b43] text-white dark:border-[#88dbb6] dark:bg-[#88dbb6] dark:text-[#191a18]'
                  : 'border-[#8c7d68] dark:border-[#7a6e5f]'
              }`}
            >
              {selected && <FiCheck className='size-[10px]' aria-hidden='true' />}
            </span>
          ) : isDone ? (
            <span className='grid size-[18px] place-items-center rounded-full bg-[#145b43] text-white dark:bg-[#88dbb6] dark:text-[#191a18]'>
              <FiCheck className='size-[10px]' aria-hidden='true' />
            </span>
          ) : isInProgress ? (
            <span className='grid size-[18px] place-items-center rounded-full border-2 border-[#145b43]/75 bg-[#fcf8ef] dark:border-[#88dbb6]/80 dark:bg-[#191a18]'>
              <FiClock className='size-[10px] text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />
            </span>
          ) : (
            <span className='size-[18px] rounded-full border-2 border-[#8c7d68] transition hover:border-[#145b43] dark:border-[#7a6e5f] dark:hover:border-[#88dbb6]' />
          )}
        </button>

        {/* Middle 2-line task stack */}
        <div className='min-w-0 flex-1 pb-2.5 pr-2 pt-1.5'>
          {selectionMode ? (
            <button
              type='button'
              disabled={movePending}
              onClick={() => onSelect(issue.key)}
              className={`block w-full truncate text-left text-[14.5px] font-medium leading-snug tracking-tight text-[#211b15] dark:text-[#faf3e6] ${FOCUS_RING}`}
            >
              {issue.title}
            </button>
          ) : (
            <IssueLink
              issue={issue}
              returnTo={returnTo}
              className={`block truncate rounded-sm text-[14.5px] font-medium leading-snug tracking-tight hover:underline ${
                isDone ? 'text-[#635648] line-through dark:text-[#c9bbaa]' : 'text-[#211b15] dark:text-[#faf3e6]'
              } ${FOCUS_RING}`}
            >
              {issue.title}
            </IssueLink>
          )}

          {/* Uniform meta line with real issue TypeIcon + colored 10px mono key + priority dot + checklist */}
          <div className='mt-1 flex items-center gap-1.5 font-mono text-[10px] text-[#635648] dark:text-[#c9bbaa]'>
            <TypeIcon type={issue.type} />
            <span className={`font-semibold ${keyColor}`}>{issue.key}</span>
            <CategoryCodeCapsule issue={issue} readOnly={readOnly || selectionMode} />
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
                <button
                  type='button'
                  data-checklist-toggle
                  onClick={() => onOpenChecklist(issue)}
                  className={`inline-flex items-center gap-1 rounded font-mono text-[10px] tabular-nums text-[#635648] hover:text-[#145b43] dark:text-[#c9bbaa] dark:hover:text-[#88dbb6] ${FOCUS_RING}`}
                  aria-label={`Open checklist for ${issue.key}`}
                >
                  <FiCheckSquare className='size-[10px] shrink-0' aria-hidden='true' />
                  <span>{hasProgress ? `${doneCount}/${totalCount}` : '0'}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Right: compact 11px mono points + larger 32px avatar circle (44px hit target) */}
        <div className='flex shrink-0 items-center gap-1 pt-0.5'>
          {typeof issue.estimate === 'number' && (
            <span className='font-mono text-[11px] font-medium tabular-nums text-[#635648] dark:text-[#c9bbaa]'>
              {issue.estimate}p
            </span>
          )}
          <button
            type='button'
            disabled={readOnly || movePending}
            onClick={() => onOpenAssignee(rawIssue, issue)}
            aria-label={issue.assignee ? `Assignee: ${issue.assignee}. Tap to change` : 'Unassigned. Tap to assign'}
            className={`-mr-1.5 grid size-11 shrink-0 place-items-center rounded-full disabled:cursor-default ${FOCUS_RING}`}
          >
            {issue.assignee ? (
              <span className='flex size-8 items-center justify-center rounded-full bg-[#302821] text-xs font-bold leading-none text-[#faf3e6] dark:bg-[#463f37]'>
                {initials(issue.assignee)}
              </span>
            ) : (
              <span className='flex size-8 items-center justify-center rounded-full border border-dashed border-[#8c7d68] text-[#635648] dark:border-[#7a6e5f] dark:text-[#c9bbaa]'>
                <FiUser className='size-4' aria-hidden='true' />
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Inline move failure recovery */}
      {moveFailure && (
        <div
          role={moveFailure.refreshed ? 'status' : 'alert'}
          className={`mx-3 mb-2.5 rounded-xl border p-2.5 text-xs ${
            moveFailure.refreshed
              ? 'border-[#145b43]/35 bg-[#145b43]/10 text-[#145b43] dark:border-[#88dbb6]/35 dark:bg-[#88dbb6]/10 dark:text-[#88dbb6]'
              : 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200'
          }`}
        >
          <p>
            {moveFailure.refreshed
              ? `Refreshed. Retry moving to ${moveFailure.statusName}.`
              : moveFailure.reason || `Could not move to ${moveFailure.statusName}.`}
          </p>
          <div className='mt-2 flex flex-wrap gap-2'>
            <button
              type='button'
              disabled={movePending}
              onClick={() => onMove(rawIssue, moveFailure.statusId)}
              className={`min-h-[44px] rounded-lg border border-current/30 px-3 font-semibold ${FOCUS_RING}`}
            >
              Retry
            </button>
            <button
              type='button'
              onClick={() => onRefresh(issue.key)}
              className={`min-h-[44px] rounded-lg border border-current/30 px-3 font-semibold ${FOCUS_RING}`}
            >
              Refresh
            </button>
            <button
              type='button'
              onClick={() => onDismissMoveFailure(issue.key)}
              className={`min-h-[44px] px-2 font-medium underline ${FOCUS_RING}`}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
    </article>
  );
};

export default function MobileSprintBoard({
  returnTo,
  project,
  targetSprint,
  activeSprint,
  isClosedSprint,
  isPlannedSprint,
  sprintStatuses = [],
  mobileStatus,
  onSelectMobileStatus,
  parentIssues = [],
  activeIssues = [],
  visibleChildren = {},
  filtersActive,
  search,
  onSearchChange,
  typeFilter,
  onTypeChange,
  priorityFilter,
  onPriorityChange,
  assigneeFilter,
  onAssigneeChange,
  availableAssignees = [],
  issueTypes = [],
  priorities = [],
  onClearFilters,
  onSelectSprint,
  onCompleteSprint,
  collapsedPods = {},
  onTogglePod,
  movePendingKeys,
  moveFailures = {},
  onDismissMoveFailure,
  onRefreshIssue,
  onMoveSubtask,
  onAssigneeChangeIssue,
  onParentStateChange,
  assigneeOptions = [],
  quickCreateParent,
  setQuickCreateParent,
  quickTitle,
  setQuickTitle,
  onCreateSubtask,
  quickCreateBusy,
  selectionMode,
  setSelectionMode,
  selectedIssueKeys,
  setSelectedIssueKeys,
  onToggleSelect,
  onMoveSelected,
  moveNotice,
  moveDestination,
  undoMove,
  onUndo,
  onDismissUndoConflict,
  undoConflict,
  moveError,
  sprintAssignmentRetry,
  onRetrySprintAssignment,
  hasSubtasks,
  displayParent,
  toDisplayIssue,
  boardParentWorkState,
  useBoardChecklist,
  TypeIcon,
  issueKeyColorClass,
  IssueLink,
  sprintTimeLabel,
  formatSprintDates
}) {
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [showOtherParents, setShowOtherParents] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [statusTarget, setStatusTarget] = useState(null);
  const [dismissedNotice, setDismissedNotice] = useState('');
  const [checklistIssue, setChecklistIssue] = useState(null);
  const [assigneeTarget, setAssigneeTarget] = useState(null);
  const [parentActionsTarget, setParentActionsTarget] = useState(null);
  const [parentStateTarget, setParentStateTarget] = useState(null);
  const [parentStateBusy, setParentStateBusy] = useState(false);
  const listRef = useRef(null);

  useEffect(() => {
    if (moveNotice) setDismissedNotice('');
  }, [moveNotice]);

  useEffect(() => {
    const open = () => setFilterSheetOpen(true);
    window.addEventListener('issueboard:open-board-filter', open);
    return () => window.removeEventListener('issueboard:open-board-filter', open);
  }, []);

  const activeLane = useMemo(
    () => sprintStatuses.find((st) => st.id === mobileStatus) || sprintStatuses[0] || null,
    [sprintStatuses, mobileStatus]
  );

  const progressStats = useMemo(() => {
    const subtasks = activeIssues.filter((i) => i.parentIssueId);
    const pool = subtasks.length > 0 ? subtasks : activeIssues;
    const done = pool.filter(
      (i) => i.status?.category === 'done' || String(i.status?.name || '').toLowerCase() === 'done'
    ).length;
    const total = pool.length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    return { done, total, pct };
  }, [activeIssues]);

  const laneCounts = useMemo(() => {
    const counts = {};
    const allVisible = parentIssues.flatMap((parent) => visibleChildren[parent.id] || []);
    sprintStatuses.forEach((st) => {
      counts[st.id] = allVisible.filter((task) => task.status?.id === st.id).length;
    });
    return counts;
  }, [parentIssues, visibleChildren, sprintStatuses]);

  const { parentsInLane, otherParents } = useMemo(() => {
    if (!hasSubtasks || !activeLane) return { parentsInLane: parentIssues, otherParents: [] };
    const inLane = [];
    const other = [];
    parentIssues.forEach((parent) => {
      const children = (visibleChildren[parent.id] || []).filter((child) => child.status?.id === activeLane.id);
      const parentInThisLane = parent.status?.id === activeLane.id;
      if (children.length > 0 || parentInThisLane) inLane.push(parent);
      else other.push(parent);
    });
    return { parentsInLane: inLane, otherParents: other };
  }, [parentIssues, visibleChildren, activeLane, hasSubtasks]);

  const nonEmptyOtherLane = useMemo(
    () => sprintStatuses.find((st) => st.id !== activeLane?.id && (laneCounts[st.id] || 0) > 0) || null,
    [sprintStatuses, activeLane?.id, laneCounts]
  );

  const filterCount = [search.trim() ? 'q' : '', typeFilter, priorityFilter, assigneeFilter].filter(Boolean).length;
  const activeFilterChips = [
    search.trim() && { key: 'search', label: `“${search.trim()}”`, clear: () => onSearchChange('') },
    typeFilter && { key: 'type', label: capitalize(typeFilter), clear: () => onTypeChange('') },
    priorityFilter && { key: 'priority', label: capitalize(priorityFilter), clear: () => onPriorityChange('') },
    assigneeFilter && {
      key: 'assignee',
      label: assigneeFilter === '__unassigned__' ? 'Unassigned' : assigneeFilter,
      clear: () => onAssigneeChange('')
    }
  ].filter(Boolean);

  const switchLane = (statusId) => {
    onSelectMobileStatus(statusId);
    listRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  };

  const showToast = !selectionMode && Boolean(moveNotice) && moveNotice !== dismissedNotice;

  const renderParentGroup = (parentRaw, laneChildren, index, isOther = false) => {
    const parent = displayParent(parentRaw);
    const allChildren = visibleChildren[parentRaw.id] || [];
    const doneChildren = allChildren.filter(
      (c) => c.status?.category === 'done' || String(c.status?.name || '').toLowerCase() === 'done'
    ).length;
    const isCollapsed = !filtersActive && !selectionMode && !isOther && Boolean(collapsedPods[parent.key]);
    const showQuickCreate = !isClosedSprint && quickCreateParent === parent.key;
    const isFirst = index === 0 && !isOther;

    return (
      <section key={parent.key} className={isOther ? 'opacity-90' : ''}>
        {/* Exact 1:1 Sticky Parent Story Divider: [bookmark] KEY Title   [2/5]  [chevron] */}
        <div
          className={`sticky top-0 z-10 flex items-center gap-2 border-b border-[#e5dccb] bg-[#fcf8ef]/95 px-3 py-2 backdrop-blur-sm dark:border-[#34302b] dark:bg-[#191a18]/95 ${
            isFirst ? '' : 'mt-1 border-t'
          }`}
        >
          <TypeIcon type={parent.type} />
          <IssueLink
            issue={parent}
            returnTo={returnTo}
            className={`min-w-0 flex-1 truncate text-[13px] font-bold text-[#302821] hover:underline dark:text-[#faf3e6] ${FOCUS_RING}`}
          >
            <span className={`mr-1 font-mono ${issueKeyColorClass ? issueKeyColorClass(parent.type, false) : ''}`}>
              {parent.key}
            </span>
            {parent.title}
          </IssueLink>
          <CategoryCodeCapsule issue={parent} readOnly={isClosedSprint} />
          <button
            type='button'
            onClick={() => setParentActionsTarget({ raw: parentRaw, display: parent })}
            aria-label={`Parent actions for ${parent.key} (${doneChildren} of ${allChildren.length} done)`}
            className={`shrink-0 rounded bg-[#f7f1e3] px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[#635648] hover:text-[#302821] dark:bg-[#2a2926] dark:text-[#c9bbaa] dark:hover:text-[#faf3e6] ${FOCUS_RING}`}
          >
            {allChildren.length > 0 ? `${doneChildren}/${allChildren.length}` : '0'}
          </button>
          <button
            type='button'
            onClick={() =>
              isOther || laneChildren.length === 0
                ? setParentActionsTarget({ raw: parentRaw, display: parent })
                : onTogglePod(parent.key)
            }
            aria-expanded={laneChildren.length > 0 && !isOther ? !isCollapsed : undefined}
            aria-label={
              laneChildren.length > 0 && !isOther
                ? isCollapsed
                  ? `Expand ${parent.key}`
                  : `Collapse ${parent.key}`
                : `Actions for ${parent.key}`
            }
            className={`-mr-2 grid size-8 shrink-0 place-items-center rounded-full text-[#635648] hover:bg-[#f7f1e3] dark:text-[#c9bbaa] dark:hover:bg-[#2a2926] ${FOCUS_RING}`}
          >
            <FiChevronDown
              aria-hidden='true'
              className={`size-[14px] transition-transform ${isCollapsed ? '-rotate-90' : ''}`}
            />
          </button>
        </div>

        {/* Inline quick-add subtask */}
        {showQuickCreate && (
          <form
            onSubmit={(event) => onCreateSubtask(event, parentRaw)}
            className='border-b border-[#e5dccb] bg-[#fffcf5] px-3 py-2.5 dark:border-[#34302b] dark:bg-[#21221f]'
          >
            <input
              autoFocus
              disabled={quickCreateBusy}
              value={quickTitle}
              onChange={(event) => setQuickTitle(event.target.value)}
              aria-label={`New subtask title for ${parent.key}`}
              placeholder={`Add subtask in ${sprintStatuses[0]?.name || 'sprint'}…`}
              className='min-h-[44px] w-full rounded-lg border border-[#8c7d68] bg-[#fcf8ef] px-3 text-base text-[#302821] placeholder:text-[#635648]/75 focus:border-[#145b43] focus:outline-none focus:ring-2 focus:ring-[#9a5a08] dark:border-[#7a6e5f] dark:bg-[#191a18] dark:text-[#faf3e6] dark:placeholder:text-[#c9bbaa]/75 dark:focus:ring-[#d38b30]'
            />
            <div className='mt-2 flex items-center justify-end gap-2'>
              <button
                type='button'
                disabled={quickCreateBusy}
                onClick={() => setQuickCreateParent(null)}
                className={`min-h-[44px] rounded-lg px-3 text-xs font-semibold text-[#635648] dark:text-[#c9bbaa] ${FOCUS_RING}`}
              >
                Cancel
              </button>
              <button
                type='submit'
                disabled={quickCreateBusy || !quickTitle.trim()}
                className={`min-h-[44px] rounded-lg bg-[#145b43] px-4 text-xs font-bold text-white disabled:opacity-50 dark:bg-[#88dbb6] dark:text-[#191a18] ${FOCUS_RING}`}
              >
                {quickCreateBusy ? 'Adding…' : 'Add'}
              </button>
            </div>
          </form>
        )}

        {/* Task rows */}
        {!isCollapsed && laneChildren.length > 0 && (
          <div>
            {laneChildren.map((childRaw) => (
              <TriageTaskRow
                key={childRaw.key}
                rawIssue={childRaw}
                issue={toDisplayIssue(childRaw)}
                readOnly={isClosedSprint}
                movePending={movePendingKeys.has(childRaw.key)}
                moveFailure={moveFailures[childRaw.key]}
                selectionMode={selectionMode}
                selected={selectedIssueKeys.has(childRaw.key)}
                onSelect={onToggleSelect}
                onMove={onMoveSubtask}
                onRefresh={onRefreshIssue}
                onDismissMoveFailure={onDismissMoveFailure}
                onOpenChecklist={setChecklistIssue}
                onOpenAssignee={(raw, display) => setAssigneeTarget({ raw, display })}
                onOpenStatusPicker={(raw, display) => setStatusTarget({ raw, display })}
                TypeIcon={TypeIcon}
                issueKeyColorClass={issueKeyColorClass}
                IssueLink={IssueLink}
                returnTo={returnTo}
              />
            ))}
          </div>
        )}
      </section>
    );
  };

  return (
    <div className='relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[#fcf8ef] dark:bg-[#191a18]'>
      {/* 1. Edge-to-edge 2px Forest Progress Line (flush under header) */}
      <div className='h-[2px] w-full shrink-0 bg-[#e5dccb] dark:bg-[#34302b]' aria-hidden='true'>
        <div
          className='h-full bg-[#145b43] transition-[width] duration-300 dark:bg-[#88dbb6]'
          style={{ width: `${progressStats.pct}%` }}
        />
      </div>

      {/* 2. Exact 1:1 Sprint Summary Row + Compact Segmented Pill Bar */}
      <div className='flex min-h-[44px] shrink-0 items-center justify-between border-b border-[#e5dccb] bg-[#fcf8ef] px-3 dark:border-[#34302b] dark:bg-[#191a18]'>
        <div className='shrink-0 pr-3 text-xs text-[#635648] dark:text-[#c9bbaa]'>
          <span className='font-semibold tabular-nums text-[#211b15] dark:text-[#faf3e6]'>{progressStats.pct}%</span>
          {targetSprint?.state === 'active' && targetSprint.endsAt && (
            <span> · {sprintTimeLabel(targetSprint.endsAt)}</span>
          )}
          {isPlannedSprint && <span> · Soon</span>}
          {isClosedSprint && <span> · Arch</span>}
        </div>

        {hasSubtasks && (
          <div
            role='tablist'
            aria-label='Sprint workflow lanes'
            className='flex items-center overflow-x-auto rounded-full bg-[#f7f1e3] p-[3px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden dark:bg-[#2a2926]'
          >
            {sprintStatuses.map((status) => {
              const active = activeLane?.id === status.id;
              const count = laneCounts[status.id] || 0;
              return (
                <button
                  key={status.id}
                  type='button'
                  role='tab'
                  aria-selected={active}
                  aria-label={`${status.name}: ${count}`}
                  title={status.name}
                  onClick={() => switchLane(status.id)}
                  className={`flex min-h-[28px] shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] transition-colors ${FOCUS_RING} ${
                    active
                      ? 'bg-[#145b43] font-bold text-white dark:bg-[#88dbb6] dark:text-[#191a18]'
                      : 'font-semibold text-[#635648] hover:text-[#211b15] dark:text-[#c9bbaa] dark:hover:text-[#faf3e6]'
                  }`}
                >
                  <span>{compactLaneLabel(status.name)}</span>
                  <span className='font-mono tabular-nums opacity-80'>{count}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Slim contextual banner only for Closed / Planned sprints */}
      {targetSprint && isClosedSprint && (
        <div className='flex shrink-0 items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-3 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-200'>
          <span className='flex min-w-0 items-center gap-1.5 truncate py-2'>
            <FiFlag className='size-3.5 shrink-0' aria-hidden='true' />
            <span className='truncate'>Read-only archive</span>
          </span>
          {activeSprint && (
            <button
              type='button'
              onClick={() => onSelectSprint(activeSprint.id)}
              className={`min-h-[44px] shrink-0 whitespace-nowrap px-1 font-bold text-amber-900 underline underline-offset-2 dark:text-amber-200 ${FOCUS_RING}`}
            >
              Active sprint →
            </button>
          )}
        </div>
      )}
      {targetSprint && isPlannedSprint && (
        <div className='flex shrink-0 items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-3 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-200'>
          <span className='flex min-w-0 items-center gap-1.5 truncate py-2'>
            <FiClock className='size-3.5 shrink-0' aria-hidden='true' />
            <span className='truncate'>{formatSprintDates(targetSprint.startsAt, targetSprint.endsAt)}</span>
          </span>
          <Link
            href={workspaceHref('backlog', { project: project?.key })}
            className={`inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap px-1 font-bold text-amber-900 underline underline-offset-2 dark:text-amber-200 ${FOCUS_RING}`}
          >
            Backlog →
          </Link>
        </div>
      )}

      {/* Active filter chips (only shown when a filter is applied) */}
      {activeFilterChips.length > 0 && (
        <div className='flex shrink-0 flex-wrap items-center gap-1.5 border-b border-[#e5dccb] bg-[#f7f1e3]/50 px-3 py-1.5 dark:border-[#34302b] dark:bg-[#21221f]/60'>
          {activeFilterChips.map((chip) => (
            <button
              key={chip.key}
              type='button'
              onClick={chip.clear}
              className={`inline-flex min-h-[30px] items-center gap-1 rounded-full border border-[#145b43]/40 bg-[#145b43]/10 px-2.5 text-xs font-semibold text-[#145b43] dark:border-[#88dbb6]/40 dark:bg-[#88dbb6]/12 dark:text-[#88dbb6] ${FOCUS_RING}`}
            >
              <span className='max-w-[10rem] truncate'>{chip.label}</span>
              <FiX className='size-3 shrink-0' aria-hidden='true' />
            </button>
          ))}
          <button
            type='button'
            onClick={onClearFilters}
            className={`min-h-[30px] px-1.5 text-xs font-semibold text-[#635648] underline dark:text-[#c9bbaa] ${FOCUS_RING}`}
          >
            Clear
          </button>
        </div>
      )}

      {/* Inline errors (only when needed) */}
      {(moveError || undoConflict) && (
        <div className='shrink-0 space-y-1.5 px-3 pt-2'>
          {undoConflict && (
            <div
              role='alert'
              className='flex items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200'
            >
              <span>{undoConflict}</span>
              <button
                type='button'
                onClick={onDismissUndoConflict}
                className={`min-h-[44px] shrink-0 px-2 font-bold underline ${FOCUS_RING}`}
              >
                Dismiss
              </button>
            </div>
          )}
          {moveError && (
            <div
              role='alert'
              className='flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-300 bg-rose-50 p-2.5 text-xs font-medium text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200'
            >
              <span>{moveError}</span>
              {sprintAssignmentRetry && (
                <button
                  type='button'
                  onClick={onRetrySprintAssignment}
                  className={`min-h-[44px] font-bold underline ${FOCUS_RING}`}
                >
                  Retry
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* 3. Ultra-Compact Linear Issue List */}
      <div
        ref={listRef}
        data-board-scroll
        tabIndex={0}
        role='region'
        aria-label={activeLane ? `${activeLane.name} sprint issues` : 'Sprint issues'}
        className='min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[130px] focus-visible:outline-2 focus-visible:outline-[#9a5a08] dark:focus-visible:outline-[#d38b30]'
      >
        {parentIssues.length === 0 ? (
          <div className='px-4 py-14 text-center'>
            <p className='text-sm font-medium text-[#635648] dark:text-[#c9bbaa]'>
              {filtersActive
                ? 'No issues match your current filters.'
                : targetSprint
                  ? 'No issues in this sprint yet.'
                  : 'No active sprint is running.'}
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
              !isClosedSprint && (
                <Link
                  href={workspaceHref('backlog', { project: project?.key })}
                  className={`mt-3 inline-flex min-h-[44px] items-center rounded-xl bg-[#145b43] px-4 text-sm font-semibold text-white dark:bg-[#88dbb6] dark:text-[#191a18] ${FOCUS_RING}`}
                >
                  {targetSprint ? 'Plan work in backlog' : 'Create a sprint'}
                </Link>
              )
            )}
          </div>
        ) : parentsInLane.length === 0 && hasSubtasks && activeLane ? (
          <div className='px-4 py-12 text-center'>
            <p className='text-sm font-semibold text-[#302821] dark:text-[#faf3e6]'>Nothing in {activeLane.name}</p>
            <p className='mt-1 text-xs text-[#635648] dark:text-[#c9bbaa]'>
              {otherParents.length} parent {otherParents.length === 1 ? 'issue has' : 'issues have'} no tasks in this
              lane.
            </p>
            {nonEmptyOtherLane && (
              <button
                type='button'
                onClick={() => switchLane(nonEmptyOtherLane.id)}
                className={`mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#145b43] px-4 text-sm font-semibold text-white dark:bg-[#88dbb6] dark:text-[#191a18] ${FOCUS_RING}`}
              >
                <span>
                  View {nonEmptyOtherLane.name} ({laneCounts[nonEmptyOtherLane.id]})
                </span>
                <FiArrowRight className='size-4' aria-hidden='true' />
              </button>
            )}
          </div>
        ) : (
          <div>
            {parentsInLane.map((parent, idx) => {
              const laneChildren =
                hasSubtasks && activeLane
                  ? (visibleChildren[parent.id] || []).filter((child) => child.status?.id === activeLane.id)
                  : [];
              return renderParentGroup(parent, laneChildren, idx, false);
            })}
          </div>
        )}

        {/* Quiet disclosure for parent issues with no tasks in the active lane */}
        {otherParents.length > 0 && hasSubtasks && activeLane && (
          <div className='px-3'>
            <button
              type='button'
              aria-expanded={showOtherParents}
              onClick={() => setShowOtherParents((prev) => !prev)}
              className={`flex min-h-[44px] w-full items-center justify-between gap-2 text-left text-xs font-semibold text-[#635648] hover:text-[#302821] dark:text-[#c9bbaa] dark:hover:text-[#faf3e6] ${FOCUS_RING}`}
            >
              <span>
                {otherParents.length} other {otherParents.length === 1 ? 'parent issue' : 'parent issues'} (0 in{' '}
                {activeLane.name})
              </span>
              <FiChevronDown
                aria-hidden='true'
                className={`size-[14px] shrink-0 transition-transform ${showOtherParents ? 'rotate-180' : ''}`}
              />
            </button>
            {showOtherParents && (
              <div className='-mx-3'>{otherParents.map((parent, idx) => renderParentGroup(parent, [], idx, true))}</div>
            )}
          </div>
        )}
      </div>

      {/* 4. Exact 1:1 Floating Espresso Utility Pill Bar (single-line) */}
      <div className='pointer-events-none fixed bottom-[calc(78px+env(safe-area-inset-bottom))] left-1/2 z-40 -translate-x-1/2 md:hidden'>
        {selectionMode ? (
          <div className='pointer-events-auto flex items-center gap-1.5 whitespace-nowrap rounded-full border border-white/5 bg-[#302821] p-1 pl-3.5 text-[#faf3e6] shadow-xl shadow-[#211b15]/20 dark:border-[#5e554a] dark:bg-[#2a2c27]'>
            <span className='text-[13px] font-semibold tabular-nums'>{selectedIssueKeys.size} selected</span>
            <select
              aria-label='Move selected subtasks to status'
              disabled={selectedIssueKeys.size === 0 || movePendingKeys.size > 0}
              value=''
              onChange={(event) => {
                if (event.target.value) onMoveSelected(event.target.value);
              }}
              className={`h-[36px] rounded-full bg-[#145b43] px-3 text-base font-semibold text-white disabled:opacity-50 dark:bg-[#88dbb6] dark:text-[#191a18] ${FOCUS_RING}`}
            >
              <option value='' disabled>
                Move to…
              </option>
              {sprintStatuses.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name}
                </option>
              ))}
            </select>
            <button
              type='button'
              onClick={() => {
                setSelectionMode(false);
                setSelectedIssueKeys(new Set());
              }}
              aria-label='Cancel selection'
              className={`grid size-[36px] shrink-0 place-items-center rounded-full text-[#faf3e6]/90 hover:bg-white/10 ${FOCUS_RING}`}
            >
              <FiX className='size-4' aria-hidden='true' />
            </button>
          </div>
        ) : showToast ? (
          <div
            role='status'
            className='pointer-events-auto flex max-w-[calc(100vw-24px)] items-center gap-1 whitespace-nowrap rounded-full border border-white/5 bg-[#302821] p-1 pl-4 text-[13px] text-[#faf3e6] shadow-xl shadow-[#211b15]/20 dark:border-[#5e554a] dark:bg-[#2a2c27]'
          >
            <span className='max-w-[11rem] truncate font-medium'>{moveNotice}</span>
            {moveDestination && moveDestination.statusId !== activeLane?.id && (
              <button
                type='button'
                onClick={() => switchLane(moveDestination.statusId)}
                className={`h-[36px] shrink-0 rounded-full px-2.5 font-bold text-[#9fe6c4] hover:bg-white/10 ${FOCUS_RING}`}
              >
                View
              </button>
            )}
            {undoMove && (
              <button
                type='button'
                disabled={movePendingKeys.size > 0}
                onClick={onUndo}
                className={`h-[36px] shrink-0 rounded-full px-2.5 font-bold text-[#f5c5a3] hover:bg-white/10 disabled:opacity-50 ${FOCUS_RING}`}
              >
                Undo
              </button>
            )}
            <button
              type='button'
              aria-label='Dismiss notice'
              onClick={() => setDismissedNotice(moveNotice)}
              className={`grid size-[36px] shrink-0 place-items-center rounded-full text-[#faf3e6]/80 hover:bg-white/10 ${FOCUS_RING}`}
            >
              <FiX className='size-4' aria-hidden='true' />
            </button>
          </div>
        ) : (
          <div className='pointer-events-auto flex items-center whitespace-nowrap rounded-full border border-white/5 bg-[#302821] p-1 text-[#faf3e6] shadow-xl shadow-[#211b15]/20 dark:border-[#5e554a] dark:bg-[#2a2c27]'>
            <button
              type='button'
              onClick={() => setFilterSheetOpen(true)}
              className={`flex h-[36px] items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[13px] font-semibold transition-colors hover:bg-white/10 ${FOCUS_RING}`}
            >
              <FiSearch className='size-[14px] shrink-0 opacity-80' aria-hidden='true' />
              <span>Search &amp; filter</span>
              {filterCount > 0 && (
                <span className='ml-0.5 grid size-4 place-items-center rounded-full bg-[#88dbb6] font-mono text-[10px] font-bold text-[#191a18]'>
                  {filterCount}
                </span>
              )}
            </button>
            {!isClosedSprint && hasSubtasks && (
              <>
                <span className='mx-0.5 h-4 w-px bg-white/20' aria-hidden='true' />
                <button
                  type='button'
                  onClick={() => {
                    setSelectionMode(true);
                    setSelectedIssueKeys(new Set());
                  }}
                  className={`flex h-[36px] items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[13px] font-semibold transition-colors hover:bg-white/10 ${FOCUS_RING}`}
                >
                  <FiCheckCircle className='size-[14px] shrink-0 opacity-80' aria-hidden='true' />
                  <span>Select</span>
                </button>
              </>
            )}
            <span className='mx-0.5 h-4 w-px bg-white/20' aria-hidden='true' />
            <button
              type='button'
              onClick={() => setOptionsOpen(true)}
              aria-label='Sprint menu'
              className={`flex size-[36px] items-center justify-center rounded-full transition-colors hover:bg-white/10 ${FOCUS_RING}`}
            >
              <FiMoreHorizontal className='size-4' aria-hidden='true' />
            </button>
          </div>
        )}
      </div>

      {/* Bottom Sheet: Parent Actions (keeps divider 1:1 clean) */}
      {parentActionsTarget && (
        <BottomSheet
          open
          onClose={() => setParentActionsTarget(null)}
          title={parentActionsTarget.display.key}
          subtitle={parentActionsTarget.display.title}
        >
          <div className='divide-y divide-[#e5dccb]/80 pb-2 dark:divide-[#34302b]'>
            {!isClosedSprint && (
              <button
                type='button'
                onClick={() => {
                  const target = parentActionsTarget;
                  setParentActionsTarget(null);
                  setParentStateTarget(target);
                }}
                className={`flex min-h-[52px] w-full items-center justify-between gap-3 text-left text-[15px] font-medium ${FOCUS_RING}`}
              >
                <span className='flex items-center gap-3'>
                  <span
                    aria-hidden='true'
                    className={`size-2.5 rounded-full ${(STATE_META[boardParentWorkState(parentActionsTarget.display)] || STATE_META.Active).dot}`}
                  />
                  Parent work state
                </span>
                <span className='text-sm text-[#635648] dark:text-[#c9bbaa]'>
                  {boardParentWorkState(parentActionsTarget.display)}
                </span>
              </button>
            )}
            {!isClosedSprint && (
              <button
                type='button'
                onClick={() => {
                  const key = parentActionsTarget.display.key;
                  setParentActionsTarget(null);
                  setQuickTitle('');
                  setQuickCreateParent(key);
                }}
                className={`flex min-h-[52px] w-full items-center gap-3 text-left text-[15px] font-medium ${FOCUS_RING}`}
              >
                <FiPlus className='size-5 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />
                <span>Add subtask</span>
              </button>
            )}
            {parentActionsTarget.display.checklistCount > 0 && (
              <button
                type='button'
                onClick={() => {
                  const display = parentActionsTarget.display;
                  setParentActionsTarget(null);
                  setChecklistIssue(display);
                }}
                className={`flex min-h-[52px] w-full items-center gap-3 text-left text-[15px] font-medium ${FOCUS_RING}`}
              >
                <FiCheckSquare className='size-5 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />
                <span>Open checklist</span>
              </button>
            )}
            <IssueLink
              issue={parentActionsTarget.display}
              returnTo={returnTo}
              className={`flex min-h-[52px] w-full items-center gap-3 text-[15px] font-medium text-[#302821] dark:text-[#faf3e6] ${FOCUS_RING}`}
            >
              <FiExternalLink className='size-5 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />
              <span>Open issue details</span>
            </IssueLink>
          </div>
        </BottomSheet>
      )}

      {/* Bottom Sheet: Search & Filter */}
      <BottomSheet open={filterSheetOpen} onClose={() => setFilterSheetOpen(false)} title='Search & filter'>
        <div className='space-y-3 pb-3'>
          <div className='relative'>
            <FiSearch
              aria-hidden='true'
              className='pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#635648] dark:text-[#c9bbaa]'
            />
            <input
              type='search'
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              aria-label='Search sprint issues'
              placeholder='Search key or title…'
              className='min-h-[46px] w-full rounded-xl border border-[#8c7d68] bg-[#fffcf5] pl-10 pr-3 text-base text-[#302821] placeholder:text-[#635648]/80 focus:border-[#145b43] focus:outline-none focus:ring-2 focus:ring-[#9a5a08] dark:border-[#7a6e5f] dark:bg-[#191a18] dark:text-[#faf3e6] dark:placeholder:text-[#c9bbaa]/75 dark:focus:ring-[#d38b30]'
            />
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
              Priority
              <select
                value={priorityFilter}
                onChange={(event) => onPriorityChange(event.target.value)}
                className={`mt-1 min-h-[44px] w-full rounded-xl border border-[#8c7d68] bg-[#fffcf5] px-2.5 text-base text-[#302821] dark:border-[#7a6e5f] dark:bg-[#191a18] dark:text-[#faf3e6] ${FOCUS_RING}`}
              >
                <option value=''>All priorities</option>
                {priorities.map((value) => (
                  <option key={value} value={value}>
                    {capitalize(value)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className='block text-xs font-semibold text-[#635648] dark:text-[#c9bbaa]'>
            Assignee
            <select
              value={assigneeFilter}
              onChange={(event) => onAssigneeChange(event.target.value)}
              className={`mt-1 min-h-[44px] w-full rounded-xl border border-[#8c7d68] bg-[#fffcf5] px-2.5 text-base text-[#302821] dark:border-[#7a6e5f] dark:bg-[#191a18] dark:text-[#faf3e6] ${FOCUS_RING}`}
            >
              <option value=''>All assignees</option>
              <option value='__unassigned__'>Unassigned</option>
              {availableAssignees.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>

          <div className='flex items-center gap-2 pt-1'>
            {filtersActive && (
              <button
                type='button'
                onClick={onClearFilters}
                className={`min-h-[44px] rounded-xl border border-[#8c7d68] px-4 text-sm font-semibold text-[#302821] dark:border-[#7a6e5f] dark:text-[#faf3e6] ${FOCUS_RING}`}
              >
                Clear all
              </button>
            )}
            <button
              type='button'
              onClick={() => setFilterSheetOpen(false)}
              className={`min-h-[44px] flex-1 rounded-xl bg-[#145b43] text-sm font-semibold text-white dark:bg-[#88dbb6] dark:text-[#191a18] ${FOCUS_RING}`}
            >
              Apply
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* Bottom Sheet: Sprint Options */}
      <BottomSheet
        open={optionsOpen}
        onClose={() => setOptionsOpen(false)}
        title={targetSprint?.name || 'Sprint menu'}
        subtitle={
          targetSprint
            ? `${progressStats.done}/${progressStats.total} done · ${formatSprintDates(targetSprint.startsAt, targetSprint.endsAt)}`
            : undefined
        }
      >
        <div className='divide-y divide-[#e5dccb]/80 pb-2 dark:divide-[#34302b]'>
          {targetSprint?.state === 'active' && onCompleteSprint && (
            <button
              type='button'
              onClick={() => {
                setOptionsOpen(false);
                onCompleteSprint(targetSprint);
              }}
              className={`flex min-h-[52px] w-full items-center gap-3 text-left text-[15px] font-medium ${FOCUS_RING}`}
            >
              <FiCheckCircle className='size-5 shrink-0 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />
              <span>Complete sprint</span>
            </button>
          )}
          {isClosedSprint && activeSprint && (
            <button
              type='button'
              onClick={() => {
                setOptionsOpen(false);
                onSelectSprint(activeSprint.id);
              }}
              className={`flex min-h-[52px] w-full items-center gap-3 text-left text-[15px] font-medium ${FOCUS_RING}`}
            >
              <FiArrowRight className='size-5 shrink-0 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />
              <span>Switch to active sprint</span>
            </button>
          )}
          <Link
            href={workspaceHref('backlog', { project: project?.key })}
            onClick={() => setOptionsOpen(false)}
            className={`flex min-h-[52px] w-full items-center gap-3 text-left text-[15px] font-medium ${FOCUS_RING}`}
          >
            <FiSliders className='size-5 shrink-0 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />
            <span>Open backlog</span>
          </Link>
          <button
            type='button'
            onClick={() => {
              setOptionsOpen(false);
              setHelpOpen(true);
            }}
            className={`flex min-h-[52px] w-full items-center gap-3 text-left text-[15px] font-medium ${FOCUS_RING}`}
          >
            <FiInfo className='size-5 shrink-0 text-[#635648] dark:text-[#c9bbaa]' aria-hidden='true' />
            <span>How the board works</span>
          </button>
        </div>
      </BottomSheet>

      {/* Bottom Sheet: Board Help */}
      <BottomSheet open={helpOpen} onClose={() => setHelpOpen(false)} title='How the sprint board works'>
        <div className='space-y-3 pb-4 text-sm leading-relaxed text-[#302821] dark:text-[#faf3e6]'>
          <p>
            Tap a lane pill in the top bar to switch stages. Tap any parent divider’s count pill (e.g. 2/5) to change
            work state, add a subtask, or open its checklist.
          </p>
          <p>
            Tap the circle left of any task to move it to any status lane (with instant Undo in the floating bar). Tap
            the task title for details, or the avatar to reassign.
          </p>
          <p>
            Use the floating bar below to search/filter, batch-move tasks with <strong>Select</strong>, or complete the
            active sprint.
          </p>
        </div>
      </BottomSheet>

      {/* Bottom Sheet: Parent Work State */}
      {parentStateTarget && (
        <BottomSheet
          open
          onClose={() => setParentStateTarget(null)}
          title='Parent work state'
          subtitle={`${parentStateTarget.display.key} · ${parentStateTarget.display.title}`}
        >
          <div className='divide-y divide-[#e5dccb]/80 pb-2 dark:divide-[#34302b]'>
            {PARENT_STATES.map((option) => {
              const current = boardParentWorkState(parentStateTarget.display);
              const active = option === current;
              const style = STATE_META[option] || STATE_META.Active;
              return (
                <button
                  key={option}
                  type='button'
                  disabled={parentStateBusy}
                  onClick={async () => {
                    if (active) {
                      setParentStateTarget(null);
                      return;
                    }
                    setParentStateBusy(true);
                    try {
                      await onParentStateChange(parentStateTarget.raw, option.toLowerCase());
                    } finally {
                      setParentStateBusy(false);
                      setParentStateTarget(null);
                    }
                  }}
                  className={`flex min-h-[52px] w-full items-center gap-3 text-left text-[15px] font-medium disabled:opacity-60 ${FOCUS_RING}`}
                >
                  <span aria-hidden='true' className={`size-2.5 rounded-full ${style.dot}`} />
                  <span className='flex-1'>{option}</span>
                  {active && <FiCheck className='size-5 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />}
                </button>
              );
            })}
          </div>
        </BottomSheet>
      )}

      {/* Bottom Sheet: Checklist */}
      {checklistIssue && (
        <ChecklistSheet
          issue={checklistIssue}
          readOnly={isClosedSprint}
          useBoardChecklist={useBoardChecklist}
          onClose={() => setChecklistIssue(null)}
        />
      )}

      {/* Bottom Sheet: Status Picker (tapping left status circle) */}
      {statusTarget && (
        <BottomSheet
          open
          onClose={() => setStatusTarget(null)}
          title='Move to status'
          subtitle={`${statusTarget.display.key} · ${statusTarget.display.title}`}
        >
          <div className='divide-y divide-[#e5dccb]/80 pb-2 dark:divide-[#34302b]'>
            {sprintStatuses.map((status) => {
              const isCurrent = status.id === statusTarget.display.statusId;
              const isDoneStatus = status.category === 'done' || String(status.name || '').toLowerCase() === 'done';
              const isProgStatus =
                status.category === 'in_progress' ||
                String(status.name || '')
                  .toLowerCase()
                  .includes('progress');
              return (
                <button
                  key={status.id}
                  type='button'
                  onClick={() => {
                    const { raw } = statusTarget;
                    setStatusTarget(null);
                    if (!isCurrent) onMoveSubtask(raw, status.id);
                  }}
                  className={`flex min-h-[52px] w-full items-center gap-3 text-left text-[15px] font-medium ${FOCUS_RING}`}
                >
                  {isDoneStatus ? (
                    <span className='grid size-[18px] shrink-0 place-items-center rounded-full bg-[#145b43] text-white dark:bg-[#88dbb6] dark:text-[#191a18]'>
                      <FiCheck className='size-[10px]' aria-hidden='true' />
                    </span>
                  ) : isProgStatus ? (
                    <span className='grid size-[18px] shrink-0 place-items-center rounded-full border-2 border-[#145b43]/75 dark:border-[#88dbb6]/80'>
                      <FiClock className='size-[10px] text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />
                    </span>
                  ) : (
                    <span className='size-[18px] shrink-0 rounded-full border-2 border-[#8c7d68] dark:border-[#7a6e5f]' />
                  )}
                  <span className='flex-1'>{status.name}</span>
                  {isCurrent && <FiCheck className='size-5 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />}
                </button>
              );
            })}
          </div>
        </BottomSheet>
      )}

      {/* Bottom Sheet: Assignee */}
      {assigneeTarget && (
        <AssigneeSheet
          issue={assigneeTarget.display}
          options={assigneeOptions}
          readOnly={isClosedSprint}
          onChange={(displayIssue, newAssignee) => onAssigneeChangeIssue(assigneeTarget.raw, newAssignee)}
          onClose={() => setAssigneeTarget(null)}
        />
      )}
    </div>
  );
}
