import Link from 'next/link';
import { useRouter } from 'next/router';
import { createContext, Fragment, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  FiArrowDown,
  FiArrowRight,
  FiArrowUp,
  FiArrowUpRight,
  FiBookmark,
  FiCalendar,
  FiCheck,
  FiCheckCircle,
  FiCheckSquare,
  FiChevronDown,
  FiChevronRight,
  FiChevronUp,
  FiClock,
  FiColumns,
  FiEdit2,
  FiExternalLink,
  FiFlag,
  FiGitBranch,
  FiImage,
  FiInfo,
  FiLayers,
  FiList,
  FiMoreHorizontal,
  FiMove,
  FiPlus,
  FiSearch,
  FiSidebar,
  FiZap,
  FiX
} from 'react-icons/fi';
import { FaBug } from 'react-icons/fa';
import IssueboardShell, { FOCUS_RING } from './IssueboardShell';
import IssueDetailModal from './IssueDetailModal';
import MobileSprintBoard from './MobileSprintBoard';
import MobileBacklogEpics from './MobileBacklogEpics';
import MobileBacklogTable from './MobileBacklogTable';
import { CategoryCodeCapsule, CategoryEditProvider } from './CategoryCodeCapsule';
import { IntegrationsHealthView, ProjectSettingsView } from './IssueboardAdminViews';
import ReportsView from './IssueboardReports';
import ProjectsView from './IssueboardProjects';
import MarkdownEditor from './MarkdownEditor';
import { issueHref, workspaceHref } from '@utils/issueboardNavigation';
import { Dialog, DialogPanel, DialogTitle, Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import {
  ACCEPTED_ATTACHMENT_MIME_TYPES,
  ATTACHMENT_INPUT_ACCEPT,
  normalizeAttachmentMime,
  UNSUPPORTED_ATTACHMENT_MESSAGE
} from '@utils/issueboard/attachmentTypes';
import { useIssueboardData } from '@utils/issueboard/useIssueboardData';
import {
  groupIssuesByParent,
  issueHierarchyStorageKey,
  loadExpandedParents,
  saveExpandedParents
} from '@utils/issueboard/hierarchy';
import {
  compileBacklogFilter,
  FILTER_EXAMPLES,
  FILTER_FIELDS,
  isClauseActive,
  toggleFilterClause
} from '@utils/issueboard/backlogFilter';
import { BACKLOG_SORT_OPTIONS, sortBacklogIssues } from '@utils/issueboard/backlogSort';

const validViews = ['overview', 'backlog', 'board', 'calendar', 'reports', 'projects', 'integrations', 'settings'];
const viewTitles = {
  overview: 'Overview',
  backlog: 'Backlog',
  board: 'Sprint board',
  calendar: 'Due dates',
  reports: 'Reports',
  projects: 'Projects',
  integrations: 'Integrations and health',
  settings: 'Project settings'
};

const badgeClass = (status) => {
  if (status === 'Done') return 'bg-emerald-200 text-emerald-900 dark:bg-emerald-900 dark:text-emerald-100';
  if (status === 'In progress') return 'bg-amber-200 text-amber-900 dark:bg-amber-900 dark:text-amber-100';
  if (status === 'Review') return 'bg-orange-200 text-orange-900 dark:bg-orange-900 dark:text-orange-100';
  return 'bg-stone-200 text-stone-900 dark:bg-stone-700 dark:text-stone-100';
};

const isClosedSprintState = (state) => ['completed', 'closed', 'cancelled'].includes(state);

const sprintTimeLabel = (endsAt) => {
  const days = Math.ceil((new Date(endsAt).getTime() - Date.now()) / 86400000);
  return days < 0 ? `${Math.abs(days)}d overdue` : `${days}d left`;
};

const formatSprintDates = (startsAt, endsAt) => {
  if (!startsAt && !endsAt) return 'Dates not planned';
  const options = { month: 'short', day: 'numeric' };
  const startStr = startsAt ? new Date(startsAt).toLocaleDateString(undefined, options) : null;
  const endStr = endsAt ? new Date(endsAt).toLocaleDateString(undefined, { ...options, year: 'numeric' }) : null;
  if (startStr && endStr) return `${startStr} – ${endStr}`;
  return startStr ? `Starts ${startStr}` : `Ends ${endStr}`;
};

const priorityClass = (priority) => {
  if (priority === 'Highest') return 'text-rose-700 dark:text-rose-300';
  if (priority === 'High') return 'text-orange-700 dark:text-orange-300';
  if (priority === 'Low') return 'text-stone-600 dark:text-stone-300';
  return 'text-amber-700 dark:text-amber-300';
};

const capitalize = (value) => (value ? value.charAt(0).toUpperCase() + value.slice(1) : value);

const workStateClass = (workState) => {
  if (workState === 'Blocked') {
    return 'border-rose-500';
  }
  if (workState === 'Rejected') {
    return 'border-stone-500';
  }
  if (workState === 'Approved') {
    return 'border-emerald-600';
  }
  if (workState === 'Active') {
    return 'border-amber-500';
  }
  if (workState === 'Done') {
    return 'border-emerald-700';
  }
  return 'border-[#dfd7c8] dark:border-[#463f37]';
};

const stateCapsulePresentation = {
  Approved:
    'bg-emerald-500/20 text-emerald-800 border-emerald-500/40 dark:bg-emerald-500/25 dark:text-emerald-200 dark:border-emerald-500/50',
  Active:
    'bg-amber-500/20 text-amber-900 border-amber-500/40 dark:bg-amber-500/25 dark:text-amber-200 dark:border-amber-500/50',
  Blocked:
    'bg-rose-500/25 text-rose-800 border-rose-500/45 dark:bg-rose-500/35 dark:text-rose-200 dark:border-rose-500/60',
  Done: 'bg-emerald-600/20 text-emerald-900 border-emerald-600/40 dark:bg-emerald-600/30 dark:text-emerald-200 dark:border-emerald-500/50',
  Rejected:
    'bg-stone-500/20 text-stone-800 border-stone-500/40 dark:bg-stone-500/30 dark:text-stone-200 dark:border-stone-500/50',
  Normal:
    'bg-stone-500/15 text-stone-800 border-stone-400/30 dark:bg-stone-500/25 dark:text-stone-200 dark:border-stone-400/40'
};

const stateTextPresentation = {
  Approved: 'text-[#145b43] dark:text-[#88dbb6]',
  Active: 'text-[#8d422b] dark:text-[#f5c5a3]',
  Blocked: 'text-[#9f1239] dark:text-[#fda4af]',
  Done: 'text-[#145b43] dark:text-[#88dbb6]',
  Rejected: 'text-[#635648] dark:text-[#c9bbaa]',
  Normal: 'text-[#635648] dark:text-[#c9bbaa]'
};

const stateDotClass = {
  Approved: 'bg-emerald-600',
  Active: 'bg-amber-600',
  Blocked: 'bg-rose-600',
  Done: 'bg-emerald-700',
  Rejected: 'bg-stone-500',
  Normal: 'bg-stone-400'
};

// Backlog rows show a work state only when it says something: Normal/Active is the default and stays quiet.
const WorkStateBadge = ({ workState }) => {
  const label = capitalize(String(workState || '').toLowerCase());
  if (!label || label === 'Normal' || label === 'Active') return null;
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 text-[11px] font-bold leading-none ${
        stateTextPresentation[label] || stateTextPresentation.Normal
      }`}
      title={`Work state: ${label}`}
    >
      <span className={`size-1.5 rounded-full ${stateDotClass[label] || 'bg-stone-400'}`} aria-hidden='true' />
      {label}
    </span>
  );
};
const cannotPlanIssue = (issue) => ['rejected', 'done'].includes(String(issue.workState || '').toLowerCase());

const severityCapsulePresentation = {
  Highest: 'bg-rose-100 text-rose-900 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/60',
  High: 'bg-orange-100 text-orange-900 border-orange-300 dark:bg-orange-950 dark:text-orange-200 dark:border-orange-700',
  Medium: 'bg-stone-100 text-stone-700 border-stone-300 dark:bg-stone-800 dark:text-stone-200 dark:border-stone-600',
  Low: 'bg-[#f7f1e3] text-[#635648] border-[#dfd7c8] dark:bg-[#2a2926] dark:text-[#c9bbaa] dark:border-[#463f37]',
  Lowest: 'bg-[#fcf8ef] text-[#635648] border-[#dfd7c8] dark:bg-[#1e1f1c] dark:text-[#b4a694] dark:border-[#463f37]'
};

const SeverityCapsule = ({ priority }) => {
  const norm = capitalize(priority) || 'Medium';
  const label = norm;
  const style = severityCapsulePresentation[norm] || severityCapsulePresentation.Medium;
  return (
    <span
      title={`Priority: ${label}`}
      className={`inline-flex h-5 items-center justify-center rounded-full border px-2 text-xs font-bold leading-none shrink-0 ${style}`}
    >
      <span className='sr-only'>Priority: </span>
      {label}
    </span>
  );
};

const initialsFromName = (name) => {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts[0][0] + (parts[1]?.[0] || '')).toUpperCase();
};

const AssigneeDropdown = ({
  currentAssignee,
  options = [],
  onChange,
  compact = false,
  fullWidth = false,
  dropUp = true,
  align = 'right',
  readOnly = false,
  onRefresh,
  locked = false,
  onBusyChange
}) => {
  const [busy, setBusy] = useState(false);
  const [assignmentError, setAssignmentError] = useState('');
  const [assignmentInfo, setAssignmentInfo] = useState('');
  const [assignmentNotice, setAssignmentNotice] = useState('');
  const [search, setSearch] = useState('');
  const [customName, setCustomName] = useState(null);
  const [failedAssignment, setFailedAssignment] = useState(null);
  const inFlight = useRef(false);
  const filteredOptions = options.filter((name) => name.toLowerCase().includes(search.trim().toLowerCase()));
  const describeError = (err, fallback) => {
    const raw = String(err?.message || '').trim();
    if (/conflict|changed|stale|updated/i.test(raw)) return 'Issue changed since load. Refresh and retry.';
    if (/network|fetch|offline/i.test(raw)) return 'Network error. Check your connection and retry.';
    if (/forbidden|unauthorized|permission/i.test(raw)) return 'You do not have permission to reassign this issue.';
    return fallback;
  };
  const assign = async (value, close) => {
    if (inFlight.current || readOnly || locked) return;
    if (value === currentAssignee || (!value && !currentAssignee)) {
      setAssignmentError('');
      setAssignmentInfo('');
      setFailedAssignment(null);
      close();
      return;
    }
    inFlight.current = true;
    setBusy(true);
    onBusyChange?.(true);
    setFailedAssignment(null);
    setAssignmentError('');
    setAssignmentInfo('');
    setAssignmentNotice('Saving assignee…');
    let succeeded = false;
    try {
      await onChange(value);
      succeeded = true;
      setAssignmentNotice(value ? `Assigned to ${value}.` : 'Issue unassigned.');
    } catch (err) {
      setAssignmentNotice('');
      setFailedAssignment({ value });
      setAssignmentError(describeError(err, 'Could not save assignee. Retry or refresh the issue.'));
    } finally {
      inFlight.current = false;
      setBusy(false);
      onBusyChange?.(false);
    }
    if (succeeded)
      requestAnimationFrame(() => {
        setSearch('');
        setCustomName(null);
        close();
      });
  };
  if (readOnly)
    return (
      <span className='break-words text-xs text-[#635648] dark:text-[#c9bbaa]'>{currentAssignee || 'Unassigned'}</span>
    );

  return (
    <div
      data-assignment-error={assignmentError ? '' : undefined}
      className={fullWidth || assignmentError || assignmentInfo ? 'w-full min-w-0' : 'min-w-0'}
    >
      <span className='sr-only' role='status' aria-live='polite'>
        {assignmentNotice}
      </span>
      <Popover
        className={`relative text-left ${fullWidth ? 'block w-full min-w-0' : 'inline-block max-w-full'}`}
        onClick={(event) => event.stopPropagation()}
        onMouseDown={(event) => event.stopPropagation()}
      >
        {({ open, close }) => (
          <>
            <PopoverButton
              disabled={busy || locked}
              type='button'
              aria-label={busy ? 'Saving assignee' : `Change assignee (currently ${currentAssignee || 'Unassigned'})`}
              title={currentAssignee || 'Unassigned'}
              className={`flex max-w-full min-h-11 sm:min-h-8 items-center gap-1.5 rounded-lg border border-transparent hover:bg-[#f7f1e3] disabled:cursor-not-allowed disabled:opacity-60 dark:hover:bg-[#2f302b] ${FOCUS_RING} ${fullWidth ? 'w-full min-w-0' : 'inline-flex'} ${compact ? 'px-1 py-1 text-xs' : 'px-1.5 py-1 text-xs'}`}
            >
              <span
                aria-hidden='true'
                className={`grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold leading-none ${currentAssignee ? 'bg-[#302821] text-[#faf3e6] dark:bg-[#145b43] dark:text-[#faf3e6]' : 'border border-dashed border-[#756757] text-[#635648] dark:border-[#8f8272] dark:text-[#c9bbaa]'}`}
              >
                {currentAssignee ? initialsFromName(currentAssignee) : '×'}
              </span>
              <span
                className={`truncate font-medium text-[#302821] dark:text-[#faf3e6] ${fullWidth ? 'min-w-0 flex-1 text-left' : 'max-w-28'}`}
              >
                {busy ? 'Saving…' : currentAssignee || 'Unassigned'}
              </span>
              <FiChevronDown
                aria-hidden='true'
                className={`size-3 shrink-0 text-[#635648] dark:text-[#c9bbaa] ${open ? 'rotate-180' : ''}`}
              />
            </PopoverButton>
            <PopoverPanel
              anchor={`${dropUp ? 'top' : 'bottom'} ${align === 'right' ? 'end' : 'start'}`}
              focus
              portal
              className='z-[60] max-h-64 w-56 overflow-y-auto rounded-xl border border-[#dfd7c8] bg-[#fffcf5] p-2 text-sm text-[#302821] shadow-lg [--anchor-gap:6px] [--anchor-padding:12px] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]'
            >
              {assignmentError && (
                <p
                  role='alert'
                  className='mb-2 rounded-lg border border-rose-200 bg-rose-50 p-2 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/70 dark:text-rose-200'
                >
                  {assignmentError}
                </p>
              )}
              {assignmentInfo && !assignmentError && (
                <p
                  role='status'
                  className='mb-2 rounded-lg border border-[#145b43]/30 bg-[#145b43]/10 p-2 text-xs text-[#145b43] dark:border-[#88dbb6]/30 dark:bg-[#88dbb6]/10 dark:text-[#88dbb6]'
                >
                  {assignmentInfo}
                </p>
              )}
              <input
                type='search'
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setCustomName(null);
                }}
                aria-label='Search assignees'
                placeholder='Find an assignee…'
                className={`mb-2 w-full rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-2 py-2 text-sm text-[#302821] placeholder:text-[#635648]/75 dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6] dark:placeholder:text-[#c9bbaa]/75 ${FOCUS_RING}`}
              />
              <button
                type='button'
                aria-label='Unassigned'
                aria-pressed={!currentAssignee}
                disabled={busy || locked}
                onClick={() => assign(null, close)}
                className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-[#f7f1e3] disabled:opacity-60 dark:hover:bg-[#2f302b] aria-pressed:bg-[#f7f1e3] dark:aria-pressed:bg-[#2f302b] ${FOCUS_RING}`}
              >
                Unassigned
              </button>
              {filteredOptions.map((name) => (
                <button
                  key={name}
                  type='button'
                  aria-label={name}
                  aria-pressed={currentAssignee === name}
                  disabled={busy || locked}
                  onClick={() => assign(name, close)}
                  className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-[#f7f1e3] disabled:opacity-60 dark:hover:bg-[#2f302b] aria-pressed:bg-[#f7f1e3] dark:aria-pressed:bg-[#2f302b] ${FOCUS_RING}`}
                >
                  <span
                    aria-hidden='true'
                    className='grid size-6 shrink-0 place-items-center rounded-full bg-[#302821] text-[11px] font-semibold text-[#faf3e6] dark:bg-[#145b43]'
                  >
                    {initialsFromName(name)}
                  </span>
                  <span className='min-w-0 break-words'>{name}</span>
                </button>
              ))}
              {filteredOptions.length === 0 && (
                <p className='px-2 py-1 text-xs text-[#635648] dark:text-[#c9bbaa]'>
                  {search.trim() ? 'No matching users' : 'No project members yet — type a name to assign.'}
                </p>
              )}
              {search.trim() &&
                !options.some((name) => name.toLowerCase() === search.trim().toLowerCase()) &&
                (customName ? (
                  <div className='mt-2 border-t border-[#dfd7c8] pt-2 dark:border-[#463f37]'>
                    <p className='break-words text-xs'>Assign outside the member list to “{customName}”?</p>
                    <button
                      type='button'
                      disabled={busy || locked}
                      onClick={() => assign(customName, close)}
                      className={`min-h-11 w-full rounded-lg text-sm font-semibold text-[#145b43] disabled:opacity-60 dark:text-[#88dbb6] ${FOCUS_RING}`}
                    >
                      Confirm custom assignee
                    </button>
                    <button
                      type='button'
                      disabled={busy || locked}
                      onClick={() => setCustomName(null)}
                      className={`min-h-11 w-full rounded-lg text-sm disabled:opacity-60 ${FOCUS_RING}`}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type='button'
                    disabled={busy || locked}
                    onClick={() => setCustomName(search.trim())}
                    className={`mt-1 min-h-11 w-full rounded-lg px-2 text-left text-sm font-semibold text-[#145b43] hover:bg-[#145b43]/10 disabled:opacity-60 dark:text-[#88dbb6] dark:hover:bg-[#88dbb6]/10 ${FOCUS_RING}`}
                  >
                    Use a custom assignee…
                  </button>
                ))}
            </PopoverPanel>
            {!open && (assignmentError || assignmentInfo) && (
              <div
                role={assignmentError ? 'alert' : 'status'}
                className={`mt-1.5 rounded-lg border p-2 text-xs ${
                  assignmentError
                    ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200'
                    : 'border-[#145b43]/30 bg-[#145b43]/10 text-[#145b43] dark:border-[#88dbb6]/30 dark:bg-[#88dbb6]/10 dark:text-[#88dbb6]'
                }`}
              >
                <p>{assignmentError || assignmentInfo}</p>
                <div className='mt-1 flex flex-wrap gap-2'>
                  {failedAssignment && (
                    <button
                      type='button'
                      disabled={busy || locked}
                      onClick={() => assign(failedAssignment.value, close)}
                      className={`min-h-11 sm:min-h-7 rounded border border-current/25 px-2 font-semibold disabled:opacity-60 ${FOCUS_RING}`}
                    >
                      Retry
                    </button>
                  )}
                  {onRefresh && (
                    <button
                      type='button'
                      disabled={busy || locked}
                      onClick={async () => {
                        setBusy(true);
                        onBusyChange?.(true);
                        try {
                          await onRefresh();
                          setAssignmentError('');
                          setAssignmentInfo('Issue refreshed. Retry the assignee change.');
                        } catch {
                          setAssignmentInfo('');
                          setAssignmentError('Refresh failed. Try refreshing the issue again.');
                        } finally {
                          setBusy(false);
                          onBusyChange?.(false);
                        }
                      }}
                      className={`min-h-11 sm:min-h-7 rounded border border-current/25 px-2 font-semibold disabled:opacity-60 ${FOCUS_RING}`}
                    >
                      Refresh issue
                    </button>
                  )}
                  <button
                    type='button'
                    disabled={busy || locked}
                    onClick={() => {
                      setAssignmentError('');
                      setAssignmentInfo('');
                      setFailedAssignment(null);
                    }}
                    className={`min-h-11 sm:min-h-7 rounded px-2 font-medium underline disabled:opacity-60 ${FOCUS_RING}`}
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </Popover>
    </div>
  );
};

// Adapts a real issueService record onto the presentational shape this prototype UI
// was built around. Fields with no backend yet (labels, checklist, attachments) are
// left empty rather than faked.
const toDisplayIssue = (issue) => ({
  id: issue.id,
  key: issue.key,
  type: capitalize(issue.type),
  issueType: issue.issueType || issue.type,
  parentIssueId: issue.parentIssueId,
  title: issue.title,
  description: issue.description || '',
  status: issue.status?.name || 'Backlog',
  statusCategory: issue.status?.category || null,
  statusId: issue.status?.id || issue.statusId,
  sprintId: issue.sprintId,
  workState: capitalize(issue.workState) || 'Normal',
  priority: capitalize(issue.priority),
  rawPriority: issue.priority,
  estimate: issue.storyPoints ?? undefined,
  assignee: issue.assignee || null,
  categoryId: issue.categoryId || issue.category?.id || null,
  category: issue.category || null,
  labels: issue.labels || [],
  checklistCount: issue.checklistCount || 0,
  checklistItemCount: issue.checklistItemCount,
  checklistCompletedCount: issue.checklistCompletedCount,
  checklistLinkedItems: issue.checklistLinkedItems,
  checklist: null,
  checklistItems: [],
  attachments: 0,
  creator: { name: issue.reporter, initials: initialsFromName(issue.reporter) },
  issueNumber: issue.issueNumber,
  createdAt: issue.createdAt || null,
  updatedAt: issue.updatedAt || null,
  dueAt: issue.dueAt || null,
  archivedAt: issue.archivedAt || null,
  due: issue.dueAt ? new Date(issue.dueAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : undefined
});

const BoardChecklistContext = createContext(null);
const useBoardChecklist = (issueKey, checklistCount = 0, linkedItems) => {
  const board = useContext(BoardChecklistContext);
  const [rawItems, setItems] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [failedItem, setFailedItem] = useState(null);
  const inFlight = useRef(false);
  const items =
    rawItems?.map((item) => {
      const linked = !busy && linkedItems?.find((entry) => entry.id === item.id);
      return linked ? { ...item, isComplete: linked.isComplete } : item;
    }) ?? null;
  const load = async () => {
    if (!checklistCount || loading) return;
    setLoading(true);
    setFailedItem(null);
    setError('');
    setNotice('');
    try {
      const response = await fetch(`/api/issueboard/issues/${encodeURIComponent(issueKey)}/checklists`, {
        headers: { Accept: 'application/json' }
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok || !Array.isArray(payload.checklists)) {
        throw new Error(payload?.error?.message || 'Checklist could not be loaded.');
      }
      const loaded = payload.checklists.flatMap((checklist) => checklist.items || []);
      setItems(loaded);
      board?.updateChecklistProgress(issueKey, loaded);
    } catch (loadError) {
      setError(loadError.message || 'Checklist could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

  const toggle = async (item) => {
    if (inFlight.current || loading) return;
    inFlight.current = true;
    setBusy(true);
    setFailedItem(null);
    setError('');
    setNotice('');
    const nextComplete = !item.isComplete;
    const nextItems = (items || []).map((entry) =>
      entry.id === item.id ? { ...entry, isComplete: nextComplete } : entry
    );
    setItems(nextItems);
    try {
      const response = await fetch(`/api/issueboard/checklist-items/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ isComplete: nextComplete })
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) throw new Error(payload?.error?.message || 'Checklist update failed.');
      board?.updateChecklistProgress(issueKey, nextItems);
      setNotice(`${item.body} marked ${nextComplete ? 'complete' : 'incomplete'}.`);
      if (item.linkedSubtask?.key) board?.refreshIssue(item.linkedSubtask.key).catch(() => {});
    } catch (toggleError) {
      setItems((current) =>
        (current || []).map((entry) => (entry.id === item.id ? { ...entry, isComplete: !nextComplete } : entry))
      );
      setFailedItem(item);
      const raw = String(toggleError?.message || '');
      const reason = /network|fetch|offline/i.test(raw)
        ? 'Check your connection and retry.'
        : /forbidden|unauthorized|permission/i.test(raw)
          ? 'You do not have permission to update this checklist.'
          : 'Try again.';
      setError(`Could not update “${item.body}”. ${reason}`);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return {
    items,
    loading,
    busy,
    error,
    notice,
    load,
    toggle,
    retry: () => (failedItem ? toggle(failedItem) : load())
  };
};

const LabelPill = ({ label }) => (
  <span
    className='inline-flex h-5 items-center rounded-full px-2 text-xs font-bold leading-none'
    style={{ backgroundColor: label.backgroundColor, color: label.textColor }}
  >
    {label.name}
  </span>
);

const CreatorAvatar = ({ creator }) => (
  <span
    className='inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-slate-800 text-center text-[9px] font-extrabold leading-none text-white ring-2 ring-white dark:bg-emerald-700 dark:ring-slate-900'
    title={`Created by ${creator?.name || 'Unknown'}`}
    aria-label={`Created by ${creator?.name || 'Unknown'}`}
  >
    {creator?.initials || '?'}
  </span>
);

// Distinct, WCAG AA-accessible colors per issue hierarchy/type in both light and
// dark themes (warm terracotta/amber, forest green, espresso/sand, crimson, plum;
// no blue per docs/BRAND.md).
const typePresentation = {
  Bug: { Icon: FaBug, className: 'text-[#be123c] dark:text-[#fda4af]' },
  Story: { Icon: FiBookmark, className: 'text-[#145b43] dark:text-[#88dbb6]' },
  Task: { Icon: FiCheckSquare, className: 'text-[#4e4235] dark:text-[#ded3c3]' },
  Epic: { Icon: FiZap, className: 'text-[#8d422b] dark:text-[#f5c5a3]' },
  Subtask: { Icon: FiLayers, className: 'text-[#6b3e52] dark:text-[#e2b7ca]' }
};

const normalizeTypeKey = (type, isChild = false) => {
  const raw = String(type || '').toLowerCase();
  if (raw === 'epic') return 'Epic';
  if (raw === 'bug') return 'Bug';
  if (raw === 'story') return 'Story';
  if (raw === 'subtask' || isChild) return 'Subtask';
  return 'Task';
};

const issueKeyColorClass = (type, isChild = false) => {
  const key = normalizeTypeKey(type, isChild);
  if (key === 'Epic') return 'text-[#8d422b] dark:text-[#f5c5a3]';
  if (key === 'Bug') return 'text-[#9f1239] dark:text-[#fda4af]';
  if (key === 'Story') return 'text-[#145b43] dark:text-[#88dbb6]';
  if (key === 'Subtask') return 'text-[#6b3e52] dark:text-[#e2b7ca]';
  return 'text-[#4e4235] dark:text-[#ded3c3]';
};

const issueTitleColorClass = (type, isChild = false) => {
  const key = normalizeTypeKey(type, isChild);
  if (key === 'Epic') return 'text-[#7a3722] dark:text-[#f9d6bc]';
  if (key === 'Bug') return 'text-[#7f1d2f] dark:text-[#fecdd3]';
  if (key === 'Story') return 'text-[#114b37] dark:text-[#bff0da]';
  if (key === 'Subtask') return 'text-[#4a2d3a] dark:text-[#edd0dd]';
  return 'text-[#211b15] dark:text-[#faf3e6]';
};

const issueRowSurfaceClass = (type, isChild = false) => {
  const key = normalizeTypeKey(type, isChild);
  if (key === 'Subtask')
    return 'border-[#d7c6ce] bg-[#f6f1f3] hover:border-[#8c5a70]/70 dark:border-[#4e3f46] dark:bg-[#272225] dark:hover:border-[#e2b7ca]/60';
  if (key === 'Epic')
    return 'border-[#d38b30]/45 bg-[#fdf7eb] hover:border-[#8d422b]/50 dark:border-[#d38b30]/35 dark:bg-[#28241d] dark:hover:border-[#f5c5a3]/50';
  if (key === 'Bug')
    return 'border-[#e6ccd2] bg-[#fdf6f7] hover:border-[#9f1239]/45 dark:border-[#52373d] dark:bg-[#261f21] dark:hover:border-[#fda4af]/50';
  if (key === 'Story')
    return 'border-[#c4d8cf] bg-[#f4f9f6] hover:border-[#145b43]/50 dark:border-[#32463e] dark:bg-[#1e2623] dark:hover:border-[#88dbb6]/50';
  return 'border-[#dfd7c8] bg-[#fcf8ef] hover:border-[#8d422b]/40 dark:border-[#463f37] dark:bg-[#21221f] dark:hover:border-[#c9bbaa]/40';
};

const TypeIcon = ({ type }) => {
  const presentation = typePresentation[type] || typePresentation.Task;
  const { Icon } = presentation;
  return (
    <span
      className={`inline-flex size-5 shrink-0 items-center justify-center ${presentation.className}`}
      role='img'
      title={type}
      aria-label={type}
    >
      <Icon className='size-3.5' aria-hidden='true' />
    </span>
  );
};

const IssueMeta = ({ issue, showPriority = true }) => (
  <div className='mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400'>
    <span>{issue.key}</span>
    {showPriority && (
      <>
        <span>•</span>
        <span className={`font-bold ${priorityClass(issue.priority)}`}>{issue.priority}</span>
      </>
    )}
    {typeof issue.estimate === 'number' && (
      <>
        <span>•</span>
        <span>{issue.estimate} points</span>
      </>
    )}
    {issue.checklist && (
      <span className='inline-flex items-center gap-1'>
        <FiCheckSquare /> {issue.checklist}
      </span>
    )}
    {issue.attachments > 0 && (
      <span className='inline-flex items-center gap-1'>
        <FiImage /> {issue.attachments}
      </span>
    )}
    {issue.labels?.map((label) => (
      <LabelPill key={label.id} label={label} />
    ))}
  </div>
);

const IssueModalContext = createContext(null);

const isInteractiveTarget = (target) =>
  Boolean(target?.closest?.('a, button, select, input, textarea, [role="button"], [role="menuitem"], label'));

const IssueLink = ({ issue, returnTo, children, className = '', rowKey, title, keyboardShortcuts }) => {
  const openModal = useContext(IssueModalContext);
  return (
    <Link
      href={issueHref(issue.key, returnTo)}
      className={className}
      title={title}
      aria-keyshortcuts={keyboardShortcuts}
      data-triage-row={rowKey}
      onClick={(event) => {
        if (openModal && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0) {
          event.preventDefault();
          openModal(issue.key);
          return;
        }
        const container = document.getElementById('issueboard-main');
        const board = document.querySelector('[data-board-scroll]');
        try {
          sessionStorage.setItem(
            `issueboard-scroll:${returnTo}`,
            JSON.stringify({
              main: container?.scrollTop || 0,
              boardTop: board?.scrollTop || 0,
              boardLeft: board?.scrollLeft || 0
            })
          );
        } catch {
          /* storage unavailable */
        }
      }}
    >
      {children}
    </Link>
  );
};

const issueTypes = ['task', 'story', 'bug', 'epic', 'feature', 'improvement', 'research', 'subtask'];
const priorities = ['highest', 'high', 'medium', 'low', 'lowest'];

const mixHex = (hexA, hexB, weightA) => {
  if (!/^#[0-9a-f]{6}$/i.test(hexA || '') || !/^#[0-9a-f]{6}$/i.test(hexB || '')) return null;
  const parse = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const a = parse(hexA);
  const b = parse(hexB);
  return (
    '#' +
    [0, 1, 2]
      .map((i) =>
        Math.round(a[i] * weightA + b[i] * (1 - weightA))
          .toString(16)
          .padStart(2, '0')
      )
      .join('')
  );
};

// Returns light/dark CSS custom properties so category text keeps WCAG AA+ contrast on both themes without capsules.
const readableCategoryTextStyle = (category) => {
  const fg = category?.textColor;
  if (!fg) return undefined;
  const darkFg = mixHex(fg, '#faf3e6', 0.35) || '#faf3e6';
  return { '--cat-light': fg, '--cat-dark': darkFg };
};

// Fields the backlog table can bulk-edit, and how to read each one off an issue.
const batchFieldValue = (issue, field) =>
  field === 'categoryId'
    ? issue?.categoryId || issue?.category?.id || null
    : field === 'parentIssueId'
      ? issue?.parentIssueId || null
      : issue?.priority;
const BATCH_FIELD_NOUN = { categoryId: 'category', parentIssueId: 'epic', priority: 'priority' };

const BacklogPicker = ({
  label,
  value,
  options,
  onChange,
  disabled = false,
  capsule = false,
  variant = 'bordered',
  textClassName = '',
  displayLabel,
  dropUp = false,
  prefix,
  className = '',
  selectedStyle
}) => {
  const selected = options.find((option) => String(option.value) === String(value));
  const resolvedLabel = selected?.label || displayLabel || label;
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [failedOption, setFailedOption] = useState(null);
  const choose = async (option, close) => {
    if (busy) return;
    setBusy(true);
    setSaveError('');
    try {
      await onChange(option.value);
      setFailedOption(null);
      close();
    } catch (error) {
      setFailedOption(option);
      setSaveError(error.message || `Could not update ${label.toLowerCase()}.`);
    } finally {
      setBusy(false);
    }
  };
  const isText = variant === 'text';
  const isDisabled = disabled || busy;
  return (
    <Popover className={`relative min-w-0 ${className}`} onClick={(event) => event.stopPropagation()}>
      {({ open, close }) => (
        <>
          <PopoverButton
            type='button'
            disabled={isDisabled}
            aria-busy={busy}
            aria-label={`${label}: ${resolvedLabel}`}
            className={`flex max-w-full items-center rounded-lg outline-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9a5a08] disabled:cursor-default dark:focus-visible:outline-[#d38b30] ${
              isText ? 'min-h-7 sm:min-h-6' : 'min-h-11 sm:min-h-9'
            }`}
          >
            <span
              style={isDisabled ? undefined : selectedStyle}
              className={
                isText
                  ? `inline-flex h-6 max-w-full items-center gap-1 rounded-md px-1 text-xs font-semibold leading-none transition ${
                      isDisabled
                        ? 'text-[#635648] dark:text-[#c9bbaa]'
                        : `hover:bg-[#302821]/6 dark:hover:bg-[#faf3e6]/10 ${
                            open ? 'bg-[#302821]/6 dark:bg-[#faf3e6]/10' : ''
                          } ${textClassName || 'text-[#302821] dark:text-[#faf3e6]'}`
                    }`
                  : `inline-flex h-9 sm:h-7 max-w-full items-center gap-1 border px-2.5 sm:px-2 text-xs font-semibold transition ${
                      isDisabled
                        ? 'text-[#635648] bg-[#f7f1e3] dark:text-[#c9bbaa] dark:bg-[#191a18]'
                        : selectedStyle
                          ? ''
                          : 'text-[#302821] dark:text-[#faf3e6] bg-[#fcf8ef] dark:bg-[#191a18]'
                    } ${capsule ? 'rounded-full' : 'rounded-lg'} ${
                      open ? 'border-[#302821] dark:border-[#c9bbaa]' : 'border-[#8c7d68] dark:border-[#7a6e5f]'
                    }`
              }
            >
              {prefix && <span className='shrink-0 font-medium opacity-70'>{prefix}</span>}
              <span className='truncate'>{busy ? 'Saving…' : resolvedLabel}</span>
              {!isDisabled && (
                <FiChevronDown
                  aria-hidden='true'
                  className={`size-3 shrink-0 opacity-75 ${open ? 'rotate-180' : ''}`}
                />
              )}
            </span>
          </PopoverButton>
          <PopoverPanel
            anchor={`${dropUp ? 'top' : 'bottom'} start`}
            portal
            onClick={(event) => event.stopPropagation()}
            className='z-[80] max-h-[min(18rem,60vh)] w-52 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-1.5 text-xs text-[#302821] shadow-lg outline-none [--anchor-gap:4px] [--anchor-padding:12px] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]'
          >
            {saveError && (
              <div
                role='alert'
                className='mb-1 rounded-lg bg-rose-50 p-2 text-xs text-rose-800 dark:bg-rose-950 dark:text-rose-200'
              >
                <p>{saveError}</p>
                <button
                  type='button'
                  disabled={busy}
                  onClick={() => choose(failedOption, close)}
                  className='min-h-9 font-bold underline'
                >
                  Retry
                </button>
              </div>
            )}
            {options.map((option) => (
              <button
                key={option.value}
                type='button'
                aria-current={String(option.value) === String(value) ? 'true' : undefined}
                disabled={busy}
                onClick={(event) => {
                  event.stopPropagation();
                  choose(option, close);
                }}
                className='flex min-h-10 w-full items-center rounded-lg px-2.5 text-left text-xs outline-none hover:bg-[#f7f1e3] focus:outline-none focus-visible:bg-[#f7f1e3] aria-current:bg-[#e1eee7] disabled:opacity-60 dark:hover:bg-[#2f302b] dark:focus-visible:bg-[#2f302b] dark:aria-current:bg-[#145b43]/40'
              >
                <span className='break-words'>{option.label}</span>
              </button>
            ))}
          </PopoverPanel>
        </>
      )}
    </Popover>
  );
};

const BACKLOG_QUICK_FILTERS = [
  { label: 'Hide archived', clause: '!archived' },
  { label: 'Hide done', clause: '!done' },
  { label: 'Backlog only', clause: '!sprint && !archived' },
  { label: 'In sprint', clause: 'sprint' },
  { label: 'Done', clause: 'done' },
  { label: 'Archived', clause: 'archived' }
];

const Filters = ({
  search = '',
  onSearchChange,
  type = '',
  onTypeChange,
  priority = '',
  onPriorityChange,
  assignee = '',
  onAssigneeChange,
  availableAssignees = [],
  types = issueTypes,
  showPriorityFilter = true,
  showAssigneeFilter = true,
  expressionHelp = false,
  filterError = '',
  filterMode = 'empty',
  sortBy = 'rank',
  onSortChange,
  sortOptions = null,
  sortMobileOnly = false
}) => {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeQuickFilters = expressionHelp
    ? BACKLOG_QUICK_FILTERS.filter((chip) => isClauseActive(search, chip.clause))
    : [];
  const count = [
    type,
    showPriorityFilter ? priority : '',
    showAssigneeFilter ? assignee : '',
    activeQuickFilters.length > 0 ? 'quick' : '',
    sortOptions && sortBy !== 'rank' ? sortBy : ''
  ].filter(Boolean).length;
  return (
    <div className='mb-2 space-y-1.5 rounded-xl border border-[#dfd7c8] bg-[#f7f1e3]/70 p-2 sm:mb-3 sm:p-2.5 dark:border-[#463f37] dark:bg-[#21221f]'>
      <div className='flex flex-wrap gap-2'>
        <div className='flex min-w-0 basis-0 flex-1 items-center gap-1 sm:basis-60 sm:gap-1.5'>
          <label className='relative min-w-0 flex-1'>
            <FiSearch className='absolute left-3 top-3.5 text-[#635648] dark:text-[#c9bbaa]' aria-hidden='true' />
            <span className='sr-only'>Search or filter issues</span>
            <input
              type='search'
              value={search}
              aria-invalid={filterError ? 'true' : undefined}
              onChange={(event) => onSearchChange?.(event.target.value)}
              className={`min-h-[44px] w-full rounded-lg border bg-[#fcf8ef] py-2 pl-9 pr-3 text-base outline-none focus:ring-2 focus:ring-[#9a5a08] sm:min-h-[38px] sm:text-sm dark:bg-[#191a18] dark:focus:ring-[#d38b30] ${
                filterError
                  ? 'border-rose-500 focus:border-rose-500 dark:border-rose-400'
                  : 'border-[#8c7d68] focus:border-[#145b43] dark:border-[#7a6e5f]'
              }`}
              aria-label='Search issues or enter a filter expression'
              placeholder={expressionHelp ? 'Filter or search…' : 'Search issues…'}
            />
          </label>
          {expressionHelp && (
            <Popover className='relative shrink-0'>
              {({ close }) => (
                <>
                  <PopoverButton
                    type='button'
                    aria-label='Filter syntax help'
                    title='Filter syntax help'
                    className='grid size-11 place-items-center rounded-lg bg-transparent text-[#635648] outline-none transition hover:bg-[#302821]/6 hover:text-[#145b43] focus:outline-none focus-visible:bg-[#302821]/10 sm:size-[38px] dark:text-[#c9bbaa] dark:hover:bg-[#faf3e6]/10 dark:hover:text-[#88dbb6] dark:focus-visible:bg-[#faf3e6]/12'
                  >
                    <FiInfo className='size-4' aria-hidden='true' />
                  </PopoverButton>
                  <PopoverPanel
                    anchor='bottom end'
                    portal
                    className='z-[85] w-[22rem] max-w-[calc(100vw-2rem)] rounded-2xl border border-[#dfd7c8] bg-[#fffcf5] p-3.5 text-xs text-[#302821] shadow-xl [--anchor-gap:6px] [--anchor-padding:12px] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]'
                  >
                    <div className='mb-2 flex items-center justify-between gap-2 border-b border-[#dfd7c8] pb-2 dark:border-[#463f37]'>
                      <strong className='text-xs font-bold'>Filter language</strong>
                      <span className='rounded-full bg-[#f7f1e3] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#635648] dark:bg-[#191a18] dark:text-[#c9bbaa]'>
                        Wireshark-style
                      </span>
                    </div>
                    <p className='mb-2 leading-relaxed text-[#635648] dark:text-[#c9bbaa]'>
                      Type plain text to search key/title/description, or combine fields with{' '}
                      <code className='rounded bg-[#f7f1e3] px-1 font-mono text-[#302821] dark:bg-[#191a18] dark:text-[#faf3e6]'>
                        == != ~ contains &amp;&amp; || ! ( ) &gt;= &lt;=
                      </code>
                      . Bare flags:{' '}
                      <code className='rounded bg-[#f7f1e3] px-1 font-mono text-[#302821] dark:bg-[#191a18] dark:text-[#faf3e6]'>
                        archived sprint done backlog unassigned bug story task epic
                      </code>
                      .
                    </p>
                    <div className='mb-2.5 max-h-40 overflow-y-auto rounded-lg border border-[#dfd7c8]/80 bg-[#fcf8ef] p-2 dark:border-[#463f37] dark:bg-[#191a18]'>
                      <dl className='space-y-1'>
                        {FILTER_FIELDS.map((field) => (
                          <div key={field.name} className='flex gap-2 leading-snug'>
                            <dt className='w-20 shrink-0 font-mono font-bold text-[#145b43] dark:text-[#88dbb6]'>
                              {field.name}
                            </dt>
                            <dd className='min-w-0 text-[#635648] dark:text-[#c9bbaa]'>{field.values}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                    <div>
                      <p className='mb-1.5 font-semibold text-[#302821] dark:text-[#faf3e6]'>Try an example</p>
                      <div className='flex flex-wrap gap-1.5'>
                        {FILTER_EXAMPLES.map((example) => (
                          <button
                            key={example.expr}
                            type='button'
                            onClick={() => {
                              onSearchChange?.(example.expr);
                              close();
                            }}
                            title={example.expr}
                            className={`rounded-full border border-[#dfd7c8] bg-[#f7f1e3] px-2.5 py-1 text-[11px] font-semibold text-[#302821] hover:border-[#145b43] hover:text-[#145b43] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6] dark:hover:border-[#88dbb6] dark:hover:text-[#88dbb6] ${FOCUS_RING}`}
                          >
                            {example.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </PopoverPanel>
                </>
              )}
            </Popover>
          )}
        </div>
        <button
          type='button'
          aria-expanded={filtersOpen}
          aria-controls='issue-filter-options'
          onClick={() => setFiltersOpen((open) => !open)}
          className={`flex min-h-[44px] shrink-0 items-center gap-1 rounded-lg border border-[#8c7d68] bg-[#fcf8ef] px-3 text-sm font-semibold sm:hidden dark:border-[#7a6e5f] dark:bg-[#191a18] ${FOCUS_RING}`}
        >
          Filters{count > 0 ? ` (${count})` : ''}
          <FiChevronDown aria-hidden='true' className={filtersOpen ? 'rotate-180' : ''} />
        </button>
        <div
          id='issue-filter-options'
          className={`${filtersOpen ? 'flex' : 'hidden'} basis-full flex-wrap items-center gap-x-2 gap-y-2 sm:contents`}
        >
          <BacklogPicker
            label='Filter by type'
            value={type}
            onChange={onTypeChange}
            options={[
              { value: '', label: 'All types' },
              ...types.map((value) => ({ value, label: capitalize(value) }))
            ]}
          />
          {showPriorityFilter && (
            <BacklogPicker
              label='Filter by priority'
              value={priority}
              onChange={onPriorityChange}
              options={[
                { value: '', label: 'All priorities' },
                ...priorities.map((value) => ({ value, label: capitalize(value) }))
              ]}
            />
          )}
          {showAssigneeFilter && (
            <BacklogPicker
              label='Filter by assignee'
              value={assignee}
              onChange={onAssigneeChange}
              options={[
                { value: '', label: 'All assignees' },
                { value: '__unassigned__', label: 'Unassigned' },
                ...availableAssignees.map((value) => ({ value, label: value }))
              ]}
            />
          )}
          {expressionHelp && (
            <Popover className='relative min-w-0'>
              {({ open }) => (
                <>
                  <PopoverButton
                    type='button'
                    aria-label={
                      activeQuickFilters.length > 0
                        ? `Quick filters (${activeQuickFilters.length} active)`
                        : 'Quick filters'
                    }
                    className='flex min-h-11 max-w-full items-center rounded-lg outline-none focus:outline-none focus-visible:bg-[#302821]/8 dark:focus-visible:bg-[#faf3e6]/12'
                  >
                    <span
                      className={`inline-flex h-7 max-w-full items-center gap-1 rounded-lg border px-2 text-xs font-semibold transition ${
                        activeQuickFilters.length > 0
                          ? 'border-[#145b43] bg-[#145b43]/12 text-[#145b43] dark:border-[#88dbb6] dark:bg-[#88dbb6]/15 dark:text-[#88dbb6]'
                          : open
                            ? 'border-[#bfb3a0] bg-[#fcf8ef] text-[#302821] dark:border-[#635648] dark:bg-[#191a18] dark:text-[#faf3e6]'
                            : 'border-[#dfd7c8] bg-[#fcf8ef] text-[#302821] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6]'
                      }`}
                    >
                      <span className='truncate'>
                        <span className='sm:hidden'>Quick</span>
                        <span className='hidden sm:inline'>Quick filters</span>
                        {activeQuickFilters.length > 0 ? ` (${activeQuickFilters.length})` : ''}
                      </span>
                      <FiChevronDown
                        aria-hidden='true'
                        className={`size-3 shrink-0 opacity-75 ${open ? 'rotate-180' : ''}`}
                      />
                    </span>
                  </PopoverButton>
                  <PopoverPanel
                    anchor='bottom start'
                    portal
                    className='z-[85] w-52 max-w-[calc(100vw-1.5rem)] rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-1.5 text-xs text-[#302821] shadow-lg outline-none [--anchor-gap:4px] [--anchor-padding:12px] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]'
                  >
                    {BACKLOG_QUICK_FILTERS.map((chip) => {
                      const active = isClauseActive(search, chip.clause);
                      return (
                        <button
                          key={chip.clause}
                          type='button'
                          aria-pressed={active}
                          title={chip.clause}
                          onClick={() => onSearchChange?.(toggleFilterClause(search, chip.clause))}
                          className={`flex min-h-9 w-full items-center justify-between gap-2 rounded-lg px-2.5 text-left text-xs font-semibold outline-none transition hover:bg-[#f7f1e3] focus:outline-none focus-visible:bg-[#f7f1e3] dark:hover:bg-[#2f302b] dark:focus-visible:bg-[#2f302b] ${
                            active ? 'text-[#145b43] dark:text-[#88dbb6]' : 'text-[#302821] dark:text-[#faf3e6]'
                          }`}
                        >
                          <span>{chip.label}</span>
                          {active && <FiCheck className='size-3.5 shrink-0' aria-hidden='true' />}
                        </button>
                      );
                    })}
                  </PopoverPanel>
                </>
              )}
            </Popover>
          )}
          {sortOptions && onSortChange && (
            <div className={sortMobileOnly ? 'sm:hidden' : 'contents'}>
              <BacklogPicker
                label='Sort issues'
                prefix='Sort'
                value={sortBy}
                onChange={onSortChange}
                options={sortOptions}
              />
            </div>
          )}
          {(search ||
            type ||
            (showPriorityFilter && priority) ||
            (showAssigneeFilter && assignee) ||
            (onSortChange && sortBy !== 'rank')) && (
            <button
              type='button'
              className={`min-h-[44px] rounded-lg px-3 py-2 text-sm font-semibold text-[#145b43] hover:bg-[#145b43]/10 sm:min-h-[38px] dark:text-[#88dbb6] ${FOCUS_RING}`}
              onClick={() => {
                onSearchChange('');
                onTypeChange('');
                onPriorityChange('');
                onAssigneeChange('');
                onSortChange?.('rank');
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      </div>
      {expressionHelp && filterMode === 'expression' && !filterError && (
        <p className='font-mono text-[11px] font-semibold text-[#145b43] dark:text-[#88dbb6]'>
          Expression filter active
        </p>
      )}
      {filterError && (
        <p role='alert' className='text-xs font-semibold text-rose-700 dark:text-rose-300'>
          Filter syntax error: {filterError}
        </p>
      )}
    </div>
  );
};

const WorkspaceLoading = () => (
  <div role='status' className='space-y-4 py-4'>
    <p className='text-sm text-slate-600 dark:text-slate-300'>Loading project issues and sprints…</p>
    <div
      aria-hidden='true'
      className='h-16 animate-pulse rounded-xl bg-slate-200 motion-reduce:animate-none dark:bg-slate-800'
    />
    <div
      aria-hidden='true'
      className='h-52 animate-pulse rounded-xl bg-slate-200 motion-reduce:animate-none dark:bg-slate-800'
    />
  </div>
);

const DatastoreUnavailableNotice = ({ error, onRetry }) => (
  <div
    role='alert'
    className='rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
  >
    <strong className='block'>Issue management is temporarily unavailable</strong>
    <p className='mt-1 text-xs leading-5'>
      {error || 'The database or storage could not be reached.'} Retry to refresh the workspace.
    </p>
    <button
      type='button'
      onClick={onRetry}
      className={`mt-3 min-h-11 rounded-lg border border-current px-3 py-2 text-sm font-semibold ${FOCUS_RING}`}
    >
      Retry
    </button>
  </div>
);

const NoProjectsNotice = () => (
  <div className='rounded-2xl border border-dashed border-slate-300 bg-white p-7 text-center dark:border-slate-700 dark:bg-slate-900'>
    <h3 className='font-bold'>No projects yet</h3>
    <p className='mx-auto mt-1 max-w-sm text-sm text-slate-500'>Create your first project to start tracking issues.</p>
    <Link href='/admin/issues?view=projects' className='button mt-4 inline-flex items-center justify-center text-sm'>
      Create a project
    </Link>
  </div>
);

const isDone = (issue) => {
  const category = issue.status?.category || issue.statusCategory;
  const workState = String(issue.workState || '').toLowerCase();
  return category === 'done' || workState === 'done' || workState === 'rejected';
};
const assigneeMatches = (issue, assignee) =>
  !assignee ||
  (assignee === '__unassigned__'
    ? !issue.assignee
    : (issue.assignee || '').split(',').some((name) => name.trim() === assignee));

const DAY = 86400000;
const STALE_DAYS = 14;

// Queues in hotkey order (1-6). The last two are broad views, shown quieter.
const QUEUES = [
  {
    key: 'attention',
    label: 'Needs attention',
    rule: 'Blocked, overdue, due within 3 days, or high priority. Most urgent first.'
  },
  { key: 'overdue', label: 'Overdue', rule: 'Past their due date. Most overdue first.' },
  { key: 'due', label: 'Due in 3 days', rule: 'Due in the next 3 days. Soonest first.' },
  { key: 'stale', label: 'Stale', rule: `No update in ${STALE_DAYS} days or more. Oldest first.` },
  { key: 'unassigned', label: 'Unassigned', rule: 'No assignee. Highest priority first.', quiet: true },
  { key: 'open', label: 'All open', rule: 'Every open issue. Highest priority first.', quiet: true }
];
const AUTO_QUEUE_ORDER = ['attention', 'overdue', 'due', 'stale'];

const SOURCE_LABELS = { api: 'via app', slack: 'via Slack', import: 'imported', system: 'system' };

const relativeAge = (timestamp, now) => {
  const days = Math.floor((now - timestamp) / DAY);
  if (days < 1) return 'today';
  if (days < 14) return `${days} ${days === 1 ? 'day' : 'days'} ago`;
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
  if (days < 365) return `${Math.floor(days / 30)} months ago`;
  return `${Math.floor(days / 365)} ${days < 730 ? 'year' : 'years'} ago`;
};

const isTypingTarget = (target) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

// Issues, statuses and sprints for every project, for the "All projects" overview.
const useAllProjectsOverview = (projects, enabled) => {
  const [state, setState] = useState({ status: 'idle', issues: [], statusesByProject: {}, sprints: [] });
  const projectKeys = projects.map((project) => project.key).join(',');
  const load = useCallback(async () => {
    if (!enabled || !projectKeys) return;
    setState((current) => ({ ...current, status: current.status === 'ready' ? 'ready' : 'loading' }));
    const get = (url) =>
      fetch(url, { headers: { Accept: 'application/json' } })
        .then((response) => response.json())
        .catch(() => null);
    const keys = projectKeys.split(',');
    const results = await Promise.all(
      keys.map(async (key) => {
        const encoded = encodeURIComponent(key);
        const [issues, statuses, sprints] = await Promise.all([
          get(`/api/issueboard/issues?projectKey=${encoded}`),
          get(`/api/issueboard/projects/${encoded}/statuses`),
          get(`/api/issueboard/projects/${encoded}/sprints`)
        ]);
        return { key, issues, statuses, sprints };
      })
    );
    setState({
      status: 'ready',
      failed: results.filter((result) => !result.issues?.ok).map((result) => result.key),
      loadedAt: Date.now(),
      issues: results.flatMap((result) =>
        result.issues?.ok ? result.issues.issues.map((issue) => ({ ...issue, projectKey: result.key })) : []
      ),
      statusesByProject: Object.fromEntries(
        results.map((result) => [result.key, result.statuses?.ok ? result.statuses.statuses : []])
      ),
      sprints: results.flatMap((result) =>
        result.sprints?.ok ? result.sprints.sprints.map((sprint) => ({ ...sprint, projectKey: result.key })) : []
      )
    });
  }, [enabled, projectKeys]);
  useEffect(() => {
    load();
  }, [load]);
  return { ...state, reload: load };
};

const SprintSummary = ({ sprint, issues, now, projectKey, showProject, onComplete }) => {
  const sprintIssues = issues.filter((issue) => issue.sprintId === sprint.id && !issue.archivedAt);
  const done = sprintIssues.filter(isDone).length;
  const percent = sprintIssues.length ? Math.round((done / sprintIssues.length) * 100) : 0;
  const endedDays = sprint.endsAt ? Math.floor((now - Date.parse(sprint.endsAt)) / DAY) : -1;
  const ended = endedDays >= 1;
  return (
    <div>
      <p className='text-lg font-bold break-words'>
        {showProject && (
          <span className='mr-2 font-mono text-xs font-bold text-[#635648] dark:text-[#c9bbaa]'>{projectKey}</span>
        )}
        {sprint.name}
      </p>
      <p className='mt-1 text-sm text-[#635648] dark:text-[#c9bbaa]'>
        {formatSprintDates(sprint.startsAt, sprint.endsAt)}
      </p>
      {ended && (
        <p className='mt-2 text-sm font-semibold text-rose-700 dark:text-rose-300'>
          Ended {endedDays} {endedDays === 1 ? 'day' : 'days'} ago and is still open.
        </p>
      )}
      {sprint.goal && <p className='mt-3 text-sm break-words'>{sprint.goal}</p>}
      <div className='mt-4 flex justify-between text-sm'>
        <span>Completed</span>
        <strong className='tabular-nums'>
          {done} / {sprintIssues.length} ({percent}%)
        </strong>
      </div>
      <div
        role='progressbar'
        aria-label={`${sprint.name} completion`}
        aria-valuemin={0}
        aria-valuemax={sprintIssues.length || 1}
        aria-valuenow={done}
        className='mt-2 h-2 overflow-hidden rounded-full bg-[#ece4d4] dark:bg-[#463f37]'
      >
        <div className='h-full rounded-full bg-[#145b43] dark:bg-[#88dbb6]' style={{ width: `${percent}%` }} />
      </div>
      <div className='mt-4 flex flex-wrap gap-2'>
        {ended && onComplete && (
          <button
            type='button'
            onClick={() => onComplete(sprint)}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#145b43] px-3 text-sm font-semibold text-[#145b43] transition hover:bg-[#145b43]/10 dark:border-[#88dbb6] dark:text-[#9fe6c4] dark:hover:bg-[#88dbb6]/10 ${FOCUS_RING}`}
          >
            <FiCheckCircle aria-hidden='true' className='size-4' />
            Complete sprint
          </button>
        )}
        <Link
          href={workspaceHref('board', { project: projectKey, sprintId: sprint.id })}
          className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#dfd7c8] px-3 text-sm font-semibold transition hover:bg-[#f7f1e3] dark:border-[#463f37] dark:hover:bg-white/5 ${FOCUS_RING}`}
        >
          {ended && !onComplete ? 'Complete on sprint board' : 'Open sprint board'}
          <FiArrowRight aria-hidden='true' className='size-4' />
        </Link>
      </div>
    </div>
  );
};

const BULK_CONTROL = `min-h-11 rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-2.5 text-sm font-semibold dark:border-[#463f37] dark:bg-[#191a18] ${FOCUS_RING}`;

const Overview = ({ returnTo, data, allProjects = false, onCompleteSprint, onNotice }) => {
  const router = useRouter();
  const all = useAllProjectsOverview(data.projects || [], allProjects);
  const project = data.project;
  const issues = allProjects ? all.issues : data.issues;
  const sprints = allProjects ? all.sprints : data.sprints;
  const now = (allProjects ? all.loadedAt : data.loadedAt) || data.loadedAt;
  const partialErrors = allProjects ? [] : data.partialErrors || [];
  const tabsRef = useRef(null);
  const listRef = useRef(null);
  const [fade, setFade] = useState(false);
  const [selection, setSelection] = useState(() => new Set());
  const [confirmClose, setConfirmClose] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState('');

  const openIssues = issues.filter((issue) => !issue.archivedAt && !isDone(issue));
  const updatedAt = (issue) => Date.parse(issue.updatedAt || issue.createdAt);
  const overdue = (issue) => Boolean(issue.dueAt) && Date.parse(issue.dueAt) < now;
  const dueSoon = (issue) => Boolean(issue.dueAt) && !overdue(issue) && Date.parse(issue.dueAt) <= now + 3 * DAY;
  const blocked = (issue) => issue.workState?.toLowerCase() === 'blocked';
  const highPriority = (issue) => ['highest', 'high'].includes(issue.priority);
  const inactive = (issue) => now - updatedAt(issue) >= STALE_DAYS * DAY;
  const rank = (issue) =>
    priorities.indexOf(issue.priority) === -1 ? priorities.length : priorities.indexOf(issue.priority);
  const byPriority = (a, b) => rank(a) - rank(b) || Date.parse(a.createdAt) - Date.parse(b.createdAt);
  const byDue = (a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt) || byPriority(a, b);
  const byUrgency = (a, b) =>
    Number(overdue(b)) - Number(overdue(a)) ||
    Number(blocked(b)) - Number(blocked(a)) ||
    rank(a) - rank(b) ||
    (a.dueAt ? Date.parse(a.dueAt) : Infinity) - (b.dueAt ? Date.parse(b.dueAt) : Infinity) ||
    Date.parse(a.createdAt) - Date.parse(b.createdAt);
  const queueItems = {
    attention: openIssues.filter((issue) => blocked(issue) || overdue(issue) || dueSoon(issue) || highPriority(issue)),
    overdue: openIssues.filter(overdue),
    due: openIssues.filter(dueSoon),
    stale: openIssues.filter(inactive),
    unassigned: openIssues.filter((issue) => !issue.assignee),
    open: openIssues
  };
  const sorters = {
    attention: byUrgency,
    overdue: byDue,
    due: byDue,
    stale: (a, b) => updatedAt(a) - updatedAt(b),
    unassigned: byPriority,
    open: byPriority
  };
  const requested = QUEUES.find((queue) => queue.key === router.query.triage);
  // With no queue in the URL, open the first queue that has something in it.
  const autoQueue = QUEUES.find((queue) => AUTO_QUEUE_ORDER.includes(queue.key) && queueItems[queue.key].length);
  const selected = requested || autoQueue || QUEUES[0];
  const autoPicked = !requested && selected.key !== 'attention';
  const rows = [...queueItems[selected.key]].sort(sorters[selected.key]);
  const rowKeys = rows.map((issue) => issue.key).join(',');

  // Status is only worth a label when it differs from what most rows say.
  const statusCounts = rows.reduce((counts, issue) => {
    const name = issue.status?.name || 'Backlog';
    counts[name] = (counts[name] || 0) + 1;
    return counts;
  }, {});
  const commonStatus = Object.entries(statusCounts).sort((a, b) => b[1] - a[1])[0]?.[0];

  const queueHref = (key) => workspaceHref('overview', { project: allProjects ? 'all' : project.key, triage: key });

  // Selection only keeps issues that are still in the current queue.
  useEffect(() => {
    setSelection((current) => {
      const visible = new Set(rowKeys.split(','));
      const next = new Set([...current].filter((key) => visible.has(key)));
      return next.size === current.size ? current : next;
    });
    setConfirmClose(false);
  }, [rowKeys]);

  // Keep the selected tab in view on narrow screens, and fade the edge while more tabs are off-screen.
  useEffect(() => {
    const nav = tabsRef.current;
    if (!nav) return undefined;
    const active = nav.querySelector('[aria-current="true"]');
    if (active && nav.scrollWidth > nav.clientWidth) {
      const left = active.offsetLeft - nav.offsetLeft;
      if (left < nav.scrollLeft || left + active.offsetWidth > nav.scrollLeft + nav.clientWidth) {
        nav.scrollLeft = Math.max(0, left - 16);
      }
    }
    const update = () => setFade(nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 4);
    update();
    nav.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      nav.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [selected.key, allProjects]);

  const toggle = (key) =>
    setSelection((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  // Keyboard: 1-6 switch queue, J/K move between rows, X selects the focused row.
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTypingTarget(event.target) || document.querySelector('dialog[open], [role="dialog"]')) return;
      const index = Number(event.key) - 1;
      if (Number.isInteger(index) && QUEUES[index]) {
        event.preventDefault();
        router.replace(queueHref(QUEUES[index].key), undefined, { shallow: true, scroll: false });
        return;
      }
      const key = event.key.toLowerCase();
      if (!['j', 'k', 'x'].includes(key)) return;
      const links = [...(listRef.current?.querySelectorAll('[data-triage-row]') || [])];
      if (!links.length) return;
      const current = links.indexOf(document.activeElement);
      event.preventDefault();
      if (key === 'x') {
        if (current >= 0) toggle(links[current].dataset.triageRow);
        return;
      }
      const next = key === 'j' ? Math.min(links.length - 1, current + 1) : Math.max(0, current - 1);
      links[current === -1 ? 0 : next].focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  });

  const allSelected = rows.length > 0 && rows.every((issue) => selection.has(issue.key));
  const selectedIssues = rows.filter((issue) => selection.has(issue.key));
  const sprintTargets = allProjects
    ? []
    : (data.sprints || []).filter((sprint) => ['active', 'planned'].includes(sprint.state));

  const runBulk = async (verb, action) => {
    setBulkBusy(true);
    setBulkError('');
    const failures = [];
    for (const issue of selectedIssues) {
      try {
        await action(issue);
      } catch (error) {
        failures.push(`${issue.key}: ${error.message}`);
      }
    }
    const succeeded = selectedIssues.length - failures.length;
    if (allProjects) await all.reload();
    setBulkBusy(false);
    setConfirmClose(false);
    if (failures.length) {
      setBulkError(`${succeeded} of ${selectedIssues.length} ${verb}. ${failures.join(' · ')}`);
    } else {
      setSelection(new Set());
      onNotice?.(
        `${verb.charAt(0).toUpperCase()}${verb.slice(1)} ${succeeded} ${succeeded === 1 ? 'issue' : 'issues'}.`
      );
    }
  };
  const doneStatusFor = (issue) => {
    const statuses = allProjects ? all.statusesByProject[issue.projectKey] || [] : data.statuses || [];
    return statuses.find((status) => status.category === 'done');
  };
  const canClose = selectedIssues.length > 0 && selectedIssues.every((issue) => doneStatusFor(issue));

  const activeSprints = sprints.filter((sprint) => sprint.state === 'active');
  const staleCount = queueItems.stale.length;
  const oldestStaleDays = staleCount ? Math.floor((now - Math.min(...queueItems.stale.map(updatedAt))) / DAY) : 0;

  if (allProjects && all.status !== 'ready') return <WorkspaceLoading />;

  return (
    <div className='grid items-start gap-5 xl:grid-cols-[minmax(0,1.8fr)_minmax(18rem,1fr)]'>
      <section
        className='min-w-0 rounded-xl border border-[#dfd7c8] bg-[#fffcf5] dark:border-[#463f37] dark:bg-[#21221f]'
        aria-labelledby='triage-heading'
      >
        <h2 id='triage-heading' className='sr-only'>
          Issue triage
        </h2>
        <div className='relative border-b border-[#dfd7c8] dark:border-[#463f37]'>
          <div className='p-2 md:hidden'>
            <label htmlFor='overview-queue-filter-select' className='sr-only'>
              Filter issues
            </label>
            <select
              id='overview-queue-filter-select'
              name='queue-filter'
              value={selected.key}
              onChange={(event) => {
                router.push(queueHref(event.target.value), undefined, { shallow: true, scroll: false });
              }}
              className={`min-h-11 w-full rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] px-3 text-base font-semibold text-[#302821] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6] ${FOCUS_RING}`}
            >
              {QUEUES.map((queue) => (
                <option
                  key={queue.key}
                  value={queue.key}
                  className='bg-[#fcf8ef] text-[#302821] dark:bg-[#191a18] dark:text-[#faf3e6]'
                >
                  {queue.label} ({queueItems[queue.key].length})
                </option>
              ))}
            </select>
          </div>
          <nav
            ref={tabsRef}
            aria-label='Triage queues'
            className='hidden gap-0.5 overflow-x-auto p-2 [scrollbar-width:none] md:flex md:flex-wrap'
          >
            {QUEUES.map((queue, index) => {
              const count = queueItems[queue.key].length;
              const isSelected = selected.key === queue.key;
              return (
                <Fragment key={queue.key}>
                  {queue.key === 'unassigned' && (
                    <span aria-hidden='true' className='mx-1 my-2 w-px shrink-0 bg-[#dfd7c8] dark:bg-[#463f37]' />
                  )}
                  <Link
                    href={queueHref(queue.key)}
                    shallow
                    scroll={false}
                    aria-current={isSelected ? 'true' : undefined}
                    aria-keyshortcuts={String(index + 1)}
                    className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-sm ${FOCUS_RING} ${
                      isSelected
                        ? 'bg-[#145b43]/10 font-semibold text-[#145b43] dark:bg-[#88dbb6]/15 dark:text-[#9fe6c4]'
                        : count === 0 || queue.quiet
                          ? 'text-[#6b5e50] hover:bg-[#f7f1e3] dark:text-[#b3a593] dark:hover:bg-white/5'
                          : 'font-medium text-[#302821] hover:bg-[#f7f1e3] dark:text-[#faf3e6] dark:hover:bg-white/5'
                    }`}
                  >
                    <span>{queue.label}</span>
                    <span className='tabular-nums'>
                      {count}
                      <span className='sr-only'> {count === 1 ? 'issue' : 'issues'}</span>
                    </span>
                  </Link>
                </Fragment>
              );
            })}
          </nav>
          {fade && (
            <span
              aria-hidden='true'
              className='pointer-events-none absolute inset-y-0 right-0 hidden w-10 rounded-tr-xl bg-gradient-to-l from-[#fffcf5] dark:from-[#21221f]'
            />
          )}
        </div>
        <p className='m-0 px-4 py-2.5 text-xs text-[#635648] dark:text-[#c9bbaa]' aria-live='polite'>
          {autoPicked && (
            <>
              <span className='font-semibold text-[#302821] dark:text-[#faf3e6]'>Nothing needs attention.</span> Showing{' '}
              {selected.label.toLowerCase()} issues.{' '}
            </>
          )}
          {selected.rule}
        </p>
        {allProjects && all.failed?.length > 0 && (
          <p
            role='alert'
            className='mx-4 mb-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200'
          >
            Couldn&rsquo;t load {all.failed.join(', ')}.{' '}
            <button type='button' onClick={all.reload} className='font-semibold underline'>
              Retry
            </button>
          </p>
        )}
        {rows.length === 0 && (
          <div className='border-t border-[#ece4d4] p-6 text-sm text-pretty text-[#635648] dark:border-[#463f37]/70 dark:text-[#c9bbaa]'>
            {selected.key === 'attention' && staleCount > 0 ? (
              <p>
                Nothing urgent. {staleCount} {staleCount === 1 ? 'issue hasn’t' : 'issues haven’t'} moved in{' '}
                {oldestStaleDays}+ days.{' '}
                <Link
                  href={queueHref('stale')}
                  shallow
                  scroll={false}
                  className={`font-semibold text-[#145b43] underline underline-offset-2 dark:text-[#9fe6c4] ${FOCUS_RING}`}
                >
                  Show stale issues
                </Link>
              </p>
            ) : selected.key === 'attention' ? (
              <p>Nothing needs attention: no open issue is blocked, overdue, due within 3 days or high priority.</p>
            ) : (
              <p>No open issues in this queue.</p>
            )}
          </div>
        )}
        {rows.length > 0 && (
          <div className='flex min-h-11 items-center border-t border-[#ece4d4] dark:border-[#463f37]/70'>
            <label className='inline-flex min-h-11 cursor-pointer items-center gap-2 pr-3 text-xs font-medium text-[#635648] dark:text-[#c9bbaa]'>
              <span className='grid w-11 place-items-center'>
                <input
                  type='checkbox'
                  checked={allSelected}
                  onChange={() => setSelection(allSelected ? new Set() : new Set(rows.map((issue) => issue.key)))}
                  className='size-4 accent-[#145b43] dark:accent-[#88dbb6] dark:scheme-dark'
                />
              </span>
              {selection.size ? `${selection.size} selected` : 'Select all'}
            </label>
          </div>
        )}
        <ul ref={listRef} className='m-0 list-none p-0'>
          {rows.map((raw) => {
            const issue = toDisplayIssue(raw);
            const showPriority = raw.type === 'bug' || highPriority(raw);
            const reporter = raw.reporter?.includes('@') ? raw.reporter.split('@')[0] : raw.reporter;
            const source = SOURCE_LABELS[raw.source];
            const staleDays = Math.floor((now - updatedAt(raw)) / DAY);
            return (
              <li
                key={raw.key}
                className={`grid grid-cols-[2.75rem_minmax(0,1fr)] border-t border-[#ece4d4] dark:border-[#463f37]/70 ${
                  selection.has(raw.key) ? 'bg-[#145b43]/[0.06] dark:bg-[#88dbb6]/[0.07]' : ''
                }`}
              >
                <label className='flex cursor-pointer items-start justify-center pt-3.5'>
                  <span className='sr-only'>Select {raw.key}</span>
                  <input
                    type='checkbox'
                    checked={selection.has(raw.key)}
                    onChange={() => toggle(raw.key)}
                    className='size-4 accent-[#145b43] dark:accent-[#88dbb6] dark:scheme-dark'
                  />
                </label>
                <IssueLink
                  issue={issue}
                  returnTo={returnTo}
                  rowKey={raw.key}
                  className={`grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-3 py-3 pr-4 hover:bg-[#f7f1e3] dark:hover:bg-white/5 ${FOCUS_RING} focus-visible:outline-offset-[-3px]`}
                >
                  <div className='min-w-0'>
                    <div className='flex items-start gap-2'>
                      <TypeIcon type={issue.type} />
                      <strong className='text-sm break-words'>{issue.title}</strong>
                    </div>
                    <div className='mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#635648] dark:text-[#c9bbaa]'>
                      <span className='font-mono'>{issue.key}</span>
                      {showPriority && <SeverityCapsule priority={issue.priority} />}
                      {blocked(raw) && <span className='font-semibold text-rose-700 dark:text-rose-300'>Blocked</span>}
                      {issue.due && (
                        <span className={overdue(raw) ? 'font-semibold text-rose-700 dark:text-rose-300' : ''}>
                          {overdue(raw) ? 'Overdue' : 'Due'} {issue.due}
                        </span>
                      )}
                      <span>
                        Opened {relativeAge(Date.parse(raw.createdAt), now)}
                        {(reporter || source) && ` by ${[reporter, source].filter(Boolean).join(' ')}`}
                      </span>
                      {inactive(raw) && <span>No update in {staleDays} days</span>}
                      {issue.assignee && <span>{issue.assignee}</span>}
                    </div>
                  </div>
                  {issue.status !== commonStatus && (
                    <span className='pt-0.5 text-xs whitespace-nowrap text-[#635648] dark:text-[#c9bbaa]'>
                      {issue.status}
                    </span>
                  )}
                </IssueLink>
              </li>
            );
          })}
        </ul>
        {selection.size > 0 && (
          <div
            role='region'
            aria-label='Bulk actions'
            className='sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-[#dfd7c8] bg-[#f7f1e3] px-4 py-3 dark:border-[#463f37] dark:bg-[#191a18]'
          >
            <strong className='mr-1 text-sm'>
              {selection.size} {selection.size === 1 ? 'issue' : 'issues'}
            </strong>
            {confirmClose ? (
              <>
                <span className='text-sm'>Close {selection.size === 1 ? 'it' : 'them'} and mark as done?</span>
                <button
                  type='button'
                  disabled={bulkBusy}
                  onClick={() => runBulk('closed', (issue) => data.moveIssueStatus(issue, doneStatusFor(issue).id))}
                  className={`min-h-11 rounded-lg bg-[#145b43] px-3 text-sm font-semibold text-white disabled:opacity-50 ${FOCUS_RING}`}
                >
                  {bulkBusy ? 'Closing…' : 'Close issues'}
                </button>
                <button type='button' onClick={() => setConfirmClose(false)} className={BULK_CONTROL}>
                  Cancel
                </button>
              </>
            ) : (
              <>
                <select
                  aria-label='Set priority for selected issues'
                  value=''
                  disabled={bulkBusy}
                  onChange={(event) =>
                    event.target.value &&
                    runBulk('updated', (issue) => data.updateIssue(issue, { priority: event.target.value }))
                  }
                  className={BULK_CONTROL}
                >
                  <option value=''>Set priority…</option>
                  {priorities.map((value) => (
                    <option key={value} value={value}>
                      {capitalize(value)}
                    </option>
                  ))}
                </select>
                {sprintTargets.length > 0 && (
                  <select
                    aria-label='Move selected issues to a sprint'
                    value=''
                    disabled={bulkBusy}
                    onChange={(event) =>
                      event.target.value && runBulk('moved', (issue) => data.moveIssueSprint(issue, event.target.value))
                    }
                    className={BULK_CONTROL}
                  >
                    <option value=''>Move to sprint…</option>
                    {sprintTargets.map((sprint) => (
                      <option key={sprint.id} value={sprint.id}>
                        {sprint.name}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type='button'
                  disabled={bulkBusy || !canClose}
                  onClick={() => setConfirmClose(true)}
                  title={canClose ? undefined : 'No done status is set up for this project'}
                  className={`${BULK_CONTROL} disabled:opacity-50`}
                >
                  Close…
                </button>
                <button
                  type='button'
                  onClick={() => setSelection(new Set())}
                  className={`min-h-11 px-2 text-sm font-semibold text-[#635648] underline underline-offset-2 dark:text-[#c9bbaa] ${FOCUS_RING}`}
                >
                  Clear
                </button>
              </>
            )}
            {allProjects && (
              <span className='basis-full text-xs text-[#635648] dark:text-[#c9bbaa]'>
                To move issues into a sprint, open one project.
              </span>
            )}
            {bulkError && (
              <p role='alert' className='basis-full text-xs text-rose-700 dark:text-rose-300'>
                {bulkError}
              </p>
            )}
          </div>
        )}
        <div className='flex flex-wrap items-center justify-between gap-2 border-t border-[#dfd7c8] px-4 py-1 dark:border-[#463f37]'>
          <p className='m-0 hidden text-xs text-[#635648] pointer-fine:block dark:text-[#c9bbaa]'>
            <kbd className='font-sans font-semibold'>1</kbd>–<kbd className='font-sans font-semibold'>6</kbd> queues ·{' '}
            <kbd className='font-sans font-semibold'>J</kbd>/<kbd className='font-sans font-semibold'>K</kbd> move ·{' '}
            <kbd className='font-sans font-semibold'>X</kbd> select
          </p>
          {!allProjects && (
            <Link
              href={workspaceHref('backlog', { project: project.key })}
              className={`ml-auto inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[#145b43] dark:text-[#9fe6c4] ${FOCUS_RING}`}
            >
              Open full backlog
              <FiArrowRight aria-hidden='true' className='size-4' />
            </Link>
          )}
        </div>
      </section>
      <aside className='space-y-4'>
        <section
          aria-labelledby='sprint-heading'
          className='rounded-xl border border-[#dfd7c8] bg-[#fffcf5] p-5 dark:border-[#463f37] dark:bg-[#21221f]'
        >
          <h2 id='sprint-heading' className='text-base font-semibold'>
            {activeSprints.length > 1 ? 'Active sprints' : 'Active sprint'}
          </h2>
          {partialErrors.includes('sprints') ? (
            <p className='mt-2 text-sm text-[#635648] dark:text-[#c9bbaa]'>Sprint information is unavailable.</p>
          ) : activeSprints.length ? (
            <div className='mt-4 space-y-6'>
              {activeSprints.map((sprint) => (
                <SprintSummary
                  key={sprint.id}
                  sprint={sprint}
                  issues={issues}
                  now={now}
                  projectKey={sprint.projectKey || project.key}
                  showProject={allProjects}
                  onComplete={allProjects ? null : onCompleteSprint}
                />
              ))}
            </div>
          ) : (
            <>
              <p className='mt-2 text-sm text-[#635648] dark:text-[#c9bbaa]'>
                No active sprint. Plan or start one from the backlog.
              </p>
              {!allProjects && (
                <Link
                  href={workspaceHref('backlog', { project: project.key })}
                  className={`mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-lg text-sm font-semibold text-[#145b43] dark:text-[#9fe6c4] ${FOCUS_RING}`}
                >
                  Plan a sprint
                  <FiArrowRight aria-hidden='true' className='size-4' />
                </Link>
              )}
            </>
          )}
        </section>
      </aside>
    </div>
  );
};

const NewSprintForm = ({ onCreate, onClose }) => {
  const [name, setName] = useState('');
  const [goal, setGoal] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    if (!name.trim()) {
      setError('Enter a sprint name.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onCreate({ name: name.trim(), goal: goal.trim() });
      onClose();
    } catch (submitError) {
      setError(submitError.message || 'Could not create sprint. Please try again.');
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      className='mb-4 flex flex-wrap items-end gap-2 rounded-2xl border border-dashed border-[#dfd7c8] bg-[#fffcf5] p-3 dark:border-[#463f37] dark:bg-[#21221f]'
    >
      <label className='grid w-full gap-1 text-xs font-bold sm:w-auto'>
        Sprint name
        <input
          autoFocus
          required
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setError(null);
          }}
          className='min-h-11 rounded-lg border border-[#dfd7c8] bg-transparent px-3 text-sm font-normal dark:border-[#463f37]'
          placeholder='Sprint 1'
        />
      </label>
      <p className='w-full text-xs text-[#635648] dark:text-[#c9bbaa]'>
        Give this sprint a short name; add a goal if useful.
      </p>
      <label className='grid w-full gap-1 text-xs font-bold sm:w-auto'>
        Goal (optional)
        <input
          value={goal}
          onChange={(event) => setGoal(event.target.value)}
          className='min-h-11 rounded-lg border border-[#dfd7c8] bg-transparent px-3 text-sm font-normal dark:border-[#463f37]'
          placeholder='What are we trying to ship?'
        />
      </label>
      <button type='submit' disabled={submitting} className='button min-h-11 text-xs disabled:opacity-60'>
        {submitting ? 'Creating…' : 'Create sprint'}
      </button>
      <button
        type='button'
        onClick={onClose}
        className='min-h-11 rounded-lg px-3 py-2 text-xs font-bold hover:bg-[#f7f1e3] dark:hover:bg-[#2f302b]'
      >
        Cancel
      </button>
      {error && (
        <p role='alert' className='w-full text-xs font-semibold text-rose-700 dark:text-rose-300'>
          {error}
        </p>
      )}
    </form>
  );
};

const StartSprintForm = ({ onStart, onClose }) => {
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [emptyConfirm, setEmptyConfirm] = useState(false);

  useEffect(() => {
    setStartsAt(new Date().toISOString().slice(0, 10));
    setEndsAt(new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10));
  }, []);

  const submit = async (event, force = false) => {
    event?.preventDefault();
    if (submitting) return;
    const startTime = Date.parse(`${startsAt}T00:00:00.000Z`);
    const endTime = Date.parse(`${endsAt}T00:00:00.000Z`);
    if (!Number.isFinite(startTime) || !Number.isFinite(endTime)) {
      setError('Choose a start and end date.');
      return;
    }
    if (endTime < startTime) {
      setError('End date must be on or after the start date.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onStart({ startsAt: new Date(startTime).toISOString(), endsAt: new Date(endTime).toISOString(), force });
      onClose();
    } catch (submitError) {
      if (submitError.code === 'EMPTY_SPRINT') {
        setEmptyConfirm(true);
        setSubmitting(false);
        return;
      }
      setError(submitError.message || 'Could not start sprint. Please try again.');
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      className='mt-3 flex flex-wrap items-end gap-2 border-t border-[#dfd7c8] pt-3 dark:border-[#463f37]'
    >
      <label className='grid w-full gap-1 text-xs font-bold sm:w-auto'>
        Starts
        <input
          type='date'
          required
          value={startsAt}
          onChange={(event) => {
            setStartsAt(event.target.value);
            setEmptyConfirm(false);
            setError(null);
          }}
          className='min-h-11 rounded-lg border border-[#dfd7c8] bg-transparent px-3 text-sm font-normal dark:border-[#463f37]'
        />
      </label>
      <label className='grid w-full gap-1 text-xs font-bold sm:w-auto'>
        Ends
        <input
          type='date'
          required
          min={startsAt || undefined}
          value={endsAt}
          onChange={(event) => {
            setEndsAt(event.target.value);
            setEmptyConfirm(false);
            setError(null);
          }}
          className='min-h-11 rounded-lg border border-[#dfd7c8] bg-transparent px-3 text-sm font-normal dark:border-[#463f37]'
        />
      </label>
      <p className='w-full text-xs text-[#635648] dark:text-[#c9bbaa]'>
        Choose the sprint window. End date cannot precede start date.
      </p>
      {emptyConfirm ? (
        <button
          type='button'
          onClick={(event) => submit(event, true)}
          disabled={submitting}
          className='min-h-11 rounded-lg bg-rose-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-60'
        >
          No issues planned -- start anyway?
        </button>
      ) : (
        <button type='submit' disabled={submitting} className='button min-h-11 text-xs disabled:opacity-60'>
          {submitting ? 'Starting…' : 'Start sprint'}
        </button>
      )}
      <button
        type='button'
        onClick={onClose}
        className='min-h-11 rounded-lg px-3 py-2 text-xs font-bold hover:bg-[#f7f1e3] dark:hover:bg-[#2f302b]'
      >
        Cancel
      </button>
      {error && (
        <p role='alert' className='w-full text-xs font-semibold text-rose-700 dark:text-rose-300'>
          {error}
        </p>
      )}
    </form>
  );
};

const IssueRow = ({ issue, returnTo, sprintOptions, onMoveSprint }) => {
  const openModal = useContext(IssueModalContext);
  return (
    <div
      onClick={(event) => {
        if (openModal && !isInteractiveTarget(event.target)) openModal(issue.key);
      }}
      className='grid cursor-pointer grid-cols-[auto_1fr_auto_auto_auto] items-center gap-3 border-b border-slate-100 px-4 py-2 last:border-0 hover:bg-slate-50/70 dark:border-slate-800 dark:hover:bg-slate-900/40'
    >
      <CreatorAvatar creator={issue.creator} />
      <IssueLink issue={issue} returnTo={returnTo}>
        <div className='flex items-center gap-2'>
          <TypeIcon type={issue.type} />
          <strong className='text-sm'>{issue.title}</strong>
          <WorkStateBadge workState={issue.workState} />
        </div>
        <IssueMeta issue={issue} showPriority />
      </IssueLink>
      <CategoryCapsule category={issue.category} className='hidden sm:inline-flex' />
      <span
        className={`inline-flex h-5 items-center whitespace-nowrap rounded-full px-2.5 text-xs font-bold ${badgeClass(issue.status)}`}
      >
        {issue.status}
      </span>
      <select
        value={issue.sprintId || ''}
        onChange={(event) => onMoveSprint(event.target.value || null)}
        aria-label={`Move ${issue.key} to a different sprint`}
        className='rounded-lg border border-slate-200 bg-slate-50 pl-2.5 pr-7 py-1 text-xs font-medium min-w-[6.5rem] dark:border-slate-800 dark:bg-slate-900'
      >
        <option value=''>Backlog</option>
        {sprintOptions.map((sprint) => (
          <option key={sprint.id} value={sprint.id}>
            {sprint.name}
          </option>
        ))}
      </select>
    </div>
  );
};

const SprintSwitcherDropdown = ({
  sprints = [],
  currentSprintId,
  issues = [],
  onSelectSprint,
  onComplete,
  completeDisabled = false
}) => {
  const activeSprints = sprints.filter((s) => s.state === 'active');
  const plannedSprints = sprints.filter((s) => s.state === 'planned');
  const closedSprints = sprints.filter((s) => isClosedSprintState(s.state));

  const currentSprint =
    sprints.find((s) => s.id === currentSprintId) || activeSprints[0] || plannedSprints[0] || sprints[0];

  const getSprintPoints = (sprintId) => {
    return issues
      .filter((i) => i.sprintId === sprintId && !i.archivedAt)
      .reduce((acc, i) => acc + (Number(i.estimate ?? i.storyPoints) || 0), 0);
  };

  const getSprintIssueCount = (sprintId) => {
    return issues.filter((i) => i.sprintId === sprintId && !i.archivedAt).length;
  };

  if (!currentSprint && sprints.length === 0) return null;

  return (
    <Popover className='relative min-w-0 max-w-full'>
      {({ open, close }) => (
        <>
          <PopoverButton
            type='button'
            className={`flex min-h-[44px] w-full max-w-full min-w-0 items-center justify-start gap-1.5 rounded-xl px-1.5 py-1.5 text-sm font-semibold text-[#302821] transition hover:bg-[#f7f1e3] sm:min-h-0 sm:w-auto sm:justify-between sm:gap-2 sm:border sm:border-[#8c7d68]/80 sm:bg-[#fcf8ef] sm:px-3 sm:text-xs sm:shadow-2xs dark:text-[#faf3e6] dark:hover:bg-[#2f302b] dark:sm:border-[#7a6e5f]/80 dark:sm:bg-[#21221f] ${FOCUS_RING}`}
          >
            <span className='sr-only'>Sprint: </span>
            <span className='flex min-w-0 items-center gap-1.5'>
              {currentSprint?.state === 'active' && (
                <span aria-hidden='true' className='size-2 shrink-0 rounded-full bg-emerald-600 dark:bg-emerald-400' />
              )}
              {currentSprint?.state === 'planned' && (
                <span aria-hidden='true' className='size-2 shrink-0 rounded-full bg-amber-600 dark:bg-amber-400' />
              )}
              {isClosedSprintState(currentSprint?.state) && (
                <span aria-hidden='true' className='size-2 shrink-0 rounded-full bg-[#635648] dark:bg-[#c9bbaa]' />
              )}
              <span className='min-w-0 max-w-[11rem] truncate text-[17px] font-bold tracking-tight text-[#302821] sm:max-w-[9rem] sm:text-xs sm:tracking-normal dark:text-[#faf3e6]'>
                {currentSprint?.name || 'Select Sprint'}
              </span>
            </span>

            {currentSprint?.state === 'active' && currentSprint.endsAt && (
              <span className='hidden shrink-0 rounded-md border border-emerald-700/30 bg-emerald-50 px-1.5 py-0.5 font-mono text-xs font-bold text-[#145b43] sm:inline-block dark:border-emerald-700 dark:bg-emerald-950/80 dark:text-[#88dbb6]'>
                {sprintTimeLabel(currentSprint.endsAt)}
              </span>
            )}
            {currentSprint?.state === 'planned' && (
              <span className='hidden shrink-0 rounded-md border border-amber-700/30 bg-amber-50 px-1.5 py-0.5 text-xs font-bold text-amber-800 sm:inline-block dark:border-amber-700 dark:bg-amber-950/80 dark:text-amber-200'>
                Planned
              </span>
            )}
            {isClosedSprintState(currentSprint?.state) && (
              <span className='hidden shrink-0 rounded-md border border-[#8c7d68]/60 bg-[#f7f1e3] px-1.5 py-0.5 text-xs font-bold text-[#635648] sm:inline-block dark:border-[#7a6e5f]/60 dark:bg-[#191a18] dark:text-[#c9bbaa]'>
                Archived
              </span>
            )}

            <FiChevronDown
              aria-hidden='true'
              className={`size-3.5 shrink-0 text-[#635648] transition-transform dark:text-[#c9bbaa] ${open ? 'rotate-180' : ''}`}
            />
          </PopoverButton>

          <PopoverPanel
            anchor='bottom start'
            portal
            className='z-[70] w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-[#dfd7c8] bg-[#fffcf5] p-2 text-xs text-[#302821] shadow-xl [--anchor-gap:6px] [--anchor-padding:12px] sm:w-80 dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]'
          >
            <div className='max-h-80 space-y-2.5 overflow-y-auto pr-1'>
              {/* Active Sprints */}
              {activeSprints.length > 0 && (
                <div>
                  <div className='flex items-center gap-1.5 px-2 py-1 text-xs font-bold uppercase tracking-wider text-[#145b43] dark:text-[#88dbb6]'>
                    <span aria-hidden='true' className='size-1.5 rounded-full bg-[#145b43] dark:bg-[#88dbb6]' />
                    <span>Active Sprint</span>
                  </div>
                  {activeSprints.map((s) => {
                    const isSelected = s.id === currentSprint?.id;
                    const pts = getSprintPoints(s.id);
                    const count = getSprintIssueCount(s.id);
                    return (
                      <button
                        key={s.id}
                        type='button'
                        onClick={() => {
                          onSelectSprint(s.id);
                          close();
                        }}
                        className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl p-2 text-left transition ${FOCUS_RING} ${
                          isSelected
                            ? 'border border-[#145b43]/40 bg-[#145b43]/10 dark:border-[#88dbb6]/40 dark:bg-[#88dbb6]/12'
                            : 'hover:bg-[#f7f1e3] dark:hover:bg-[#2f302b]'
                        }`}
                      >
                        <div className='min-w-0'>
                          <div className='flex items-center gap-1.5'>
                            <span className='truncate font-bold text-[#302821] dark:text-[#faf3e6]'>{s.name}</span>
                            {isSelected && (
                              <span aria-hidden='true' className='text-xs font-bold text-[#145b43] dark:text-[#88dbb6]'>
                                ✓
                              </span>
                            )}
                          </div>
                          <div className='text-xs text-[#635648] dark:text-[#c9bbaa]'>
                            {formatSprintDates(s.startsAt, s.endsAt)}
                            {s.endsAt ? ` • ${sprintTimeLabel(s.endsAt)}` : ''}
                          </div>
                        </div>
                        <div className='shrink-0 text-right'>
                          <div className='font-mono font-bold text-[#302821] dark:text-[#faf3e6]'>{pts} pts</div>
                          <div className='text-xs text-[#635648] dark:text-[#c9bbaa]'>{count} issues</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Planned Sprints */}
              {plannedSprints.length > 0 && (
                <div>
                  <div className='flex items-center gap-1.5 px-2 py-1 text-xs font-bold uppercase tracking-wider text-[#8d422b] dark:text-[#f5c5a3]'>
                    <span aria-hidden='true' className='size-1.5 rounded-full bg-[#8d422b] dark:bg-[#f5c5a3]' />
                    <span>Upcoming / Planned ({plannedSprints.length})</span>
                  </div>
                  {plannedSprints.map((s) => {
                    const isSelected = s.id === currentSprint?.id;
                    const pts = getSprintPoints(s.id);
                    const count = getSprintIssueCount(s.id);
                    return (
                      <button
                        key={s.id}
                        type='button'
                        onClick={() => {
                          onSelectSprint(s.id);
                          close();
                        }}
                        className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl p-2 text-left transition ${FOCUS_RING} ${
                          isSelected
                            ? 'border border-amber-700/40 bg-amber-50 dark:border-amber-600/50 dark:bg-amber-950/50'
                            : 'hover:bg-[#f7f1e3] dark:hover:bg-[#2f302b]'
                        }`}
                      >
                        <div className='min-w-0'>
                          <div className='flex items-center gap-1.5'>
                            <span className='truncate font-bold text-[#302821] dark:text-[#faf3e6]'>{s.name}</span>
                            {isSelected && (
                              <span aria-hidden='true' className='text-xs font-bold text-amber-800 dark:text-amber-300'>
                                ✓
                              </span>
                            )}
                          </div>
                          <div className='text-xs text-[#635648] dark:text-[#c9bbaa]'>
                            {formatSprintDates(s.startsAt, s.endsAt)}
                          </div>
                        </div>
                        <div className='shrink-0 text-right'>
                          <div className='font-mono font-bold text-[#302821] dark:text-[#faf3e6]'>{pts} pts</div>
                          <div className='text-xs text-[#635648] dark:text-[#c9bbaa]'>{count} issues</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Closed Sprints */}
              {closedSprints.length > 0 && (
                <div>
                  <div className='flex items-center gap-1.5 px-2 py-1 text-xs font-bold uppercase tracking-wider text-[#635648] dark:text-[#c9bbaa]'>
                    <span aria-hidden='true' className='size-1.5 rounded-full bg-[#635648] dark:bg-[#c9bbaa]' />
                    <span>Completed Sprints ({closedSprints.length})</span>
                  </div>
                  {closedSprints.map((s) => {
                    const isSelected = s.id === currentSprint?.id;
                    const pts = getSprintPoints(s.id);
                    const count = getSprintIssueCount(s.id);
                    return (
                      <button
                        key={s.id}
                        type='button'
                        onClick={() => {
                          onSelectSprint(s.id);
                          close();
                        }}
                        className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl p-2 text-left transition ${FOCUS_RING} ${
                          isSelected
                            ? 'border border-[#8c7d68] bg-[#f7f1e3] dark:border-[#7a6e5f] dark:bg-[#191a18]'
                            : 'hover:bg-[#f7f1e3] dark:hover:bg-[#2f302b]'
                        }`}
                      >
                        <div className='min-w-0'>
                          <div className='flex items-center gap-1.5'>
                            <span className='truncate font-bold text-[#302821] dark:text-[#faf3e6]'>{s.name}</span>
                            {isSelected && (
                              <span aria-hidden='true' className='text-xs font-bold text-[#302821] dark:text-[#faf3e6]'>
                                ✓
                              </span>
                            )}
                            <span className='shrink-0 rounded bg-[#f7f1e3] px-1.5 py-0.5 text-xs font-semibold text-[#635648] dark:bg-[#191a18] dark:text-[#c9bbaa]'>
                              Archived
                            </span>
                          </div>
                          <div className='text-xs text-[#635648] dark:text-[#c9bbaa]'>
                            {formatSprintDates(s.startsAt, s.endsAt)}
                          </div>
                        </div>
                        <div className='shrink-0 text-right'>
                          <div className='font-mono font-bold text-[#302821] dark:text-[#faf3e6]'>{pts} pts</div>
                          <div className='text-xs text-[#635648] dark:text-[#c9bbaa]'>{count} issues</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
              {onComplete && currentSprint?.state === 'active' && (
                <div className='mt-2 border-t border-[#dfd7c8] pt-2 sm:hidden dark:border-[#463f37]'>
                  <button
                    type='button'
                    disabled={completeDisabled}
                    onClick={() => {
                      close();
                      onComplete(currentSprint);
                    }}
                    className={`flex min-h-[44px] w-full items-center gap-2 rounded-lg px-2 text-sm font-semibold text-[#145b43] hover:bg-[#f7f1e3] disabled:opacity-50 dark:text-[#88dbb6] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
                  >
                    <FiCheckCircle aria-hidden='true' /> Complete sprint
                  </button>
                </div>
              )}
            </div>
          </PopoverPanel>
        </>
      )}
    </Popover>
  );
};

const CompactSprintCard = ({ sprint, issues = [], onOpenBoard, onStart, onComplete }) => {
  const [starting, setStarting] = useState(false);
  const [confirmingComplete, setConfirmingComplete] = useState(false);
  const sprintIssues = issues.filter((iss) => iss.sprintId === sprint.id && !iss.archivedAt);

  const typeCounts = {
    story: 0,
    task: 0,
    bug: 0,
    epic: 0,
    other: 0
  };

  sprintIssues.forEach((iss) => {
    const t = (iss.issueType || iss.type || 'task').toLowerCase();
    if (t.includes('story')) typeCounts.story++;
    else if (t.includes('bug')) typeCounts.bug++;
    else if (t.includes('task') || t.includes('subtask')) typeCounts.task++;
    else if (t.includes('epic')) typeCounts.epic++;
    else typeCounts.other++;
  });

  const totalPoints = sprintIssues.reduce((sum, iss) => sum + (Number(iss.estimate ?? iss.storyPoints) || 0), 0);
  const doneCount = sprintIssues.filter((iss) => {
    const statusName =
      iss.status?.name?.toLowerCase?.() || (typeof iss.status === 'string' ? iss.status.toLowerCase() : '');
    const category = iss.status?.category?.toLowerCase?.() || '';
    const workState = String(iss.workState || '').toLowerCase();
    return category === 'done' || statusName === 'done' || workState === 'done' || workState === 'rejected';
  }).length;
  const percentDone = sprintIssues.length > 0 ? Math.round((doneCount / sprintIssues.length) * 100) : 0;

  const isActive = sprint.state === 'active';
  const isPlanned = sprint.state === 'planned';

  return (
    <article
      className={`group relative rounded-2xl border p-3.5 shadow-xs transition hover:shadow-md ${
        isActive
          ? 'border-[#145b43]/60 bg-[#fcf8ef] dark:border-[#88dbb6]/50 dark:bg-[#21221f]'
          : 'border-[#dfd7c8] bg-[#fcf8ef] hover:border-[#8d422b]/40 dark:border-[#463f37] dark:bg-[#21221f]'
      }`}
    >
      {/* Top status line */}
      <div className='flex items-center justify-between gap-2 pb-2 border-b border-[#dfd7c8]/80 dark:border-[#463f37]'>
        <div className='flex items-center gap-1.5'>
          {isActive ? (
            <span className='inline-flex items-center gap-1.5 rounded-full bg-emerald-100/80 px-2 py-0.5 text-xs font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200 border border-emerald-300/60 dark:border-emerald-800'>
              <span className='size-1.5 rounded-full bg-emerald-600' />
              Active Sprint
            </span>
          ) : (
            <span className='inline-flex items-center gap-1.5 rounded-full bg-amber-100/80 px-2 py-0.5 text-xs font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-200 border border-amber-300/60 dark:border-amber-800'>
              Upcoming
            </span>
          )}
        </div>
        {isActive && sprint.endsAt ? (
          <span className='text-xs font-bold text-[#145b43] dark:text-[#88dbb6] font-mono'>
            {sprintTimeLabel(sprint.endsAt)}
          </span>
        ) : (
          <span className='text-xs font-mono text-[#635648] dark:text-[#c9bbaa]'>{sprintIssues.length} issues</span>
        )}
      </div>

      {/* Sprint Name and points */}
      <div className='pt-2 flex items-center justify-between gap-2'>
        <button
          type='button'
          onClick={() => onOpenBoard(sprint.id)}
          className='font-bold text-sm text-[#302821] dark:text-[#faf3e6] hover:text-[#145b43] dark:hover:text-[#88dbb6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30] rounded flex items-center gap-1.5 text-left min-w-0'
        >
          <span className='truncate'>{sprint.name}</span>
          <FiExternalLink className='size-3 text-[#635648] dark:text-[#c9bbaa] group-hover:text-[#145b43] dark:group-hover:text-[#88dbb6] transition shrink-0' />
        </button>
        <span className='font-mono text-xs font-bold text-[#302821] dark:text-[#faf3e6] shrink-0'>
          {totalPoints} pts
        </span>
      </div>

      {/* Planned Dates */}
      <div className='flex items-center gap-1.5 text-[11px] text-[#635648] dark:text-[#c9bbaa] pt-1'>
        <FiCalendar className='size-3 shrink-0' />
        <span className='truncate'>{formatSprintDates(sprint.startsAt, sprint.endsAt)}</span>
      </div>

      {/* Goal if any */}
      {sprint.goal && (
        <p className='text-[11px] text-[#635648] dark:text-[#c9bbaa] italic pt-1 truncate'>
          &ldquo;{sprint.goal}&rdquo;
        </p>
      )}

      {/* Task Types breakdown: icon + count only, hover reveals what it is */}
      <div className='flex flex-wrap items-center gap-1.5 pt-2.5'>
        {typeCounts.story > 0 && (
          <span
            aria-label={`${typeCounts.story} ${typeCounts.story === 1 ? 'User Story' : 'User Stories'}`}
            className='inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-xs font-bold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/80 cursor-default shadow-2xs'
            title={`${typeCounts.story} ${typeCounts.story === 1 ? 'User Story' : 'User Stories'}`}
          >
            <FiBookmark aria-hidden='true' className='size-3 text-emerald-600 dark:text-emerald-400 shrink-0' />
            <span className='font-mono leading-none'>{typeCounts.story}</span>
          </span>
        )}
        {typeCounts.task > 0 && (
          <span
            aria-label={`${typeCounts.task} ${typeCounts.task === 1 ? 'Task' : 'Tasks'}`}
            className='inline-flex items-center gap-1 rounded-md border border-[#dfd7c8] bg-[#f7f1e3] px-1.5 py-0.5 text-xs font-bold text-[#302821] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6] cursor-default shadow-2xs'
            title={`${typeCounts.task} ${typeCounts.task === 1 ? 'Task' : 'Tasks'}`}
          >
            <FiCheckSquare aria-hidden='true' className='size-3 text-[#635648] dark:text-[#c9bbaa] shrink-0' />
            <span className='font-mono leading-none'>{typeCounts.task}</span>
          </span>
        )}
        {typeCounts.bug > 0 && (
          <span
            aria-label={`${typeCounts.bug} ${typeCounts.bug === 1 ? 'Bug' : 'Bugs'}`}
            className='inline-flex items-center gap-1 rounded-md bg-rose-50 px-1.5 py-0.5 text-xs font-bold text-rose-700 dark:bg-rose-950/70 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800/80 cursor-default shadow-2xs'
            title={`${typeCounts.bug} ${typeCounts.bug === 1 ? 'Bug' : 'Bugs'}`}
          >
            <FaBug aria-hidden='true' className='size-3 text-rose-600 dark:text-rose-400 shrink-0' />
            <span className='font-mono leading-none'>{typeCounts.bug}</span>
          </span>
        )}
        {typeCounts.epic > 0 && (
          <span
            aria-label={`${typeCounts.epic} ${typeCounts.epic === 1 ? 'Epic' : 'Epics'}`}
            className='inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-xs font-bold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/80 cursor-default shadow-2xs'
            title={`${typeCounts.epic} ${typeCounts.epic === 1 ? 'Epic' : 'Epics'}`}
          >
            <FiZap aria-hidden='true' className='size-3 text-amber-700 dark:text-amber-400 shrink-0' />
            <span className='font-mono leading-none'>{typeCounts.epic}</span>
          </span>
        )}
        {typeCounts.other > 0 && (
          <span
            aria-label={`${typeCounts.other} ${typeCounts.other === 1 ? 'Subtask or Other' : 'Subtasks or Other'}`}
            className='inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-xs font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/80 cursor-default shadow-2xs'
            title={`${typeCounts.other} ${typeCounts.other === 1 ? 'Subtask / Other' : 'Subtasks / Other'}`}
          >
            <FiLayers aria-hidden='true' className='size-3 text-emerald-700 dark:text-emerald-400 shrink-0' />
            <span className='font-mono leading-none'>{typeCounts.other}</span>
          </span>
        )}
        {sprintIssues.length === 0 && (
          <span className='text-[10px] text-[#635648] dark:text-[#c9bbaa] italic'>No tickets committed</span>
        )}
      </div>

      {/* Progress Bar for Active Sprint */}
      {isActive && sprintIssues.length > 0 && (
        <div className='pt-2.5 space-y-1'>
          <div className='flex justify-between text-xs font-semibold text-[#635648] dark:text-[#c9bbaa]'>
            <span>
              Completed ({doneCount}/{sprintIssues.length})
            </span>
            <span className='font-bold text-[#145b43] dark:text-[#88dbb6]'>{percentDone}%</span>
          </div>
          <div className='h-1.5 w-full rounded-full bg-[#dfd7c8] overflow-hidden dark:bg-[#463f37]'>
            <div
              className='h-full bg-[#145b43] dark:bg-[#88dbb6] transition-all duration-300'
              style={{ width: `${percentDone}%` }}
            />
          </div>
        </div>
      )}

      {/* Footer quick action */}
      <div className='mt-2.5 flex items-center justify-between gap-2'>
        {isActive && onComplete && (
          <button
            type='button'
            onClick={() => setConfirmingComplete((prev) => !prev)}
            className='min-h-[44px] sm:min-h-0 rounded-lg border border-[#dfd7c8] bg-[#f7f1e3] px-3 py-1.5 text-xs font-semibold text-[#302821] hover:border-[#145b43] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6]'
          >
            {confirmingComplete ? 'Cancel' : 'Complete sprint'}
          </button>
        )}
        {isPlanned && onStart && !starting && (
          <button
            type='button'
            onClick={() => setStarting(true)}
            className='min-h-[44px] sm:min-h-0 rounded-lg bg-[#145b43] px-3 py-1 text-xs sm:text-[10px] font-bold text-white shadow-xs hover:bg-[#104a36] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30] dark:bg-[#88dbb6] dark:text-[#191a18] transition'
          >
            Start Sprint
          </button>
        )}
      </div>

      {starting && onStart && (
        <div className='mt-2 pt-2 border-t border-[#dfd7c8] dark:border-[#463f37]'>
          <StartSprintForm
            onStart={async (input) => {
              await onStart(input);
              setStarting(false);
            }}
            onClose={() => setStarting(false)}
          />
        </div>
      )}

      {confirmingComplete && onComplete && (
        <div className='mt-2 flex items-center justify-between gap-2 rounded-lg border border-[#dfd7c8] bg-[#f7f1e3] p-2.5 dark:border-[#463f37] dark:bg-[#191a18]'>
          <p className='text-xs text-[#302821] dark:text-[#faf3e6]'>
            Complete this sprint? Unfinished issues move back to the backlog.
          </p>
          <button
            type='button'
            onClick={() => {
              setConfirmingComplete(false);
              onComplete(sprint);
            }}
            className='min-h-11 shrink-0 rounded-lg bg-[#145b43] px-3 text-xs font-bold text-white shadow-xs hover:bg-[#104a36] dark:bg-[#88dbb6] dark:text-[#191a18]'
          >
            Confirm
          </button>
        </div>
      )}
    </article>
  );
};

const BacklogSprintSidebar = ({
  sprints = [],
  issues = [],
  onOpenBoard,
  onCreateSprint,
  onStartSprint,
  onCompleteSprint
}) => {
  const activeSprints = sprints.filter((s) => s.state === 'active');
  const plannedSprints = sprints.filter((s) => s.state === 'planned');
  const closedSprints = sprints.filter((s) => isClosedSprintState(s.state));
  const [showPast, setShowPast] = useState(false);

  return (
    <aside className='w-full lg:w-80 shrink-0 space-y-3.5'>
      {/* Sidebar Header */}
      <div className='flex items-center justify-between pb-1.5 border-b border-[#dfd7c8] dark:border-[#463f37]'>
        <div className='flex items-center gap-2'>
          <span className='size-2 rounded-full bg-[#145b43] dark:bg-[#88dbb6]' aria-hidden='true' />
          <h2 className='text-xs font-bold uppercase tracking-wider text-[#302821] dark:text-[#faf3e6]'>
            Sprints Overview
          </h2>
        </div>
        <button
          type='button'
          onClick={onCreateSprint}
          className={`min-h-11 sm:min-h-8 rounded-md px-1.5 text-xs font-bold text-[#145b43] hover:underline dark:text-[#88dbb6] ${FOCUS_RING}`}
        >
          + New Sprint
        </button>
      </div>

      {/* Sprints Cards list */}
      <div className='space-y-2.5'>
        {activeSprints.map((sprint) => (
          <CompactSprintCard
            key={sprint.id}
            sprint={sprint}
            issues={issues}
            onOpenBoard={onOpenBoard}
            onComplete={onCompleteSprint}
          />
        ))}

        {plannedSprints.map((sprint) => (
          <CompactSprintCard
            key={sprint.id}
            sprint={sprint}
            issues={issues}
            onOpenBoard={onOpenBoard}
            onStart={(input) => onStartSprint(sprint.id, input)}
          />
        ))}

        {activeSprints.length === 0 && plannedSprints.length === 0 && (
          <div className='rounded-2xl border border-dashed border-[#bfb3a0] bg-[#fcf8ef] p-4 text-center dark:border-[#463f37] dark:bg-[#21221f]'>
            <p className='mb-2 text-xs font-medium text-[#635648] dark:text-[#c9bbaa]'>No active or planned sprints.</p>
            <button
              type='button'
              onClick={onCreateSprint}
              className={`button bg-[#145b43] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#104a36] ${FOCUS_RING}`}
            >
              + Create Sprint
            </button>
          </div>
        )}
      </div>

      {/* Past Sprints Section */}
      {closedSprints.length > 0 && (
        <div className='border-t border-[#dfd7c8] pt-2 dark:border-[#463f37]'>
          <button
            type='button'
            onClick={() => setShowPast((prev) => !prev)}
            aria-expanded={showPast}
            className={`flex min-h-11 sm:min-h-8 w-full items-center justify-between rounded-md px-1 text-xs font-bold text-[#635648] hover:text-[#302821] dark:text-[#c9bbaa] dark:hover:text-[#faf3e6] ${FOCUS_RING}`}
          >
            <span>Past Sprints ({closedSprints.length})</span>
            {showPast ? (
              <FiChevronUp className='size-3.5' aria-hidden='true' />
            ) : (
              <FiChevronDown className='size-3.5' aria-hidden='true' />
            )}
          </button>
          {showPast && (
            <div className='space-y-2 pt-1'>
              {closedSprints.map((sprint) => (
                <button
                  type='button'
                  key={sprint.id}
                  onClick={() => onOpenBoard(sprint.id)}
                  className={`w-full rounded-xl border border-[#dfd7c8] bg-[#fffcf5] p-2.5 text-left text-xs transition hover:border-[#bfb3a0] dark:border-[#463f37] dark:bg-[#21221f] dark:hover:border-[#635648] ${FOCUS_RING}`}
                >
                  <div className='flex items-center justify-between gap-2'>
                    <span className='font-bold text-[#302821] dark:text-[#faf3e6]'>{sprint.name}</span>
                    <span className='text-[11px] font-semibold text-[#8d422b] dark:text-[#f2b799]'>Archived</span>
                  </div>
                  <div className='flex items-center justify-between gap-2 pt-1 text-xs text-[#635648] dark:text-[#c9bbaa]'>
                    <span>{formatSprintDates(sprint.startsAt, sprint.endsAt)}</span>
                    <span className='font-semibold text-[#145b43] dark:text-[#88dbb6]'>View on Board →</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </aside>
  );
};

export const CategoryCapsule = ({ category, className = '' }) => {
  const hasCategory = Boolean(category?.name);
  const style = hasCategory ? readableCategoryTextStyle(category) : undefined;
  return (
    <span
      title={hasCategory ? `Category: ${category.name}` : 'No category assigned'}
      style={style}
      className={`inline-flex max-w-[9rem] shrink-0 items-center truncate text-xs font-semibold leading-none ${
        hasCategory ? 'text-[var(--cat-light)] dark:text-[var(--cat-dark)]' : 'text-[#635648] dark:text-[#c9bbaa]'
      } ${className}`.trim()}
    >
      {hasCategory ? category.name : 'Uncategorized'}
    </span>
  );
};

const BacklogIssueRow = ({
  issue,
  returnTo,
  isChild = false,
  childCount = 0,
  expanded = false,
  onToggleExpand,
  parentLabel
}) => {
  const openModal = useContext(IssueModalContext);
  const showDoneText = isDone(issue) && String(issue.workState || '').toLowerCase() !== 'done';

  return (
    <div
      key={issue.key}
      data-issue-row={issue.key}
      data-child-row={isChild ? 'true' : undefined}
      onClick={(event) => {
        if (openModal && !isInteractiveTarget(event.target)) openModal(issue.key);
      }}
      className={`flex cursor-pointer flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-x-2 gap-y-0 border-b border-[#dfd7c8]/55 bg-transparent px-1.5 py-1 sm:py-0.5 text-xs leading-snug transition last:border-b-0 hover:bg-[#302821]/[0.035] dark:border-[#463f37]/55 dark:hover:bg-[#faf3e6]/[0.045] ${
        issue.archivedAt ? 'opacity-75' : ''
      } ${isChild ? 'ml-2 sm:ml-6' : ''}`}
    >
      <div className='flex flex-col gap-0 sm:flex-row sm:items-center sm:gap-2 min-w-0 flex-1'>
        <div className='flex items-center gap-1.5 min-w-0 sm:shrink-0'>
          {childCount > 0 && onToggleExpand && (
            <button
              type='button'
              onClick={(event) => {
                event.stopPropagation();
                onToggleExpand();
              }}
              aria-expanded={expanded}
              aria-label={`${expanded ? 'Collapse' : 'Expand'} ${childCount} ${childCount === 1 ? 'subtask' : 'subtasks'} for ${issue.key}`}
              title={`${expanded ? 'Hide' : 'Show'} ${childCount} ${childCount === 1 ? 'subtask' : 'subtasks'}`}
              data-testid={`toggle-children-${issue.key}`}
              className='inline-flex min-h-6 min-w-6 sm:min-h-5 sm:min-w-0 items-center justify-center gap-0.5 rounded-md px-1 font-mono text-xs font-bold text-[#635648] hover:bg-[#302821]/6 hover:text-[#145b43] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:bg-[#faf3e6]/10 dark:hover:text-[#88dbb6] shrink-0'
            >
              {expanded ? (
                <FiChevronDown className='size-3.5 shrink-0' aria-hidden='true' />
              ) : (
                <FiChevronRight className='size-3.5 shrink-0' aria-hidden='true' />
              )}
              <span>{childCount}</span>
            </button>
          )}
          <TypeIcon type={issue.type} />
          <IssueLink
            issue={issue}
            returnTo={returnTo}
            className={`inline-flex w-[4.75rem] shrink-0 items-center whitespace-nowrap font-mono font-bold leading-snug hover:underline ${issueKeyColorClass(issue.type, isChild)} ${FOCUS_RING}`}
          >
            {issue.key}
          </IssueLink>
          <CategoryCodeCapsule issue={issue} />
          <span className='ml-auto inline-flex items-center gap-1.5 sm:hidden'>
            {issue.archivedAt && (
              <span className='text-xs sm:text-[11px] font-bold leading-none text-[#635648] dark:text-[#c9bbaa]'>
                Archived
              </span>
            )}
            {showDoneText && (
              <span className='text-xs sm:text-[11px] font-bold leading-none text-[#145b43] dark:text-[#88dbb6]'>
                Done
              </span>
            )}
            <WorkStateBadge workState={issue.workState} />
          </span>
        </div>
        <IssueLink
          issue={issue}
          returnTo={returnTo}
          className={`flex min-w-0 flex-1 items-center text-sm sm:text-xs font-semibold leading-snug hover:underline ${issueTitleColorClass(issue.type, isChild)} ${FOCUS_RING}`}
        >
          <span title={issue.title} className='line-clamp-2 min-w-0 sm:line-clamp-1 sm:truncate'>
            {issue.title}
          </span>
        </IssueLink>
        {parentLabel && <span className='text-xs text-[#635648] dark:text-[#c9bbaa]'>Under {parentLabel}</span>}
        <span className='hidden sm:inline-flex shrink-0 items-center gap-1.5'>
          {issue.archivedAt && (
            <span className='text-[11px] font-bold leading-none text-[#635648] dark:text-[#c9bbaa]'>Archived</span>
          )}
          {showDoneText && (
            <span className='text-[11px] font-bold leading-none text-[#145b43] dark:text-[#88dbb6]'>Done</span>
          )}
          <WorkStateBadge workState={issue.workState} />
        </span>
      </div>
    </div>
  );
};

const BacklogEpicTree = ({
  projectKey,
  issues,
  allIssues,
  rollupIssues = [],
  filtersActive = false,
  onClearFilters,
  sprints,
  sprintMap,
  categories = [],
  returnTo,
  onMoveSprint,
  pendingSprintKeys = new Set(),
  onCreateIssue,
  onUpdateIssue,
  onCreateIssueModal,
  onSwitchToTable
}) => {
  const epics = useMemo(() => {
    return allIssues.filter(
      (iss) => (iss.issueType === 'epic' || iss.type?.toLowerCase() === 'epic') && !iss.archivedAt
    );
  }, [allIssues]);

  const [collapsedEpics, setCollapsedEpics] = useState({});
  const hierarchyKey = issueHierarchyStorageKey(projectKey, 'backlog');
  const [expandedParents, setExpandedParents] = useState(() => new Set());
  useEffect(() => {
    setExpandedParents(loadExpandedParents(hierarchyKey));
  }, [hierarchyKey]);
  const toggleParentExpanded = (parentId) => {
    setExpandedParents((prev) => {
      const next = new Set(prev);
      if (next.has(parentId)) next.delete(parentId);
      else next.add(parentId);
      saveExpandedParents(hierarchyKey, next);
      return next;
    });
  };
  const [creatingEpic, setCreatingEpic] = useState(false);
  const [epicTitle, setEpicTitle] = useState('');
  const [epicDescription, setEpicDescription] = useState('');
  const [epicError, setEpicError] = useState(null);
  const [submittingEpic, setSubmittingEpic] = useState(false);

  const [editingEpicId, setEditingEpicId] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editPriority, setEditPriority] = useState('high');
  const [savingEpic, setSavingEpic] = useState(false);
  const [editError, setEditError] = useState(null);

  const [activeChildInputFor, setActiveChildInputFor] = useState(null);
  const [childTitle, setChildTitle] = useState('');
  const [submittingChild, setSubmittingChild] = useState(false);

  const toggleEpic = (epicId) => {
    setCollapsedEpics((prev) => ({ ...prev, [epicId]: !prev[epicId] }));
  };

  const startEditEpic = (epic) => {
    setEditingEpicId(epic.id);
    setEditTitle(epic.title || '');
    setEditDescription(epic.description || '');
    setEditPriority((epic.rawPriority || epic.priority || 'high').toLowerCase());
    setEditError(null);
  };

  const cancelEditEpic = () => {
    setEditingEpicId(null);
    setEditError(null);
  };

  const handleSaveEpic = async (epic) => {
    const trimmedTitle = editTitle.trim();
    if (!trimmedTitle || trimmedTitle.length < 3) {
      setEditError('Epic title must be at least 3 characters.');
      return;
    }
    setSavingEpic(true);
    setEditError(null);
    try {
      if (onUpdateIssue) {
        await onUpdateIssue(epic, {
          title: trimmedTitle,
          description: editDescription.trim(),
          priority: editPriority
        });
      }
      setEditingEpicId(null);
    } catch (err) {
      console.error('Failed to update epic:', err);
      setEditError(err.message || 'Failed to update epic.');
    } finally {
      setSavingEpic(false);
    }
  };

  const handleCreateEpic = async (e) => {
    e.preventDefault();
    const title = epicTitle.trim();
    if (!title || submittingEpic) return;
    if (title.length < 3) {
      setEpicError('Epic title must be at least 3 characters.');
      return;
    }
    setEpicError(null);
    setSubmittingEpic(true);
    try {
      await onCreateIssue({
        projectKey,
        title,
        description: epicDescription.trim(),
        issueType: 'epic',
        priority: 'high'
      });
      setEpicTitle('');
      setEpicDescription('');
      setCreatingEpic(false);
    } catch (err) {
      console.error('Failed to create epic:', err);
      setEpicError(err.message || 'Failed to create epic.');
    } finally {
      setSubmittingEpic(false);
    }
  };

  const [childError, setChildError] = useState('');

  const handleCreateChild = async (e, epic) => {
    e.preventDefault();
    const title = childTitle.trim();
    if (submittingChild) return;
    if (title.length < 3) {
      setChildError('Issue title must be at least 3 characters.');
      return;
    }
    setSubmittingChild(true);
    setChildError('');
    try {
      await onCreateIssue({
        projectKey: projectKey || epic.key?.split('-')[0],
        title,
        parentIssueId: epic.id,
        issueType: 'task',
        priority: 'medium'
      });
      setChildTitle('');
      setActiveChildInputFor(null);
    } catch (err) {
      console.error('Failed to create child issue:', err);
      setChildError(err?.message || 'Could not create issue. Please try again.');
    } finally {
      setSubmittingChild(false);
    }
  };

  const epicIdSet = useMemo(() => new Set(epics.map((e) => e.id)), [epics]);

  const unassignedRaw = useMemo(() => {
    return issues.filter(
      (iss) =>
        (!iss.parentIssueId || !epicIdSet.has(iss.parentIssueId)) &&
        iss.issueType !== 'epic' &&
        iss.type?.toLowerCase() !== 'epic'
    );
  }, [issues, epicIdSet]);

  const unassignedTree = useMemo(() => groupIssuesByParent(unassignedRaw), [unassignedRaw]);
  const unassignedIssues = unassignedTree.roots;
  const GeneralHeading = epics.length > 0 ? 'h3' : 'h2';

  const allEpicsCollapsed = epics.length > 0 && epics.every((e) => collapsedEpics[e.id]);
  const toggleAllEpics = () => {
    if (allEpicsCollapsed) {
      setCollapsedEpics({});
    } else {
      const next = {};
      epics.forEach((e) => {
        next[e.id] = true;
      });
      setCollapsedEpics(next);
    }
  };

  return (
    <div className='space-y-2.5'>
      {/* Top Action Bar for Epics */}
      <div
        className={`${epics.length === 0 && unassignedIssues.length > 0 && !creatingEpic ? 'hidden sm:flex' : 'flex'} flex-wrap items-center justify-between gap-2`}
      >
        <div className='flex items-center gap-2'>
          <span className='size-6 rounded-lg bg-[#d38b30]/15 border border-[#d38b30]/40 text-[#8d422b] dark:text-[#f2b799] font-bold grid place-items-center text-xs'>
            <FiZap className='size-3.5' aria-hidden='true' />
          </span>
          <span className='text-xs font-bold uppercase tracking-wider text-[#302821] dark:text-[#faf3e6]'>
            Epics & Themes ({epics.length})
          </span>
        </div>
        <div className='flex items-center gap-2'>
          {epics.length > 1 && (
            <button
              type='button'
              onClick={toggleAllEpics}
              className='inline-flex min-h-[44px] sm:min-h-0 items-center rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-2.5 py-1 text-xs font-semibold text-[#635648] hover:text-[#302821] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#c9bbaa]'
            >
              {allEpicsCollapsed ? 'Expand all' : 'Collapse all'}
            </button>
          )}
          {!creatingEpic && (
            <button
              type='button'
              onClick={() => setCreatingEpic(true)}
              className={`inline-flex min-h-[44px] sm:min-h-8 items-center rounded-lg border border-[#d38b30]/50 bg-[#d38b30]/12 px-2.5 py-1 text-xs font-bold text-[#7a3722] hover:bg-[#d38b30]/20 dark:border-[#f2b799]/40 dark:bg-[#f2b799]/10 dark:text-[#f2b799] transition shadow-2xs ${FOCUS_RING}`}
            >
              + New Epic
            </button>
          )}
        </div>
      </div>

      {/* Inline Quick Epic Creator */}
      {creatingEpic && (
        <form
          onSubmit={handleCreateEpic}
          className='rounded-2xl border border-dashed border-[#d38b30]/60 bg-[#fcf8ef] p-4 dark:border-[#f2b799]/40 dark:bg-[#21221f] space-y-2'
        >
          <div className='flex items-center justify-between'>
            <div className='flex items-center gap-2'>
              <span className='grid size-5 place-items-center rounded bg-[#d38b30]/15 text-[#8d422b] dark:text-[#f2b799]'>
                <FiZap className='size-3' aria-hidden='true' />
              </span>
              <strong className='text-xs text-[#302821] dark:text-[#faf3e6]'>Create New Epic</strong>
            </div>
            <button
              type='button'
              onClick={() => onCreateIssueModal?.({ issueType: 'epic' })}
              className={`rounded px-1 text-xs font-semibold text-[#8d422b] hover:underline dark:text-[#f2b799] ${FOCUS_RING}`}
            >
              Open full modal →
            </button>
          </div>
          <div className='space-y-1.5'>
            <input
              autoFocus
              value={epicTitle}
              onChange={(e) => setEpicTitle(e.target.value)}
              placeholder='Epic title (e.g. Realtime Collaboration Engine)…'
              className={`w-full rounded-lg border border-[#dfd7c8] bg-[#fffcf5] px-3 py-2 text-base sm:text-xs font-semibold text-[#302821] placeholder:text-[#635648]/70 dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6] dark:placeholder:text-[#c9bbaa]/70 ${FOCUS_RING}`}
            />
            <input
              value={epicDescription}
              onChange={(e) => setEpicDescription(e.target.value)}
              placeholder='Strategic goal or milestone description (optional)…'
              className={`w-full rounded-lg border border-[#dfd7c8] bg-[#fffcf5] px-3 py-1.5 text-base sm:text-xs text-[#302821] placeholder:text-[#635648]/70 dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6] dark:placeholder:text-[#c9bbaa]/70 ${FOCUS_RING}`}
            />
          </div>
          {epicError && <p className='text-xs font-semibold text-rose-700 dark:text-rose-300'>{epicError}</p>}
          <div className='flex items-center gap-2 pt-1'>
            <button
              type='submit'
              disabled={submittingEpic || !epicTitle.trim()}
              className={`button text-xs font-bold bg-[#145b43] hover:bg-[#104a36] text-white disabled:opacity-60 ${FOCUS_RING}`}
            >
              {submittingEpic ? 'Creating…' : 'Create Epic'}
            </button>
            <button
              type='button'
              onClick={() => {
                setCreatingEpic(false);
                setEpicError(null);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold text-[#635648] hover:bg-[#f7f1e3] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {filtersActive && epics.length === 0 && unassignedIssues.length === 0 && (
        <div className='rounded-xl border border-[#dfd7c8] p-4 text-sm text-[#302821] dark:border-[#463f37] dark:text-[#faf3e6]'>
          <p>No backlog issues match these filters.</p>
          <button
            type='button'
            onClick={onClearFilters}
            className='min-h-11 font-semibold text-[#145b43] underline dark:text-[#88dbb6]'
          >
            Clear filters
          </button>
        </div>
      )}
      {!filtersActive && epics.length === 0 && unassignedIssues.length === 0 && !creatingEpic && (
        <div className='flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#d38b30]/40 bg-[#fcf8ef] p-4 dark:border-[#463f37] dark:bg-[#21221f]'>
          <div className='flex items-center gap-2.5'>
            <span className='grid size-7 place-items-center rounded-lg border border-[#d38b30]/40 bg-[#d38b30]/15 text-[#8d422b] dark:text-[#f2b799]'>
              <FiZap className='size-3.5' aria-hidden='true' />
            </span>
            <div>
              <h3 className='text-xs font-bold text-[#302821] dark:text-[#faf3e6]'>Start your backlog</h3>
              <p className='text-xs text-[#635648] dark:text-[#c9bbaa]'>
                Keep related issues together and see their progress in one place.
              </p>
            </div>
          </div>
          <button
            type='button'
            onClick={() => setCreatingEpic(true)}
            className={`min-h-11 sm:min-h-8 rounded-lg bg-[#8d422b] px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-[#73351f] transition ${FOCUS_RING}`}
          >
            + Create Epic
          </button>
          <button
            type='button'
            onClick={() => onCreateIssueModal?.({ parentIssueId: '' })}
            className={`min-h-11 sm:min-h-8 rounded-lg border border-[#145b43] px-3 text-xs font-semibold text-[#145b43] dark:border-[#88dbb6] dark:text-[#88dbb6] ${FOCUS_RING}`}
          >
            Create issue
          </button>
        </div>
      )}

      {/* Render Each Epic Group */}
      {epics.map((epic) => {
        const isCollapsed = Boolean(collapsedEpics[epic.id]);
        const children = allIssues.filter(
          (iss) => (iss.parentIssueId === epic.id || iss.parentIssueId === epic.key) && iss.id !== epic.id
        );
        const rollupChildren = rollupIssues.filter(
          (item) => (item.parentIssueId === epic.id || item.parentIssueId === epic.key) && item.id !== epic.id
        );
        const doneCount = rollupChildren.filter(
          (c) =>
            c.status === 'Done' ||
            c.status?.category === 'done' ||
            c.status?.name?.toLowerCase() === 'done' ||
            ['done', 'rejected'].includes(String(c.workState || '').toLowerCase())
        ).length;
        const totalPoints = rollupChildren.reduce((sum, c) => sum + (Number(c.estimate ?? c.storyPoints) || 0), 0);
        const percent = rollupChildren.length > 0 ? Math.round((doneCount / rollupChildren.length) * 100) : 0;
        const isAddingChild = activeChildInputFor === epic.id;
        const isEditing = editingEpicId === epic.id;

        return (
          <div
            key={epic.id}
            className='rounded-2xl border border-[#d38b30]/45 bg-[#fdf7eb] p-2.5 shadow-[0_1px_2px_rgba(48,40,33,0.05)] dark:border-[#d38b30]/35 dark:bg-[#28241d]'
          >
            {/* Epic Header Row or Inline Editor */}
            {isEditing ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSaveEpic(epic);
                }}
                className='space-y-2 border-b border-[#dfd7c8] pb-3 dark:border-[#463f37]'
              >
                <div className='flex items-center justify-between gap-2'>
                  <div className='flex items-center gap-2'>
                    <span className='grid size-5 place-items-center rounded bg-[#d38b30]/15 text-[#8d422b] dark:text-[#f2b799]'>
                      <FiZap className='size-3' aria-hidden='true' />
                    </span>
                    <span className='font-mono text-xs font-bold text-[#8d422b] dark:text-[#f2b799]'>
                      Edit {epic.key}
                    </span>
                  </div>
                  <IssueLink
                    issue={epic}
                    returnTo={returnTo}
                    className={`rounded px-1 text-xs font-semibold text-[#8d422b] hover:underline dark:text-[#f2b799] ${FOCUS_RING}`}
                  >
                    Open full details →
                  </IssueLink>
                </div>
                <div className='space-y-1.5'>
                  <input
                    autoFocus
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    placeholder='Epic title…'
                    className={`w-full rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-3 py-1.5 text-base sm:text-xs font-semibold text-[#302821] placeholder:text-[#635648]/70 dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6] dark:placeholder:text-[#c9bbaa]/70 ${FOCUS_RING}`}
                  />
                  <input
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    placeholder='Epic milestone description (optional)…'
                    className={`w-full rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-3 py-1.5 text-base sm:text-xs text-[#302821] placeholder:text-[#635648]/70 dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6] dark:placeholder:text-[#c9bbaa]/70 ${FOCUS_RING}`}
                  />
                </div>
                <div className='flex flex-wrap items-center justify-between gap-2 pt-1'>
                  <div className='flex items-center gap-2'>
                    <label className='text-xs font-medium text-[#635648] dark:text-[#c9bbaa]'>Priority:</label>
                    <BacklogPicker
                      label='Priority'
                      value={editPriority}
                      onChange={setEditPriority}
                      options={priorities.map((value) => ({ value, label: capitalize(value) }))}
                    />
                  </div>
                  <div className='flex items-center gap-2'>
                    <button
                      type='submit'
                      disabled={savingEpic || !editTitle.trim()}
                      className={`button bg-[#145b43] py-1 text-xs font-bold text-white hover:bg-[#104a36] disabled:opacity-60 ${FOCUS_RING}`}
                    >
                      {savingEpic ? 'Saving…' : 'Save Epic'}
                    </button>
                    <button
                      type='button'
                      onClick={cancelEditEpic}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold text-[#635648] hover:bg-[#f7f1e3] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
                {editError && <p className='text-xs font-semibold text-rose-700 dark:text-rose-300'>{editError}</p>}
              </form>
            ) : (
              <div className='flex flex-col gap-2 border-b border-[#dfd7c8]/80 pb-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between dark:border-[#463f37]'>
                <div className='flex w-full min-w-0 items-start gap-2 sm:flex-1 sm:items-center'>
                  <button
                    type='button'
                    onClick={() => toggleEpic(epic.id)}
                    className={`inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg text-[#8d422b] transition sm:min-h-6 sm:min-w-6 dark:text-[#f2b799] ${FOCUS_RING}`}
                    title={isCollapsed ? 'Expand Epic' : 'Collapse Epic'}
                    aria-expanded={!isCollapsed}
                    aria-label={isCollapsed ? `Expand ${epic.key}` : `Collapse ${epic.key}`}
                  >
                    {isCollapsed ? (
                      <FiChevronRight className='size-4' aria-hidden='true' />
                    ) : (
                      <FiChevronDown className='size-4' aria-hidden='true' />
                    )}
                  </button>
                  <span className='mt-2 sm:mt-0 grid size-6 shrink-0 place-items-center rounded-lg border border-[#d38b30]/40 bg-[#d38b30]/15 text-[#8d422b] dark:text-[#f2b799]'>
                    <FiZap className='size-3.5' aria-hidden='true' />
                  </span>
                  <div className='min-w-0 flex-1 flex flex-col justify-center leading-tight'>
                    <div className='flex items-center justify-between gap-2 sm:flex-wrap sm:justify-start sm:gap-y-1 leading-snug'>
                      <div className='flex min-w-0 items-center gap-2 sm:contents'>
                        <IssueLink
                          issue={epic}
                          returnTo={returnTo}
                          className={`inline-flex shrink-0 items-center whitespace-nowrap font-mono text-xs font-bold text-[#8d422b] hover:underline dark:text-[#f2b799] ${FOCUS_RING}`}
                        >
                          {epic.key}
                        </IssueLink>
                        <span className='shrink-0 font-mono text-xs sm:text-[11px] font-bold tracking-wide leading-none text-[#7a3722] dark:text-[#f2b799] sm:order-3'>
                          EPIC
                        </span>
                      </div>
                      <button
                        type='button'
                        onClick={() => startEditEpic(epic)}
                        aria-label={`Edit epic ${epic.key}`}
                        title='Edit Epic title & description'
                        className={`inline-flex size-8 shrink-0 items-center justify-center rounded text-[#635648] transition hover:text-[#145b43] sm:order-4 sm:size-6 dark:text-[#c9bbaa] dark:hover:text-[#88dbb6] ${FOCUS_RING}`}
                      >
                        <FiEdit2 className='size-3.5' aria-hidden='true' />
                      </button>
                      <h3 className='hidden min-w-0 text-sm font-bold text-[#7a3722] sm:order-2 sm:block dark:text-[#f9d6bc]'>
                        <IssueLink
                          issue={epic}
                          returnTo={returnTo}
                          className={`hover:text-[#8d422b] hover:underline dark:hover:text-[#fde2cc] sm:truncate block ${FOCUS_RING}`}
                        >
                          {epic.title}
                        </IssueLink>
                      </h3>
                    </div>
                    <h3 className='min-w-0 text-sm font-bold leading-snug text-[#7a3722] sm:hidden dark:text-[#f9d6bc]'>
                      <IssueLink
                        issue={epic}
                        returnTo={returnTo}
                        className={`inline-flex items-center break-words hover:text-[#8d422b] hover:underline dark:hover:text-[#fde2cc] ${FOCUS_RING}`}
                      >
                        {epic.title}
                      </IssueLink>
                    </h3>
                    {epic.description && (
                      <p className='mt-0.5 line-clamp-2 sm:line-clamp-1 sm:truncate max-w-xl text-xs leading-snug text-[#635648] dark:text-[#c9bbaa]'>
                        {epic.description}
                      </p>
                    )}
                  </div>
                </div>

                {/* Rollup Progress Meter & Quick Add */}
                <div className='flex w-full items-center justify-between gap-3 pl-12 sm:w-auto sm:justify-end sm:pl-0 shrink-0'>
                  <div className='w-36 sm:w-40'>
                    <div className='mb-1 flex justify-between gap-1 text-xs font-medium text-[#635648] dark:text-[#c9bbaa]'>
                      <span>All epic issues</span>
                      <span className='font-bold tabular-nums text-[#8d422b] dark:text-[#f2b799]'>
                        {percent}% ({doneCount}/{rollupChildren.length})
                      </span>
                    </div>
                    {filtersActive && (
                      <span className='text-xs text-[#635648] dark:text-[#c9bbaa]'>
                        {children.length} matching backlog issues shown
                      </span>
                    )}
                    <div className='h-1.5 w-full overflow-hidden rounded-full bg-[#dfd7c8] dark:bg-[#2f302b]'>
                      <div
                        className='h-full bg-[#d38b30] transition-all duration-300'
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </div>
                  <button
                    type='button'
                    onClick={() => {
                      setActiveChildInputFor((prev) => (prev === epic.id ? null : epic.id));
                      setChildTitle('');
                      setChildError('');
                    }}
                    className={`inline-flex min-h-[44px] sm:min-h-8 items-center whitespace-nowrap rounded-md px-2 text-xs font-semibold text-[#145b43] hover:underline dark:text-[#88dbb6] ${FOCUS_RING}`}
                  >
                    {isAddingChild ? 'Cancel' : '+ Add Issue'}
                  </button>
                </div>
              </div>
            )}

            {/* Tree Rail & Child Issues */}
            {!isCollapsed && (
              <div className='ml-1 mt-1.5 border-l-2 border-[#d38b30]/30 pl-2 sm:ml-3 sm:pl-4 dark:border-[#d38b30]/35'>
                {/* Inline Child Issue Creator */}
                {isAddingChild && (
                  <form
                    onSubmit={(e) => handleCreateChild(e, epic)}
                    className='flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-[#d38b30] bg-[#fcf8ef] p-2 dark:border-[#f2b799]/50 dark:bg-[#191a18]'
                  >
                    <input
                      autoFocus
                      value={childTitle}
                      onChange={(e) => {
                        setChildTitle(e.target.value);
                        setChildError('');
                      }}
                      aria-label='New issue title, at least 3 characters'
                      placeholder={`New issue in ${epic.key} (press Enter to create)…`}
                      className={`min-w-0 min-h-[44px] sm:min-h-8 flex-1 rounded-lg border border-[#dfd7c8] bg-[#fffcf5] px-3 py-1.5 text-base sm:text-xs text-[#302821] placeholder:text-[#635648]/75 dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6] dark:placeholder:text-[#c9bbaa]/75 ${FOCUS_RING}`}
                    />
                    <button
                      type='submit'
                      disabled={submittingChild}
                      className={`button min-h-[44px] sm:min-h-8 text-xs font-bold disabled:opacity-60 shrink-0 ${FOCUS_RING}`}
                    >
                      {submittingChild ? 'Adding…' : 'Add'}
                    </button>
                    <button
                      type='button'
                      onClick={() => onCreateIssueModal?.({ parentIssueId: epic.id })}
                      className={`min-h-[44px] sm:min-h-8 rounded px-2 text-xs font-semibold text-[#145b43] hover:underline dark:text-[#88dbb6] whitespace-nowrap ${FOCUS_RING}`}
                      title='Open full modal with this epic linked'
                    >
                      Modal →
                    </button>
                    <button
                      type='button'
                      aria-label='Cancel new child issue'
                      onClick={() => {
                        setActiveChildInputFor(null);
                        setChildError('');
                      }}
                      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded sm:min-h-8 sm:min-w-8 text-[#635648] hover:text-[#302821] dark:text-[#c9bbaa] dark:hover:text-[#faf3e6] ${FOCUS_RING}`}
                    >
                      <FiX className='size-4' aria-hidden='true' />
                    </button>
                    {childError && (
                      <p role='alert' className='basis-full text-xs font-semibold text-rose-700 dark:text-rose-300'>
                        {childError}
                      </p>
                    )}
                  </form>
                )}

                {children.length === 0 && !isAddingChild ? (
                  <p className='py-1 text-xs italic text-[#635648] dark:text-[#c9bbaa]'>
                    {filtersActive && rollupChildren.length > 0
                      ? 'No linked issues match the current filter.'
                      : 'No child issues linked to this epic yet. Click “+ Add Issue” above to add one.'}
                  </p>
                ) : (
                  <>
                    {(() => {
                      const epicChildTree = groupIssuesByParent(children);
                      return epicChildTree.roots.map((child) => {
                        const nestedChildren = epicChildTree.childrenByParentId.get(child.id) || [];
                        const isExpanded = expandedParents.has(child.id);
                        return (
                          <Fragment key={child.key}>
                            <BacklogIssueRow
                              issue={child}
                              sprints={sprints}
                              sprintMap={sprintMap}
                              categories={categories}
                              returnTo={returnTo}
                              onMoveSprint={onMoveSprint}
                              onUpdateCategory={
                                onUpdateIssue ? (iss, categoryId) => onUpdateIssue(iss, { categoryId }) : undefined
                              }
                              movePending={pendingSprintKeys.has(child.key)}
                              isChild
                              childCount={nestedChildren.length}
                              expanded={isExpanded}
                              onToggleExpand={() => toggleParentExpanded(child.id)}
                            />
                            {isExpanded &&
                              nestedChildren.map((nested) => (
                                <BacklogIssueRow
                                  key={nested.key}
                                  issue={nested}
                                  sprints={sprints}
                                  sprintMap={sprintMap}
                                  categories={categories}
                                  returnTo={returnTo}
                                  onMoveSprint={onMoveSprint}
                                  onUpdateCategory={
                                    onUpdateIssue ? (iss, categoryId) => onUpdateIssue(iss, { categoryId }) : undefined
                                  }
                                  movePending={pendingSprintKeys.has(nested.key)}
                                  isChild
                                />
                              ))}
                          </Fragment>
                        );
                      });
                    })()}
                  </>
                )}
              </div>
            )}
          </div>
        );
      })}

      {/* General Backlog / Unassigned to Epic */}
      {unassignedIssues.length > 0 && (
        <div className='border-t border-[#dfd7c8] pt-3 dark:border-[#463f37]'>
          <div className='mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 border-b border-[#dfd7c8]/80 pb-2 dark:border-[#463f37]'>
            <div className='flex items-center gap-2'>
              <span className='grid size-6 place-items-center rounded-lg border border-[#dfd7c8] bg-[#f7f1e3] text-[#635648] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#c9bbaa]'>
                <FiLayers className='size-3.5' aria-hidden='true' />
              </span>
              <GeneralHeading className='text-sm font-bold text-[#302821] dark:text-[#faf3e6]'>
                General Backlog ({unassignedRaw.length} issues)
              </GeneralHeading>
            </div>
            <div className='ml-auto flex flex-wrap items-center gap-x-3'>
              {epics.length === 0 && (
                <button
                  type='button'
                  onClick={onSwitchToTable}
                  className='min-h-11 text-xs font-semibold text-[#145b43] underline dark:text-[#88dbb6] sm:hidden'
                >
                  Bulk edit
                </button>
              )}
              <button
                type='button'
                onClick={() => onCreateIssueModal?.({ parentIssueId: '' })}
                className='hidden min-h-11 text-xs font-semibold text-[#145b43] hover:underline sm:inline-flex dark:text-[#88dbb6]'
              >
                + Create Issue
              </button>
            </div>
          </div>

          <div>
            {unassignedIssues.map((issue) => {
              const childItems = unassignedTree.childrenByParentId.get(issue.id) || [];
              const isExpanded = expandedParents.has(issue.id);
              return (
                <Fragment key={issue.key}>
                  <BacklogIssueRow
                    issue={issue}
                    parentLabel={rollupIssues.find((parent) => parent.id === issue.parentIssueId)?.key}
                    sprints={sprints}
                    sprintMap={sprintMap}
                    categories={categories}
                    returnTo={returnTo}
                    onMoveSprint={onMoveSprint}
                    onUpdateCategory={
                      onUpdateIssue ? (iss, categoryId) => onUpdateIssue(iss, { categoryId }) : undefined
                    }
                    movePending={pendingSprintKeys.has(issue.key)}
                    childCount={childItems.length}
                    expanded={isExpanded}
                    onToggleExpand={() => toggleParentExpanded(issue.id)}
                  />
                  {isExpanded &&
                    childItems.map((child) => (
                      <BacklogIssueRow
                        key={child.key}
                        issue={child}
                        sprints={sprints}
                        sprintMap={sprintMap}
                        categories={categories}
                        returnTo={returnTo}
                        onMoveSprint={onMoveSprint}
                        onUpdateCategory={
                          onUpdateIssue ? (iss, categoryId) => onUpdateIssue(iss, { categoryId }) : undefined
                        }
                        movePending={pendingSprintKeys.has(child.key)}
                        isChild
                      />
                    ))}
                </Fragment>
              );
            })}
          </div>
          <button
            type='button'
            onClick={() => onCreateIssueModal?.({ parentIssueId: '' })}
            className='mt-3 min-h-11 text-xs font-semibold text-[#145b43] underline sm:hidden dark:text-[#88dbb6]'
          >
            Add another issue to backlog
          </button>
        </div>
      )}
      {epics.length === 0 && unassignedIssues.length > 0 && !creatingEpic && (
        <button
          type='button'
          onClick={() => setCreatingEpic(true)}
          className='min-h-11 text-xs font-semibold text-[#145b43] underline dark:text-[#88dbb6] sm:hidden'
        >
          Group these issues into an epic
        </button>
      )}
    </div>
  );
};

const BacklogHighDensity = ({
  epics = [],
  projectKey,
  issues,
  sprints,
  sprintMap,
  categories = [],
  returnTo,
  availableAssignees = [],
  sortBy = 'rank',
  onSortChange,
  onMoveSprint,
  pendingSprintKeys = new Set(),
  onBatchMoveSprint,
  onUndoBatchMove,
  onBatchAssign,
  onUndoBatchAssign,
  onBatchUpdateField,
  onUndoBatchUpdateField,
  onCreateIssue
}) => {
  const [selectedKeys, setSelectedKeys] = useState(new Set());
  const openModal = useContext(IssueModalContext);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchResult, setBatchResult] = useState(null);
  const [batchNotice, setBatchNotice] = useState('');
  const hierarchyKey = issueHierarchyStorageKey(projectKey, 'backlog');
  const [expandedParents, setExpandedParents] = useState(() => new Set());
  useEffect(() => {
    setExpandedParents(loadExpandedParents(hierarchyKey));
  }, [hierarchyKey]);
  const toggleParentExpanded = (parentId) => {
    setExpandedParents((prev) => {
      const next = new Set(prev);
      if (next.has(parentId)) next.delete(parentId);
      else next.add(parentId);
      saveExpandedParents(hierarchyKey, next);
      return next;
    });
  };

  const terminalIssues = issues;

  const tableTree = useMemo(() => groupIssuesByParent(terminalIssues), [terminalIssues]);
  const buildRows = (issue, depth) => {
    const children = tableTree.childrenByParentId.get(issue.id) || [];
    const rows = [{ item: issue, depth, isChild: depth > 0, children }];
    if (expandedParents.has(issue.id)) {
      children.forEach((child) => rows.push(...buildRows(child, depth + 1)));
    }
    return rows;
  };
  const visibleRows = tableTree.roots.flatMap((issue) => buildRows(issue, 0));

  const visibleKeys = new Set(terminalIssues.map((issue) => issue.key));
  const visibleSelection = new Set([...selectedKeys].filter((key) => visibleKeys.has(key)));
  const selectedClosedCount = terminalIssues.filter(
    (issue) => visibleSelection.has(issue.key) && cannotPlanIssue(issue)
  ).length;
  const allSelected = terminalIssues.length > 0 && terminalIssues.every((issue) => visibleSelection.has(issue.key));
  const readyIssues = terminalIssues.filter((issue) => !cannotPlanIssue(issue));
  const allReadySelected = readyIssues.length > 0 && readyIssues.every((issue) => visibleSelection.has(issue.key));
  useEffect(() => {
    setSelectedKeys(
      (previous) => new Set([...previous].filter((key) => terminalIssues.some((issue) => issue.key === key)))
    );
  }, [terminalIssues]);

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedKeys(new Set());
    } else {
      setSelectedKeys(new Set(terminalIssues.map((i) => i.key)));
    }
  };
  const toggleSelectReady = () =>
    setSelectedKeys(allReadySelected ? new Set() : new Set(readyIssues.map((issue) => issue.key)));

  const toggleSelectOne = (key) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const executeBatch = async (operation, target, keys = [...visibleSelection]) => {
    if (batchBusy || keys.length === 0) return;
    const originals = keys.map((key) => terminalIssues.find((issue) => issue.key === key)).filter(Boolean);
    setBatchBusy(true);
    try {
      const failures = await (operation === 'move'
        ? onBatchMoveSprint(keys, target)
        : operation === 'assign'
          ? onBatchAssign(keys, target)
          : onBatchUpdateField(keys, operation, target));
      setSelectedKeys(new Set(failures.map((entry) => entry.key)));
      const failedKeys = new Set(failures.map((entry) => entry.key));
      const partialMoves = failures
        .filter((entry) => entry.partialMove && entry.undoItem)
        .map((entry) => entry.undoItem);
      const completed = originals.filter((issue) => !failedKeys.has(issue.key));
      const undoItems =
        operation === 'move'
          ? completed
              .filter((issue) => !failedKeys.has(issue.key))
              .map((issue) => ({
                key: issue.key,
                fromSprintId: issue.sprintId || null,
                toSprintId: target,
                statusId: issue.statusId || issue.status?.id
              }))
              .concat(partialMoves)
          : operation === 'assign'
            ? completed.map((issue) => ({ key: issue.key, fromAssignee: issue.assignee || null, toAssignee: target }))
            : completed.map((issue) => ({
                key: issue.key,
                fromValue: batchFieldValue(issue, operation),
                toValue: target
              }));
      const previousUndo =
        batchResult?.operation === operation && batchResult?.target === target && !batchResult.undoFailed
          ? batchResult.undoItems || []
          : [];
      setBatchResult({
        operation,
        target,
        failures,
        succeeded: keys.length - failures.length,
        undoItems: [...previousUndo, ...undoItems],
        undoFailed: false
      });
      setBatchNotice('');
    } finally {
      setBatchBusy(false);
    }
  };
  const undoBatch = async () => {
    if (batchBusy || !batchResult?.undoItems?.length) return;
    setBatchBusy(true);
    try {
      const failures = await (batchResult.operation === 'move'
        ? onUndoBatchMove(batchResult.undoItems)
        : batchResult.operation === 'assign'
          ? onUndoBatchAssign(batchResult.undoItems)
          : onUndoBatchUpdateField(batchResult.undoItems, batchResult.operation));
      const failedKeys = new Set(failures.map((entry) => entry.key));
      const restored = batchResult.undoItems.length - failures.length;
      setBatchNotice(
        failures.length
          ? ''
          : `${restored} ${restored === 1 ? 'issue' : 'issues'} restored to the previous ${batchResult.operation === 'move' ? 'sprint' : batchResult.operation === 'assign' ? 'assignee' : BATCH_FIELD_NOUN[batchResult.operation] || 'value'}.`
      );
      setBatchResult(
        failures.length
          ? {
              ...batchResult,
              undoItems: batchResult.undoItems.filter((item) => failedKeys.has(item.key)),
              failures,
              succeeded: restored,
              undoFailed: true
            }
          : null
      );
    } finally {
      setBatchBusy(false);
    }
  };
  const handleExecuteBatchMove = (target) => executeBatch('move', target || null);
  const handleExecuteBatchAssign = (target) => executeBatch('assign', target || null);
  const handleExecuteBatchField = (field, target) => executeBatch(field, target);

  const totalPoints = terminalIssues.reduce((acc, i) => acc + (Number(i.estimate ?? i.storyPoints) || 0), 0);

  const renderSortHeader = ({ label, asc, desc, defaultDir = 'asc', className = '', align = 'left' }) => {
    const activeAsc = sortBy === asc;
    const activeDesc = sortBy === desc;
    const active = activeAsc || activeDesc;
    const ariaSort = activeAsc ? 'ascending' : activeDesc ? 'descending' : 'none';
    const nextSort = activeAsc ? desc : activeDesc ? asc : defaultDir === 'desc' ? desc : asc;
    return (
      <th aria-sort={ariaSort} className={className}>
        <button
          type='button'
          onClick={() => onSortChange?.(nextSort)}
          aria-label={`Sort by ${label}`}
          className={`group inline-flex w-full items-center gap-1 uppercase tracking-wider hover:text-[#145b43] dark:hover:text-[#88dbb6] ${
            align === 'right' ? 'justify-end' : 'justify-start'
          } ${active ? 'text-[#145b43] dark:text-[#88dbb6]' : ''} ${FOCUS_RING}`}
        >
          <span>{label}</span>
          {activeAsc ? (
            <FiArrowUp className='size-3 shrink-0' aria-hidden='true' />
          ) : activeDesc ? (
            <FiArrowDown className='size-3 shrink-0' aria-hidden='true' />
          ) : (
            <FiChevronDown className='size-3 shrink-0 opacity-0 transition group-hover:opacity-60' aria-hidden='true' />
          )}
        </button>
      </th>
    );
  };

  return (
    <div className={`space-y-3 ${visibleSelection.size > 0 || batchResult ? 'pb-36 sm:pb-0' : ''}`}>
      {batchNotice && (
        <div
          role='status'
          className={`fixed left-3 right-3 z-[70] flex items-center justify-between gap-2 rounded-lg border border-[#145b43] bg-[#fcf8ef] p-3 text-xs text-[#145b43] shadow-lg sm:static sm:shadow-none dark:border-[#88dbb6] dark:bg-[#21221f] dark:text-[#88dbb6] ${batchResult || visibleSelection.size > 0 ? 'bottom-48' : 'bottom-20'}`}
        >
          <span>{batchNotice}</span>
          <button
            type='button'
            onClick={() => setBatchNotice('')}
            aria-label='Dismiss batch notice'
            className='grid size-9 shrink-0 place-items-center'
          >
            <FiX aria-hidden='true' />
          </button>
        </div>
      )}
      {/* Batch Actions Toolbar when 1+ selected */}
      {batchResult && (
        <div
          role='status'
          className={`fixed left-3 right-3 z-[70] max-h-[45vh] overflow-y-auto rounded-lg border border-slate-300 bg-white p-3 text-sm shadow-lg sm:static sm:max-h-none sm:shadow-none dark:border-slate-700 dark:bg-slate-900 ${visibleSelection.size > 0 ? 'bottom-48' : 'bottom-20'}`}
        >
          <p>
            {batchResult.undoFailed
              ? `${batchResult.succeeded} restored; ${batchResult.failures.length} reversals still need attention.`
              : `${batchResult.succeeded} updated${batchResult.failures.length ? `, ${batchResult.failures.length} failed` : ' successfully'}.`}
          </p>
          {batchResult.undoItems?.length > 0 && !batchResult.undoFailed && (
            <button
              type='button'
              disabled={batchBusy}
              onClick={undoBatch}
              className='min-h-11 font-semibold text-[#145b43] underline disabled:opacity-60 dark:text-[#88dbb6]'
            >
              Undo {batchResult.undoItems.length}{' '}
              {batchResult.operation === 'move'
                ? `sprint ${batchResult.undoItems.length === 1 ? 'move' : 'moves'}`
                : batchResult.operation === 'assign'
                  ? `assignment${batchResult.undoItems.length === 1 ? '' : 's'}`
                  : `${BATCH_FIELD_NOUN[batchResult.operation] || 'field'} ${batchResult.undoItems.length === 1 ? 'change' : 'changes'}`}
            </button>
          )}
          {batchResult.failures.map((entry) => (
            <p key={entry.key} className='mt-1 text-rose-700 dark:text-rose-300'>
              {entry.key}: {entry.message}
            </p>
          ))}
          {batchResult.failures.length > 0 && (
            <button
              type='button'
              disabled={batchBusy}
              onClick={() =>
                batchResult.undoFailed
                  ? undoBatch()
                  : executeBatch(
                      batchResult.operation,
                      batchResult.target,
                      batchResult.failures.map((entry) => entry.key)
                    )
              }
              className='mt-2 font-semibold text-emerald-700 underline dark:text-emerald-300'
            >
              {batchResult.undoFailed ? 'Retry reversals' : 'Retry failed issues'}
            </button>
          )}
        </div>
      )}
      {visibleSelection.size > 0 && (
        <div className='fixed bottom-20 left-3 right-3 z-[70] flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#145b43]/40 bg-emerald-50 p-2.5 shadow-lg sm:static sm:p-3 dark:border-[#88dbb6]/40 dark:bg-emerald-950'>
          <div className='flex items-center gap-2 text-xs font-semibold text-[#145b43] dark:text-[#88dbb6]'>
            <span className='size-2 rounded-full bg-[#145b43] dark:bg-[#88dbb6]' />
            <span>
              {visibleSelection.size} {visibleSelection.size === 1 ? 'issue' : 'issues'} selected
            </span>
            {!allReadySelected && (
              <button
                type='button'
                disabled={batchBusy}
                onClick={toggleSelectReady}
                className='min-h-11 shrink-0 underline disabled:opacity-60'
              >
                Select all {readyIssues.length} ready
              </button>
            )}
          </div>

          <div className='flex flex-wrap items-center gap-2'>
            {/* Batch Move to Sprint */}
            <BacklogPicker
              dropUp
              disabled={batchBusy || selectedClosedCount > 0}
              label='Move to sprint…'
              value=''
              onChange={(value) => handleExecuteBatchMove(value === '__backlog__' ? null : value)}
              options={[
                { value: '__backlog__', label: 'Backlog' },
                ...sprints.map((sp) => ({ value: sp.id, label: sp.name }))
              ]}
            />
            {selectedClosedCount > 0 && (
              <span className='text-xs text-[#8d422b] dark:text-[#f2b799]'>
                {selectedClosedCount} held · reopen before moving
              </span>
            )}

            {/* Batch Assign */}
            <BacklogPicker
              dropUp
              disabled={batchBusy}
              label='Batch assign…'
              value=''
              onChange={(value) => handleExecuteBatchAssign(value === '__unassigned__' ? null : value)}
              options={[
                { value: '__unassigned__', label: 'Unassigned' },
                ...availableAssignees.map((name) => ({ value: name, label: name }))
              ]}
            />

            <BacklogPicker
              dropUp
              disabled={batchBusy}
              label='Set priority…'
              value=''
              onChange={(value) => handleExecuteBatchField('priority', value)}
              options={priorities.map((value) => ({ value, label: capitalize(value) }))}
            />

            <BacklogPicker
              dropUp
              disabled={batchBusy}
              label='Set category…'
              value=''
              onChange={(value) => handleExecuteBatchField('categoryId', value === '__none__' ? null : value)}
              options={[
                { value: '__none__', label: 'Uncategorized' },
                ...categories.map((category) => ({ value: category.id, label: category.name }))
              ]}
            />

            {epics.length > 0 && (
              <BacklogPicker
                dropUp
                disabled={batchBusy}
                label='Set epic…'
                value=''
                onChange={(value) => handleExecuteBatchField('parentIssueId', value === '__none__' ? null : value)}
                options={[
                  { value: '__none__', label: 'No epic' },
                  ...epics.map((epic) => ({ value: epic.id, label: `${epic.key} · ${epic.title}` }))
                ]}
              />
            )}

            {/* Clear Selection */}
            <button
              type='button'
              onClick={() => setSelectedKeys(new Set())}
              className='min-h-11 rounded-lg px-2.5 text-xs font-semibold text-slate-500 hover:bg-white/80 dark:hover:bg-slate-900 transition'
            >
              Clear
            </button>
          </div>
        </div>
      )}

      <div className='space-y-2 sm:hidden'>
        {readyIssues.length > 0 && (
          <button
            type='button'
            disabled={batchBusy}
            onClick={toggleSelectReady}
            className='min-h-11 text-xs font-medium text-[#145b43] hover:underline disabled:opacity-60 dark:text-[#88dbb6]'
          >
            {allReadySelected
              ? 'Clear selection'
              : `Select all ${readyIssues.length} ready issues${readyIssues.length > visibleRows.filter(({ item }) => !cannotPlanIssue(item)).length ? ' · includes hidden subtasks' : ''}`}
          </button>
        )}
        {visibleRows.length === 0 && (
          <p className='rounded-xl border border-[#dfd7c8] p-4 text-sm dark:border-[#463f37]'>
            No issues match this view. Clear filters or create an issue.
          </p>
        )}
        {visibleRows.map(({ item: issue, isChild, depth, children }) => (
          <article
            key={issue.key}
            data-issue-row={issue.key}
            style={depth > 0 ? { marginLeft: `${Math.min(depth, 4) * 0.75}rem` } : undefined}
            onClick={(event) => {
              if (openModal && !isInteractiveTarget(event.target)) openModal(issue.key);
            }}
            className={`cursor-pointer rounded-lg border px-2.5 py-1.5 leading-snug ${issueRowSurfaceClass(issue.type, isChild)}`}
          >
            <div className='flex items-center gap-2'>
              <label className='-ml-1.5 -mr-1 grid size-8 shrink-0 place-items-center'>
                <input
                  type='checkbox'
                  checked={visibleSelection.has(issue.key)}
                  disabled={batchBusy}
                  onChange={() => toggleSelectOne(issue.key)}
                  aria-label={`Select ${issue.key}`}
                  className='issueboard-checkbox size-4'
                />
              </label>
              <span
                className={`inline-flex shrink-0 items-center gap-1 text-xs sm:text-[11px] font-bold ${issueKeyColorClass(issue.type, isChild)}`}
              >
                <TypeIcon type={issue.type} />
                <span>{issue.type}</span>
              </span>
              <IssueLink
                issue={issue}
                returnTo={returnTo}
                className={`inline-flex min-w-0 items-center truncate font-mono text-xs font-bold leading-snug hover:underline ${issueKeyColorClass(issue.type, isChild)}`}
              >
                {issue.key}
              </IssueLink>
              <span className='ml-auto inline-flex shrink-0 items-center gap-1.5'>
                {issue.archivedAt && (
                  <span className='text-xs font-bold leading-none text-[#635648] dark:text-[#c9bbaa]'>Archived</span>
                )}
                {isDone(issue) && String(issue.workState || '').toLowerCase() !== 'done' && (
                  <span className='text-xs font-bold leading-none text-[#145b43] dark:text-[#88dbb6]'>Done</span>
                )}
                <WorkStateBadge workState={issue.workState} />
              </span>
            </div>
            {isChild && (
              <p className='text-xs text-[#635648] dark:text-[#c9bbaa]'>
                Under {terminalIssues.find((parent) => parent.id === issue.parentIssueId)?.key || 'parent issue'}
              </p>
            )}
            <IssueLink
              issue={issue}
              returnTo={returnTo}
              className={`block text-sm font-semibold leading-snug hover:underline ${issueTitleColorClass(issue.type, isChild)}`}
            >
              {issue.title}
            </IssueLink>
            {children.length > 0 && (
              <button
                type='button'
                onClick={() => toggleParentExpanded(issue.id)}
                aria-expanded={expandedParents.has(issue.id)}
                className='mt-0.5 inline-flex items-center gap-1 py-0.5 text-xs font-semibold text-[#145b43] hover:underline dark:text-[#88dbb6]'
              >
                {expandedParents.has(issue.id) ? (
                  <FiChevronDown className='size-3.5 shrink-0' aria-hidden='true' />
                ) : (
                  <FiChevronRight className='size-3.5 shrink-0' aria-hidden='true' />
                )}
                <span>
                  {expandedParents.has(issue.id) ? 'Hide' : 'Show'} {children.length}{' '}
                  {children.length === 1 ? 'subtask' : 'subtasks'}
                </span>
              </button>
            )}
          </article>
        ))}
      </div>
      {/* Desktop table */}
      <div className='hidden overflow-x-auto rounded-2xl border border-[#dfd7c8] bg-[#fffcf5] shadow-[0_1px_2px_rgba(48,40,33,0.05)] sm:block dark:border-[#463f37] dark:bg-[#21221f]'>
        <table className='w-full text-left border-collapse text-xs'>
          <thead>
            <tr className='border-b border-[#dfd7c8] bg-[#f7f1e3] text-xs font-bold text-[#635648] uppercase tracking-wider dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#c9bbaa]'>
              <th className='w-9 px-1 py-1 text-center'>
                <label className='flex min-h-6 cursor-pointer items-center justify-center'>
                  <input
                    type='checkbox'
                    checked={allSelected}
                    disabled={batchBusy}
                    onChange={toggleSelectAll}
                    aria-label='Select all backlog issues'
                    className='issueboard-checkbox'
                  />
                </label>
              </th>
              {renderSortHeader({
                label: 'Key',
                asc: 'key-asc',
                desc: 'key-desc',
                className: 'sticky left-0 z-10 w-24 whitespace-nowrap bg-[#f7f1e3] px-2 py-1.5 dark:bg-[#191a18]'
              })}
              <th className='w-14 whitespace-nowrap px-2 py-1.5'>
                <span title='Category'>Cat.</span>
              </th>
              {renderSortHeader({
                label: 'Title',
                asc: 'title-asc',
                desc: 'title-desc',
                className: 'min-w-[14rem] px-2 py-1.5'
              })}
              {renderSortHeader({
                label: 'Type',
                asc: 'type',
                desc: 'type-desc',
                className: 'w-24 whitespace-nowrap px-2 py-1.5'
              })}
              {renderSortHeader({
                label: 'Assignee',
                asc: 'assignee-asc',
                desc: 'assignee-desc',
                className: 'w-32 whitespace-nowrap px-2 py-1.5'
              })}
              {renderSortHeader({
                label: 'Points',
                asc: 'points-asc',
                desc: 'points-desc',
                defaultDir: 'desc',
                align: 'right',
                className: 'w-20 whitespace-nowrap px-2 py-1.5 text-right'
              })}
            </tr>
          </thead>
          <tbody className='divide-y divide-[#dfd7c8]/70 font-mono text-xs dark:divide-[#463f37]'>
            {terminalIssues.length === 0 && (
              <tr>
                <td colSpan={7} className='p-6 text-center font-sans italic text-[#635648] dark:text-[#c9bbaa]'>
                  No issues match this view. Clear filters or create an issue.
                </td>
              </tr>
            )}
            {visibleRows.map(({ item: issue, isChild, depth, children }) => {
              const isSelected = visibleSelection.has(issue.key);
              const isExpanded = expandedParents.has(issue.id);
              return (
                <tr
                  key={issue.key}
                  data-issue-row={issue.key}
                  data-child-row={isChild ? 'true' : undefined}
                  className={`transition ${issue.archivedAt ? 'opacity-75' : ''} ${
                    isSelected
                      ? 'bg-[#145b43]/10 dark:bg-[#88dbb6]/15'
                      : isChild
                        ? 'bg-[#f7f1e3]/50 hover:bg-[#f7f1e3] dark:bg-[#191a18]/50 dark:hover:bg-[#2f302b]/60'
                        : 'hover:bg-[#f7f1e3]/80 dark:hover:bg-[#2f302b]/60'
                  }`}
                >
                  <td className='px-1 py-0.5 text-center'>
                    <label className='flex min-h-6 cursor-pointer items-center justify-center'>
                      <input
                        type='checkbox'
                        checked={isSelected}
                        disabled={batchBusy}
                        onChange={() => toggleSelectOne(issue.key)}
                        aria-label={`Select ${issue.key}`}
                        className='issueboard-checkbox'
                      />
                    </label>
                  </td>
                  <td
                    className={`sticky left-0 z-10 whitespace-nowrap px-2 py-0.5 font-bold ${issueKeyColorClass(issue.type, isChild)} ${
                      isSelected
                        ? 'bg-[#e6f0ec] dark:bg-[#22352d]'
                        : isChild
                          ? 'bg-[#f6f1f3] dark:bg-[#272225]'
                          : 'bg-[#fffcf5] dark:bg-[#21221f]'
                    }`}
                  >
                    <IssueLink issue={issue} returnTo={returnTo} className={`hover:underline ${FOCUS_RING}`}>
                      {issue.key}
                    </IssueLink>
                  </td>
                  <td className='px-2 py-0.5 font-sans'>
                    <CategoryCodeCapsule issue={issue} />
                  </td>
                  <td
                    className={`px-2 py-0.5 font-sans font-semibold ${issueTitleColorClass(issue.type, isChild)}`}
                    style={depth > 0 ? { paddingLeft: `${1 + Math.min(depth, 5) * 1.25}rem` } : undefined}
                  >
                    <div className='flex items-center gap-1.5'>
                      {children.length > 0 && (
                        <button
                          type='button'
                          onClick={() => toggleParentExpanded(issue.id)}
                          aria-expanded={isExpanded}
                          aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${children.length} ${children.length === 1 ? 'subtask' : 'subtasks'} for ${issue.key}`}
                          data-testid={`toggle-children-${issue.key}`}
                          className={`inline-flex h-5 items-center gap-0.5 rounded px-1 font-mono text-[11px] font-bold text-[#635648] hover:bg-[#302821]/6 hover:text-[#145b43] dark:text-[#c9bbaa] dark:hover:bg-[#faf3e6]/10 dark:hover:text-[#88dbb6] shrink-0 ${FOCUS_RING}`}
                        >
                          {isExpanded ? (
                            <FiChevronDown className='size-3.5' aria-hidden='true' />
                          ) : (
                            <FiChevronRight className='size-3.5' aria-hidden='true' />
                          )}
                          <span>{children.length}</span>
                        </button>
                      )}
                      {isChild && (
                        <span aria-hidden='true' className='font-mono text-[#635648] dark:text-[#c9bbaa]'>
                          ↳
                        </span>
                      )}
                      <IssueLink
                        issue={issue}
                        returnTo={returnTo}
                        className={`block max-w-md truncate hover:text-[#145b43] hover:underline dark:hover:text-[#88dbb6] ${FOCUS_RING}`}
                      >
                        {issue.title}
                      </IssueLink>
                      <WorkStateBadge workState={issue.workState} />
                      {issue.archivedAt && (
                        <span className='shrink-0 text-[11px] font-bold leading-none text-[#635648] dark:text-[#c9bbaa]'>
                          Archived
                        </span>
                      )}
                      {isDone(issue) && String(issue.workState || '').toLowerCase() !== 'done' && (
                        <span className='shrink-0 text-[11px] font-bold leading-none text-[#145b43] dark:text-[#88dbb6]'>
                          Done
                        </span>
                      )}
                    </div>
                  </td>
                  <td className='whitespace-nowrap px-2 py-0.5 font-sans'>
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-bold ${issueKeyColorClass(issue.type, isChild)}`}
                    >
                      <TypeIcon type={issue.type} />
                      <span>{issue.type}</span>
                    </span>
                  </td>
                  <td className='max-w-[120px] truncate px-2 py-0.5 font-sans text-[#635648] dark:text-[#c9bbaa]'>
                    {issue.assignee || 'Unassigned'}
                  </td>
                  <td className='whitespace-nowrap px-2 py-0.5 text-right font-bold tabular-nums text-[#302821] dark:text-[#faf3e6]'>
                    {issue.estimate ?? issue.storyPoints ?? '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Footer Summary */}
        <div className='flex items-center justify-between border-t border-[#dfd7c8] bg-[#f7f1e3]/70 px-4 py-2.5 text-xs text-[#635648] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#c9bbaa]'>
          <span>
            Showing {terminalIssues.length} issue{terminalIssues.length === 1 ? '' : 's'}
          </span>
          <span className='font-mono font-bold tabular-nums text-[#302821] dark:text-[#faf3e6]'>
            {totalPoints} Total Story Points
          </span>
        </div>
      </div>
    </div>
  );
};

const useWorkspaceFilters = (returnTo) => {
  const key = `issueboard-filters:${returnTo}`;
  const defaults = { search: '', type: '', priority: '', assignee: '', sortBy: 'rank' };
  const [filters, setFilters] = useState(defaults);
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key));
      setFilters(saved ? { ...defaults, ...saved } : defaults);
    } catch {
      setFilters(defaults);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const change = (field) => (value) => {
    setFilters((previous) => {
      const next = { ...previous, [field]: value };
      try {
        sessionStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  };
  return [
    filters.search,
    change('search'),
    filters.type,
    change('type'),
    filters.priority,
    change('priority'),
    filters.assignee,
    change('assignee'),
    filters.sortBy || 'rank',
    change('sortBy')
  ];
};

const Backlog = ({
  returnTo,
  data,
  backlogLayout = 'epic-tree',
  creatingSprint = false,
  setCreatingSprint = () => {},
  onCreateIssue,
  onCreateIssueModal,
  onOpenSprintBoard,
  onCompleteSprintRequest,
  onSwitchToTable,
  onSwitchToEpics,
  showSprintSidebar = true,
  onShowSprints
}) => {
  const {
    status,
    issues,
    statuses,
    sprints,
    error,
    moveIssueSprint,
    moveIssueStatus,
    updateIssue,
    updateIssueAssignee,
    createSprint,
    startSprint
  } = data;
  const [
    search,
    setSearch,
    typeFilter,
    setTypeFilter,
    priorityFilter,
    setPriorityFilter,
    assigneeFilter,
    setAssigneeFilter,
    sortBy,
    setSortBy
  ] = useWorkspaceFilters(returnTo);
  const [moveError, setMoveError] = useState(null);
  const [moveErrorKey, setMoveErrorKey] = useState(null);
  const [moveNotice, setMoveNotice] = useState('');
  const [categoryUndo, setCategoryUndo] = useState(null);
  const [filterNotice, setFilterNotice] = useState('');
  const [lastMove, setLastMove] = useState(null);
  const [mobilePane, setMobilePane] = useState('queue');
  const [undoingMove, setUndoingMove] = useState(false);
  const [pendingSprintKeys, setPendingSprintKeys] = useState(new Set());
  const pendingSprintRef = useRef(new Set());
  const [narrow, setNarrow] = useState(null);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)');
    const update = () => setNarrow(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (!showSprintSidebar) setMobilePane('queue');
  }, [showSprintSidebar]);
  useEffect(() => {
    if (creatingSprint && showSprintSidebar) setMobilePane('sprints');
  }, [creatingSprint, showSprintSidebar]);
  const effectiveTypeFilter = typeFilter;

  if (status === 'loading') return <WorkspaceLoading />;
  if (status === 'unavailable') return <DatastoreUnavailableNotice error={error} onRetry={data.reload} />;
  if (status === 'no-projects') return <NoProjectsNotice />;

  const availableAssignees = [
    ...new Set(
      issues.flatMap((issue) => (issue.assignee ? issue.assignee.split(',').map((s) => s.trim()) : [])).filter(Boolean)
    )
  ].sort();
  const sprintMap = new Map(sprints.map((s) => [s.id, s]));
  const compiledFilter = compileBacklogFilter(search);
  const matchesBacklogFilters = (issue) => {
    if (effectiveTypeFilter && issue.type !== effectiveTypeFilter) return false;
    if (!compiledFilter.ok) return true;
    return compiledFilter.predicate(issue, sprintMap);
  };
  const directMatches = issues.filter(matchesBacklogFilters);
  const matchedParentIds = new Set();
  for (const match of directMatches) {
    let parentId = match.parentIssueId;
    while (parentId) {
      const parent = issues.find((issue) => issue.id === parentId || issue.key === parentId);
      if (!parent || matchedParentIds.has(parent.id)) break;
      matchedParentIds.add(parent.id);
      parentId = parent.parentIssueId;
    }
  }
  const filteredIssues = issues.filter((issue) => matchesBacklogFilters(issue) || matchedParentIds.has(issue.id));
  const filtersActive = Boolean(search || effectiveTypeFilter);
  const byRank = (a, b) => a.rank.localeCompare(b.rank);
  const toRows = (list) => [...list].sort(byRank).map(toDisplayIssue);

  const openSprints = [...sprints]
    .filter((sprint) => sprint.state === 'planned' || sprint.state === 'active')
    .sort((a, b) => (a.state === 'active' ? -1 : b.state === 'active' ? 1 : b.sequence - a.sequence));
  const backlogIssues = sortBacklogIssues(toRows(filteredIssues), sortBy, sprintMap);
  const hasBacklogEpics = backlogIssues.some(
    (issue) => issue.issueType === 'epic' || issue.type?.toLowerCase() === 'epic'
  );
  const totalBacklogCount = issues.length;
  const readyBacklogCount = issues.filter((i) => !i.sprintId && !cannotPlanIssue(i) && !i.archivedAt).length;
  const heldBacklogCount = issues.filter((i) => !i.sprintId && !i.archivedAt && cannotPlanIssue(i)).length;
  const activeSprint = openSprints.find((sprint) => sprint.state === 'active');

  const moveToSprint = async (issue, sprintId) => {
    if (pendingSprintRef.current.has(issue.key)) throw new Error('This issue is already being moved.');
    pendingSprintRef.current.add(issue.key);
    setPendingSprintKeys(new Set(pendingSprintRef.current));
    try {
      const current = issues.find((entry) => entry.key === issue.key) || issue;
      if (sprintId && cannotPlanIssue(current))
        throw new Error('Reopen this issue in its details before adding it to a sprint.');
      const moved = current.sprintId === sprintId ? current : await moveIssueSprint(current, sprintId);
      let updated = moved;
      if (sprintId && moved.status?.category === 'backlog') {
        const todo =
          statuses.find((entry) => entry.category === 'todo') || statuses.find((entry) => entry.category !== 'backlog');
        if (todo) {
          try {
            updated = await moveIssueStatus(moved, todo.id);
          } catch (statusError) {
            if (current.sprintId !== sprintId) {
              try {
                await moveIssueSprint(moved, current.sprintId || null);
              } catch (rollbackError) {
                const targetName = sprints.find((sprint) => sprint.id === sprintId)?.name || 'the selected sprint';
                console.error('Could not reverse a partial sprint move:', rollbackError);
                const error = new Error(
                  `${issue.key} is in ${targetName}, but its status did not update and its previous sprint could not be restored.`
                );
                error.partialMove = true;
                throw error;
              }
            }
            console.error('Could not update status during sprint move:', statusError);
            throw new Error('Status could not be updated, so the sprint move was reversed. You can try again.');
          }
        }
      }
      return updated;
    } finally {
      pendingSprintRef.current.delete(issue.key);
      setPendingSprintKeys(new Set(pendingSprintRef.current));
    }
  };
  const handleMoveSprint = async (issue, sprintId) => {
    setCategoryUndo(null);
    setMoveError(null);
    setMoveErrorKey(null);
    setMoveNotice(`Moving ${issue.key}…`);
    setLastMove(null);
    try {
      await moveToSprint(issue, sprintId);
      setLastMove({
        key: issue.key,
        fromSprintId: issue.sprintId || null,
        toSprintId: sprintId,
        statusId: issue.statusId || issue.status?.id
      });
      setMoveNotice(
        `${issue.key} moved to ${sprintId ? sprints.find((sprint) => sprint.id === sprintId)?.name || 'the selected sprint' : 'Backlog'}.`
      );
    } catch (err) {
      setMoveNotice('');
      setMoveErrorKey(issue.key);
      if (err.partialMove)
        setLastMove({
          key: issue.key,
          fromSprintId: issue.sprintId || null,
          toSprintId: sprintId,
          statusId: issue.statusId || issue.status?.id
        });
      setMoveError(
        err.partialMove
          ? `${err.message} Use Reverse move to return it to its previous sprint.`
          : `${issue.key}: ${err.message}`
      );
    }
  };
  const handleBacklogUpdateIssue = async (issue, patch) => {
    await updateIssue(issue, patch);
    if (Object.prototype.hasOwnProperty.call(patch, 'categoryId')) {
      setMoveNotice('');
      setLastMove(null);
      setMoveError(null);
      setCategoryUndo({
        key: issue.key,
        fromId: issue.categoryId || issue.category?.id || null,
        toId: patch.categoryId || null,
        busy: false,
        error: ''
      });
    }
  };
  // Desktop backlog capsules go through the handler above so the change offers Undo.
  const changeBacklogCategory = (issue, categoryId) =>
    handleBacklogUpdateIssue(issues.find((entry) => entry.key === issue.key) || issue, { categoryId });
  const undoCategoryChange = async () => {
    if (!categoryUndo || categoryUndo.busy) return;
    const change = categoryUndo;
    setCategoryUndo({ ...change, busy: true, error: '' });
    try {
      const current = issues.find((issue) => issue.key === change.key);
      if (!current || (current.categoryId || current.category?.id || null) !== change.toId)
        throw new Error('Issue changed since this edit. Open its details to review the category.');
      await updateIssue(current, { categoryId: change.fromId });
      setCategoryUndo(null);
    } catch (error) {
      setCategoryUndo({ ...change, busy: false, error: error.message || 'Could not undo category change.' });
    }
  };
  const restoreSprintMove = async (move) => {
    const current = issues.find((issue) => issue.key === move.key);
    if (!current || (current.sprintId || null) !== move.toSprintId) {
      throw new Error('Issue changed since the move. Refresh its details first.');
    }
    const restored = await moveToSprint(current, move.fromSprintId);
    if (move.statusId && restored.status?.id !== move.statusId) {
      try {
        await moveIssueStatus(restored, move.statusId);
      } catch (statusError) {
        try {
          await moveIssueSprint(restored, move.toSprintId);
        } catch (rollbackError) {
          console.error('Could not restore a sprint after an undo failure:', rollbackError);
          throw new Error(
            'The previous status and sprint could not both be restored. Open the issue details to review its current state.'
          );
        }
        console.error('Could not restore a status during sprint undo:', statusError);
        throw new Error(
          'The previous status could not be restored. The issue remains in its current sprint; retry Undo or open its details.'
        );
      }
    }
  };
  const undoLastMove = async () => {
    if (!lastMove || undoingMove) return;
    setUndoingMove(true);
    try {
      await restoreSprintMove(lastMove);
      setMoveNotice(
        `${lastMove.key} returned to ${lastMove.fromSprintId ? sprints.find((sprint) => sprint.id === lastMove.fromSprintId)?.name || 'its previous sprint' : 'Backlog'}.`
      );
      setMoveError(null);
      setLastMove(null);
    } catch (error) {
      setMoveErrorKey(lastMove.key);
      setMoveError(`Could not undo ${lastMove.key}: ${error.message}`);
    } finally {
      setUndoingMove(false);
    }
  };
  const executeBatch = async (keys, update, targetSprintId = null) => {
    const failures = [];
    for (const key of keys) {
      try {
        const issue = issues.find((entry) => entry.key === key);
        if (!issue) throw new Error('Issue is no longer available.');
        await update(issue);
      } catch (err) {
        const issue = issues.find((entry) => entry.key === key);
        failures.push({
          key,
          message: err.message || 'Update failed.',
          partialMove: Boolean(err.partialMove),
          undoItem:
            err.partialMove && issue
              ? { key, fromSprintId: issue.sprintId || null, toSprintId: targetSprintId, statusId: issue.status?.id }
              : null
        });
      }
    }
    return failures;
  };
  const handleBatchMoveSprint = (keys, sprintId) =>
    executeBatch(keys, (issue) => moveToSprint(issue, sprintId), sprintId);
  const handleUndoBatchMove = async (moves) => {
    const failures = [];
    for (const move of moves) {
      try {
        await restoreSprintMove(move);
      } catch (error) {
        failures.push({ key: move.key, message: error.message || 'Undo failed.' });
      }
    }
    return failures;
  };
  const handleBatchAssign = (keys, assignee) => executeBatch(keys, (issue) => updateIssueAssignee(issue, assignee));
  const handleBatchUpdateField = (keys, field, value) =>
    executeBatch(keys, (issue) => updateIssue(issue, { [field]: value }));
  const handleUndoBatchUpdateField = async (updates, field) => {
    const failures = [];
    for (const update of updates) {
      try {
        const current = issues.find((issue) => issue.key === update.key);
        const currentValue = batchFieldValue(current, field);
        if (!current || currentValue !== update.toValue)
          throw new Error('Issue changed since the batch update. Open its details to review it.');
        await updateIssue(current, { [field]: update.fromValue });
      } catch (error) {
        failures.push({ key: update.key, message: error.message || 'Undo failed.' });
      }
    }
    return failures;
  };
  const handleUndoBatchAssign = async (assignments) => {
    const failures = [];
    for (const assignment of assignments) {
      try {
        const current = issues.find((issue) => issue.key === assignment.key);
        if (!current || (current.assignee || null) !== assignment.toAssignee)
          throw new Error('Assignee changed since the batch update.');
        await updateIssueAssignee(current, assignment.fromAssignee);
      } catch (error) {
        failures.push({ key: assignment.key, message: error.message || 'Undo failed.' });
      }
    }
    return failures;
  };

  if (narrow === true && backlogLayout === 'epic-tree') {
    return (
      <MobileBacklogEpics
        projectKey={data.project?.key}
        issues={backlogIssues}
        allIssues={toRows(issues)}
        rollupIssues={toRows(issues.filter((issue) => !issue.archivedAt))}
        sprints={sprints}
        activeSprint={activeSprint}
        readyBacklogCount={readyBacklogCount}
        returnTo={returnTo}
        search={search}
        onSearchChange={setSearch}
        typeFilter={effectiveTypeFilter}
        onTypeChange={setTypeFilter}
        sortBy={sortBy}
        onSortChange={setSortBy}
        filtersActive={filtersActive}
        onClearFilters={() => {
          setSearch('');
          setTypeFilter('');
          setPriorityFilter('');
          setAssigneeFilter('');
        }}
        onSwitchToTable={onSwitchToTable}
        onCreateIssue={data.createIssue}
        onCreateIssueModal={onCreateIssueModal}
        onUpdateIssue={handleBacklogUpdateIssue}
        onAssigneeChange={(issueToUpdate, newAssignee) => updateIssueAssignee(issueToUpdate, newAssignee)}
        assigneeOptions={availableAssignees}
        issueTypes={issueTypes}
        onOpenSprintBoard={onOpenSprintBoard}
        onStartSprint={startSprint}
        onCompleteSprint={onCompleteSprintRequest}
        onCreateSprint={createSprint}
        sprintTimeLabel={sprintTimeLabel}
        formatSprintDates={formatSprintDates}
        TypeIcon={TypeIcon}
        issueKeyColorClass={issueKeyColorClass}
        IssueLink={IssueLink}
      />
    );
  }

  if (narrow === true && backlogLayout === 'high-density') {
    return (
      <MobileBacklogTable
        projectKey={data.project?.key}
        issues={backlogIssues}
        allIssues={toRows(issues)}
        sprints={sprints}
        activeSprint={activeSprint}
        readyBacklogCount={readyBacklogCount}
        returnTo={returnTo}
        search={search}
        onSearchChange={setSearch}
        typeFilter={effectiveTypeFilter}
        onTypeChange={setTypeFilter}
        sortBy={sortBy}
        onSortChange={setSortBy}
        filtersActive={filtersActive}
        onClearFilters={() => {
          setSearch('');
          setTypeFilter('');
          setPriorityFilter('');
          setAssigneeFilter('');
        }}
        onSwitchToEpics={onSwitchToEpics}
        onCreateIssue={data.createIssue}
        onCreateIssueModal={onCreateIssueModal}
        onUpdateIssue={handleBacklogUpdateIssue}
        onAssigneeChange={(issueToUpdate, newAssignee) => updateIssueAssignee(issueToUpdate, newAssignee)}
        onMoveToSprint={moveToSprint}
        cannotPlanIssue={cannotPlanIssue}
        assigneeOptions={availableAssignees}
        issueTypes={issueTypes}
        priorities={priorities}
        onOpenSprintBoard={onOpenSprintBoard}
        onStartSprint={startSprint}
        onCompleteSprint={onCompleteSprintRequest}
        onCreateSprint={createSprint}
        sprintTimeLabel={sprintTimeLabel}
        formatSprintDates={formatSprintDates}
        TypeIcon={TypeIcon}
        issueKeyColorClass={issueKeyColorClass}
        IssueLink={IssueLink}
      />
    );
  }

  return (
    <CategoryEditProvider categories={data.categories || []} onChangeCategory={changeBacklogCategory}>
      <section
        aria-label='Backlog planning summary'
        className='mb-2 border-b border-[#dfd7c8] pb-2 sm:hidden dark:border-[#463f37]'
      >
        <span role='status' className='sr-only'>
          Showing {mobilePane === 'queue' ? 'issue queue' : 'sprint plan'} for{' '}
          {data.project?.name || data.project?.key || 'this project'}
        </span>
        <div className='flex items-center justify-between gap-2'>
          <div className='min-w-0 flex-1'>
            <Popover className='relative w-fit max-w-full'>
              <PopoverButton
                aria-label={`Switch project, current project ${data.project?.name || data.project?.key || 'unknown'}`}
                className='inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-lg pr-2 text-sm font-semibold text-[#145b43] underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#88dbb6]'
              >
                <span className='truncate'>{data.project?.name || data.project?.key || 'Project'}</span>
                <FiChevronDown className='size-4 shrink-0' aria-hidden='true' />
              </PopoverButton>
              <PopoverPanel
                anchor='bottom start'
                portal
                className='z-[80] max-h-[min(24rem,65vh)] w-64 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-1.5 shadow-lg dark:border-[#463f37] dark:bg-[#21221f]'
              >
                <p className='px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-[#635648] dark:text-[#c9bbaa]'>
                  Switch project
                </p>
                {(data.projects || []).map((project) => (
                  <Link
                    key={project.key}
                    href={workspaceHref('backlog', { project: project.key })}
                    aria-current={project.key === data.project?.key ? 'page' : undefined}
                    className='flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm text-[#302821] hover:bg-[#e9f2eb] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#faf3e6] dark:hover:bg-[#294638]'
                  >
                    <span className='min-w-0 flex-1 truncate'>{project.name || project.key}</span>
                    {project.key === data.project?.key && <span className='text-xs font-semibold'>Current</span>}
                  </Link>
                ))}
                <Link
                  href='/admin/issues?view=projects'
                  className='flex min-h-11 items-center rounded-lg border-t border-[#dfd7c8] px-3 text-sm font-semibold text-[#145b43] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:border-[#463f37] dark:text-[#88dbb6]'
                >
                  All projects
                </Link>
              </PopoverPanel>
            </Popover>
          </div>
          <Popover className='relative ml-auto'>
            <PopoverButton
              aria-label='How to plan backlog issues'
              className='grid size-11 place-items-center rounded-lg text-[#635648] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa]'
            >
              <FiInfo aria-hidden='true' />
            </PopoverButton>
            <PopoverPanel
              anchor='bottom end'
              portal
              className='z-[80] w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-3 text-xs leading-relaxed text-[#302821] shadow-lg dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]'
            >
              Choose a sprint on an issue to queue it. Categories group related work; epics collect issues under a
              shared goal. Use Bulk view for moves or assignments across several issues. Open Sprint plan to review or
              complete an overdue sprint. Undo appears after a change.
            </PopoverPanel>
          </Popover>
          {showSprintSidebar ? (
            <button
              type='button'
              onClick={() => setMobilePane((pane) => (pane === 'queue' ? 'sprints' : 'queue'))}
              aria-pressed={mobilePane === 'sprints'}
              className='min-h-11 shrink-0 rounded-lg border border-[#145b43] px-2.5 text-xs font-semibold text-[#145b43] dark:border-[#88dbb6] dark:text-[#88dbb6]'
            >
              {mobilePane === 'queue' ? 'Sprint plan →' : '← Issues'}
            </button>
          ) : onShowSprints ? (
            <button
              type='button'
              onClick={onShowSprints}
              className='min-h-11 shrink-0 rounded-lg border border-[#dfd7c8] px-2.5 text-xs font-semibold text-[#145b43] dark:border-[#463f37] dark:text-[#88dbb6]'
            >
              Show sprints
            </button>
          ) : null}
        </div>
        <p className='text-sm font-semibold text-[#302821] dark:text-[#faf3e6]'>
          <span className='mr-1.5 text-xs font-bold uppercase tracking-wide text-[#8d422b] dark:text-[#f2b799]'>
            On deck
          </span>
          {readyBacklogCount} ready{heldBacklogCount > 0 ? ` · ${heldBacklogCount} needs reopening` : ''}
        </p>
        <p
          className={`text-xs ${activeSprint?.endsAt && sprintTimeLabel(activeSprint.endsAt).includes('overdue') ? 'font-semibold text-[#8d422b] dark:text-[#f2b799]' : 'text-[#635648] dark:text-[#c9bbaa]'}`}
        >
          {activeSprint
            ? `Active sprint: ${activeSprint.name}${activeSprint.endsAt ? ` · ${sprintTimeLabel(activeSprint.endsAt)}` : ''}`
            : 'No active sprint yet'}
        </p>
      </section>
      {/* Top search & filters */}
      {filterNotice && (
        <p
          role='status'
          className='mb-2 flex items-center justify-between gap-2 rounded-lg border border-[#dfd7c8] px-3 py-2 text-xs text-[#302821] dark:border-[#463f37] dark:text-[#faf3e6]'
        >
          {filterNotice}
          <button
            type='button'
            onClick={() => setFilterNotice('')}
            aria-label='Dismiss filter notice'
            className='grid size-9 shrink-0 place-items-center'
          >
            <FiX aria-hidden='true' />
          </button>
        </p>
      )}
      <div className={`mb-3 ${mobilePane === 'sprints' ? 'hidden lg:block' : ''}`}>
        <Filters
          search={search}
          onSearchChange={setSearch}
          type={effectiveTypeFilter}
          onTypeChange={setTypeFilter}
          priority={priorityFilter}
          onPriorityChange={setPriorityFilter}
          assignee={assigneeFilter}
          onAssigneeChange={setAssigneeFilter}
          availableAssignees={availableAssignees}
          types={issueTypes.filter((type) => type !== 'subtask')}
          showPriorityFilter={false}
          showAssigneeFilter={false}
          expressionHelp
          filterError={compiledFilter.ok ? '' : compiledFilter.error}
          filterMode={compiledFilter.ok ? compiledFilter.mode : 'empty'}
          sortBy={sortBy}
          onSortChange={setSortBy}
          sortOptions={BACKLOG_SORT_OPTIONS}
          sortMobileOnly={backlogLayout === 'high-density'}
        />
      </div>

      {moveNotice && (
        <div
          role='status'
          className={`fixed left-4 right-4 z-[70] flex items-center justify-between gap-2 rounded-xl border border-[#145b43] bg-[#fcf8ef] p-3 text-xs text-[#145b43] shadow-lg sm:static sm:mb-3 sm:text-sm dark:border-[#88dbb6] dark:bg-[#21221f] dark:text-[#88dbb6] ${
            backlogLayout === 'high-density'
              ? moveError
                ? 'bottom-72'
                : 'bottom-48'
              : moveError
                ? 'bottom-44'
                : 'bottom-20'
          }`}
        >
          <span>{moveNotice}</span>
          {lastMove && (
            <button
              type='button'
              disabled={undoingMove}
              onClick={undoLastMove}
              className='min-h-11 shrink-0 font-bold underline disabled:opacity-60'
            >
              {undoingMove ? 'Undoing…' : 'Undo'}
            </button>
          )}
          <button
            type='button'
            onClick={() => {
              setMoveNotice('');
              setLastMove(null);
            }}
            aria-label='Dismiss move notice'
            className='grid size-9 shrink-0 place-items-center'
          >
            <FiX aria-hidden='true' />
          </button>
        </div>
      )}
      {categoryUndo && (
        <div
          role={categoryUndo.error ? 'alert' : 'status'}
          className='fixed bottom-20 left-4 right-4 z-[70] flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#145b43] bg-[#fcf8ef] p-3 text-xs text-[#145b43] shadow-lg sm:static sm:mb-3 sm:text-sm dark:border-[#88dbb6] dark:bg-[#21221f] dark:text-[#88dbb6]'
        >
          <span>{categoryUndo.error || `${categoryUndo.key} category updated.`}</span>
          <button
            type='button'
            disabled={categoryUndo.busy}
            onClick={undoCategoryChange}
            className='min-h-11 font-bold underline disabled:opacity-60'
          >
            {categoryUndo.busy ? 'Undoing…' : 'Undo'}
          </button>
          <button
            type='button'
            onClick={() => setCategoryUndo(null)}
            aria-label='Dismiss category change notice'
            className='grid size-9 shrink-0 place-items-center'
          >
            <FiX aria-hidden='true' />
          </button>
        </div>
      )}
      {moveError && (
        <div
          role='alert'
          className={`fixed left-4 right-4 z-[70] mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs font-semibold text-rose-800 shadow-lg sm:static dark:border-rose-800 dark:bg-rose-950/90 dark:text-rose-200 ${
            backlogLayout === 'high-density' ? 'bottom-48' : 'bottom-20'
          }`}
        >
          <span className='min-w-0 basis-full'>{moveError}</span>
          {moveErrorKey && issues.find((issue) => issue.key === moveErrorKey) && (
            <IssueLink
              issue={issues.find((issue) => issue.key === moveErrorKey)}
              returnTo={returnTo}
              className='inline-flex min-h-11 shrink-0 items-center underline'
            >
              Open issue
            </IssueLink>
          )}
          {lastMove && (
            <button
              type='button'
              disabled={undoingMove}
              onClick={undoLastMove}
              className='min-h-11 shrink-0 underline disabled:opacity-60'
            >
              {undoingMove ? 'Reversing…' : 'Reverse move'}
            </button>
          )}
          <button
            type='button'
            onClick={() => {
              setMoveError(null);
              setMoveErrorKey(null);
            }}
            aria-label='Dismiss move error'
            className='grid size-9 shrink-0 place-items-center'
          >
            <FiX aria-hidden='true' />
          </button>
        </div>
      )}

      {creatingSprint && !data.partialErrors?.includes('sprints') && (
        <div className={mobilePane === 'queue' && showSprintSidebar ? 'hidden lg:block' : ''}>
          <NewSprintForm onCreate={createSprint} onClose={() => setCreatingSprint(false)} />
        </div>
      )}

      <div className='flex flex-col lg:flex-row items-start gap-4'>
        {/* Main Left Column: Backlog Epics or Linear Terminal */}
        <div className={`flex-1 min-w-0 w-full ${mobilePane === 'sprints' ? 'hidden lg:block' : ''}`}>
          {backlogLayout === 'high-density' ? (
            <section className='mb-4'>
              <header className='flex flex-wrap items-center justify-between gap-3 mb-3'>
                <div className='flex items-center gap-2'>
                  <span className='size-2.5 rounded-full bg-[#145b43] dark:bg-[#88dbb6]' />
                  <h2 className='text-sm font-bold text-[#302821] dark:text-[#faf3e6]'>Table view</h2>
                  <span className='text-xs text-[#635648] dark:text-[#c9bbaa] font-mono'>
                    ({backlogIssues.length} {filtersActive ? `of ${totalBacklogCount} issues` : 'issues'})
                  </span>
                </div>
              </header>
              <BacklogHighDensity
                projectKey={data.project?.key}
                issues={backlogIssues}
                sprints={openSprints}
                sprintMap={sprintMap}
                categories={data.categories || []}
                epics={toRows(
                  issues.filter((issue) => (issue.issueType || issue.type) === 'epic' && !issue.archivedAt)
                )}
                returnTo={returnTo}
                availableAssignees={availableAssignees}
                sortBy={sortBy}
                onSortChange={setSortBy}
                onMoveSprint={handleMoveSprint}
                pendingSprintKeys={pendingSprintKeys}
                onBatchMoveSprint={handleBatchMoveSprint}
                onUndoBatchMove={handleUndoBatchMove}
                onBatchAssign={handleBatchAssign}
                onUndoBatchAssign={handleUndoBatchAssign}
                onBatchUpdateField={handleBatchUpdateField}
                onUndoBatchUpdateField={handleUndoBatchUpdateField}
                onCreateIssue={onCreateIssue}
              />
            </section>
          ) : (
            <section className='mb-4'>
              {hasBacklogEpics && (
                <header className='mb-1.5 flex flex-wrap items-center justify-between gap-2 sm:mb-3'>
                  <div className='flex items-center gap-2'>
                    <span className='size-2.5 rounded-full bg-[#d38b30]' aria-hidden='true' />
                    <h2 className='text-sm font-bold text-[#302821] dark:text-[#faf3e6]'>Epics &amp; list</h2>
                    <span className='font-mono text-xs text-[#635648] dark:text-[#c9bbaa]'>
                      ({backlogIssues.length} {filtersActive ? `of ${issues.length} issues` : 'issues'})
                    </span>
                  </div>
                  <button
                    type='button'
                    onClick={onSwitchToTable}
                    className='min-h-11 text-xs font-semibold text-[#145b43] underline dark:text-[#88dbb6] sm:hidden'
                  >
                    Bulk edit
                  </button>
                </header>
              )}
              <BacklogEpicTree
                projectKey={data.project?.key}
                issues={backlogIssues}
                allIssues={backlogIssues}
                rollupIssues={toRows(issues.filter((issue) => !issue.archivedAt))}
                filtersActive={filtersActive}
                onClearFilters={() => {
                  setSearch('');
                  setTypeFilter('');
                  setPriorityFilter('');
                  setAssigneeFilter('');
                }}
                sprints={openSprints}
                sprintMap={sprintMap}
                categories={data.categories || []}
                returnTo={returnTo}
                onMoveSprint={handleMoveSprint}
                pendingSprintKeys={pendingSprintKeys}
                onCreateIssue={data.createIssue}
                onUpdateIssue={handleBacklogUpdateIssue}
                onCreateIssueModal={onCreateIssueModal}
                onSwitchToTable={onSwitchToTable}
              />
            </section>
          )}
        </div>

        {/* Right Column: Compact Sprint Cards Sidebar */}
        {showSprintSidebar &&
          (data.partialErrors?.includes('sprints') ? (
            <aside className='w-full lg:w-80'>
              <DatastoreUnavailableNotice error='Sprint data is unavailable.' onRetry={data.reload} />
            </aside>
          ) : (
            <div id='backlog-sprints' className={`w-full lg:w-80 ${mobilePane === 'queue' ? 'hidden lg:block' : ''}`}>
              <BacklogSprintSidebar
                sprints={sprints}
                issues={issues}
                onOpenBoard={onOpenSprintBoard}
                onCreateSprint={() => setCreatingSprint(true)}
                onStartSprint={startSprint}
                onCompleteSprint={onCompleteSprintRequest}
              />
            </div>
          ))}
      </div>
    </CategoryEditProvider>
  );
};

const BOARD_DRAG_TYPE = 'application/x-issueboard-task';

const BoardCard = ({
  issue,
  returnTo,
  onDragStart,
  onDragEnd,
  isDragging = false,
  assigneeOptions = [],
  onAssigneeChange,
  onRefresh,
  readOnly = false,
  statuses = [],
  movePending = false,
  moveFailure,
  onDismissMoveFailure,
  onMove,
  selectionMode = false,
  selected = false,
  onSelect
}) => {
  const [visibleItemCount, setVisibleItemCount] = useState(5);
  const [refreshing, setRefreshing] = useState(false);
  const [assignmentBusy, setAssignmentBusy] = useState(false);
  const checklist = useBoardChecklist(issue.key, issue.checklistCount, issue.checklistLinkedItems);
  const checklistItems = checklist.items;
  const moveBusy = movePending || refreshing;
  const checklistDone = checklistItems?.filter((item) => item.isComplete).length ?? issue.checklistCompletedCount;
  const checklistTotal = checklistItems?.length ?? issue.checklistItemCount;
  const hasProgress = Number.isFinite(checklistTotal) && Number.isFinite(checklistDone);
  const currentStatusIndex = statuses.findIndex((status) => status.id === issue.statusId);
  const nextStatus = currentStatusIndex >= 0 ? statuses[currentStatusIndex + 1] : null;

  return (
    <article
      data-board-issue={issue.key}
      onKeyDown={(event) => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        if (event.target.closest('input, select, textarea, [role="dialog"]')) return;
        const key = event.key.toLowerCase();
        if (key === 'm' && !readOnly && !moveBusy) {
          const select = event.currentTarget.querySelector('select');
          if (select) {
            event.preventDefault();
            select.focus();
          }
        }
        if (key === 'c' && issue.checklistCount > 0) {
          const button = event.currentTarget.querySelector('[data-checklist-toggle]');
          if (button && !button.disabled) {
            event.preventDefault();
            button.focus();
            button.click();
          }
        }
      }}
      className={`mb-2 min-w-0 rounded-xl border bg-[#fffcf5] p-2.5 shadow-[0_1px_2px_rgba(48,40,33,0.05)] transition dark:bg-[#21221f] ${
        isDragging ? 'opacity-50 ring-2 ring-[#145b43]/50 dark:ring-[#88dbb6]/50' : ''
      } ${
        selected
          ? 'border-[#145b43] ring-1 ring-[#145b43] dark:border-[#88dbb6] dark:ring-[#88dbb6]'
          : 'border-[#dfd7c8] hover:border-[#bfb3a0] dark:border-[#463f37] dark:hover:border-[#635648]'
      }`}
    >
      {selectionMode && (
        <label className='mb-1.5 flex min-h-11 sm:min-h-8 cursor-pointer items-center gap-2 border-b border-[#dfd7c8]/70 pb-1.5 text-xs font-semibold text-[#302821] dark:border-[#463f37] dark:text-[#faf3e6]'>
          <input
            type='checkbox'
            checked={selected}
            disabled={moveBusy}
            onChange={() => onSelect?.(issue.key)}
            className={`size-4 accent-[#145b43] dark:accent-[#88dbb6] ${FOCUS_RING}`}
          />
          Select {issue.key}
        </label>
      )}
      <div className='flex min-w-0 items-center gap-1.5 text-xs text-[#635648] dark:text-[#c9bbaa]'>
        {!readOnly && !selectionMode && (
          <span
            draggable={!moveBusy && !assignmentBusy}
            onDragStart={(event) => {
              if (moveBusy || assignmentBusy) {
                event.preventDefault();
                return;
              }
              event.dataTransfer.setData(BOARD_DRAG_TYPE, issue.key);
              event.dataTransfer.effectAllowed = 'move';
              onDragStart?.(issue.key);
            }}
            onDragEnd={onDragEnd}
            title={moveBusy || assignmentBusy ? 'Saving change…' : 'Drag to another status'}
            className={`hidden size-6 shrink-0 items-center justify-center touch-none text-[#635648] dark:text-[#c9bbaa] md:inline-flex ${
              moveBusy || assignmentBusy ? 'cursor-not-allowed opacity-30' : 'cursor-grab active:cursor-grabbing'
            }`}
            aria-hidden='true'
          >
            <FiMove className='size-4' />
          </span>
        )}
        <TypeIcon type={issue.type} />
        <span
          className={`min-w-0 flex-1 truncate font-mono font-semibold ${issueKeyColorClass(issue.type, true)}`}
          title={issue.key}
        >
          {issue.key}
        </span>
        <CategoryCodeCapsule issue={issue} readOnly={readOnly || selectionMode} />
        <SeverityCapsule priority={issue.priority} />
      </div>
      <IssueLink
        issue={issue}
        returnTo={returnTo}
        title={`Open issue details${!readOnly ? ' · M: focus status' : ''}${issue.checklistCount > 0 ? ' · C: toggle checklist' : ''}`}
        keyboardShortcuts={
          (!readOnly ? ['M'] : []).concat(issue.checklistCount > 0 ? ['C'] : []).join(' ') || undefined
        }
        className={`group mt-2 flex min-h-11 sm:min-h-0 min-w-0 items-start gap-1.5 rounded-sm hover:opacity-90 ${issueTitleColorClass(issue.type, true)} ${FOCUS_RING}`}
      >
        <h3 className='min-w-0 flex-1 break-words text-sm font-semibold leading-snug group-hover:underline group-focus-visible:underline'>
          {issue.title}
        </h3>
        <FiArrowUpRight aria-hidden='true' className='mt-0.5 size-3.5 shrink-0 text-[#635648] dark:text-[#c9bbaa]' />
      </IssueLink>

      {(issue.checklistCount > 0 || typeof issue.estimate === 'number') && (
        <div className='mt-1.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0'>
          {issue.checklistCount > 0 && (
            <Popover className='relative min-w-0 flex-1'>
              {({ open }) => (
                <>
                  <PopoverButton
                    type='button'
                    data-checklist-toggle
                    aria-expanded={open}
                    onClick={() => {
                      if (!open && checklistItems === null) checklist.load();
                    }}
                    className={`flex min-h-11 sm:min-h-8 min-w-0 items-center gap-1.5 rounded-md px-1 -ml-1 text-xs font-semibold text-[#145b43] hover:bg-[#145b43]/10 dark:text-[#88dbb6] dark:hover:bg-[#88dbb6]/10 ${FOCUS_RING}`}
                  >
                    <FiCheckSquare className='size-3.5 shrink-0' aria-hidden='true' />
                    <span className='truncate tabular-nums'>
                      {hasProgress
                        ? checklistTotal
                          ? `Checklist ${checklistDone}/${checklistTotal}`
                          : 'Checklist empty'
                        : 'Checklist'}
                    </span>
                    <FiChevronDown
                      aria-hidden='true'
                      className={`size-3 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
                    />
                  </PopoverButton>
                  <PopoverPanel
                    anchor='bottom start'
                    portal
                    className='z-[70] w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-[#dfd7c8] bg-[#fffcf5] p-3 text-xs text-[#302821] shadow-xl [--anchor-gap:6px] [--anchor-padding:12px] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]'
                  >
                    <div className='mb-2 flex items-center justify-between gap-2 border-b border-[#dfd7c8] pb-2 dark:border-[#463f37]'>
                      <span className='font-semibold'>
                        Checklist{' '}
                        {hasProgress && checklistTotal > 0 ? (
                          <span className='tabular-nums text-[#635648] dark:text-[#c9bbaa]'>
                            {checklistDone}/{checklistTotal}
                          </span>
                        ) : null}
                      </span>
                      <span className='font-mono text-xs text-[#635648] dark:text-[#c9bbaa]'>{issue.key}</span>
                    </div>
                    <span className='sr-only' role='status' aria-live='polite'>
                      {checklist.busy ? 'Saving checklist…' : checklist.notice}
                    </span>
                    {checklist.loading && (
                      <p role='status' className='py-2 text-xs text-[#635648] dark:text-[#c9bbaa]'>
                        Loading checklist…
                      </p>
                    )}
                    {checklist.error && (
                      <div
                        role='alert'
                        className='mb-2 rounded-lg border border-rose-200 bg-rose-50 p-2 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200'
                      >
                        <p>{checklist.error}</p>
                        <button
                          type='button'
                          onClick={checklist.retry}
                          className={`mt-1 min-h-11 sm:min-h-7 rounded border border-current/25 px-2 font-semibold ${FOCUS_RING}`}
                        >
                          Retry
                        </button>
                      </div>
                    )}
                    {checklistItems?.length === 0 && !checklist.loading && !checklist.error && (
                      <p className='py-1 text-xs text-[#635648] dark:text-[#c9bbaa]'>No checklist items yet.</p>
                    )}
                    <ul
                      aria-busy={checklist.loading || checklist.busy}
                      className='max-h-64 overflow-y-auto divide-y divide-[#dfd7c8]/60 dark:divide-[#463f37]'
                    >
                      {checklistItems?.slice(0, visibleItemCount).map((item) => (
                        <li key={item.id}>
                          <label className='flex min-h-11 cursor-pointer items-center gap-2.5 py-1.5'>
                            <input
                              type='checkbox'
                              checked={Boolean(item.isComplete)}
                              disabled={readOnly || checklist.busy}
                              onChange={() => {
                                if (!readOnly) checklist.toggle(item);
                              }}
                              className={`size-4 shrink-0 rounded border-[#635648] accent-[#145b43] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#c9bbaa] dark:accent-[#88dbb6] ${FOCUS_RING}`}
                            />
                            <span
                              className={`min-w-0 break-words ${item.isComplete ? 'line-through text-[#635648] dark:text-[#c9bbaa]' : ''}`}
                            >
                              {item.body}
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>
                    {(checklistItems?.length || 0) > 5 && (
                      <button
                        type='button'
                        onClick={() => setVisibleItemCount((count) => (count < checklistItems.length ? count + 5 : 5))}
                        className={`mt-1 min-h-11 sm:min-h-8 w-full rounded-md text-left text-xs font-semibold text-[#145b43] hover:underline dark:text-[#88dbb6] ${FOCUS_RING}`}
                      >
                        {visibleItemCount < checklistItems.length
                          ? `Show more (${checklistItems.length - visibleItemCount} remaining)`
                          : 'Show fewer'}
                      </button>
                    )}
                  </PopoverPanel>
                </>
              )}
            </Popover>
          )}
          {typeof issue.estimate === 'number' && (
            <span className='ml-auto shrink-0 text-xs tabular-nums text-[#635648] dark:text-[#c9bbaa]'>
              {issue.estimate} pts
            </span>
          )}
        </div>
      )}

      <div className='mt-2.5 flex flex-col gap-1.5 border-t border-[#dfd7c8]/80 pt-2 dark:border-[#463f37]'>
        {/* Row 1: full-width status pill + Advance button */}
        <div className='flex w-full min-w-0 items-center gap-1.5'>
          {!readOnly && statuses.length > 0 ? (
            <div
              className={`relative inline-flex min-h-11 sm:min-h-8 min-w-0 flex-1 items-center rounded-full focus-within:outline focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-[#9a5a08] dark:focus-within:outline-[#d38b30] ${moveBusy ? 'opacity-60' : ''}`}
            >
              <span
                aria-hidden='true'
                className='relative inline-flex h-11 sm:h-8 w-full min-w-0 items-center rounded-full border border-[#8c7d68] bg-[#f7f1e3] pl-3.5 sm:pl-3 pr-8 sm:pr-7 text-xs font-semibold text-[#302821] dark:border-[#7a6e5f] dark:bg-[#191a18] dark:text-[#faf3e6]'
              >
                <span className='truncate'>{movePending ? 'Moving…' : issue.status}</span>
                <FiChevronDown
                  aria-hidden='true'
                  className='pointer-events-none absolute right-2.5 size-3.5 shrink-0 text-[#635648] dark:text-[#c9bbaa]'
                />
              </span>
              <select
                disabled={moveBusy}
                aria-busy={movePending}
                aria-label={`Move ${issue.key} to status`}
                title={issue.status}
                value={issue.statusId || ''}
                onChange={(event) => onMove(event.target.value)}
                className='absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed'
              >
                {statuses.map((status) => (
                  <option key={status.id} value={status.id}>
                    {status.name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <span className='inline-flex h-8 min-w-0 flex-1 items-center rounded-full border border-[#dfd7c8] bg-[#f7f1e3] px-3 text-xs font-semibold text-[#302821] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6]'>
              <span className='truncate'>{issue.status}</span>
            </span>
          )}
          {!readOnly && nextStatus && (
            <button
              type='button'
              data-advance-status={issue.key}
              disabled={moveBusy}
              onClick={() => onMove(nextStatus.id)}
              title={`Advance to ${nextStatus.name}`}
              aria-label={`Advance ${issue.key} to ${nextStatus.name}`}
              className={`flex size-11 sm:size-8 shrink-0 items-center justify-center rounded-full border border-[#8c7d68] bg-[#fcf8ef] text-[#302821] hover:border-[#145b43] hover:text-[#145b43] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#7a6e5f] dark:bg-[#191a18] dark:text-[#faf3e6] dark:hover:border-[#88dbb6] dark:hover:text-[#88dbb6] ${FOCUS_RING}`}
            >
              <FiArrowRight className='size-3.5' aria-hidden='true' />
            </button>
          )}
        </div>

        {/* Row 2: full-width assignee */}
        <div className='w-full min-w-0'>
          <AssigneeDropdown
            currentAssignee={issue.assignee}
            readOnly={readOnly}
            options={assigneeOptions}
            onChange={(newAssignee) => onAssigneeChange?.(issue, newAssignee)}
            onRefresh={onRefresh}
            locked={moveBusy}
            onBusyChange={setAssignmentBusy}
            compact
            fullWidth
            align='left'
            dropUp
          />
        </div>

        {moveFailure && (
          <div
            role={moveFailure.refreshed ? 'status' : 'alert'}
            className={`w-full rounded-lg border p-2 text-xs ${
              moveFailure.refreshed
                ? 'border-[#145b43]/30 bg-[#145b43]/10 text-[#145b43] dark:border-[#88dbb6]/30 dark:bg-[#88dbb6]/10 dark:text-[#88dbb6]'
                : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200'
            }`}
          >
            <p>
              {moveFailure.refreshed
                ? `Issue refreshed. Retry moving to ${moveFailure.statusName}.`
                : moveFailure.reason || `Could not move to ${moveFailure.statusName}. Retry or refresh the issue.`}
            </p>
            <div className='mt-1.5 flex flex-wrap gap-2'>
              <button
                type='button'
                disabled={moveBusy}
                onClick={() => onMove(moveFailure.statusId)}
                className={`min-h-11 sm:min-h-7 rounded border border-current/25 bg-[#fffcf5] px-2.5 font-semibold disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#21221f] ${FOCUS_RING}`}
              >
                Retry move
              </button>
              {onRefresh && (
                <button
                  type='button'
                  disabled={refreshing}
                  onClick={async () => {
                    setRefreshing(true);
                    try {
                      await onRefresh();
                    } catch {
                      /* Board reports the refresh error. */
                    } finally {
                      setRefreshing(false);
                    }
                  }}
                  className={`min-h-11 sm:min-h-7 rounded border border-current/25 bg-[#fffcf5] px-2.5 font-semibold disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#21221f] ${FOCUS_RING}`}
                >
                  {refreshing ? 'Refreshing…' : 'Refresh issue'}
                </button>
              )}
              {onDismissMoveFailure && (
                <button
                  type='button'
                  disabled={moveBusy}
                  onClick={onDismissMoveFailure}
                  className={`min-h-11 sm:min-h-7 rounded px-2 font-medium underline disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`}
                >
                  Dismiss
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </article>
  );
};

const boardParentWorkState = (issue) => {
  if (issue.workState && issue.workState !== 'Normal') return issue.workState;
  return issue.statusCategory === 'done' || String(issue.status || '').toLowerCase() === 'done' ? 'Done' : 'Active';
};

const ParentWorkStateSelect = ({ issue, readOnly, onChange }) => {
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const state = boardParentWorkState(issue);
  return (
    <label className='flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300'>
      Parent work state
      {readOnly ? (
        <span
          className={`rounded-full border px-2 py-1 ${stateCapsulePresentation[state] || stateCapsulePresentation.Active}`}
        >
          {state}
        </span>
      ) : (
        <select
          aria-label={`Parent work state for ${issue.key}`}
          aria-busy={busy}
          disabled={busy}
          value={state}
          onChange={async (event) => {
            if (inFlight.current) return;
            inFlight.current = true;
            setBusy(true);
            try {
              await onChange(event.target.value.toLowerCase());
            } finally {
              inFlight.current = false;
              setBusy(false);
            }
          }}
          className={`min-h-11 rounded-full border px-2 text-base sm:min-h-8 sm:text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9a5a08] dark:focus-visible:outline-[#d38b30] disabled:opacity-70 ${stateCapsulePresentation[state] || stateCapsulePresentation.Active}`}
        >
          {['Active', 'Approved', 'Blocked', 'Done', 'Rejected'].map((option) => (
            <option
              key={option}
              value={option}
              className='bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100'
            >
              {option}
            </option>
          ))}
        </select>
      )}
      {busy && <span role='status'>Saving…</span>}
    </label>
  );
};

const ParentIssueCard = ({
  issue,
  returnTo,
  onStateChange,
  assigneeOptions = [],
  onAssigneeChange,
  readOnly = false
}) => {
  const [checklistOpen, setChecklistOpen] = useState(false);
  const checklist = useBoardChecklist(issue.key, issue.checklistCount, issue.checklistLinkedItems);
  const checklistItems = checklist.items;
  const workState = boardParentWorkState(issue);

  const checklistDone = checklistItems?.filter((item) => item.isComplete).length ?? issue.checklistCompletedCount;
  const checklistTotal = checklistItems?.length ?? issue.checklistItemCount;
  const checklistPct = checklistTotal > 0 ? Math.round((checklistDone / checklistTotal) * 100) : 0;

  return (
    <article className={`relative border-l-2 p-2 transition-colors duration-150 ${workStateClass(workState)}`}>
      <div className='flex items-start justify-between gap-2'>
        <IssueLink issue={issue} returnTo={returnTo} className='min-w-0 flex-1'>
          <div className='flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400'>
            <TypeIcon type={issue.type} />
            <span className='font-mono font-bold'>{issue.key}</span>
          </div>
          <h2 className='mt-1.5 text-sm font-semibold leading-snug hover:text-emerald-600 dark:hover:text-emerald-400 transition cursor-pointer'>
            {issue.title}
          </h2>
          {issue.parentKey && (
            <p className='mt-1 text-xs text-slate-600 dark:text-slate-300'>Under {issue.parentKey}</p>
          )}
        </IssueLink>
        <div className='flex shrink-0 items-center gap-1.5'>
          <CategoryCodeCapsule issue={issue} readOnly={readOnly} />
          <SeverityCapsule priority={issue.priority} />
        </div>
      </div>

      <div className='mt-1'>
        <ParentWorkStateSelect issue={issue} readOnly={readOnly} onChange={onStateChange} />
      </div>

      {issue.checklistCount > 0 && (
        <div className='mt-2.5 pt-2 border-t border-slate-200/60 dark:border-slate-800/60'>
          <button
            type='button'
            aria-expanded={checklistOpen}
            disabled={checklist.busy}
            aria-controls={`board-checklist-${issue.key}`}
            onClick={() => {
              const nextOpen = !checklistOpen;
              setChecklistOpen(nextOpen);
              if (nextOpen && checklistItems === null) checklist.load();
            }}
            className='flex min-h-11 w-full items-center justify-between rounded-md text-xs font-semibold text-slate-600 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d38b30] dark:text-slate-300 dark:hover:text-white transition'
          >
            <span className='flex items-center gap-1.5 text-emerald-800 dark:text-emerald-300'>
              <FiCheckSquare className='size-3.5 shrink-0' />
              <span>Checklist</span>
              {Number.isFinite(checklistTotal) && Number.isFinite(checklistDone) && (
                <span className='font-mono'>
                  {checklistDone}/{checklistTotal}
                </span>
              )}
            </span>
            <FiChevronDown className={`size-3 transition duration-150 ${checklistOpen ? 'rotate-180' : ''}`} />
          </button>
          {checklistOpen && (
            <div id={`board-checklist-${issue.key}`} aria-busy={checklist.loading} className='mt-2 space-y-2'>
              {checklist.loading && (
                <p role='status' className='text-xs text-slate-600'>
                  Loading checklist…
                </p>
              )}
              {checklist.busy && (
                <p role='status' className='text-xs text-slate-600 dark:text-slate-300'>
                  Saving checklist…
                </p>
              )}
              {checklist.error && (
                <div
                  role='alert'
                  className='flex flex-wrap items-center gap-2 text-xs text-rose-800 dark:text-rose-300'
                >
                  <span>{checklist.error}</span>
                  <button type='button' onClick={checklist.retry} className='font-bold underline underline-offset-2'>
                    Retry
                  </button>
                </div>
              )}
              {checklistItems?.length === 0 && !checklist.loading && !checklist.error && (
                <p className='text-xs text-slate-600 dark:text-slate-400'>No checklist items yet.</p>
              )}
              {checklistItems?.length > 0 && (
                <>
                  <div className='h-1 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800'>
                    <div className='h-full rounded-full bg-emerald-600' style={{ width: `${checklistPct}%` }} />
                  </div>
                  <ul className='flex flex-col gap-1 text-xs text-slate-700 dark:text-slate-300'>
                    {checklistItems.map((item) => (
                      <li key={item.id} className='rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition'>
                        <label className='flex min-h-11 cursor-pointer items-center gap-2.5 px-3 py-2'>
                          <input
                            type='checkbox'
                            checked={Boolean(item.isComplete)}
                            disabled={readOnly || checklist.busy}
                            onChange={(event) => {
                              event.stopPropagation();
                              if (!readOnly) checklist.toggle(item);
                            }}
                            className='size-4 shrink-0 rounded border-slate-600 text-emerald-700 focus:ring-emerald-600 dark:border-slate-400'
                          />
                          <span className={item.isComplete ? 'line-through text-slate-500' : ''}>{item.body}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </div>
      )}

      <div className='mt-1 flex items-center justify-between text-xs text-slate-600 pt-1 border-t border-slate-200/60 dark:border-slate-800/60'>
        <AssigneeDropdown
          currentAssignee={issue.assignee}
          readOnly={readOnly}
          options={assigneeOptions}
          onChange={(newAssignee) => onAssigneeChange?.(issue, newAssignee)}
          dropUp
        />
        {typeof issue.estimate === 'number' && (
          <span className='font-mono font-bold text-slate-500'>{issue.estimate} pts</span>
        )}
      </div>
    </article>
  );
};

const handleBoardScroll = (e) => {
  const target = e.currentTarget;
  target.classList.add('scrolling');
  clearTimeout(target._scrollTimeout);
  target._scrollTimeout = setTimeout(() => {
    target.classList.remove('scrolling');
  }, 800);
};

const StoryPod = ({
  issue,
  returnTo,
  isCollapsed,
  onToggleCollapse,
  parentSubtasks = [],
  sprintStatuses = [],
  dragIssueKey,
  setDragIssueKey,
  onMoveSubtask,
  moveFailures = {},
  onDismissMoveFailure,
  onRefreshIssue,
  quickCreateParent,
  setQuickCreateParent,
  quickTitle,
  setQuickTitle,
  onCreateSubtask,
  quickCreateBusy,
  assigneeOptions = [],
  onAssigneeChange,
  onStateChange,
  readOnly = false,
  availableStatuses = sprintStatuses,
  pendingMoves = new Set(),
  selectionMode = false,
  selectedIssueKeys = new Set(),
  onSelectIssue = () => {}
}) => {
  const [checklistOpen, setChecklistOpen] = useState(false);
  const checklist = useBoardChecklist(issue.key, issue.checklistCount, issue.checklistLinkedItems);
  const checklistItems = checklist.items;
  const checklistError = checklist.error;

  const isBlocked = boardParentWorkState(issue) === 'Blocked';

  const checklistDone = checklistItems?.filter((item) => item.isComplete).length ?? issue.checklistCompletedCount;
  const checklistTotal = checklistItems?.length ?? issue.checklistItemCount;

  const toggleChecklistItem = (event, item) => {
    event.stopPropagation();
    if (!readOnly) checklist.toggle(item);
  };

  return (
    <section
      className={`relative rounded-2xl border transition-colors duration-200 ${
        isBlocked
          ? 'border-rose-300 bg-[#fcf8ef] dark:border-rose-800 dark:bg-[#21221f]'
          : 'border-[#dfd7c8] bg-[#fcf8ef] dark:border-[#463f37] dark:bg-[#21221f]'
      }`}
    >
      {/* Pod Header Bar with distinctly darker / accent background */}
      <header
        className={`flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 p-2.5 sm:p-3 rounded-t-2xl border-b transition-colors ${
          isCollapsed ? 'rounded-b-2xl border-b-0' : ''
        } ${
          isBlocked
            ? 'border-rose-200 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-100'
            : 'border-[#dfd7c8] bg-[#f7f1e3] text-[#302821] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6]'
        }`}
      >
        <div className='flex min-w-0 flex-1 items-start gap-2'>
          {parentSubtasks.length > 0 && (
            <button
              type='button'
              onClick={onToggleCollapse}
              className={`grid min-h-[44px] min-w-[44px] shrink-0 place-items-center rounded-lg border border-[#8c7d68]/80 bg-[#fcf8ef] text-xs font-bold text-[#302821] shadow-sm transition hover:bg-[#f7f1e3] sm:size-7 sm:min-h-0 sm:min-w-0 dark:border-[#7a6e5f]/80 dark:bg-[#21221f] dark:text-[#faf3e6] ${FOCUS_RING}`}
              title={isCollapsed ? 'Expand issue group' : 'Collapse issue group'}
              aria-expanded={!isCollapsed}
              aria-label={isCollapsed ? 'Expand issue group' : 'Collapse issue group'}
            >
              {isCollapsed ? '+' : '−'}
            </button>
          )}

          <div className='min-w-0 flex-1'>
            <IssueLink
              issue={issue}
              returnTo={returnTo}
              className={`group flex min-h-[44px] min-w-0 flex-col justify-center rounded-md sm:min-h-0 ${FOCUS_RING}`}
            >
              <span className='flex flex-wrap items-center gap-1.5'>
                <TypeIcon type={issue.type} />
                <span className='font-mono text-xs font-bold text-[#145b43] group-hover:underline dark:text-[#88dbb6]'>
                  {issue.key}
                </span>
                {issue.parentKey && (
                  <span className='text-xs text-[#635648] dark:text-[#c9bbaa]'>· Under {issue.parentKey}</span>
                )}
              </span>
              <h2 className='mt-0.5 break-words text-[15px] font-bold leading-snug text-balance text-[#302821] group-hover:text-[#145b43] group-hover:underline sm:text-base dark:text-[#faf3e6] dark:group-hover:text-[#88dbb6]'>
                {issue.title}
              </h2>
            </IssueLink>
            <div className='mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#635648] dark:text-[#c9bbaa]'>
              <details className='group'>
                <summary
                  className={`inline-flex min-h-[44px] cursor-pointer list-none items-center gap-1 rounded-md px-1 -ml-1 font-medium sm:min-h-8 ${FOCUS_RING}`}
                >
                  <span>Details</span>
                  <FiChevronDown aria-hidden='true' className='size-3 transition-transform group-open:rotate-180' />
                </summary>
                <div className='mb-1 flex flex-wrap items-center gap-2 pt-1'>
                  <span className='text-xs font-semibold text-[#635648] dark:text-[#c9bbaa]'>Assignee:</span>
                  <AssigneeDropdown
                    currentAssignee={issue.assignee}
                    readOnly={readOnly}
                    options={assigneeOptions}
                    onChange={(newAssignee) => onAssigneeChange?.(issue, newAssignee)}
                    compact
                    dropUp={false}
                  />
                  {typeof issue.estimate === 'number' && (
                    <span className='font-mono font-medium tabular-nums'>· {issue.estimate} pts</span>
                  )}
                </div>
              </details>{' '}
              <span className='font-medium tabular-nums'>
                · {parentSubtasks.length} {parentSubtasks.length === 1 ? 'subtask' : 'subtasks'}
              </span>
              {!readOnly && quickCreateParent !== issue.key && (
                <button
                  type='button'
                  disabled={quickCreateBusy}
                  onClick={() => {
                    setQuickTitle('');
                    setQuickCreateParent(issue.key);
                  }}
                  className={`min-h-[44px] rounded-md px-1.5 text-xs font-semibold text-[#145b43] hover:underline disabled:opacity-50 sm:min-h-0 dark:text-[#88dbb6] ${FOCUS_RING}`}
                >
                  + Add subtask
                </button>
              )}
              {issue.checklistCount > 0 && (
                <button
                  type='button'
                  onClick={() => {
                    const nextOpen = !checklistOpen;
                    setChecklistOpen(nextOpen);
                    if (nextOpen && checklistItems === null) checklist.load();
                  }}
                  aria-expanded={checklistOpen}
                  disabled={checklist.busy}
                  className={`inline-flex min-h-[44px] items-center gap-1 rounded-md bg-emerald-100/90 px-2.5 py-0.5 font-mono text-xs font-bold text-emerald-800 shadow-xs transition hover:bg-emerald-200/90 sm:min-h-0 sm:px-2 dark:bg-emerald-950/80 dark:text-emerald-300 dark:hover:bg-emerald-900/60 ${FOCUS_RING}`}
                  title={checklistOpen ? 'Hide checklist' : 'Show checklist'}
                >
                  <FiCheckSquare aria-hidden='true' className='size-3 shrink-0' />
                  <span>
                    {Number.isFinite(checklistTotal) && Number.isFinite(checklistDone)
                      ? `Checklist ${checklistDone}/${checklistTotal}`
                      : 'Checklist'}
                  </span>
                  <FiChevronDown
                    aria-hidden='true'
                    className={`size-2.5 transition duration-150 ${checklistOpen ? 'rotate-180' : ''}`}
                  />
                </button>
              )}
              {isBlocked && <span className='font-bold text-[#9f1239] dark:text-[#fda4af]'>· Blocked</span>}
            </div>
          </div>
        </div>

        {/* State and Priority Capsules: Vertically Centered on exact same center line */}
        <div className='flex items-center self-center gap-2 shrink-0'>
          {/* Parent State Dropdown with click outside handler */}
          <ParentWorkStateSelect issue={issue} readOnly={readOnly} onChange={(state) => onStateChange(issue, state)} />
          <SeverityCapsule priority={issue.priority} />
        </div>
      </header>

      {/* Expandable Parent Task Checklist with interactive check/uncheck */}
      {checklistOpen && (
        <div className='border-b border-[#dfd7c8] bg-[#f7f1e3]/70 dark:border-[#463f37] dark:bg-[#191a18]/70 px-4 py-2.5'>
          <div className='flex items-center justify-between mb-1.5'>
            <span className='text-xs font-bold uppercase tracking-wider text-[#635648] dark:text-[#c9bbaa]'>
              Parent checklist{' '}
              {Number.isFinite(checklistTotal) && Number.isFinite(checklistDone)
                ? `(${checklistDone}/${checklistTotal})`
                : ''}
            </span>
          </div>
          {checklist.loading && (
            <p role='status' className='py-2 text-sm text-[#635648] dark:text-[#c9bbaa]'>
              Loading checklist…
            </p>
          )}
          {checklist.busy && (
            <p role='status' className='text-xs text-slate-600 dark:text-slate-300'>
              Saving checklist…
            </p>
          )}
          {checklistError && (
            <div
              role='alert'
              className='flex flex-wrap items-center gap-3 py-2 text-sm text-rose-800 dark:text-rose-300'
            >
              <span>{checklistError}</span>
              <button
                type='button'
                onClick={checklist.retry}
                className={`min-h-[44px] rounded px-2 font-bold underline ${FOCUS_RING}`}
              >
                Retry
              </button>
            </div>
          )}
          {checklistItems?.length === 0 && !checklist.loading && !checklistError && (
            <p className='py-2 text-sm text-[#635648] dark:text-[#c9bbaa]'>No checklist items yet.</p>
          )}
          <ul className='flex flex-col gap-1 text-xs'>
            {(checklistItems || []).map((item, idx) => (
              <li key={item.id}>
                <label className='flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-3 py-1.5 hover:bg-[#fcf8ef] dark:hover:bg-[#21221f]'>
                  <input
                    type='checkbox'
                    checked={Boolean(item.isComplete)}
                    disabled={readOnly || checklist.busy}
                    aria-label={item.body}
                    onChange={(e) => toggleChecklistItem(e, item)}
                    onClick={(e) => e.stopPropagation()}
                    className={`size-4 shrink-0 cursor-pointer rounded border-[#635648] accent-[#145b43] dark:border-[#c9bbaa] dark:accent-[#88dbb6] ${FOCUS_RING}`}
                  />
                  <span className='shrink-0 select-none font-mono text-xs text-[#635648] dark:text-[#c9bbaa]'>
                    {idx + 1}.
                  </span>
                  <span
                    className={`text-sm ${item.isComplete ? 'line-through text-[#635648] dark:text-[#c9bbaa]' : 'font-medium text-[#302821] dark:text-[#faf3e6]'}`}
                  >
                    {item.body}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}

      {!readOnly && quickCreateParent === issue.key && (
        <div className='px-3 pb-2'>
          <form
            className='rounded-xl border border-dashed border-[#dfd7c8] bg-[#fcf8ef] p-2 dark:border-[#463f37] dark:bg-[#191a18] mt-2'
            onSubmit={(event) => onCreateSubtask(event, issue)}
          >
            <span className='text-xs'>New subtask in {availableStatuses[0]?.name}</span>
            <input
              autoFocus
              disabled={quickCreateBusy}
              value={quickTitle}
              onChange={(event) => setQuickTitle(event.target.value)}
              className='w-full rounded bg-transparent px-1 py-1 text-base text-[#302821] placeholder:text-[#635648]/75 focus-visible:outline-2 focus-visible:outline-[#9a5a08] sm:text-xs dark:text-[#faf3e6] dark:placeholder:text-[#c9bbaa]/75 dark:focus-visible:outline-[#d38b30]'
              aria-label='Subtask title'
              placeholder='Subtask title'
            />
            <div className='mt-2 flex justify-end gap-2'>
              <button
                type='button'
                className={`min-h-[44px] min-w-[44px] rounded px-3 text-xs leading-none text-[#635648] sm:min-h-0 sm:min-w-0 sm:h-6 sm:px-2 dark:text-[#c9bbaa] ${FOCUS_RING}`}
                disabled={quickCreateBusy}
                onClick={() => setQuickCreateParent(null)}
              >
                Cancel
              </button>
              <button
                type='submit'
                disabled={quickCreateBusy || !quickTitle.trim()}
                className={`min-h-[44px] min-w-[44px] rounded bg-[#145b43] px-3 text-xs font-bold leading-none text-white disabled:opacity-60 sm:min-h-0 sm:min-w-0 sm:h-6 sm:px-2 dark:bg-[#88dbb6] dark:text-[#191a18] ${FOCUS_RING}`}
              >
                {quickCreateBusy ? 'Adding…' : 'Add'}
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Pod Body: Active Columns */}
      {!isCollapsed && parentSubtasks.length > 0 && (
        <div
          onScroll={handleBoardScroll}
          className='sprint-board-scroll rounded-b-2xl bg-[#f7f1e3]/55 p-2.5 sm:p-4 dark:bg-[#191a18]'
        >
          <div
            className='grid gap-3 sm:gap-4'
            style={
              sprintStatuses.length === 1
                ? { gridTemplateColumns: 'minmax(0, 1fr)' }
                : {
                    gridTemplateColumns: `repeat(${sprintStatuses.length}, minmax(15rem, 1fr))`,
                    minWidth: `${sprintStatuses.length * 15}rem`
                  }
            }
          >
            {sprintStatuses.map((columnStatus) => {
              const cellSubtasks = parentSubtasks.filter((subtask) => subtask.status?.id === columnStatus.id);
              return (
                <div
                  key={columnStatus.id}
                  className={`min-h-11 rounded-xl border-b border-[#dfd7c8] py-3 last:border-b-0 dark:border-[#463f37] ${dragIssueKey && parentSubtasks.some((task) => task.key === dragIssueKey && task.status?.id !== columnStatus.id) ? 'bg-[#145b43]/10 dark:bg-[#88dbb6]/10' : ''}`}
                  onDragOver={(event) => {
                    if (
                      !readOnly &&
                      dragIssueKey &&
                      parentSubtasks.some((task) => task.key === dragIssueKey) &&
                      event.dataTransfer.types.includes(BOARD_DRAG_TYPE)
                    )
                      event.preventDefault();
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    const droppedKey = event.dataTransfer.getData(BOARD_DRAG_TYPE);
                    if (readOnly || !droppedKey || droppedKey !== dragIssueKey) {
                      setDragIssueKey(null);
                      return;
                    }
                    const subtask = parentSubtasks.find((entry) => entry.key === droppedKey);
                    if (subtask) onMoveSubtask(subtask, columnStatus.id);
                    setDragIssueKey(null);
                  }}
                >
                  <div className='flex items-center justify-between mb-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 pb-1.5 border-b border-slate-100 dark:border-slate-800'>
                    <span>{columnStatus.name}</span>
                    <span className='font-mono text-xs bg-slate-200 dark:bg-slate-800 px-1.5 py-0.5 rounded-full'>
                      {cellSubtasks.length}
                    </span>
                  </div>

                  {cellSubtasks.map((subtask) => (
                    <BoardCard
                      key={subtask.key}
                      issue={toDisplayIssue(subtask)}
                      returnTo={returnTo}
                      onDragStart={setDragIssueKey}
                      onDragEnd={() => setDragIssueKey(null)}
                      isDragging={dragIssueKey === subtask.key}
                      moveFailure={moveFailures[subtask.key]}
                      onDismissMoveFailure={() => onDismissMoveFailure?.(subtask.key)}
                      onRefresh={() => onRefreshIssue(subtask.key)}
                      readOnly={readOnly}
                      movePending={pendingMoves.has(subtask.key)}
                      statuses={availableStatuses}
                      onMove={(statusId) => onMoveSubtask(subtask, statusId)}
                      assigneeOptions={assigneeOptions}
                      onAssigneeChange={onAssigneeChange}
                      selectionMode={selectionMode}
                      selected={selectedIssueKeys.has(subtask.key)}
                      onSelect={onSelectIssue}
                    />
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};

const Board = ({
  returnTo,
  data,
  moveIssueStatus,
  setIssueWorkState,
  boardLayout = 'swimlane',
  selectedSprint = null,
  onSelectSprint = () => {},
  onCompleteSprint = null
}) => {
  const { status, issues, statuses, sprints, error, project, createIssue, moveIssueSprint } = data;
  const [moveError, setMoveError] = useState(null);
  const [undoConflict, setUndoConflict] = useState('');
  const [moveFailures, setMoveFailures] = useState({});
  const [moveDestination, setMoveDestination] = useState(null);
  const [destinationFocus, setDestinationFocus] = useState(null);
  const [moveNotice, setMoveNotice] = useState('');
  const noticeRef = useRef(null);
  const focusAfterMove = useRef(null);
  useEffect(() => {
    if (!moveNotice || !focusAfterMove.current) return;
    const { source, label, advanceKey } = focusAfterMove.current;
    focusAfterMove.current = null;
    if (document.activeElement !== document.body && document.activeElement !== source) return;
    const target =
      (advanceKey ? document.querySelector(`[data-advance-status="${advanceKey}"]`) : null) ||
      Array.from(document.querySelectorAll('select')).find((element) => element.getAttribute('aria-label') === label);
    (target || noticeRef.current)?.focus();
  }, [moveNotice]);
  const [undoMove, setUndoMove] = useState(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIssueKeys, setSelectedIssueKeys] = useState(new Set());
  const [pendingMoves, setPendingMoves] = useState(new Set());
  const movingKeys = useRef(new Set());
  const [dragIssueKey, setDragIssueKey] = useState(null);
  const [quickCreateParent, setQuickCreateParent] = useState(null);
  const [quickTitle, setQuickTitle] = useState('');
  const [quickCreateBusy, setQuickCreateBusy] = useState(false);
  const [sprintAssignmentRetry, setSprintAssignmentRetry] = useState(null);
  const [
    search,
    setSearch,
    typeFilter,
    setTypeFilter,
    priorityFilter,
    setPriorityFilter,
    assigneeFilter,
    setAssigneeFilter,
    sortBy,
    setSortBy
  ] = useWorkspaceFilters(returnTo);
  const [collapsedPods, setCollapsedPods] = useState({});
  const boardPodsStorageKey = issueHierarchyStorageKey(project?.key, 'board-pods');
  useEffect(() => {
    const saved = loadExpandedParents(boardPodsStorageKey);
    if (saved.size > 0) {
      const next = {};
      saved.forEach((key) => {
        next[key] = true;
      });
      setCollapsedPods(next);
    }
  }, [boardPodsStorageKey]);
  const [narrow, setNarrow] = useState(null);
  const [mobileStatus, setMobileStatus] = useState('');
  useEffect(() => {
    if (!destinationFocus) return;
    const card = Array.from(document.querySelectorAll('[data-board-issue]')).find(
      (el) => el.dataset.boardIssue === destinationFocus.key
    );
    if (card) {
      card.scrollIntoView({ block: 'center', inline: 'nearest' });
      card.querySelector('select, a')?.focus({ preventScroll: true });
    } else {
      noticeRef.current?.focus();
    }
  }, [destinationFocus, mobileStatus]);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)');
    const update = () => setNarrow(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const assigneeOptions = useMemo(() => {
    const names = new Set();
    const sourceUsers = data.projectUsers || [];
    sourceUsers.forEach((u) => {
      if (u.name) names.add(u.name);
      else if (u.email) names.add(u.email);
    });
    (issues || []).forEach((issue) => {
      if (issue.assignee) {
        issue.assignee.split(',').forEach((s) => {
          const trimmed = s.trim();
          if (trimmed) names.add(trimmed);
        });
      }
    });
    return Array.from(names).sort();
  }, [data.projectUsers, issues]);

  const togglePod = (key) => {
    setCollapsedPods((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      const savedSet = new Set(Object.keys(next).filter((k) => next[k]));
      saveExpandedParents(boardPodsStorageKey, savedSet);
      return next;
    });
  };

  if (status === 'loading') return <WorkspaceLoading />;
  if (status === 'unavailable') return <DatastoreUnavailableNotice error={error} onRetry={data.reload} />;
  if (status === 'no-projects') return <NoProjectsNotice />;
  if (data.partialErrors?.includes('workflow statuses') || data.partialErrors?.includes('sprints'))
    return (
      <DatastoreUnavailableNotice error='The sprint board needs its workflow and sprint data.' onRetry={data.reload} />
    );
  // Filter out "Backlog" category and status named Backlog from sprint board
  const sprintStatuses = statuses.filter((st) => st.category !== 'backlog' && st.name.toLowerCase() !== 'backlog');
  if (sprintStatuses.length === 0)
    return (
      <p className='text-sm text-slate-600 dark:text-slate-300'>
        Add a working status in{' '}
        <Link href={workspaceHref('settings', { project: project.key })} className='font-semibold underline'>
          Workspace settings
        </Link>{' '}
        to use the sprint board.
      </p>
    );
  const visibleStatuses =
    narrow === false
      ? sprintStatuses
      : [sprintStatuses.find((entry) => entry.id === mobileStatus) || sprintStatuses[0]].filter(Boolean);

  const availableAssignees = [
    ...new Set(
      issues.flatMap((issue) => (issue.assignee ? issue.assignee.split(',').map((s) => s.trim()) : [])).filter(Boolean)
    )
  ].sort();
  const normalizedSearch = search.trim().toLowerCase();
  const filtersActive = Boolean(search || typeFilter || priorityFilter || assigneeFilter);
  const matchesFilters = (issue) => {
    if (typeFilter && issue.type !== typeFilter) return false;
    if (priorityFilter && issue.priority !== priorityFilter) return false;
    if (!assigneeMatches(issue, assigneeFilter)) return false;
    if (
      normalizedSearch &&
      !issue.key.toLowerCase().includes(normalizedSearch) &&
      !issue.title.toLowerCase().includes(normalizedSearch) &&
      !issue.description?.toLowerCase().includes(normalizedSearch)
    )
      return false;
    return true;
  };

  const activeSprint = sprints.find((sprint) => sprint.state === 'active');
  const targetSprint =
    selectedSprint || activeSprint || sprints.find((s) => s.state === 'planned') || sprints[0] || null;
  const isClosedSprint = isClosedSprintState(targetSprint?.state);
  const isPlannedSprint = targetSprint?.state === 'planned';

  // With no sprint there is nothing to show: the backlog is not a sprint. (Previously a missing sprint matched
  // every issue, so the board listed the whole backlog.)
  const activeIssues = targetSprint
    ? issues.filter((issue) => !issue.archivedAt && issue.sprintId === targetSprint.id)
    : [];
  // The board has two visual levels. Give every issue with children its own
  // parent row so deeper hierarchies remain reachable without duplicating cards.
  const { roots, childrenByParentId } = groupIssuesByParent(activeIssues);
  const rootIds = new Set(roots.map((issue) => issue.id));
  const allParentIssues = activeIssues.filter((issue) => rootIds.has(issue.id) || childrenByParentId.has(issue.id));
  const parentIds = new Set(allParentIssues.map((issue) => issue.id));
  const subtasksByParent = Object.fromEntries(
    allParentIssues.map((issue) => [
      issue.id,
      (childrenByParentId.get(issue.id) || []).filter((child) => !parentIds.has(child.id))
    ])
  );
  const activeById = new Map(activeIssues.map((issue) => [issue.id, issue]));
  const displayParent = (issue) => ({
    ...toDisplayIssue(issue),
    parentKey: activeById.get(issue.parentIssueId)?.key
  });
  const clearBoardFilters = () => {
    setSearch('');
    setTypeFilter('');
    setPriorityFilter('');
    setAssigneeFilter('');
  };
  const parentIssues = filtersActive
    ? allParentIssues.filter(
        (issue) => matchesFilters(issue) || (subtasksByParent[issue.id] || []).some(matchesFilters)
      )
    : allParentIssues;

  // A matching parent title provides context for its children. Other filters still apply.
  const visibleChildren = Object.fromEntries(
    parentIssues.map((parent) => [
      parent.id,
      (subtasksByParent[parent.id] || []).filter(
        (child) =>
          matchesFilters(child) ||
          (normalizedSearch && matchesFilters(parent) && !typeFilter && !priorityFilter && !assigneeFilter)
      )
    ])
  );
  const hasSubtasks = Object.values(visibleChildren).some((children) => children.length);
  const updateWorkState = async (issue, workState) => {
    if (isClosedSprint) return;
    setMoveError(null);
    try {
      await setIssueWorkState(issue, workState);
      setMoveDestination(null);
      setMoveNotice(`${issue.key} work state updated to ${capitalize(workState)}.`);
    } catch (err) {
      setMoveError(err.message || 'Could not change work state.');
    }
  };
  const dismissMoveFailure = (issueKey) => {
    setMoveFailures((current) => {
      if (!current[issueKey]) return current;
      const next = { ...current };
      delete next[issueKey];
      return next;
    });
  };
  const refreshBoardIssue = async (issueKey) => {
    try {
      await data.refreshIssue(issueKey);
      setMoveFailures((current) =>
        current[issueKey] ? { ...current, [issueKey]: { ...current[issueKey], refreshed: true, reason: '' } } : current
      );
    } catch {
      setMoveFailures((current) =>
        current[issueKey]
          ? { ...current, [issueKey]: { ...current[issueKey], refreshed: false, reason: 'Refresh failed. Try again.' } }
          : current
      );
      throw new Error('Refresh failed');
    }
  };
  const move = async (issue, statusId) => {
    if (movingKeys.current.has(issue.key)) return;
    if (statusId === issue.status?.id) {
      dismissMoveFailure(issue.key);
      return;
    }
    if (isClosedSprint) {
      setMoveError('Completed sprints are read-only historical archives. Issues cannot be moved.');
      return;
    }
    movingKeys.current.add(issue.key);
    setPendingMoves(new Set(movingKeys.current));
    setMoveError(null);
    dismissMoveFailure(issue.key);
    const previousStatusId = issue.status?.id;
    const source = document.activeElement;
    const label = `Move ${issue.key} to status`;
    const isSelectTrigger = source?.getAttribute('aria-label') === label;
    const isAdvanceTrigger = source?.getAttribute('data-advance-status') === issue.key;
    try {
      const movedIssue = await moveIssueStatus(issue, statusId);
      if (isSelectTrigger || isAdvanceTrigger) {
        focusAfterMove.current = { source, label, advanceKey: isAdvanceTrigger ? issue.key : null };
      }
      setMoveNotice(
        `${issue.key} moved to ${statuses.find((entry) => entry.id === statusId)?.name || 'the selected status'}.`
      );
      setUndoMove([{ issue: movedIssue, statusId: previousStatusId }]);
      setMoveDestination({
        issueKey: issue.key,
        parentKey: activeById.get(issue.parentIssueId)?.key,
        statusId,
        statusName: statuses.find((entry) => entry.id === statusId)?.name || 'destination'
      });
    } catch (moveErr) {
      const raw = String(moveErr?.message || '');
      const statusName = statuses.find((entry) => entry.id === statusId)?.name || 'selected status';
      const reason = /conflict|changed|stale|updated/i.test(raw)
        ? `Issue changed before moving to ${statusName}. Refresh and retry.`
        : /network|fetch|offline/i.test(raw)
          ? `Offline — could not move to ${statusName}. Retry when back online.`
          : /forbidden|unauthorized|permission/i.test(raw)
            ? `You do not have permission to move this issue to ${statusName}.`
            : `Could not move to ${statusName}. Retry or refresh the issue.`;
      setMoveFailures((current) => ({
        ...current,
        [issue.key]: { statusId, statusName, reason, refreshed: false }
      }));
    } finally {
      movingKeys.current.delete(issue.key);
      setPendingMoves(new Set(movingKeys.current));
    }
  };

  const undoLastMove = async () => {
    if (!undoMove?.length || movingKeys.current.size || isClosedSprint) return;
    const previousMoves = undoMove;
    previousMoves.forEach(({ issue }) => movingKeys.current.add(issue.key));
    setPendingMoves(new Set(movingKeys.current));
    setUndoMove(null);
    setMoveError(null);
    setMoveNotice('Undoing status changes…');
    setUndoConflict('');
    setMoveDestination(null);
    try {
      const results = await Promise.allSettled(
        previousMoves.map(async ({ issue, statusId }) => {
          // Undo only the recorded status change. Use the latest metadata/version
          // so a later assignment or title edit is preserved.
          const current = await data.refreshIssue(issue.key);
          if (current.status?.id === statusId) return current;
          if (current.status?.id !== issue.status?.id)
            return { undoConflict: current.status?.name || 'a different status' };
          return moveIssueStatus(current, statusId);
        })
      );
      const failed = previousMoves.filter((_, index) => results[index].status === 'rejected');
      const conflicts = results.flatMap((result, index) =>
        result.status === 'fulfilled' && result.value?.undoConflict
          ? [`${previousMoves[index].issue.key} (${result.value.undoConflict})`]
          : []
      );
      const restored = previousMoves.length - failed.length - conflicts.length;
      setMoveNotice(
        previousMoves.length === 1 && restored
          ? `${previousMoves[0].issue.key} move undone.`
          : `${restored} status changes undone.`
      );
      if (conflicts.length)
        setUndoConflict(
          `Undo skipped for ${conflicts.join(', ')} because the workflow status has changed since your move.`
        );
      if (failed.length) {
        setMoveError(
          `Could not undo ${failed.map(({ issue }) => issue.key).join(', ')}. Retry Undo to check the latest issue state.`
        );
        setUndoMove(failed);
      }
    } finally {
      previousMoves.forEach(({ issue }) => movingKeys.current.delete(issue.key));
      setPendingMoves(new Set(movingKeys.current));
    }
  };

  const toggleBoardSelection = (issueKey) => {
    if (movingKeys.current.size) return;
    setSelectedIssueKeys((current) => {
      const next = new Set(current);
      if (next.has(issueKey)) next.delete(issueKey);
      else next.add(issueKey);
      return next;
    });
  };

  const moveSelectedIssues = async (statusId) => {
    const selected = activeIssues.filter((issue) => selectedIssueKeys.has(issue.key) && issue.parentIssueId);
    if (!selected.length || movingKeys.current.size || isClosedSprint) return;
    selected.forEach((issue) => movingKeys.current.add(issue.key));
    setPendingMoves(new Set(movingKeys.current));
    setMoveError(null);
    setMoveNotice('Moving selected subtasks…');
    setMoveDestination(null);
    const results = await Promise.allSettled(
      selected.map((issue) =>
        issue.status?.id === statusId ? Promise.resolve(issue) : moveIssueStatus(issue, statusId)
      )
    );
    selected.forEach((issue) => movingKeys.current.delete(issue.key));
    setPendingMoves(new Set(movingKeys.current));
    const completedMoves = results.flatMap((result, index) =>
      result.status === 'fulfilled' && selected[index].status?.id !== statusId
        ? [{ issue: result.value, statusId: selected[index].status?.id }]
        : []
    );
    if (completedMoves.length) setUndoMove(completedMoves);
    const failedKeys = selected.filter((_, index) => results[index].status === 'rejected').map((issue) => issue.key);
    setMoveFailures((current) => {
      const next = { ...current };
      selected.forEach((issue, index) => {
        if (results[index].status === 'fulfilled') delete next[issue.key];
        else
          next[issue.key] = {
            statusId,
            statusName: statuses.find((entry) => entry.id === statusId)?.name || 'selected status'
          };
      });
      return next;
    });
    const alreadyThere = selected.filter((issue) => issue.status?.id === statusId).length;
    const destination = statuses.find((entry) => entry.id === statusId)?.name || 'the selected status';
    const summary = `${completedMoves.length} moved to ${destination}.${alreadyThere ? ` ${alreadyThere} already there.` : ''}`;
    setMoveNotice(summary);
    if (failedKeys.length) {
      setSelectedIssueKeys(new Set(failedKeys));
      setMoveError(
        `Could not move ${failedKeys.join(', ')}. Only these subtasks remain selected. Choose a status to retry.`
      );
    } else {
      setSelectedIssueKeys(new Set());
      setSelectionMode(false);
    }
  };

  const createSubtask = async (event, parentIssue) => {
    event.preventDefault();
    const title = quickTitle.trim();
    if (!title || quickCreateBusy) return;
    if (isClosedSprint) {
      setMoveError('Cannot add subtasks to a completed sprint.');
      return;
    }
    setQuickCreateBusy(true);
    setMoveError(null);
    try {
      const subtask = await createIssue({
        projectKey: project.key,
        issueType: 'subtask',
        title,
        priority: 'medium',
        parentIssueId: parentIssue.id,
        statusId: sprintStatuses[0]?.id
      });
      setQuickTitle('');
      setQuickCreateParent(null);
      if (targetSprint && !isClosedSprint) {
        try {
          await moveIssueSprint(subtask, targetSprint.id);
          setSprintAssignmentRetry(null);
          setMoveDestination(null);
          setMoveNotice(`${subtask.key} added to ${targetSprint.name}.`);
        } catch (err) {
          setSprintAssignmentRetry({ issue: subtask, sprintId: targetSprint.id });
          setMoveError(`${subtask.key} was created, but sprint assignment failed: ${err.message || 'Unknown error.'}`);
        }
      }
    } catch (createErr) {
      setMoveError(createErr.message);
    } finally {
      setQuickCreateBusy(false);
    }
  };

  const content =
    narrow !== false ? (
      <MobileSprintBoard
        returnTo={returnTo}
        project={project}
        targetSprint={targetSprint}
        activeSprint={activeSprint}
        isClosedSprint={isClosedSprint}
        isPlannedSprint={isPlannedSprint}
        sprintStatuses={sprintStatuses}
        mobileStatus={mobileStatus}
        onSelectMobileStatus={setMobileStatus}
        parentIssues={parentIssues}
        activeIssues={activeIssues}
        visibleChildren={visibleChildren}
        filtersActive={filtersActive}
        search={search}
        onSearchChange={setSearch}
        typeFilter={typeFilter}
        onTypeChange={setTypeFilter}
        priorityFilter={priorityFilter}
        onPriorityChange={setPriorityFilter}
        assigneeFilter={assigneeFilter}
        onAssigneeChange={setAssigneeFilter}
        availableAssignees={availableAssignees}
        issueTypes={issueTypes}
        priorities={priorities}
        onClearFilters={clearBoardFilters}
        onSelectSprint={onSelectSprint}
        onCompleteSprint={onCompleteSprint}
        collapsedPods={collapsedPods}
        onTogglePod={togglePod}
        movePendingKeys={pendingMoves}
        moveFailures={moveFailures}
        onDismissMoveFailure={dismissMoveFailure}
        onRefreshIssue={refreshBoardIssue}
        onMoveSubtask={move}
        onAssigneeChangeIssue={(issueToUpdate, newAssignee) => data.updateIssueAssignee(issueToUpdate, newAssignee)}
        onParentStateChange={updateWorkState}
        assigneeOptions={assigneeOptions}
        quickCreateParent={quickCreateParent}
        setQuickCreateParent={setQuickCreateParent}
        quickTitle={quickTitle}
        setQuickTitle={setQuickTitle}
        onCreateSubtask={createSubtask}
        quickCreateBusy={quickCreateBusy}
        selectionMode={selectionMode}
        setSelectionMode={setSelectionMode}
        selectedIssueKeys={selectedIssueKeys}
        setSelectedIssueKeys={setSelectedIssueKeys}
        onToggleSelect={toggleBoardSelection}
        onMoveSelected={moveSelectedIssues}
        moveNotice={moveNotice}
        moveDestination={moveDestination}
        undoMove={undoMove}
        onUndo={undoLastMove}
        undoConflict={undoConflict}
        onDismissUndoConflict={() => setUndoConflict('')}
        moveError={moveError}
        sprintAssignmentRetry={sprintAssignmentRetry}
        onRetrySprintAssignment={async () => {
          try {
            await moveIssueSprint(sprintAssignmentRetry.issue, sprintAssignmentRetry.sprintId);
            setMoveError(null);
            setSprintAssignmentRetry(null);
            setMoveNotice(`${sprintAssignmentRetry.issue.key} added to ${targetSprint?.name || 'the sprint'}.`);
          } catch (retryError) {
            setMoveError(
              `${sprintAssignmentRetry.issue.key} still could not be assigned: ${retryError.message || 'Unknown error.'}`
            );
          }
        }}
        hasSubtasks={hasSubtasks}
        displayParent={displayParent}
        toDisplayIssue={toDisplayIssue}
        boardParentWorkState={boardParentWorkState}
        useBoardChecklist={useBoardChecklist}
        TypeIcon={TypeIcon}
        issueKeyColorClass={issueKeyColorClass}
        IssueLink={IssueLink}
        sprintTimeLabel={sprintTimeLabel}
        formatSprintDates={formatSprintDates}
      />
    ) : (
      <div className='flex flex-1 flex-col min-h-0 h-full overflow-hidden'>
        <div className='shrink-0 mb-1'>
          {/* Filters row: search row + priority + type + Assignee */}
          <Filters
            search={search}
            onSearchChange={setSearch}
            type={typeFilter}
            onTypeChange={setTypeFilter}
            priority={priorityFilter}
            onPriorityChange={setPriorityFilter}
            assignee={assigneeFilter}
            onAssigneeChange={setAssigneeFilter}
            availableAssignees={availableAssignees}
          />

          {moveNotice && (
            <p
              ref={noticeRef}
              tabIndex={-1}
              role='status'
              className='mb-2 flex flex-wrap items-center gap-2 text-sm text-emerald-800 dark:text-emerald-300'
            >
              <span>{moveNotice}</span>
              {narrow && moveDestination && (
                <button
                  type='button'
                  className='min-h-11 font-semibold underline underline-offset-2'
                  onClick={() => {
                    setMobileStatus(moveDestination.statusId);
                    if (moveDestination.parentKey)
                      setCollapsedPods((current) => ({ ...current, [moveDestination.parentKey]: false }));
                    setDestinationFocus({ key: moveDestination.issueKey });
                  }}
                >
                  View in {moveDestination.statusName}
                </button>
              )}

              {undoMove && (
                <button
                  type='button'
                  disabled={pendingMoves.size > 0}
                  onClick={undoLastMove}
                  title={`Undo changes to ${undoMove.map((entry) => entry.issue.key).join(', ')}`}
                  aria-label={`Undo move for ${undoMove.map((entry) => entry.issue.key).join(', ')}`}
                  className='min-h-11 font-semibold underline underline-offset-2'
                >
                  Undo {undoMove.length === 1 ? undoMove[0].issue.key : `${undoMove.length} moves`}
                </button>
              )}
            </p>
          )}
          {undoConflict && (
            <div
              role='alert'
              className='mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200'
            >
              <span>{undoConflict}</span>
              <button type='button' onClick={() => setUndoConflict('')} className='min-h-11 font-semibold underline'>
                Dismiss
              </button>
            </div>
          )}
          {moveError && (
            <p
              role='alert'
              className='my-2 rounded-lg border border-rose-300 bg-rose-50 p-2 text-xs font-semibold text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
            >
              <span>{moveError}</span>
              {sprintAssignmentRetry && (
                <button
                  type='button'
                  onClick={async () => {
                    try {
                      await moveIssueSprint(sprintAssignmentRetry.issue, sprintAssignmentRetry.sprintId);
                      setMoveError(null);
                      setSprintAssignmentRetry(null);
                      setMoveNotice(
                        `${sprintAssignmentRetry.issue.key} added to ${targetSprint?.name || 'the sprint'}.`
                      );
                    } catch (retryError) {
                      setMoveError(
                        `${sprintAssignmentRetry.issue.key} still could not be assigned: ${retryError.message || 'Unknown error.'}`
                      );
                    }
                  }}
                  className='font-bold underline underline-offset-2'
                >
                  Retry sprint assignment
                </button>
              )}
            </p>
          )}

          {/* Sprint Status Context Banner */}
          {targetSprint && isClosedSprint && (
            <div className='mt-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50/90 p-2.5 text-xs text-amber-950 shadow-2xs sm:mt-3 sm:gap-3 sm:p-3 dark:border-amber-800/80 dark:bg-amber-950/35 dark:text-amber-200'>
              <div className='flex min-w-0 items-center gap-2.5'>
                <span
                  aria-hidden='true'
                  className='grid size-6 shrink-0 place-items-center rounded-lg bg-amber-500/20 text-amber-800 dark:text-amber-300'
                >
                  <FiFlag className='size-3.5' />
                </span>
                <div className='min-w-0'>
                  <strong className='font-bold text-[#302821] dark:text-[#faf3e6]'>{targetSprint.name}</strong>
                  <span className='ml-2 text-xs text-[#635648] dark:text-[#c9bbaa]'>
                    Archived on{' '}
                    {targetSprint.endsAt ? new Date(targetSprint.endsAt).toLocaleDateString() : 'earlier date'} •{' '}
                    {activeIssues.length} issues • Read-only archive
                  </span>
                </div>
              </div>
              {activeSprint && (
                <button
                  type='button'
                  onClick={() => onSelectSprint(activeSprint.id)}
                  className={`inline-flex min-h-[44px] shrink-0 items-center rounded-lg border border-amber-700/40 bg-[#fcf8ef] px-3 py-1 text-xs font-bold text-amber-900 transition hover:bg-amber-100 sm:min-h-0 sm:px-2.5 dark:border-amber-600/60 dark:bg-[#21221f] dark:text-amber-200 ${FOCUS_RING}`}
                >
                  Switch to Active Sprint →
                </button>
              )}
            </div>
          )}

          {targetSprint && isPlannedSprint && (
            <div className='mt-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50/90 p-2.5 text-xs text-amber-950 shadow-2xs sm:mt-3 sm:gap-3 sm:p-3 dark:border-amber-800/80 dark:bg-amber-950/40 dark:text-amber-200'>
              <div className='flex min-w-0 items-center gap-2.5'>
                <span
                  aria-hidden='true'
                  className='grid size-6 shrink-0 place-items-center rounded-lg bg-amber-500/20 text-amber-800 dark:text-amber-300'
                >
                  <FiClock className='size-3.5' />
                </span>
                <div className='min-w-0'>
                  <strong className='font-bold text-[#302821] dark:text-[#faf3e6]'>
                    {targetSprint.name} (Upcoming)
                  </strong>
                  <span className='ml-2 text-xs text-[#635648] dark:text-[#c9bbaa]'>
                    {activeIssues.length} issues committed •{' '}
                    {formatSprintDates(targetSprint.startsAt, targetSprint.endsAt)}
                  </span>
                </div>
              </div>
              <div className='flex shrink-0 items-center gap-2'>
                <Link
                  href={`/admin/issues?project=${project?.key}&view=backlog`}
                  className={`inline-flex min-h-[44px] items-center rounded-lg border border-amber-700/40 bg-[#fcf8ef] px-3 py-1 text-xs font-bold text-amber-900 transition hover:bg-amber-100 sm:min-h-0 sm:px-2.5 dark:border-amber-600/60 dark:bg-[#21221f] dark:text-amber-200 ${FOCUS_RING}`}
                >
                  Manage in Backlog →
                </Link>
              </div>
            </div>
          )}
        </div>

        {!isClosedSprint && parentIssues.length > 0 && (
          <div className='mb-2 flex shrink-0 flex-wrap items-center gap-2 sm:mb-3'>
            {(hasSubtasks || selectionMode) && (
              <button
                type='button'
                disabled={pendingMoves.size > 0}
                aria-pressed={selectionMode}
                onClick={() => {
                  setSelectionMode((enabled) => !enabled);
                  setSelectedIssueKeys(new Set());
                }}
                className={`min-h-[44px] rounded-lg border border-[#8c7d68] px-3 text-xs font-semibold text-[#302821] hover:bg-[#f7f1e3] dark:border-[#7a6e5f] dark:text-[#faf3e6] dark:hover:bg-[#21221f] ${FOCUS_RING}`}
              >
                {selectionMode ? 'Cancel selection' : 'Select subtasks'}
              </button>
            )}
            {!selectionMode && (
              <>
                <p className='hidden min-w-0 flex-1 text-xs text-[#635648] text-pretty sm:block dark:text-[#c9bbaa]'>
                  {hasSubtasks
                    ? narrow
                      ? 'Choose a new status on each subtask.'
                      : 'Drag by the handle or choose a status on the card.'
                    : 'Add subtasks beneath a parent issue.'}
                </p>
                <Popover className='relative ml-auto sm:ml-0'>
                  <PopoverButton
                    aria-label='Sprint board help'
                    className={`grid size-11 place-items-center rounded-lg border border-[#8c7d68] text-[#635648] dark:border-[#7a6e5f] dark:text-[#c9bbaa] ${FOCUS_RING}`}
                  >
                    <FiInfo aria-hidden='true' className='size-4' />
                  </PopoverButton>
                  <PopoverPanel
                    anchor='bottom end'
                    portal
                    className='z-[70] w-72 max-w-[calc(100vw-2rem)] space-y-2 rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-4 text-sm text-[#302821] shadow-lg [--anchor-gap:6px] [--anchor-padding:12px] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]'
                  >
                    <h2 className='font-semibold'>Using the sprint board</h2>
                    <p>Parent work state describes the parent issue. Workflow lanes track its subtasks.</p>
                    <p>With a subtask title focused, press M to focus status or C to open its checklist.</p>
                    <p>
                      Select subtasks across lanes to move them together. Undo reverses your last successful move or
                      batch.
                    </p>
                    <p>
                      On mobile, choose a lane to see its subtasks. On desktop, scroll the board horizontally to reach
                      other lanes.
                    </p>
                    <p>
                      Completed sprints are read-only. Complete the active sprint from the sprint switcher menu on
                      mobile.
                    </p>
                  </PopoverPanel>
                </Popover>
              </>
            )}
            {selectionMode && (
              <span className='text-xs text-[#635648] dark:text-[#c9bbaa]'>
                {selectedIssueKeys.size} selected across lanes
              </span>
            )}
            {selectionMode && selectedIssueKeys.size > 0 && (
              <label className='flex min-h-11 items-center gap-2 text-xs font-semibold text-[#302821] dark:text-[#faf3e6]'>
                Move selected to
                <select
                  aria-label='Move selected subtasks to status'
                  disabled={pendingMoves.size > 0}
                  value=''
                  onChange={(event) => {
                    if (event.target.value) moveSelectedIssues(event.target.value);
                  }}
                  className={`min-h-[44px] rounded-lg border border-[#8c7d68] bg-[#fcf8ef] px-2 text-base sm:text-sm dark:border-[#7a6e5f] dark:bg-[#21221f] ${FOCUS_RING}`}
                >
                  <option value='' disabled>
                    Choose status…
                  </option>
                  {sprintStatuses.map((status) => (
                    <option key={status.id} value={status.id}>
                      {status.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
        {narrow && hasSubtasks && (
          <div className="relative mb-2 shrink-0 after:pointer-events-none after:absolute after:inset-y-0 after:right-0 after:w-8 after:bg-gradient-to-l after:from-[#fcf8ef] after:to-transparent after:content-[''] dark:after:from-[#191a18]">
            <div role='group' aria-label='Filter board status' className='flex gap-2 overflow-x-auto pb-1 pr-8'>
              {sprintStatuses.map((status) => {
                const active = visibleStatuses[0]?.id === status.id;
                const count = parentIssues
                  .flatMap((parent) => visibleChildren[parent.id] || [])
                  .filter((subtask) => subtask.status?.id === status.id).length;
                return (
                  <button
                    key={status.id}
                    type='button'
                    aria-pressed={active}
                    onClick={() => setMobileStatus(status.id)}
                    className={`inline-flex min-h-[44px] shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition ${FOCUS_RING} ${
                      active
                        ? 'border-[#145b43] bg-[#145b43] text-white dark:border-[#88dbb6] dark:bg-[#88dbb6] dark:text-[#191a18]'
                        : 'border-[#8c7d68] bg-[#f7f1e3] text-[#302821] dark:border-[#7a6e5f] dark:bg-[#21221f] dark:text-[#faf3e6]'
                    }`}
                  >
                    <span>{status.name}</span>
                    <span className='font-mono text-xs tabular-nums opacity-90'>({count})</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {narrow && hasSubtasks && (
          <p role='status' aria-live='polite' className='sr-only'>
            Showing {visibleStatuses[0]?.name || 'selected'} subtasks. Parent issues remain visible.
          </p>
        )}
        {/* ========================================================================= */}
        {/* LAYOUT 1: TREE-RAIL SWIMLANE MATRIX                                      */}
        {/* ========================================================================= */}
        {boardLayout === 'swimlane' && narrow === false && (
          <div
            onScroll={handleBoardScroll}
            data-board-scroll
            tabIndex={0}
            role='region'
            aria-label='Scrollable sprint swimlanes'
            className='flex-1 min-h-0 sprint-board-scroll rounded-2xl border border-[#dfd7c8] shadow-sm focus-visible:outline-2 focus-visible:outline-[#9a5a08] dark:border-[#463f37] dark:focus-visible:outline-[#d38b30]'
          >
            <div className='px-3' style={{ minWidth: `${(1 + sprintStatuses.length) * 16}rem` }}>
              <div
                className='sticky top-0 z-20 grid border-b border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900'
                style={{ gridTemplateColumns: `repeat(${1 + sprintStatuses.length}, minmax(16rem, 1fr))` }}
              >
                <header className='sticky left-3 z-30 flex items-center justify-between border-r border-slate-200 p-3 dark:border-slate-800 bg-slate-100 dark:bg-slate-900'>
                  <strong className='text-sm font-semibold'>Parent issue</strong>
                  <span className='inline-flex size-6 items-center justify-center rounded-md bg-slate-300 text-xs leading-none dark:bg-slate-800 font-bold'>
                    {parentIssues.length}
                  </span>
                </header>
                {sprintStatuses.map((columnStatus) => (
                  <header
                    key={columnStatus.id}
                    className='flex items-center justify-between border-r border-slate-200 p-3 last:border-r-0 dark:border-slate-800 bg-slate-100 dark:bg-slate-900'
                  >
                    <strong className='text-sm font-semibold'>{columnStatus.name}</strong>
                    <span className='inline-flex size-6 items-center justify-center rounded-md bg-slate-300 text-xs leading-none dark:bg-slate-800 font-bold'>
                      {
                        parentIssues
                          .flatMap((parent) => visibleChildren[parent.id] || [])
                          .filter((subtask) => subtask.status?.id === columnStatus.id).length
                      }
                    </span>
                  </header>
                ))}
              </div>

              {parentIssues.length === 0 ? (
                <p className='p-8 text-center text-sm text-slate-500'>
                  {filtersActive ? (
                    <>
                      No matching issues.{' '}
                      <button type='button' onClick={clearBoardFilters} className='font-semibold underline'>
                        Clear filters
                      </button>
                    </>
                  ) : targetSprint ? (
                    <>
                      No issues in this sprint.{' '}
                      {!isClosedSprint && (
                        <Link
                          href={workspaceHref('backlog', { project: project.key })}
                          className='font-semibold underline'
                        >
                          Plan work in backlog
                        </Link>
                      )}
                    </>
                  ) : (
                    <>
                      No sprint is running.{' '}
                      <Link
                        href={workspaceHref('backlog', { project: project.key })}
                        className='font-semibold underline'
                      >
                        Create a sprint
                      </Link>
                    </>
                  )}
                </p>
              ) : (
                parentIssues.map((issue) => {
                  return (
                    <section
                      key={issue.key}
                      className='grid border-t border-[#dfd7c8] bg-[#f7f1e3]/55 dark:border-[#463f37] dark:bg-[#191a18]'
                      style={{ gridTemplateColumns: `repeat(${1 + sprintStatuses.length}, minmax(16rem, 1fr))` }}
                    >
                      <div className='sticky left-3 z-10 border-r border-[#dfd7c8] bg-[#fcf8ef] p-3 dark:border-[#463f37] dark:bg-[#21221f]'>
                        <ParentIssueCard
                          issue={displayParent(issue)}
                          returnTo={returnTo}
                          readOnly={isClosedSprint}
                          onStateChange={(workState) => updateWorkState(issue, workState)}
                          assigneeOptions={assigneeOptions}
                          onAssigneeChange={(issueToUpdate, newAssignee) =>
                            data.updateIssueAssignee(issueToUpdate, newAssignee)
                          }
                        />
                      </div>
                      {sprintStatuses.map((columnStatus) => {
                        const cellSubtasks = (visibleChildren[issue.id] || []).filter(
                          (subtask) => subtask.status?.id === columnStatus.id
                        );
                        return (
                          <div
                            key={columnStatus.id}
                            className={`min-h-12 border-r border-[#dfd7c8]/80 p-3 last:border-r-0 dark:border-[#463f37] ${dragIssueKey && (visibleChildren[issue.id] || []).some((task) => task.key === dragIssueKey && task.status?.id !== columnStatus.id) ? 'bg-[#145b43]/10 dark:bg-[#88dbb6]/10' : ''}`}
                            onDragOver={(event) => {
                              if (
                                !isClosedSprint &&
                                dragIssueKey &&
                                (visibleChildren[issue.id] || []).some((task) => task.key === dragIssueKey) &&
                                event.dataTransfer.types.includes(BOARD_DRAG_TYPE)
                              )
                                event.preventDefault();
                            }}
                            onDrop={(event) => {
                              event.preventDefault();
                              const droppedKey = event.dataTransfer.getData(BOARD_DRAG_TYPE);
                              if (isClosedSprint || !droppedKey || droppedKey !== dragIssueKey) {
                                setDragIssueKey(null);
                                return;
                              }
                              const subtask = (visibleChildren[issue.id] || []).find(
                                (entry) => entry.key === droppedKey
                              );
                              if (subtask) move(subtask, columnStatus.id);
                              setDragIssueKey(null);
                            }}
                          >
                            {cellSubtasks.map((subtask) => (
                              <BoardCard
                                key={subtask.key}
                                issue={toDisplayIssue(subtask)}
                                returnTo={returnTo}
                                onDragStart={setDragIssueKey}
                                onDragEnd={() => setDragIssueKey(null)}
                                isDragging={dragIssueKey === subtask.key}
                                moveFailure={moveFailures[subtask.key]}
                                onDismissMoveFailure={() => dismissMoveFailure(subtask.key)}
                                onRefresh={() => refreshBoardIssue(subtask.key)}
                                readOnly={isClosedSprint}
                                movePending={pendingMoves.has(subtask.key)}
                                statuses={sprintStatuses}
                                onMove={(statusId) => move(subtask, statusId)}
                                assigneeOptions={assigneeOptions}
                                onAssigneeChange={(issueToUpdate, newAssignee) =>
                                  data.updateIssueAssignee(issueToUpdate, newAssignee)
                                }
                                selectionMode={selectionMode}
                                selected={selectedIssueKeys.has(subtask.key)}
                                onSelect={toggleBoardSelection}
                              />
                            ))}
                            {!isClosedSprint &&
                              columnStatus.id === sprintStatuses[0]?.id &&
                              (quickCreateParent === issue.key ? (
                                <form
                                  className='rounded-xl border border-dashed border-[#dfd7c8] bg-[#fcf8ef] p-2 dark:border-[#463f37] dark:bg-[#191a18] mt-2'
                                  onSubmit={(event) => createSubtask(event, issue)}
                                >
                                  <input
                                    autoFocus
                                    disabled={quickCreateBusy}
                                    value={quickTitle}
                                    onChange={(event) => setQuickTitle(event.target.value)}
                                    className='w-full rounded bg-transparent px-1 py-1 text-base sm:text-xs text-[#302821] placeholder:text-[#635648]/70 focus-visible:outline-2 focus-visible:outline-[#9a5a08] dark:text-[#faf3e6] dark:placeholder:text-[#c9bbaa]/70 dark:focus-visible:outline-[#d38b30]'
                                    aria-label='Subtask title'
                                    placeholder='Subtask title'
                                  />
                                  <div className='mt-2 flex justify-end gap-1.5'>
                                    <button
                                      type='button'
                                      className='min-h-[44px] sm:min-h-0 sm:h-6 rounded px-3 sm:px-2 text-xs leading-none text-[#635648] dark:text-[#c9bbaa]'
                                      disabled={quickCreateBusy}
                                      onClick={() => setQuickCreateParent(null)}
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type='submit'
                                      disabled={quickCreateBusy || !quickTitle.trim()}
                                      className='min-h-[44px] sm:min-h-0 sm:h-6 rounded bg-[#145b43] px-3 sm:px-2 text-xs font-bold leading-none text-white disabled:opacity-60 dark:bg-[#88dbb6] dark:text-[#191a18]'
                                    >
                                      Create
                                    </button>
                                  </div>
                                </form>
                              ) : (
                                <button
                                  type='button'
                                  onClick={() => {
                                    setQuickTitle('');
                                    setQuickCreateParent(issue.key);
                                  }}
                                  disabled={quickCreateBusy}
                                  title={`Add subtask to ${issue.key}`}
                                  aria-label={`Add subtask to ${issue.key}`}
                                  className='mt-2 inline-flex min-h-8 px-2 text-xs items-center justify-center rounded-lg border border-dashed border-slate-300 leading-none text-slate-600 hover:border-emerald-500 hover:text-emerald-700 dark:text-slate-300 dark:border-slate-700 dark:hover:border-emerald-400 dark:hover:text-emerald-300'
                                >
                                  + Add subtask
                                </button>
                              ))}
                          </div>
                        );
                      })}
                    </section>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* LAYOUT 3: STORY POD ACCORDIONS                                           */}
        {/* ========================================================================= */}
        {(boardLayout === 'accordion' || narrow) && (
          <div
            onScroll={handleBoardScroll}
            data-board-scroll
            tabIndex={0}
            role='region'
            aria-label='Scrollable sprint issue groups'
            className='flex-1 min-h-0 sprint-board-scroll space-y-3 pr-1 focus-visible:outline-2 focus-visible:outline-[#9a5a08] sm:space-y-4 sm:pr-1.5 dark:focus-visible:outline-[#d38b30]'
          >
            {parentIssues.length === 0 ? (
              <p className='rounded-2xl border border-[#dfd7c8] bg-[#fffcf5] p-8 text-center text-sm text-[#635648] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#c9bbaa]'>
                {filtersActive ? (
                  <>
                    No matching issues.{' '}
                    <button type='button' onClick={clearBoardFilters} className='font-semibold underline'>
                      Clear filters
                    </button>
                  </>
                ) : targetSprint ? (
                  <>
                    No issues in this sprint.{' '}
                    {!isClosedSprint && (
                      <Link
                        href={workspaceHref('backlog', { project: project.key })}
                        className='font-semibold underline'
                      >
                        Plan work in backlog
                      </Link>
                    )}
                  </>
                ) : (
                  <>
                    No sprint is running.{' '}
                    <Link href={workspaceHref('backlog', { project: project.key })} className='font-semibold underline'>
                      Create a sprint
                    </Link>
                  </>
                )}
              </p>
            ) : (
              parentIssues.map((issue) => (
                <StoryPod
                  key={issue.key}
                  issue={displayParent(issue)}
                  returnTo={returnTo}
                  isCollapsed={!filtersActive && !selectionMode && Boolean(collapsedPods[issue.key])}
                  onToggleCollapse={() => togglePod(issue.key)}
                  parentSubtasks={visibleChildren[issue.id] || []}
                  sprintStatuses={visibleStatuses}
                  availableStatuses={sprintStatuses}
                  readOnly={isClosedSprint}
                  pendingMoves={pendingMoves}
                  dragIssueKey={dragIssueKey}
                  setDragIssueKey={setDragIssueKey}
                  onMoveSubtask={move}
                  moveFailures={moveFailures}
                  onDismissMoveFailure={dismissMoveFailure}
                  onRefreshIssue={refreshBoardIssue}
                  quickCreateParent={quickCreateParent}
                  setQuickCreateParent={setQuickCreateParent}
                  quickTitle={quickTitle}
                  setQuickTitle={setQuickTitle}
                  onCreateSubtask={createSubtask}
                  quickCreateBusy={quickCreateBusy}
                  assigneeOptions={assigneeOptions}
                  onAssigneeChange={(issueToUpdate, newAssignee) =>
                    data.updateIssueAssignee(issueToUpdate, newAssignee)
                  }
                  onStateChange={(issueToUpdate, workState) => updateWorkState(issueToUpdate, workState)}
                  selectionMode={selectionMode}
                  selectedIssueKeys={selectedIssueKeys}
                  onSelectIssue={toggleBoardSelection}
                />
              ))
            )}
          </div>
        )}
      </div>
    );
  return <BoardChecklistContext.Provider value={data}>{content}</BoardChecklistContext.Provider>;
};

const CalendarView = ({ data, returnTo }) => {
  if (data.status === 'loading') return <WorkspaceLoading />;
  if (data.status === 'unavailable') return <DatastoreUnavailableNotice error={data.error} onRetry={data.reload} />;
  if (data.status === 'no-projects') return <NoProjectsNotice />;
  const dated = data.issues
    .filter((issue) => issue.dueAt && !issue.archivedAt && !isDone(issue))
    .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));
  return (
    <section className='max-w-3xl rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'>
      <header className='p-4'>
        <h2 className='font-semibold'>Upcoming and overdue work</h2>
        <p className='mt-1 text-sm text-slate-600 dark:text-slate-400'>Open issues ordered by due date.</p>
      </header>
      {dated.length === 0 && (
        <p className='border-t border-slate-200 p-4 text-sm dark:border-slate-800'>
          No open issues have a due date. Set a due date in an issue to see it here.
        </p>
      )}
      {dated.map((issue) => (
        <IssueLink
          key={issue.key}
          issue={issue}
          returnTo={returnTo}
          className='flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 p-4 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800'
        >
          <span>
            <span className='mr-2 text-xs text-slate-600 dark:text-slate-400'>{issue.key}</span>
            <strong className='text-sm'>{issue.title}</strong>
          </span>
          <time
            dateTime={issue.dueAt}
            className={`text-sm ${Date.parse(issue.dueAt) < data.loadedAt ? 'font-semibold text-rose-700 dark:text-rose-300' : ''}`}
          >
            {Date.parse(issue.dueAt) < data.loadedAt ? 'Overdue · ' : 'Due · '}
            {new Date(issue.dueAt).toLocaleDateString()}
          </time>
        </IssueLink>
      ))}
    </section>
  );
};

const formatBytes = (bytes) => {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i > 0 ? 1 : 0)} ${units[i]}`;
};

const issueFormControl =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base font-normal text-slate-900 focus-visible:outline-2 focus-visible:outline-emerald-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:text-sm';

const issueRequest = async (url, method, body) => {
  const response = await fetch(url, {
    method,
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.ok)
    throw new Error(payload?.error?.message || 'The request could not be completed. Try again.');
  return payload;
};

const CreateIssueModal = ({
  project,
  currentView,
  activeSprint,
  sprints = [],
  issues = [],
  projectUsers = [],
  categories = [],
  moveIssueSprint,
  onCreate,
  onClose,
  onCreated,
  initialIssueType = 'task',
  initialParentId = '',
  initialSprintId = ''
}) => {
  const router = useRouter();
  const writableSprints = sprints.filter((sprint) => ['active', 'planned'].includes(sprint.state));
  const defaultSprintId = writableSprints.some((sprint) => sprint.id === initialSprintId)
    ? initialSprintId
    : currentView === 'board' && activeSprint
      ? activeSprint.id
      : '';
  const [title, setTitle] = useState('');
  const [issueType, setIssueType] = useState(initialIssueType);
  const [priority, setPriority] = useState(initialIssueType === 'epic' ? 'high' : 'medium');
  const [description, setDescription] = useState('');
  const [targetSprintId, setTargetSprintId] = useState(defaultSprintId);
  const [storyPoints, setStoryPoints] = useState('');
  const [assignee, setAssignee] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [parentIssueId, setParentIssueId] = useState(initialParentId);
  const [checklist, setChecklist] = useState([]);
  const [newChecklistItem, setNewChecklistItem] = useState('');
  const [files, setFiles] = useState([]);
  const [detailsOpen, setDetailsOpen] = useState(Boolean(initialParentId));
  const [createAnother, setCreateAnother] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fileError, setFileError] = useState('');
  const [created, setCreated] = useState(null);
  const [failedOperations, setFailedOperations] = useState([]);
  const [skippedOperations, setSkippedOperations] = useState(0);
  const [confirmation, setConfirmation] = useState('');
  const [discard, setDiscard] = useState(false);
  const titleRef = useRef(null);
  const busyRef = useRef(false);
  // Retain completed steps so a retry never creates the issue a second time.
  const progress = useRef({ sprint: false, checklistId: null, items: new Map(), files: new Map() });
  const locked = Boolean(created) || submitting;
  const names = [
    ...new Set(
      [
        ...projectUsers.map((user) => user.name || user.email),
        ...issues.flatMap((issue) => (issue.assignee || '').split(',').map((name) => name.trim()))
      ].filter(Boolean)
    )
  ].sort();
  const dirty = Boolean(
    title ||
    description ||
    checklist.length ||
    newChecklistItem ||
    files.length ||
    assignee ||
    storyPoints ||
    priority !== (initialIssueType === 'epic' ? 'high' : 'medium') ||
    issueType !== initialIssueType ||
    targetSprintId !== defaultSprintId ||
    parentIssueId !== initialParentId
  );

  const requestClose = () => {
    if (busyRef.current) return;
    if (dirty || created) setDiscard(true);
    else onClose();
  };

  const stageFiles = (selected) => {
    setFileError('');
    const accepted = [];
    const errors = [];
    for (const file of selected) {
      const mimeType = normalizeAttachmentMime(file.type, file.name);
      const limit = mimeType.startsWith('image/') ? 5 : 10;
      if (!ACCEPTED_ATTACHMENT_MIME_TYPES.includes(mimeType)) {
        errors.push(`${file.name}: ${UNSUPPORTED_ATTACHMENT_MESSAGE}`);
      } else if (!file.size || file.size > limit * 1024 * 1024 || file.name.length > 200) {
        errors.push(`${file.name}: empty, or larger than the ${limit} MB limit.`);
      } else accepted.push({ id: crypto.randomUUID(), file, mimeType });
    }
    setFiles((previous) => [...previous, ...accepted]);
    setFileError(errors.join(' '));
  };

  const addChecklistItem = () => {
    if (!newChecklistItem.trim()) return;
    setChecklist((previous) => [
      ...previous,
      { id: crypto.randomUUID(), body: newChecklistItem.trim(), isComplete: false }
    ]);
    setNewChecklistItem('');
  };

  const skipOperation = (operation) => {
    if (busyRef.current) return;
    if (operation.kind === 'sprint') setTargetSprintId('');
    if (operation.kind === 'checklist') setChecklist([]);
    if (operation.kind === 'item') setChecklist((previous) => previous.filter((item) => item.id !== operation.id));
    if (operation.kind === 'file') setFiles((previous) => previous.filter((entry) => entry.id !== operation.id));
    setFailedOperations((previous) => previous.filter((entry) => entry.id !== operation.id));
    setSkippedOperations((count) => count + 1);
  };

  const submit = async (event, openAfter = false) => {
    event?.preventDefault();
    if (busyRef.current) return;
    if (title.trim().length < 3) {
      setError('Enter a title with at least 3 characters.');
      titleRef.current?.focus();
      return;
    }
    if (
      description.trim().length > 20000 ||
      (storyPoints !== '' &&
        (!Number.isFinite(Number(storyPoints)) || Number(storyPoints) < 0 || Number(storyPoints) > 999))
    ) {
      setError('Description must be at most 20,000 characters and story points must be between 0 and 999.');
      setDetailsOpen(true);
      return;
    }
    if (issueType === 'subtask' && !parentIssueId) {
      setError('Choose a parent issue for this subtask.');
      setDetailsOpen(true);
      return;
    }
    if (newChecklistItem.trim()) {
      setError('Add the unfinished checklist item before creating the issue.');
      setDetailsOpen(true);
      return;
    }
    busyRef.current = true;
    setSubmitting(true);
    setError('');
    setFailedOperations([]);
    setDiscard(false);
    let issue = created;
    const pending = progress.current;
    const failures = [];
    try {
      if (!issue) {
        issue = await onCreate({
          projectKey: project.key,
          issueType,
          title: title.trim(),
          description,
          priority,
          assignee: assignee || undefined,
          categoryId: categoryId || undefined,
          storyPoints: issueType !== 'epic' && storyPoints !== '' ? Number(storyPoints) : undefined,
          parentIssueId: issueType !== 'epic' && parentIssueId ? parentIssueId : undefined
        });
        setCreated(issue);
      }
      const base = `/api/issueboard/issues/${encodeURIComponent(issue.key)}`;
      if (!pending.sprint && targetSprintId && issueType !== 'epic') {
        try {
          await moveIssueSprint(issue, targetSprintId);
          pending.sprint = true;
        } catch (err) {
          failures.push({ id: 'sprint', kind: 'sprint', label: 'Sprint assignment', message: err.message });
        }
      }
      if (checklist.length) {
        try {
          if (!pending.checklistId) {
            const result = await issueRequest(`${base}/checklists`, 'POST', { title: 'Checklist' });
            pending.checklistId = result.checklist.id;
          }
          for (const item of checklist) {
            try {
              let saved = pending.items.get(item.id);
              if (!saved) {
                const result = await issueRequest(`/api/issueboard/checklists/${pending.checklistId}/items`, 'POST', {
                  body: item.body
                });
                saved = { id: result.item.id, done: !item.isComplete };
                pending.items.set(item.id, saved);
              }
              if (!saved.done) {
                await issueRequest(`/api/issueboard/checklist-items/${saved.id}`, 'PATCH', { isComplete: true });
                saved.done = true;
              }
            } catch (err) {
              failures.push({
                id: item.id,
                kind: 'item',
                label: `Checklist item “${item.body}”`,
                message: err.message
              });
            }
          }
        } catch (err) {
          failures.push({ id: 'checklist', kind: 'checklist', label: 'Checklist', message: err.message });
        }
      }
      for (const entry of files) {
        try {
          let saved = pending.files.get(entry.id);
          if (saved?.done) continue;
          if (!saved || !saved.uploaded) {
            const auth = await issueRequest(`${base}/attachments`, 'POST', {
              originalFilename: entry.file.name,
              mimeType: entry.mimeType || normalizeAttachmentMime(entry.file.type, entry.file.name),
              byteSize: entry.file.size
            });
            saved = { id: auth.attachmentId, uploaded: false, done: false };
            pending.files.set(entry.id, saved);
            const upload = await fetch(auth.signedUrl, {
              method: 'PUT',
              headers: { 'Content-Type': entry.mimeType || normalizeAttachmentMime(entry.file.type, entry.file.name) },
              body: entry.file
            });
            if (!upload.ok) throw new Error('Upload did not complete.');
            saved.uploaded = true;
          }
          await issueRequest(`${base}/attachments/${saved.id}/finalize`, 'POST');
          saved.done = true;
        } catch (err) {
          failures.push({ id: entry.id, kind: 'file', label: `Attachment “${entry.file.name}”`, message: err.message });
        }
      }
      if (failures.length) {
        setFailedOperations(failures);
        setError(`Issue ${issue.key} was created. Some details could not be saved. Retry or skip individual steps.`);
        setDetailsOpen(true);
        return;
      }
      const resultMessage = skippedOperations
        ? `${issue.key} created. ${skippedOperations} detail step${skippedOperations === 1 ? '' : 's'} skipped.`
        : `${issue.key} created successfully.`;
      onCreated?.(issue, resultMessage);
      if (openAfter) {
        onClose();
        router.push(issueHref(issue.key, router.asPath));
        return;
      }
      if (createAnother) {
        setConfirmation(resultMessage);
        setSkippedOperations(0);
        setCreated(null);
        setTitle('');
        setDescription('');
        setChecklist([]);
        setFiles([]);
        setStoryPoints('');
        setDetailsOpen(false);
        progress.current = { sprint: false, checklistId: null, items: new Map(), files: new Map() };
        requestAnimationFrame(() => titleRef.current?.focus());
      } else onClose();
    } catch (err) {
      setError(err.message || 'Could not create the issue.');
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Dialog open onClose={requestClose} initialFocus={titleRef} className='fixed inset-0 z-50'>
      <div className='fixed inset-0 bg-slate-950/60' aria-hidden='true' />
      <div className='fixed inset-0 flex items-end justify-center p-0 sm:items-center sm:p-5'>
        <DialogPanel className='flex max-h-[95dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:rounded-2xl'>
          <header className='flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800'>
            <div>
              <DialogTitle className='text-lg font-bold'>
                {created ? `Finish ${created.key}` : 'Create issue'}
              </DialogTitle>
              <p className='mt-1 text-xs text-slate-600 dark:text-slate-400'>{project.name}</p>
            </div>
            <button
              type='button'
              onClick={requestClose}
              disabled={submitting}
              aria-label='Close create issue dialog'
              className='grid size-10 place-items-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800'
            >
              <FiX />
            </button>
          </header>
          <form onSubmit={submit} className='flex min-h-0 flex-col'>
            {(confirmation || error || discard || failedOperations.length > 0) && (
              <div className='shrink-0 max-h-[35dvh] overflow-y-auto space-y-2 border-b border-slate-200 px-5 py-3 dark:border-slate-800'>
                {confirmation && (
                  <p
                    role='status'
                    className='rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
                  >
                    {confirmation}
                  </p>
                )}
                {error && (
                  <p
                    role='alert'
                    className='rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-200'
                  >
                    {created && !failedOperations.length && skippedOperations
                      ? `${created.key} is saved. Finish to close or open the issue.`
                      : error}
                  </p>
                )}
                {failedOperations.length > 0 && (
                  <ul className='space-y-2'>
                    {failedOperations.map((operation) => (
                      <li
                        key={operation.id}
                        className='flex items-start gap-2 rounded-lg border border-slate-200 p-2 text-sm dark:border-slate-700'
                      >
                        <div className='min-w-0 flex-1 break-words'>
                          <strong>{operation.label}</strong>
                          <p className='text-slate-600 dark:text-slate-400'>{operation.message}</p>
                        </div>
                        <button
                          type='button'
                          onClick={() => skipOperation(operation)}
                          disabled={submitting}
                          aria-label={`Skip ${operation.label}`}
                          className='shrink-0 rounded border border-slate-300 px-2 py-1 font-semibold dark:border-slate-700'
                        >
                          Skip
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {discard && (
                  <div
                    role='alert'
                    className='rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200'
                  >
                    <p>
                      {created
                        ? `${created.key} is saved. Close and discard remaining unsaved details?`
                        : 'Discard this unsaved issue?'}
                    </p>
                    <div className='mt-2 flex gap-3'>
                      <button type='button' onClick={() => setDiscard(false)} className='font-semibold underline'>
                        Keep editing
                      </button>
                      <button type='button' onClick={onClose} className='font-semibold underline'>
                        Discard
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
            <div className='overflow-y-auto space-y-4 p-5'>
              <fieldset disabled={locked} className='space-y-4 disabled:opacity-70'>
                <label className='block text-sm font-semibold'>
                  Title <span className='text-rose-600'>*</span>
                  <input
                    ref={titleRef}
                    required
                    minLength={3}
                    maxLength={200}
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder='What needs to be done?'
                    className={`${issueFormControl} mt-1`}
                  />
                </label>
                <div className='grid grid-cols-2 gap-3'>
                  <label className='text-sm font-semibold'>
                    Type
                    <select
                      value={issueType}
                      onChange={(event) => setIssueType(event.target.value)}
                      className={`${issueFormControl} mt-1`}
                    >
                      {issueTypes
                        .filter((type) => type !== 'subtask' || initialIssueType === 'subtask' || parentIssueId)
                        .map((type) => (
                          <option key={type} value={type}>
                            {capitalize(type)}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className='text-sm font-semibold'>
                    Category
                    <select
                      value={categoryId}
                      onChange={(event) => setCategoryId(event.target.value)}
                      className={`${issueFormControl} mt-1`}
                    >
                      <option value=''>Uncategorized</option>
                      {categories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                    {categories.length === 0 && (
                      <span className='mt-1 block text-[11px] font-normal text-[#635648] dark:text-[#c9bbaa]'>
                        Configure in Project settings → Categories
                      </span>
                    )}
                  </label>
                </div>
                <div className='grid grid-cols-2 gap-3'>
                  <label className='text-sm font-semibold'>
                    Priority
                    <select
                      value={priority}
                      onChange={(event) => setPriority(event.target.value)}
                      className={`${issueFormControl} mt-1`}
                    >
                      {priorities.map((value) => (
                        <option key={value} value={value}>
                          {capitalize(value)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {issueType !== 'epic' ? (
                    <label className='block text-sm font-semibold'>
                      Sprint
                      <select
                        value={targetSprintId}
                        onChange={(event) => setTargetSprintId(event.target.value)}
                        className={`${issueFormControl} mt-1`}
                      >
                        <option value=''>Backlog</option>
                        {writableSprints.map((sprint) => (
                          <option key={sprint.id} value={sprint.id}>
                            {sprint.name}
                            {sprint.state === 'active' ? ' (Active)' : ''}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                </div>
              </fieldset>
              <button
                type='button'
                aria-expanded={detailsOpen}
                aria-controls='issue-create-details'
                onClick={() => setDetailsOpen((open) => !open)}
                className='flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-3 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'
              >
                <span>
                  Additional details <span className='ml-1 font-normal text-slate-500'>Optional</span>
                </span>
                <FiChevronDown className={detailsOpen ? 'rotate-180' : ''} />
              </button>
              {detailsOpen && (
                <fieldset id='issue-create-details' disabled={locked} className='space-y-4 disabled:opacity-70'>
                  <div>
                    <p className='mb-1 text-sm font-semibold'>Description</p>
                    <MarkdownEditor
                      studio
                      value={description}
                      onChange={(value) => {
                        if (!locked) setDescription(value);
                      }}
                      ariaLabel='Issue description'
                      minHeight='min-h-32'
                      placeholder='Add context or acceptance criteria…'
                    />
                  </div>
                  <div className='grid gap-3 sm:grid-cols-2'>
                    <label className='text-sm font-semibold'>
                      Assignee
                      <select
                        value={assignee}
                        onChange={(event) => setAssignee(event.target.value)}
                        className={`${issueFormControl} mt-1`}
                      >
                        <option value=''>Unassigned</option>
                        {names.map((name) => (
                          <option key={name}>{name}</option>
                        ))}
                      </select>
                    </label>
                    {issueType !== 'epic' && (
                      <label className='text-sm font-semibold'>
                        Story points
                        <input
                          type='number'
                          step='any'
                          min='0'
                          max='999'
                          value={storyPoints}
                          onChange={(event) => setStoryPoints(event.target.value)}
                          className={`${issueFormControl} mt-1`}
                          placeholder='Estimate'
                        />
                      </label>
                    )}
                  </div>
                  {issueType !== 'epic' && (
                    <label className='block text-sm font-semibold'>
                      Parent issue
                      <select
                        value={parentIssueId}
                        onChange={(event) => setParentIssueId(event.target.value)}
                        className={`${issueFormControl} mt-1`}
                      >
                        <option value=''>None</option>
                        {issues
                          .filter((issue) => issue.type !== 'subtask' && !issue.archivedAt)
                          .map((issue) => (
                            <option key={issue.id} value={issue.id}>
                              {issue.key}: {issue.title}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                  <section className='space-y-2'>
                    <h3 className='text-sm font-semibold'>Checklist</h3>
                    {checklist.map((item) => (
                      <div key={item.id} className='flex items-center gap-2 text-sm'>
                        <input
                          type='checkbox'
                          aria-label={`Mark ${item.body} complete`}
                          checked={item.isComplete}
                          onChange={() =>
                            setChecklist((previous) =>
                              previous.map((entry) =>
                                entry.id === item.id ? { ...entry, isComplete: !entry.isComplete } : entry
                              )
                            )
                          }
                        />
                        <span className='min-w-0 flex-1 break-words'>{item.body}</span>
                        <button
                          type='button'
                          aria-label={`Remove ${item.body}`}
                          onClick={() => setChecklist((previous) => previous.filter((entry) => entry.id !== item.id))}
                          className='p-2'
                        >
                          <FiX />
                        </button>
                      </div>
                    ))}
                    <div className='flex gap-2'>
                      <input
                        aria-label='New checklist item'
                        maxLength={1000}
                        value={newChecklistItem}
                        onChange={(event) => setNewChecklistItem(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            addChecklistItem();
                          }
                        }}
                        className={issueFormControl}
                        placeholder='New checklist item'
                      />
                      <button
                        type='button'
                        onClick={addChecklistItem}
                        className='rounded-lg border border-slate-300 px-3 text-sm font-semibold dark:border-slate-700'
                      >
                        Add
                      </button>
                    </div>
                  </section>
                  <section className='space-y-2'>
                    <h3 className='text-sm font-semibold'>Attachments</h3>
                    <div
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={(event) => {
                        event.preventDefault();
                        if (!locked) stageFiles(Array.from(event.dataTransfer.files));
                      }}
                      className='rounded-lg border border-dashed border-slate-300 p-3 dark:border-slate-700'
                    >
                      <input
                        aria-label='Add attachments'
                        type='file'
                        multiple
                        accept={ATTACHMENT_INPUT_ACCEPT}
                        onChange={(event) => {
                          stageFiles(Array.from(event.target.files));
                          event.target.value = '';
                        }}
                        className='w-full text-sm'
                      />
                      <p className='mt-2 text-xs text-slate-600 dark:text-slate-400'>
                        Drop files here or choose files. Images up to 5 MB, documents up to 10 MB.
                      </p>
                    </div>
                    {fileError && (
                      <p
                        role='alert'
                        className='min-w-0 text-sm break-words text-rose-700 [overflow-wrap:anywhere] dark:text-rose-300'
                      >
                        {fileError}
                      </p>
                    )}
                    {files.map((entry) => (
                      <div key={entry.id} className='flex items-center gap-2 text-sm'>
                        <span className='min-w-0 flex-1 break-words'>
                          {entry.file.name} ({formatBytes(entry.file.size)})
                        </span>
                        <button
                          type='button'
                          aria-label={`Remove ${entry.file.name}`}
                          onClick={() => setFiles((previous) => previous.filter((file) => file.id !== entry.id))}
                          className='p-2'
                        >
                          <FiX />
                        </button>
                      </div>
                    ))}
                  </section>
                </fieldset>
              )}
            </div>
            <footer className='flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-4 dark:border-slate-800'>
              <label className='flex items-center gap-2 text-sm'>
                <input
                  type='checkbox'
                  checked={createAnother}
                  disabled={submitting}
                  onChange={(event) => setCreateAnother(event.target.checked)}
                />
                Create another
              </label>
              <div className='flex flex-wrap gap-2'>
                <button
                  type='button'
                  onClick={requestClose}
                  disabled={submitting}
                  className='rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold dark:border-slate-700'
                >
                  Cancel
                </button>
                <button
                  type='button'
                  onClick={(event) => submit(event, true)}
                  disabled={submitting || title.trim().length < 3}
                  className='rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50 dark:border-slate-700'
                >
                  Save & open
                </button>
                <button
                  type='submit'
                  disabled={submitting || title.trim().length < 3}
                  className='button disabled:opacity-50'
                >
                  {submitting
                    ? 'Saving…'
                    : created
                      ? failedOperations.length
                        ? 'Retry details'
                        : 'Finish'
                      : 'Create issue'}
                </button>
              </div>
            </footer>
          </form>
        </DialogPanel>
      </div>
    </Dialog>
  );
};

const CompleteSprintDialog = ({ sprint, issues, sprints, onComplete, onClose }) => {
  const [destination, setDestination] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const items = issues.filter((issue) => issue.sprintId === sprint.id && !issue.archivedAt);
  const done = items.filter(isDone).length;
  const complete = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await onComplete(sprint.id, destination || null);
      onClose();
    } catch (err) {
      setError(err.message || 'Could not complete the sprint. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={() => !busy && onClose()} className='fixed inset-0 z-50'>
      <div className='fixed inset-0 bg-slate-950/60' aria-hidden='true' />
      <div className='fixed inset-0 flex items-center justify-center p-4'>
        <DialogPanel className='w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900'>
          <DialogTitle className='text-lg font-bold'>Complete {sprint.name}?</DialogTitle>
          <p className='mt-3 text-sm text-slate-600 dark:text-slate-300'>
            {done} completed and {items.length - done} unfinished issues. Completed issues stay in the sprint archive.
          </p>
          {items.length > done && (
            <label className='mt-4 block text-sm font-semibold'>
              Move unfinished work to
              <select
                value={destination}
                onChange={(event) => setDestination(event.target.value)}
                disabled={busy}
                className={`${issueFormControl} mt-1`}
              >
                <option value=''>Backlog</option>
                {sprints
                  .filter((entry) => entry.state === 'planned' && entry.id !== sprint.id)
                  .map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {error && (
            <p
              role='alert'
              className='mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-800 dark:bg-rose-950 dark:text-rose-200'
            >
              {error}
            </p>
          )}
          <div className='mt-5 flex justify-end gap-2'>
            <button
              type='button'
              onClick={onClose}
              disabled={busy}
              className='rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700'
            >
              Cancel
            </button>
            <button type='button' onClick={complete} disabled={busy} className='button disabled:opacity-50'>
              {busy ? 'Completing…' : 'Complete sprint'}
            </button>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  );
};

const IssueboardWorkspace = ({ adminEmail }) => {
  const router = useRouter();
  const [createOpen, setCreateOpen] = useState(false);
  const [modalIssueKey, setModalIssueKey] = useState(null);
  const [completeTarget, setCompleteTarget] = useState(null);
  const [notice, setNotice] = useState('');
  const [createDefaults, setCreateDefaults] = useState({ issueType: 'task', parentIssueId: '', targetSprintId: '' });
  const view = validViews.includes(router.query.view) ? router.query.view : 'overview';
  const returnTo = useMemo(() => router.asPath, [router.asPath]);
  const projectKey = typeof router.query.project === 'string' ? router.query.project.toUpperCase() : undefined;
  // project=all shows every project's issues on the overview; other views fall back to the first project.
  const allProjects = view === 'overview' && projectKey === 'ALL';
  const data = useIssueboardData(allProjects ? undefined : projectKey);
  const { issues: workspaceIssues, updateIssue: updateWorkspaceIssue } = data;
  // Category capsules hand back display rows; save against the stored record so the
  // PATCH carries its real updatedAt and fields.
  const changeIssueCategory = useCallback(
    (issue, categoryId) =>
      updateWorkspaceIssue((workspaceIssues || []).find((entry) => entry.key === issue.key) || issue, { categoryId }),
    [workspaceIssues, updateWorkspaceIssue]
  );

  const handleOpenCreateModal = useCallback((defaults = {}) => {
    setCreateDefaults({
      issueType: defaults.issueType || 'task',
      parentIssueId: defaults.parentIssueId || '',
      targetSprintId: defaults.targetSprintId || ''
    });
    setCreateOpen(true);
  }, []);

  const [boardLayout, setBoardLayout] = useState(data.project?.sprintBoardLayout || 'swimlane');
  const [backlogLayout, setBacklogLayout] = useState('epic-tree');
  const [creatingSprint, setCreatingSprint] = useState(false);
  const [layoutError, setLayoutError] = useState(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('issueboard:backlogLayout');
      if (saved === 'epic-tree' || saved === 'high-density') {
        setBacklogLayout(saved);
      }
    } catch {
      // ignore
    }
  }, []);

  const [showSprintSidebar, setShowSprintSidebar] = useState(true);

  const handleSwitchBacklogLayout = useCallback((newLayout) => {
    setBacklogLayout(newLayout);
    if (newLayout === 'high-density') setShowSprintSidebar(false);
    else if (newLayout === 'epic-tree') setShowSprintSidebar(true);
    try {
      localStorage.setItem('issueboard:backlogLayout', newLayout);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (data.project?.sprintBoardLayout) {
      setBoardLayout(data.project.sprintBoardLayout);
    }
  }, [data.project?.sprintBoardLayout]);

  const handleSwitchLayout = useCallback(
    async (newLayout) => {
      if (newLayout === boardLayout) return;
      const previousLayout = boardLayout;
      setBoardLayout(newLayout);
      setLayoutError(null);
      try {
        await data.setSprintBoardLayout?.(newLayout);
      } catch (layoutErr) {
        setBoardLayout(previousLayout);
        setLayoutError(layoutErr.message || 'Could not save the board layout.');
      }
    },
    [boardLayout, data]
  );

  const selectedSprintId = typeof router.query.sprintId === 'string' ? router.query.sprintId : null;

  const activeSprint = useMemo(() => {
    return (data.sprints || []).find((s) => s.state === 'active');
  }, [data.sprints]);

  const currentBoardSprint = useMemo(() => {
    if (selectedSprintId) {
      const found = (data.sprints || []).find((s) => s.id === selectedSprintId);
      if (found) return found;
    }
    return activeSprint || (data.sprints || []).find((s) => s.state === 'planned') || (data.sprints || [])[0] || null;
  }, [selectedSprintId, data.sprints, activeSprint]);

  const handleSelectSprint = useCallback(
    (sprintId) => {
      router.replace({ pathname: router.pathname, query: { ...router.query, sprintId } }, undefined, { shallow: true });
    },
    [router]
  );

  const handleOpenSprintOnBoard = useCallback(
    (sprintId) => {
      router.push({ pathname: router.pathname, query: { ...router.query, view: 'board', sprintId } }, undefined, {
        shallow: true
      });
    },
    [router]
  );

  useEffect(() => {
    try {
      const saved = localStorage.getItem('issueboard:showSprintSidebar');
      if (saved !== null) {
        setShowSprintSidebar(saved === 'true');
      }
    } catch {
      // ignore
    }
  }, []);

  const toggleSprintSidebar = useCallback(() => {
    setShowSprintSidebar((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('issueboard:showSprintSidebar', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const pageTitle = useMemo(() => {
    if (view === 'board') {
      return currentBoardSprint?.name || 'Sprint Board';
    }
    if (view === 'overview') {
      return allProjects ? 'All projects' : data.project?.name || viewTitles.overview;
    }
    return viewTitles[view];
  }, [view, currentBoardSprint, allProjects, data.project?.name]);

  // The search palette's "New issue" opens the create form here.
  useEffect(() => {
    const open = () => {
      if (data.status === 'ready' && data.project) handleOpenCreateModal();
    };
    window.addEventListener('issueboard:open-create', open);
    return () => window.removeEventListener('issueboard:open-create', open);
  }, [data.status, data.project, handleOpenCreateModal]);

  const pageSubtitle = useMemo(() => {
    if (view === 'board' && currentBoardSprint) {
      if (currentBoardSprint.state === 'active' && currentBoardSprint.endsAt) {
        return `Active • ${sprintTimeLabel(currentBoardSprint.endsAt)}`;
      }
      if (currentBoardSprint.state === 'planned') {
        return `Planned • ${currentBoardSprint.startsAt ? new Date(currentBoardSprint.startsAt).toLocaleDateString() : 'Ready to start'}`;
      }
      if (isClosedSprintState(currentBoardSprint.state)) {
        return `${currentBoardSprint.state === 'cancelled' ? 'Cancelled' : 'Completed'} • ${currentBoardSprint.completedAt ? new Date(currentBoardSprint.completedAt).toLocaleDateString() : 'Archived'}`;
      }
    }
    return null;
  }, [view, currentBoardSprint]);

  const headerActions = useMemo(() => {
    if (view === 'board') {
      return (
        <div className='flex flex-wrap items-center gap-2'>
          {/* Board layout selection */}
          <div className='hidden md:flex items-center rounded-lg border border-slate-300 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800 shadow-2xs'>
            <button
              type='button'
              onClick={() => handleSwitchLayout('swimlane')}
              disabled={data.status !== 'ready'}
              className={`flex min-h-8 items-center justify-center gap-1.5 rounded-md px-2 text-xs font-medium transition ${
                boardLayout === 'swimlane'
                  ? 'bg-white text-[#145b43] shadow-xs dark:bg-slate-700 dark:text-[#88dbb6]'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
              }`}
              title='Swimlanes'
              aria-label='Swimlanes'
              aria-pressed={boardLayout === 'swimlane'}
            >
              <FiColumns className='size-4' /> <span className='hidden xl:inline'>Swimlanes</span>
            </button>
            <button
              type='button'
              onClick={() => handleSwitchLayout('accordion')}
              disabled={data.status !== 'ready'}
              className={`flex min-h-8 items-center justify-center gap-1.5 rounded-md px-2 text-xs font-medium transition ${
                boardLayout === 'accordion'
                  ? 'bg-white text-[#145b43] shadow-xs dark:bg-slate-700 dark:text-[#88dbb6]'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
              }`}
              title='Grouped board'
              aria-label='Grouped board'
              aria-pressed={boardLayout === 'accordion'}
            >
              <FiLayers className='size-4' /> <span className='hidden xl:inline'>Grouped</span>
            </button>
          </div>

          {/* Inline triage error if layout switch failed */}
          {layoutError && (
            <span role='alert' className='text-xs text-rose-700 dark:text-rose-300 font-medium' title={layoutError}>
              {layoutError}
            </span>
          )}

          {/* Quick complete active sprint button if viewing active sprint */}
          {currentBoardSprint?.state === 'active' && (
            <button
              type='button'
              onClick={() => setCompleteTarget(currentBoardSprint)}
              disabled={data.status !== 'ready' || data.partialErrors?.includes('workflow statuses')}
              className='hidden sm:flex min-h-[44px] sm:min-h-9 items-center gap-1.5 rounded-lg border border-[#8c7d68] bg-[#fcf8ef] px-2.5 text-xs font-semibold text-[#302821] hover:border-[#145b43] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9a5a08] dark:border-[#7a6e5f] dark:bg-[#21221f] dark:text-[#faf3e6] dark:focus-visible:outline-[#d38b30]'
              title='Complete Sprint'
              aria-label='Complete Sprint'
            >
              <FiCheckCircle className='size-4' /> Complete sprint
            </button>
          )}
        </div>
      );
    }

    if (view === 'backlog') {
      return (
        <>
          <details className='relative sm:hidden'>
            <summary className='flex min-h-[44px] cursor-pointer list-none items-center gap-1.5 rounded-xl border border-[#dfd7c8] bg-[#f7f1e3] px-3 text-xs font-semibold text-[#302821] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6]'>
              <span>Backlog options · {backlogLayout === 'epic-tree' ? 'Epics & list' : 'Table view'}</span>
              <FiChevronDown className='size-3.5' />
            </summary>
            <div className='mt-2 flex flex-col gap-2 rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-2.5 shadow-lg dark:border-[#463f37] dark:bg-[#21221f]'>
              <p className='text-xs font-bold text-[#635648] dark:text-[#c9bbaa]'>Layout</p>
              <div className='grid grid-cols-2 gap-1.5'>
                <button
                  type='button'
                  onClick={(e) => {
                    handleSwitchBacklogLayout('epic-tree');
                    const d = e.currentTarget.closest('details');
                    if (d) d.open = false;
                  }}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border px-2 text-xs font-semibold ${
                    backlogLayout === 'epic-tree'
                      ? 'border-[#145b43] bg-[#145b43]/12 text-[#145b43] dark:border-[#88dbb6] dark:text-[#88dbb6]'
                      : 'border-[#dfd7c8] text-[#635648] dark:border-[#463f37] dark:text-[#c9bbaa]'
                  }`}
                >
                  <FiGitBranch className='size-4' /> Epics &amp; list
                </button>
                <button
                  type='button'
                  onClick={(e) => {
                    handleSwitchBacklogLayout('high-density');
                    const d = e.currentTarget.closest('details');
                    if (d) d.open = false;
                  }}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border px-2 text-xs font-semibold ${
                    backlogLayout === 'high-density'
                      ? 'border-[#145b43] bg-[#145b43]/12 text-[#145b43] dark:border-[#88dbb6] dark:text-[#88dbb6]'
                      : 'border-[#dfd7c8] text-[#635648] dark:border-[#463f37] dark:text-[#c9bbaa]'
                  }`}
                >
                  <FiList className='size-4' /> Table view
                </button>
              </div>
              <p className='border-t border-[#dfd7c8] pt-2 text-xs font-bold text-[#635648] dark:border-[#463f37] dark:text-[#c9bbaa]'>
                Sprint actions
              </p>
              <button
                type='button'
                onClick={(e) => {
                  toggleSprintSidebar();
                  const d = e.currentTarget.closest('details');
                  if (d) d.open = false;
                }}
                className='flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#dfd7c8] px-3 text-xs font-semibold text-[#302821] dark:border-[#463f37] dark:text-[#faf3e6]'
              >
                <FiSidebar className='size-4' /> {showSprintSidebar ? 'Hide sprints' : 'Show sprints'}
              </button>
              <button
                type='button'
                onClick={(e) => {
                  setCreatingSprint((prev) => !prev);
                  const d = e.currentTarget.closest('details');
                  if (d) d.open = false;
                }}
                disabled={data.status !== 'ready' || data.partialErrors?.includes('sprints')}
                className='flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#dfd7c8] px-3 text-xs font-semibold text-[#302821] disabled:opacity-50 dark:border-[#463f37] dark:text-[#faf3e6]'
              >
                <FiCalendar className='size-4' /> New Sprint
              </button>
            </div>
          </details>

          <div className='hidden flex-wrap items-center gap-2 sm:flex'>
            {/* Backlog layout selection */}
            <div className='flex items-center rounded-lg border border-[#dfd7c8] bg-[#f7f1e3] p-0.5 dark:border-[#463f37] dark:bg-[#191a18]'>
              <button
                type='button'
                onClick={() => handleSwitchBacklogLayout('epic-tree')}
                className={`flex min-h-8 items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition ${FOCUS_RING} ${
                  backlogLayout === 'epic-tree'
                    ? 'bg-[#fffcf5] font-semibold text-[#145b43] shadow-xs dark:bg-[#2f302b] dark:text-[#88dbb6]'
                    : 'text-[#635648] hover:text-[#302821] dark:text-[#c9bbaa] dark:hover:text-[#faf3e6]'
                }`}
                title='Epics & list view'
                aria-label='Epics & list view'
                aria-pressed={backlogLayout === 'epic-tree'}
              >
                <FiGitBranch className='size-4' aria-hidden='true' /> <span className='inline'>Epics &amp; list</span>
              </button>
              <button
                type='button'
                onClick={() => handleSwitchBacklogLayout('high-density')}
                className={`flex min-h-8 items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition ${FOCUS_RING} ${
                  backlogLayout === 'high-density'
                    ? 'bg-[#fffcf5] font-semibold text-[#145b43] shadow-xs dark:bg-[#2f302b] dark:text-[#88dbb6]'
                    : 'text-[#635648] hover:text-[#302821] dark:text-[#c9bbaa] dark:hover:text-[#faf3e6]'
                }`}
                title='Table view'
                aria-label='Table view'
                aria-pressed={backlogLayout === 'high-density'}
              >
                <FiList className='size-4' aria-hidden='true' /> <span className='inline'>Table view</span>
              </button>
            </div>

            {/* Toggle Sprints Sidebar button */}
            <button
              type='button'
              onClick={toggleSprintSidebar}
              className={`flex min-h-10 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition ${FOCUS_RING} ${
                showSprintSidebar
                  ? 'border-[#145b43]/50 bg-[#145b43]/10 text-[#145b43] dark:border-[#88dbb6]/40 dark:bg-[#88dbb6]/10 dark:text-[#88dbb6]'
                  : 'border-[#dfd7c8] bg-[#fcf8ef] text-[#635648] hover:border-[#145b43] hover:text-[#145b43] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#c9bbaa] dark:hover:border-[#88dbb6] dark:hover:text-[#88dbb6]'
              }`}
              title={showSprintSidebar ? 'Hide sprint sidebar' : 'Show sprint sidebar'}
              aria-label={showSprintSidebar ? 'Hide sprint sidebar' : 'Show sprint sidebar'}
              aria-pressed={showSprintSidebar}
            >
              <FiSidebar className='size-4' aria-hidden='true' />{' '}
              <span>{showSprintSidebar ? 'Hide sprints' : 'Show sprints'}</span>
            </button>

            {/* Show New Sprint here only when the sidebar (+ New Sprint) is hidden to avoid duplicate CTAs */}
            {!showSprintSidebar && (
              <button
                type='button'
                onClick={() => setCreatingSprint((prev) => !prev)}
                disabled={data.status !== 'ready' || data.partialErrors?.includes('sprints')}
                className={`flex min-h-10 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition disabled:opacity-50 ${FOCUS_RING} ${
                  creatingSprint
                    ? 'border-[#145b43]/50 bg-[#145b43]/10 text-[#145b43] dark:border-[#88dbb6]/40 dark:bg-[#88dbb6]/10 dark:text-[#88dbb6]'
                    : 'border-[#dfd7c8] bg-[#fcf8ef] text-[#635648] hover:border-[#145b43] hover:text-[#145b43] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#c9bbaa] dark:hover:border-[#88dbb6] dark:hover:text-[#88dbb6]'
                }`}
                title='New sprint'
                aria-label='New sprint'
              >
                <FiCalendar className='size-4' aria-hidden='true' /> <span>New Sprint</span>
              </button>
            )}
          </div>
        </>
      );
    }

    return null;
  }, [
    view,
    boardLayout,
    backlogLayout,
    creatingSprint,
    showSprintSidebar,
    currentBoardSprint,
    data,
    handleSwitchLayout,
    handleSwitchBacklogLayout,
    toggleSprintSidebar,
    layoutError
  ]);

  useEffect(() => {
    if (data.status !== 'ready') return;
    const key = `issueboard-scroll:${router.asPath}`;
    try {
      const raw = sessionStorage.getItem(key);
      if (!raw) return;
      const saved = JSON.parse(raw);
      sessionStorage.removeItem(key);
      requestAnimationFrame(() => {
        document
          .getElementById('issueboard-main')
          ?.scrollTo({ top: typeof saved === 'number' ? saved : saved.main, behavior: 'auto' });
        document
          .querySelector('[data-board-scroll]')
          ?.scrollTo({ top: saved.boardTop || 0, left: saved.boardLeft || 0, behavior: 'auto' });
      });
    } catch {
      /* storage unavailable */
    }
  }, [router.asPath, data.status]);
  return (
    <IssueModalContext.Provider value={setModalIssueKey}>
      <IssueboardShell
        adminEmail={adminEmail}
        currentView={view}
        currentProject={data.project}
        projects={data.projects}
        onAiChanged={() => data.reload?.()}
        title={pageTitle}
        compactMobileHeader={view === 'board' || view === 'backlog'}
        titleControl={
          view === 'board' && data.status === 'ready' ? (
            <SprintSwitcherDropdown
              sprints={data.sprints || []}
              currentSprintId={currentBoardSprint?.id}
              issues={data.issues || []}
              onSelectSprint={handleSelectSprint}
              onComplete={setCompleteTarget}
              completeDisabled={data.status !== 'ready' || data.partialErrors?.includes('workflow statuses')}
            />
          ) : view === 'backlog' && data.status === 'ready' ? (
            <>
              <span className='hidden truncate text-xl font-semibold tracking-tight text-[#302821] sm:inline dark:text-[#faf3e6]'>
                {pageTitle}
              </span>
              <Popover className='relative min-w-0 sm:hidden'>
                <PopoverButton
                  aria-label={`Switch project, current project ${data.project?.name || data.project?.key || 'unknown'}`}
                  className={`flex min-h-[44px] max-w-full min-w-0 items-center gap-1.5 rounded-xl px-1 text-left text-[17px] font-bold tracking-tight text-[#302821] dark:text-[#faf3e6] ${FOCUS_RING}`}
                >
                  <span aria-hidden='true' className='size-2 shrink-0 rounded-full bg-[#145b43] dark:bg-[#88dbb6]' />
                  <span className='truncate'>{data.project?.key || 'PORT'} Backlog</span>
                  <FiChevronDown aria-hidden='true' className='size-4 shrink-0 text-[#635648] dark:text-[#c9bbaa]' />
                </PopoverButton>
                <PopoverPanel
                  anchor='bottom start'
                  portal
                  className='z-[80] max-h-[min(24rem,65vh)] w-64 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-[#dfd7c8] bg-[#fffcf5] p-1.5 shadow-xl [--anchor-gap:6px] [--anchor-padding:12px] dark:border-[#463f37] dark:bg-[#21221f]'
                >
                  <p className='px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-[#635648] dark:text-[#c9bbaa]'>
                    Switch project
                  </p>
                  {(data.projects || []).map((project) => (
                    <Link
                      key={project.key}
                      href={workspaceHref('backlog', { project: project.key })}
                      aria-current={project.key === data.project?.key ? 'page' : undefined}
                      className={`flex min-h-[44px] items-center justify-between gap-2 rounded-lg px-3 text-sm text-[#302821] hover:bg-[#f7f1e3] dark:text-[#faf3e6] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
                    >
                      <span className='min-w-0 truncate'>{project.name || project.key}</span>
                      <span className='shrink-0 font-mono text-xs font-bold uppercase text-[#635648] dark:text-[#c9bbaa]'>
                        {project.key}
                      </span>
                    </Link>
                  ))}
                  <Link
                    href='/admin/issues?view=projects'
                    className={`mt-1 flex min-h-[44px] items-center rounded-lg border-t border-[#dfd7c8] px-3 text-xs font-semibold text-[#145b43] dark:border-[#463f37] dark:text-[#88dbb6] ${FOCUS_RING}`}
                  >
                    Manage projects
                  </Link>
                </PopoverPanel>
              </Popover>
            </>
          ) : null
        }
        breadcrumb={view === 'overview' ? 'Issueboard / Overview' : undefined}
        allProjects={allProjects}
        subtitle={view === 'board' && currentBoardSprint?.state === 'active' ? null : pageSubtitle}
        headerActions={headerActions}
        onCreate={() => handleOpenCreateModal()}
        createMenuItems={
          view === 'backlog'
            ? [
                {
                  label: 'New issue',
                  icon: FiPlus,
                  onSelect: () => handleOpenCreateModal()
                },
                {
                  label: 'New epic',
                  icon: FiZap,
                  iconClassName: 'text-[#8d422b] dark:text-[#f2b799]',
                  onSelect: () => window.dispatchEvent(new CustomEvent('issueboard:open-create-epic'))
                },
                {
                  label: 'New sprint',
                  icon: FiCalendar,
                  onSelect: () => window.dispatchEvent(new CustomEvent('issueboard:open-create-sprint'))
                }
              ]
            : null
        }
        createDisabled={
          data.status !== 'ready' ||
          !data.project ||
          (view === 'board' && isClosedSprintState(currentBoardSprint?.state))
        }
      >
        {notice && (
          <div
            role='status'
            className='mb-3 shrink-0 flex items-center justify-between rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200'
          >
            <span>{notice}</span>
            <button
              type='button'
              aria-label='Dismiss confirmation'
              onClick={() => setNotice('')}
              className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg ${FOCUS_RING}`}
            >
              <FiX />
            </button>
          </div>
        )}
        {data.status === 'ready' && data.partialErrors?.length > 0 && (
          <div
            role='alert'
            className='mb-3 shrink-0 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200'
          >
            Could not load {data.partialErrors.join(', ')}. Some information may be incomplete.{' '}
            <button type='button' onClick={data.reload} className='font-semibold underline'>
              Retry
            </button>
          </div>
        )}
        {view === 'overview' &&
          (data.status === 'loading' ? (
            <WorkspaceLoading />
          ) : data.status === 'unavailable' ? (
            <DatastoreUnavailableNotice error={data.error} onRetry={data.reload} />
          ) : data.status === 'no-projects' ? (
            <NoProjectsNotice />
          ) : (
            <Overview
              returnTo={returnTo}
              data={data}
              allProjects={allProjects}
              onCompleteSprint={setCompleteTarget}
              onNotice={setNotice}
            />
          ))}
        <CategoryEditProvider categories={data.categories || []} onChangeCategory={changeIssueCategory}>
          {view === 'backlog' && (
            <Backlog
              returnTo={returnTo}
              data={data}
              backlogLayout={backlogLayout}
              creatingSprint={creatingSprint}
              setCreatingSprint={setCreatingSprint}
              onCreateIssue={() => data.project && handleOpenCreateModal()}
              onCreateIssueModal={handleOpenCreateModal}
              onOpenSprintBoard={handleOpenSprintOnBoard}
              onCompleteSprintRequest={setCompleteTarget}
              onSwitchToTable={() => handleSwitchBacklogLayout('high-density')}
              onSwitchToEpics={() => handleSwitchBacklogLayout('epic-tree')}
              showSprintSidebar={showSprintSidebar}
              onShowSprints={() => setShowSprintSidebar(true)}
            />
          )}
          {view === 'board' && (
            <Board
              returnTo={returnTo}
              data={data}
              key={currentBoardSprint?.id || data.project?.key}
              moveIssueStatus={data.moveIssueStatus}
              setIssueWorkState={data.setIssueWorkState}
              boardLayout={boardLayout}
              selectedSprint={currentBoardSprint}
              onSelectSprint={handleSelectSprint}
              onCompleteSprint={setCompleteTarget}
            />
          )}
        </CategoryEditProvider>
        {view === 'reports' && <ReportsView project={data.project} />}
        {view === 'projects' && <ProjectsView />}
        {view === 'integrations' && <IntegrationsHealthView />}
        {view === 'settings' && data.project && (
          <ProjectSettingsView
            project={data.project}
            onProjectUpdated={data.reload}
            onCategoriesChanged={data.reload}
            onProjectArchived={() => {
              data.reload();
              router.push('/admin/issues?view=projects');
            }}
          />
        )}
        {view === 'calendar' && <CalendarView data={data} returnTo={returnTo} />}
        {completeTarget && (
          <CompleteSprintDialog
            sprint={completeTarget}
            issues={data.issues}
            sprints={data.sprints}
            onClose={() => setCompleteTarget(null)}
            onComplete={async (id, destination) => {
              await data.completeSprint(id, destination);
              setNotice(`Sprint ${completeTarget.name} completed.`);
            }}
          />
        )}
        {createOpen && data.project && (
          <CreateIssueModal
            project={data.project}
            currentView={view}
            activeSprint={
              currentBoardSprint?.state === 'active' || currentBoardSprint?.state === 'planned'
                ? currentBoardSprint
                : null
            }
            sprints={data.sprints || []}
            issues={data.issues || []}
            projectUsers={data.projectUsers || []}
            categories={data.categories || []}
            moveIssueSprint={async (issue, sprintId) => {
              const current = data.issues.find((entry) => entry.key === issue.key) || issue;
              const moved = current.sprintId === sprintId ? current : await data.moveIssueSprint(current, sprintId);
              if (moved.status?.category === 'backlog') {
                const todo =
                  data.statuses.find((entry) => entry.category === 'todo') ||
                  data.statuses.find((entry) => entry.category !== 'backlog');
                if (todo) await data.moveIssueStatus(moved, todo.id);
              }
            }}
            onCreate={data.createIssue}
            onCreated={(_, message) => setNotice(message)}
            onClose={() => setCreateOpen(false)}
            initialIssueType={createDefaults.issueType}
            initialParentId={createDefaults.parentIssueId}
            initialSprintId={createDefaults.targetSprintId}
          />
        )}
        {modalIssueKey && (
          <IssueDetailModal
            adminEmail={adminEmail}
            issueKey={modalIssueKey}
            returnTo={returnTo}
            onClose={() => setModalIssueKey(null)}
            onOpenIssue={(nextKey) => setModalIssueKey(nextKey)}
            onIssueChanged={() => data.reload?.()}
          />
        )}
      </IssueboardShell>
    </IssueModalContext.Provider>
  );
};

export default IssueboardWorkspace;
