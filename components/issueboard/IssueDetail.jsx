import Link from 'next/link';
import { useRouter } from 'next/router';
import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FiArrowLeft,
  FiCheck,
  FiChevronDown,
  FiChevronUp,
  FiDownload,
  FiEdit2,
  FiExternalLink,
  FiFileText,
  FiLayers,
  FiMoreHorizontal,
  FiPaperclip,
  FiPlus,
  FiSearch,
  FiTrash2,
  FiX
} from 'react-icons/fi';
import imageCompression from 'browser-image-compression';
import IssueboardShell, { FOCUS_RING } from './IssueboardShell';
import MarkdownEditor, { MarkdownPreview } from './MarkdownEditor';
import { getSafeIssueboardReturnTo, issueHref } from '@utils/issueboardNavigation';
import { openAdminSearch } from '@utils/admin/adminSearchData';
import {
  ACCEPTED_ATTACHMENT_MIME_TYPES,
  normalizeAttachmentMime,
  UNSUPPORTED_ATTACHMENT_MESSAGE
} from '@utils/issueboard/attachmentTypes';

// One primary action style for the whole page (forest green; mint in dark), instead of the global `.button`.
const PRIMARY_BUTTON =
  'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-[#145b43] px-4 text-sm font-semibold text-white transition hover:bg-[#104a36] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#88dbb6] dark:text-[#191a18] dark:hover:bg-[#a5e6c8]';
const SECTION_HEADING = 'text-base font-semibold text-[#302821] dark:text-[#faf3e6]';
const PRIORITY_LEVELS = ['highest', 'high', 'medium', 'low', 'lowest'];
const PRIORITY_PILL = {
  highest: 'border-rose-500/35 bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200',
  high: 'border-[#d38b30]/45 bg-[#fbf1df] text-[#6e4a12] dark:bg-[#3a2d17] dark:text-[#f2d399]',
  default: 'border-[#dfd7c8] bg-[#f7f1e3] text-[#302821] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]'
};
const isTypingTarget = (element) =>
  ['INPUT', 'TEXTAREA', 'SELECT'].includes(element?.tagName) || Boolean(element?.isContentEditable);

const undoTime = () => performance.now();

const formatBytes = (bytes) => {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const SECTION_LABELS = {
  comments: 'comments',
  subtasks: 'subtasks',
  checklist: 'checklist items',
  relationships: 'relationships',
  attachments: 'attachments',
  projects: 'projects',
  users: 'project assignees',
  labels: 'project labels'
};

// Warm paper / graphite / forest green / amber / terracotta palette (no blue/sky/cyan/purple/teal).
const getIssueTypeCapsule = (type) => {
  const normalized = (type || 'task').toLowerCase();
  if (normalized === 'bug') {
    return {
      classes:
        'border border-rose-500/35 bg-rose-50 text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-300',
      label: 'Bug'
    };
  }
  if (normalized === 'story') {
    return {
      classes:
        'border border-[#145b43]/35 bg-[#e8efe7] text-[#145b43] dark:border-[#88dbb6]/40 dark:bg-[#26332b] dark:text-[#88dbb6]',
      label: 'Story'
    };
  }
  if (normalized === 'epic') {
    return {
      classes:
        'border border-[#8d422b]/35 bg-amber-50 text-[#8d422b] dark:border-[#f2b799]/40 dark:bg-amber-950/50 dark:text-[#f2b799]',
      label: 'Epic'
    };
  }
  if (normalized === 'subtask') {
    return {
      classes:
        'border border-[#dfd7c8] bg-[#f7f1e3] text-[#635648] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#c9bbaa]',
      label: 'Subtask'
    };
  }
  return {
    classes:
      'border border-[#dfd7c8] bg-[#f7f1e3] text-[#302821] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]',
    label: capitalize(normalized)
  };
};

const capitalize = (value) => (value ? value.charAt(0).toUpperCase() + value.slice(1) : value);

const getSubtaskStatusCapsule = (status) => {
  const category = (status?.category || '').toLowerCase();
  const name = (status?.name || '').toLowerCase();

  // Done: Forest green capsule
  if (category === 'done' || name.includes('done') || name.includes('complete') || name.includes('resolved')) {
    return {
      classes:
        'border border-[#145b43]/40 bg-[#e8efe7] text-[#145b43] dark:border-[#88dbb6]/40 dark:bg-[#26332b] dark:text-[#88dbb6]',
      dot: 'bg-[#145b43] dark:bg-[#88dbb6]',
      label: status?.name || 'Done'
    };
  }

  // In Progress: Amber capsule with reduced-motion-safe pulsing dot
  if (category === 'in_progress' || name.includes('progress') || name.includes('doing') || name.includes('active')) {
    return {
      classes:
        'border border-[#d38b30]/50 bg-amber-50 text-amber-900 dark:border-[#d38b30]/50 dark:bg-amber-950/50 dark:text-amber-200',
      dot: 'bg-[#d38b30] motion-safe:animate-pulse ring-2 ring-[#d38b30]/35',
      label: status?.name || 'In Progress'
    };
  }

  // Review / QA / Testing: Terracotta capsule
  if (name.includes('review') || name.includes('test') || name.includes('qa')) {
    return {
      classes:
        'border border-[#8d422b]/40 bg-orange-50 text-[#8d422b] dark:border-[#f2b799]/40 dark:bg-orange-950/40 dark:text-[#f2b799]',
      dot: 'bg-[#8d422b] dark:bg-[#f2b799]',
      label: status?.name || 'Review'
    };
  }

  // To Do: Warm paper outline capsule
  if (category === 'todo' || name.includes('todo') || name.includes('to do') || name.includes('ready')) {
    return {
      classes:
        'border border-[#c9bbaa] bg-[#fcf8ef] text-[#302821] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]',
      dot: 'bg-[#635648] dark:bg-[#c9bbaa]',
      label: status?.name || 'To Do'
    };
  }

  // Backlog: Muted warm stone capsule
  if (category === 'backlog' || name.includes('backlog') || name.includes('triage')) {
    return {
      classes:
        'border border-[#dfd7c8] bg-[#f7f1e3] text-[#635648] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#c9bbaa]',
      dot: 'bg-[#8c7e6e] dark:bg-[#a99a89]',
      label: status?.name || 'Backlog'
    };
  }

  // Fallback
  return {
    classes:
      'border border-[#dfd7c8] bg-[#f7f1e3] text-[#302821] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]',
    dot: 'bg-[#635648] dark:bg-[#c9bbaa]',
    label: status?.name || 'Unknown'
  };
};

const jsonFetch = async (url, init) => {
  try {
    const response = await fetch(url, { ...init, headers: { Accept: 'application/json', ...(init?.headers || {}) } });
    const payload = await response.json().catch(() => null);
    if (payload?.error?.fields?.length)
      payload.error.message = payload.error.fields.map((field) => field.message).join(' ');
    return { ok: response.ok, status: response.status, payload };
  } catch {
    return {
      ok: false,
      status: 0,
      payload: { error: { message: 'Connection lost. Check your connection and try again.' } }
    };
  }
};

const IssueDetail = ({
  adminEmail,
  issueKey,
  embedded = false,
  returnTo: returnToProp,
  onClose,
  onOpenIssue,
  onIssueChanged,
  requestCloseRef
}) => {
  const router = useRouter();
  const [data, setData] = useState({ status: 'loading', issue: null, statuses: [], error: null });
  const [title, setTitle] = useState('');
  const [titleEditing, setTitleEditing] = useState(false);
  const [priority, setPriority] = useState('medium');
  const [statusId, setStatusId] = useState('');
  const [assignee, setAssignee] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [checklistId, setChecklistId] = useState(null);
  const [checklist, setChecklist] = useState([]);
  const [checklistBusy, setChecklistBusy] = useState(false);
  const [pendingChecklist, setPendingChecklist] = useState([]);
  const [checklistError, setChecklistError] = useState(null);
  const [subtasks, setSubtasks] = useState([]);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [subtaskBusy, setSubtaskBusy] = useState(false);
  const [subtaskError, setSubtaskError] = useState(null);
  const [description, setDescription] = useState('');
  const [descriptionEditing, setDescriptionEditing] = useState(false);
  const [descriptionError, setDescriptionError] = useState(null);
  const [descriptionNotice, setDescriptionNotice] = useState('');
  const [conflictIssue, setConflictIssue] = useState(null);
  const [conflictFetchFailed, setConflictFetchFailed] = useState(false);
  const [conflictRetrying, setConflictRetrying] = useState(false);
  const [propertiesOpen, setPropertiesOpen] = useState(false);
  const [issueActionsOpen, setIssueActionsOpen] = useState(false);
  const [saveNotice, setSaveNotice] = useState('');
  const [showChecklist, setShowChecklist] = useState(false);
  const [showSubtasks, setShowSubtasks] = useState(false);
  const [showAttachments, setShowAttachments] = useState(false);
  const [brokenImages, setBrokenImages] = useState(() => new Set());
  const [neighbours, setNeighbours] = useState({ previous: null, next: null });
  const [sectionErrors, setSectionErrors] = useState({});
  const [sectionsLoading, setSectionsLoading] = useState(true);
  const [confirmComment, setConfirmComment] = useState(null);
  const [commentMutation, setCommentMutation] = useState(null);
  const [commentActionError, setCommentActionError] = useState(null);
  const [deletedComments, setDeletedComments] = useState([]);
  const [commentNotice, setCommentNotice] = useState('');
  const [undoError, setUndoError] = useState(null);
  const [undoingComments, setUndoingComments] = useState([]);
  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [commentError, setCommentError] = useState(null);
  const [editingCommentId, setEditingCommentId] = useState(null);
  const [editingCommentBody, setEditingCommentBody] = useState('');
  const [savingCommentEdit, setSavingCommentEdit] = useState(false);
  const [newChecklistItem, setNewChecklistItem] = useState('');
  const [menuFor, setMenuFor] = useState(null);
  const [propertyUndo, setPropertyUndo] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [pendingRoute, setPendingRoute] = useState(null);
  const [conflictReference, setConflictReference] = useState(null);
  const [linkPickerFor, setLinkPickerFor] = useState(null);
  const [resolutionPromptFor, setResolutionPromptFor] = useState(null);
  const [relationshipOpen, setRelationshipOpen] = useState(false);
  const [relationships, setRelationships] = useState([]);
  const [relationshipType, setRelationshipType] = useState('relates_to');
  const [relationshipSearch, setRelationshipSearch] = useState('');
  const [relationshipResults, setRelationshipResults] = useState([]);
  const [relationshipBusy, setRelationshipBusy] = useState(false);
  const [relationshipSearching, setRelationshipSearching] = useState(false);
  const [relationshipSearchError, setRelationshipSearchError] = useState(null);
  const [relationshipSearchRetry, setRelationshipSearchRetry] = useState(0);
  const [relationshipError, setRelationshipError] = useState(null);
  const [attachments, setAttachments] = useState([]);
  const [previewAttachment, setPreviewAttachment] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const [uploadStats, setUploadStats] = useState(null);

  const [projects, setProjects] = useState([]);
  const [projectUsers, setProjectUsers] = useState([]);
  const [projectLabels, setProjectLabels] = useState([]);
  const [projectCategories, setProjectCategories] = useState([]);
  // Every issue in the project: feeds the Parent picker and the parent link under Relationships.
  const [projectIssues, setProjectIssues] = useState([]);
  const parentCandidates = useMemo(
    () => projectIssues.filter((entry) => entry.key !== issueKey && entry.type !== 'subtask'),
    [projectIssues, issueKey]
  );
  const [assigneePickerOpen, setAssigneePickerOpen] = useState(false);
  const [assigneeSearch, setAssigneeSearch] = useState('');
  const [labelPickerOpen, setLabelPickerOpen] = useState(false);
  const [labelSearch, setLabelSearch] = useState('');
  const skipNavigationGuard = useRef(false);
  const commentComposerRef = useRef(null);
  const undoFocusRef = useRef(null);
  const descriptionReturnFocus = useRef(false);
  const titleReturnFocus = useRef(false);
  const commentReturnFocus = useRef(null);
  const menuTriggerRef = useRef(null);
  const [undoClock, setUndoClock] = useState(0);
  const restoreFocusRef = useRef(null);
  const fileInputRef = useRef(null);
  const subtaskInputRef = useRef(null);
  const checklistInputRef = useRef(null);
  const returnTo = useMemo(
    () => getSafeIssueboardReturnTo(returnToProp ?? router.query.returnTo),
    [returnToProp, router.query.returnTo]
  );

  const loadSections = useCallback(
    async (only) => {
      setSectionsLoading(true);
      const base = `/api/issueboard/issues/${encodeURIComponent(issueKey)}`;
      const project = `/api/issueboard/projects/${encodeURIComponent(issueKey.split('-')[0])}`;
      const sources = {
        comments: [`${base}/comments`, (payload) => setComments(payload.comments)],
        subtasks: [`${base}/subtasks`, (payload) => setSubtasks(payload.subtasks)],
        checklist: [
          `${base}/checklists`,
          (payload) => {
            const checklist = payload.checklists[0];
            setChecklistId(checklist?.id || null);
            setChecklist(checklist?.items || []);
          }
        ],
        relationships: [`${base}/relationships`, (payload) => setRelationships(payload.relationships)],
        attachments: [`${base}/attachments`, (payload) => setAttachments(payload.attachments)],
        projects: ['/api/issueboard/projects', (payload) => setProjects(payload.projects)],
        users: [`${project}/users`, (payload) => setProjectUsers(payload.users || [])],
        labels: [`${project}/labels`, (payload) => setProjectLabels(payload.labels || [])],
        categories: [`${project}/categories`, (payload) => setProjectCategories(payload.categories || [])],
        parents: [
          `/api/issueboard/issues?projectKey=${encodeURIComponent(issueKey.split('-')[0])}`,
          (payload) =>
            setProjectIssues(
              (payload.issues || []).map((entry) => ({
                id: entry.id,
                key: entry.key,
                title: entry.title,
                type: entry.issueType || entry.type,
                parentIssueId: entry.parentIssueId
              }))
            )
        ]
      };
      await Promise.all(
        Object.entries(sources)
          .filter(([name]) => !only || only.includes(name))
          .map(async ([name, [url, apply]]) => {
            const result = await jsonFetch(url);
            if (result.ok && result.payload?.ok) {
              apply(result.payload);
              setSectionErrors((current) => {
                const next = { ...current };
                delete next[name];
                return next;
              });
            } else
              setSectionErrors((current) => ({
                ...current,
                [name]: result.payload?.error?.message || 'Could not load this section.'
              }));
          })
      );
      setSectionsLoading(false);
    },
    [issueKey]
  );

  const load = useCallback(async () => {
    setData((current) => ({ ...current, status: 'loading', error: null }));
    setSectionsLoading(true);
    setSectionErrors({});
    const { ok, status, payload } = await jsonFetch(`/api/issueboard/issues/${encodeURIComponent(issueKey)}`);
    if (!ok || !payload?.ok) {
      setData({
        status: status === 404 ? 'not-found' : 'unavailable',
        issue: null,
        statuses: [],
        error: payload?.error?.message || 'Issue management is temporarily unavailable.'
      });
      return;
    }
    setData({ status: 'ready', issue: payload.issue, statuses: payload.statuses, error: null });
    setTitle(payload.issue.title);
    setPriority(payload.issue.priority);
    setStatusId(payload.issue.status?.id || '');
    setAssignee(payload.issue.assignee || '');
    setDescription(payload.issue.description || '');
    try {
      const draft = sessionStorage.getItem(`issueboard-description:${issueKey}`);
      if (draft !== null && draft !== (payload.issue.description || '')) {
        setDescription(draft);
        setDescriptionEditing(true);
        setDescriptionNotice('Recovered your unsaved description. Review it before saving.');
      }
    } catch {
      /* Storage may be disabled. */
    }

    await loadSections();
  }, [issueKey, loadSections]);

  useEffect(() => {
    load();
  }, [load]);

  const postComment = async (event) => {
    event?.preventDefault();
    const body = newComment.trim();
    if (!body || newComment.length > 50000 || postingComment || sectionsLoading || sectionErrors.comments) return;
    setPostingComment(true);
    setCommentError(null);
    const { ok, payload } = await jsonFetch(`/api/issueboard/issues/${encodeURIComponent(issueKey)}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body })
    });
    if (!ok || !payload?.ok) {
      setCommentError(payload?.error?.message || 'Could not post the comment.');
      setPostingComment(false);
      return;
    }
    setComments((current) => [...current, payload.comment]);
    setNewComment((current) => (current.trim() === body ? '' : current));
    setCommentNotice('Comment posted.');
    setPostingComment(false);
  };

  const beginEditComment = (targetComment) => {
    if (savingCommentEdit || (editingCommentId && editingCommentId !== targetComment.id)) return;
    setCommentActionError(null);
    setEditingCommentId(targetComment.id);
    setEditingCommentBody(targetComment.body);
  };

  const saveCommentEdit = async () => {
    const body = editingCommentBody.trim();
    if (!body || body.length > 50000 || savingCommentEdit) return;
    setSavingCommentEdit(true);
    setCommentActionError(null);
    const { ok, payload } = await jsonFetch(`/api/issueboard/comments/${editingCommentId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body })
    });
    if (!ok || !payload?.ok) {
      setCommentActionError({
        id: editingCommentId,
        message: payload?.error?.message || 'Could not save the comment.'
      });
      setSavingCommentEdit(false);
      return;
    }
    setComments((current) => current.map((entry) => (entry.id === payload.comment.id ? payload.comment : entry)));
    commentReturnFocus.current = editingCommentId;
    setEditingCommentId(null);
    setCommentNotice('Comment saved.');
    setSavingCommentEdit(false);
  };

  const removeComment = async (commentId) => {
    if (commentMutation) return;
    setCommentMutation(commentId);
    undoFocusRef.current = commentId;
    setCommentActionError(null);
    const { ok, payload } = await jsonFetch(`/api/issueboard/comments/${commentId}`, { method: 'DELETE' });
    setCommentMutation(null);
    setConfirmComment(null);
    if (!ok || !payload?.ok) {
      commentReturnFocus.current = commentId;
      setCommentActionError({ id: commentId, message: payload?.error?.message || 'Could not delete the comment.' });
      return;
    }
    setComments((current) => current.filter((entry) => entry.id !== commentId));
    const now = undoTime();
    setUndoClock(now);
    setDeletedComments((current) => [
      ...current,
      { id: commentId, deletedAt: payload.deletedAt, expiresAt: now + 10000 }
    ]);
    setCommentNotice('Comment deleted.');
  };

  const undoComment = async (entry) => {
    if (undoingComments.includes(entry.id) || undoTime() >= entry.expiresAt) return;
    setUndoError(null);
    setUndoingComments((current) => [...current, entry.id]);
    const { ok, payload } = await jsonFetch(`/api/issueboard/comments/${entry.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deletedAt: entry.deletedAt })
    });
    setUndoingComments((current) => current.filter((id) => id !== entry.id));
    if (!ok || !payload?.ok) {
      setUndoError(payload?.error?.message || 'Could not restore the comment.');
      undoFocusRef.current = entry.id;
      return;
    }
    setDeletedComments((current) => current.filter((item) => item.id !== entry.id));
    setComments((current) =>
      [...current.filter((item) => item.id !== entry.id), payload.comment].sort(
        (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
      )
    );
    setCommentNotice('Comment restored.');
    restoreFocusRef.current = entry.id;
  };

  useEffect(() => {
    if (undoFocusRef.current && deletedComments.some((entry) => entry.id === undoFocusRef.current)) {
      document.getElementById(`undo-comment-${undoFocusRef.current}`)?.focus({ preventScroll: true });
      undoFocusRef.current = null;
    }
  }, [deletedComments, undoingComments]);

  useEffect(() => {
    if (!restoreFocusRef.current) return;
    document.getElementById(`comment-${restoreFocusRef.current}`)?.focus();
    restoreFocusRef.current = null;
  }, [comments]);

  useEffect(() => {
    if (!deletedComments.length) return undefined;
    const interval = setInterval(() => setUndoClock(performance.now()), 250);
    return () => clearInterval(interval);
  }, [deletedComments.length]);

  useEffect(() => {
    const next = deletedComments.filter((entry) => !undoingComments.includes(entry.id));
    if (!next.length) return undefined;
    const timeout = setTimeout(
      () => {
        const active = document.activeElement?.id;
        if (next.some((entry) => entry.expiresAt <= performance.now() && active === `undo-comment-${entry.id}`))
          (commentComposerRef.current?.querySelector('textarea') || commentComposerRef.current)?.focus();
        setDeletedComments((current) =>
          current.filter((entry) => undoingComments.includes(entry.id) || entry.expiresAt > performance.now())
        );
      },
      Math.max(0, Math.min(...next.map((entry) => entry.expiresAt)) - performance.now())
    );
    return () => clearTimeout(timeout);
  }, [deletedComments, undoingComments]);

  const saveChanges = async (descriptionOnly = false) => {
    if (!data.issue || saving || archiving || deleting || conflictIssue) return;
    if (descriptionOnly && (description === (data.issue.description || '') || description.length > 20000)) return;
    setSaving(true);
    setSaveError(null);
    setDescriptionError(null);
    setSaveNotice('');
    setDescriptionNotice('');
    const previous = data.issue;
    const { ok, status, payload } = await jsonFetch(`/api/issueboard/issues/${encodeURIComponent(issueKey)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: descriptionOnly ? previous.title : title,
        description: descriptionOnly ? description : previous.description || '',
        priority: descriptionOnly ? previous.priority : priority,
        assignee: descriptionOnly ? previous.assignee || null : assignee || null,
        statusId: descriptionOnly ? previous.status?.id : statusId,
        expectedUpdatedAt: previous.updatedAt
      })
    });
    if (!ok || !payload?.ok) {
      if (status === 409) {
        const latest = await jsonFetch(`/api/issueboard/issues/${encodeURIComponent(issueKey)}`);
        if (latest.ok && latest.payload?.issue) setConflictIssue(latest.payload.issue);
        else setConflictFetchFailed(true);
      }
      setSaving(false);
      const message =
        status === 409
          ? 'This issue changed elsewhere. Your draft is still here. Review the latest issue before retrying.'
          : payload?.error?.message || 'Could not save changes.';
      if (descriptionOnly) setDescriptionError(message);
      else setSaveError(message);
      return;
    }
    setSaving(false);
    setConflictIssue(null);
    setConflictFetchFailed(false);
    setData((current) => ({ ...current, issue: payload.issue }));
    onIssueChanged?.(payload.issue);
    if (descriptionOnly) {
      setDescription(payload.issue.description || '');
      descriptionReturnFocus.current = true;
      setDescriptionEditing(false);
      setDescriptionNotice('Description saved.');
    } else {
      setTitle(payload.issue.title);
      titleReturnFocus.current = titleEditing;
      setTitleEditing(false);
      setPriority(payload.issue.priority);
      setStatusId(payload.issue.status?.id || '');
      setAssignee(payload.issue.assignee || '');
      setSaveNotice('Issue details saved.');
      setConflictReference(null);
    }
  };

  const autoSaveProperty = async (patch, label, skipUndo = false) => {
    if (!data.issue || saving || archiving || deleting || conflictIssue) return;
    const previous = data.issue;
    const nextPriority = patch.priority !== undefined ? patch.priority : previous.priority;
    const nextAssignee = patch.assignee !== undefined ? patch.assignee : previous.assignee || '';
    const nextStatusId = patch.statusId !== undefined ? patch.statusId : previous.status?.id || '';
    const nextCategoryId = patch.categoryId !== undefined ? patch.categoryId : previous.categoryId || null;
    const nextCategoryObj = nextCategoryId
      ? projectCategories.find((c) => c.id === nextCategoryId) || previous.category || null
      : null;
    const nextParentIssueId = patch.parentIssueId !== undefined ? patch.parentIssueId : previous.parentIssueId || null;
    const undoPatch = {
      priority: previous.priority,
      assignee: previous.assignee || '',
      statusId: previous.status?.id || '',
      categoryId: previous.categoryId || null,
      ...(patch.parentIssueId !== undefined ? { parentIssueId: previous.parentIssueId || null } : {})
    };
    const nextStatusObj = data.statuses.find((s) => s.id === nextStatusId) || previous.status;

    // Optimistic update
    setPriority(nextPriority);
    setAssignee(nextAssignee);
    setStatusId(nextStatusId);
    setData((current) => ({
      ...current,
      issue: {
        ...current.issue,
        priority: nextPriority,
        assignee: nextAssignee || null,
        status: nextStatusObj,
        categoryId: nextCategoryId,
        category: nextCategoryObj,
        parentIssueId: nextParentIssueId
      }
    }));
    setSaving(true);
    setSaveError(null);
    setSaveNotice('');

    const { ok, status, payload } = await jsonFetch(`/api/issueboard/issues/${encodeURIComponent(issueKey)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: previous.title,
        description: previous.description || '',
        priority: nextPriority,
        assignee: nextAssignee || null,
        statusId: nextStatusId,
        ...(patch.categoryId !== undefined ? { categoryId: nextCategoryId } : {}),
        ...(patch.parentIssueId !== undefined ? { parentIssueId: nextParentIssueId } : {}),
        expectedUpdatedAt: previous.updatedAt
      })
    });
    setSaving(false);

    if (!ok || !payload?.ok) {
      // Roll back optimistic state
      setPriority(previous.priority);
      setAssignee(previous.assignee || '');
      setStatusId(previous.status?.id || '');
      setData((current) => ({ ...current, issue: previous }));
      if (status === 409) {
        const latest = await jsonFetch(`/api/issueboard/issues/${encodeURIComponent(issueKey)}`);
        if (latest.ok && latest.payload?.issue) setConflictIssue(latest.payload.issue);
        else setConflictFetchFailed(true);
      }
      setSaveError(
        status === 409
          ? 'This issue changed elsewhere. Review the latest issue before retrying.'
          : payload?.error?.message || `Could not update ${label}.`
      );
      return;
    }

    setConflictIssue(null);
    setConflictFetchFailed(false);
    setData((current) => ({ ...current, issue: payload.issue }));
    onIssueChanged?.(payload.issue);
    setPriority(payload.issue.priority);
    setStatusId(payload.issue.status?.id || '');
    setAssignee(payload.issue.assignee || '');
    // One announcement per save: the undo toast; an undo itself gets a plain confirmation.
    if (!skipUndo) {
      setPropertyUndo({ label: `${capitalize(label)} updated`, undoPatch });
    } else {
      setPropertyUndo(null);
      setSaveNotice('Change undone.');
    }
  };

  useEffect(() => {
    if (!saveNotice) return undefined;
    const t = setTimeout(() => setSaveNotice(''), 5000);
    return () => clearTimeout(t);
  }, [saveNotice]);

  useEffect(() => {
    if (!descriptionNotice) return undefined;
    const t = setTimeout(() => setDescriptionNotice(''), 5000);
    return () => clearTimeout(t);
  }, [descriptionNotice]);

  useEffect(() => {
    if (!commentNotice) return undefined;
    const t = setTimeout(() => setCommentNotice(''), 5000);
    return () => clearTimeout(t);
  }, [commentNotice]);

  useEffect(() => {
    if (!propertyUndo) return undefined;
    const t = setTimeout(() => setPropertyUndo(null), 8000);
    return () => clearTimeout(t);
  }, [propertyUndo]);

  const acceptLatestIssue = () => {
    if (!conflictIssue) return;
    const previous = data.issue;
    if (title === previous.title) setTitle(conflictIssue.title);
    if (priority === previous.priority) setPriority(conflictIssue.priority);
    if (statusId === (previous.status?.id || '')) setStatusId(conflictIssue.status?.id || '');
    if (assignee === (previous.assignee || '')) setAssignee(conflictIssue.assignee || '');
    if (description === (previous.description || '')) setDescription(conflictIssue.description || '');
    setData((current) => ({ ...current, issue: conflictIssue }));
    setConflictReference(conflictIssue);
    setConflictIssue(null);
    setDescriptionError(null);
    setSaveError(null);
    setSaveNotice('Latest issue loaded. Review your draft, then save again.');
  };

  const dirtyDescription = description !== (data.issue?.description || '');
  const dirtyTitle = Boolean(data.issue && title !== data.issue.title);
  const dirtyProperties = dirtyTitle;
  useEffect(() => {
    if (data.status !== 'ready') return;
    try {
      const key = `issueboard-description:${issueKey}`;
      if (dirtyDescription) sessionStorage.setItem(key, description);
      else sessionStorage.removeItem(key);
    } catch {
      /* Storage may be disabled. */
    }
  }, [data.status, dirtyDescription, description, issueKey]);

  const hasDraft = Boolean(data.issue && (dirtyDescription || dirtyTitle || newComment.trim() || editingCommentId));
  useEffect(() => {
    if (!hasDraft) return undefined;
    const beforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    const routeChange = (url) => {
      if (skipNavigationGuard.current || url === router.asPath) return;
      setPendingRoute(url);
      router.events.emit('routeChangeError');
      throw 'Navigation cancelled';
    };
    window.addEventListener('beforeunload', beforeUnload);
    router.events.on('routeChangeStart', routeChange);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      router.events.off('routeChangeStart', routeChange);
    };
  }, [hasDraft, router]);

  useEffect(() => {
    // E edit description · S status · P priority · A assignee · J/K next/previous issue.
    const onShortcut = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return;
      if (isTypingTarget(document.activeElement) || data.status !== 'ready') return;
      if (embedded) {
        if (document.querySelectorAll('[role="dialog"]').length > 1) return;
      } else if (document.querySelector('[role="dialog"]')) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 'e' && !descriptionEditing) {
        event.preventDefault();
        setDescriptionNotice('');
        setDescriptionError(null);
        setDescriptionEditing(true);
      } else if (key === 's' || key === 'p') {
        event.preventDefault();
        document.getElementById(key === 's' ? 'issue-sidebar-status-select' : 'issue-sidebar-priority-select')?.focus();
        setPropertiesOpen(true);
      } else if (key === 'a') {
        event.preventDefault();
        setPropertiesOpen(true);
        setLabelPickerOpen(false);
        setAssigneePickerOpen(true);
      } else if ((key === 'j' || key === 'k') && neighbours[key === 'j' ? 'next' : 'previous']) {
        event.preventDefault();
        const targetKey = neighbours[key === 'j' ? 'next' : 'previous'];
        if (onOpenIssue) {
          if (hasDraft) setPendingRoute({ kind: 'open', issueKey: targetKey });
          else onOpenIssue(targetKey);
        } else {
          router.push(issueHref(targetKey, returnTo)).catch(() => {});
        }
      }
    };
    document.addEventListener('keydown', onShortcut);
    return () => document.removeEventListener('keydown', onShortcut);
  }, [descriptionEditing, data.status, embedded, hasDraft, neighbours, onOpenIssue, returnTo, router]);

  // Previous/next issue in the same project (by number) for the J/K shortcuts and the header chevrons.
  useEffect(() => {
    if (data.status !== 'ready') return undefined;
    const controller = new AbortController();
    const projectKey = issueKey.split('-')[0];
    fetch(`/api/issueboard/issues?projectKey=${encodeURIComponent(projectKey)}`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        const keys = (payload?.issues || [])
          .filter((item) => !item.archivedAt)
          .sort((a, b) => a.issueNumber - b.issueNumber)
          .map((item) => item.key);
        const index = keys.indexOf(issueKey);
        if (index === -1) return;
        setNeighbours({ previous: keys[index - 1] || null, next: keys[index + 1] || null });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [data.status, issueKey]);

  // Fresh sections (opened from the "add" row) take focus so typing can start straight away.
  useEffect(() => {
    if (showChecklist) checklistInputRef.current?.focus();
  }, [showChecklist]);
  useEffect(() => {
    if (showSubtasks) subtaskInputRef.current?.focus();
  }, [showSubtasks]);

  useEffect(() => {
    if (!titleEditing && titleReturnFocus.current) {
      document.getElementById('edit-issue-title')?.focus();
      titleReturnFocus.current = false;
    }
  }, [titleEditing]);

  useEffect(() => {
    if (!descriptionEditing && descriptionReturnFocus.current) {
      document.getElementById('edit-issue-description')?.focus();
      descriptionReturnFocus.current = false;
    }
  }, [descriptionEditing]);

  useEffect(() => {
    if (!editingCommentId && !confirmComment && commentReturnFocus.current) {
      document.getElementById(`edit-comment-${commentReturnFocus.current}`)?.focus();
      commentReturnFocus.current = null;
    }
  }, [editingCommentId, confirmComment]);

  const resetDetails = () => {
    setTitle(data.issue.title);
    setPriority(data.issue.priority);
    setStatusId(data.issue.status?.id || '');
    setAssignee(data.issue.assignee || '');
    setTitleEditing(false);
    setSaveError(null);
    setSaveNotice('Unsaved details discarded.');
  };

  const selectedAssignees = useMemo(() => {
    if (!assignee) return [];
    return assignee
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }, [assignee]);

  const toggleAssignee = (name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const next = selectedAssignees.includes(trimmed)
      ? selectedAssignees.filter((a) => a !== trimmed)
      : [...selectedAssignees, trimmed];
    if (!saving) autoSaveProperty({ assignee: next.join(', ') }, 'assignee');
  };

  const removeAssignee = (name) => {
    const next = selectedAssignees.filter((a) => a !== name.trim());
    if (!saving) autoSaveProperty({ assignee: next.join(', ') }, 'assignee');
  };

  const availableUsers = useMemo(() => {
    const list = [...projectUsers];
    selectedAssignees.forEach((name) => {
      if (!list.some((u) => u.name.toLowerCase() === name.toLowerCase())) {
        list.push({ name, email: `${name.toLowerCase().replace(/\s+/g, '.')}@example.com` });
      }
    });
    return list;
  }, [projectUsers, selectedAssignees]);

  const [newLabelName, setNewLabelName] = useState('');
  const [labelBusy, setLabelBusy] = useState(false);
  const [labelError, setLabelError] = useState(null);

  const addLabelWithName = async (nameInput) => {
    const name = (nameInput || newLabelName).trim();
    if (!name || labelBusy) return;
    setLabelBusy(true);
    setLabelError(null);
    const { ok, payload } = await jsonFetch(`/api/issueboard/issues/${encodeURIComponent(issueKey)}/labels`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    });
    if (!ok || !payload?.ok) {
      setLabelError(payload?.error?.message || 'Could not add the label.');
      setLabelBusy(false);
      return;
    }
    setData((current) => ({ ...current, issue: { ...current.issue, labels: payload.labels } }));
    setProjectLabels((prev) => {
      if (prev.some((p) => p.name.toLowerCase() === name.toLowerCase())) return prev;
      return [...prev, { id: name, name, backgroundColor: '#145b43', textColor: '#faf3e6' }];
    });
    setNewLabelName('');
    setLabelSearch('');
    setLabelBusy(false);
  };

  const addLabel = (event) => {
    event.preventDefault();
    addLabelWithName(newLabelName);
  };

  const removeLabel = async (labelId) => {
    if (labelBusy) return;
    setLabelBusy(true);
    setLabelError(null);
    const { ok, payload } = await jsonFetch(
      `/api/issueboard/issues/${encodeURIComponent(issueKey)}/labels/${labelId}`,
      { method: 'DELETE' }
    );
    setLabelBusy(false);
    if (!ok || !payload?.ok) {
      setLabelError(payload?.error?.message || 'Could not remove the label.');
      return;
    }
    setData((current) => ({ ...current, issue: { ...current.issue, labels: payload.labels } }));
  };

  const toggleLabel = async (projectLabel) => {
    if (labelBusy) return;
    const existing = issue.labels?.find(
      (l) => l.id === projectLabel.id || l.name.toLowerCase() === projectLabel.name.toLowerCase()
    );
    if (existing) {
      await removeLabel(existing.id);
    } else {
      await addLabelWithName(projectLabel.name);
    }
  };

  useEffect(() => {
    if (!assigneePickerOpen && !labelPickerOpen && !menuFor && !issueActionsOpen) return;
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return;
      setAssigneePickerOpen(false);
      setLabelPickerOpen(false);
      setMenuFor(null);
      setIssueActionsOpen(false);
      const trigger = menuTriggerRef.current;
      if (trigger?.isConnected) trigger.focus();
      else document.getElementById(assigneePickerOpen ? 'assignee-picker-trigger' : 'label-picker-trigger')?.focus();
    };
    document.addEventListener('keydown', closeOnEscape);
    const handleClickOutside = (e) => {
      if (!e.target.closest('.picker-container')) {
        setAssigneePickerOpen(false);
        setLabelPickerOpen(false);
        setIssueActionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [assigneePickerOpen, labelPickerOpen, menuFor, issueActionsOpen]);

  useEffect(() => {
    if (issueActionsOpen) document.querySelector('#issue-actions-menu [role="menuitem"]:not(:disabled)')?.focus();
  }, [issueActionsOpen]);

  useEffect(() => {
    if (!relationshipOpen) return undefined;
    let active = true;
    setRelationshipSearching(true);
    setRelationshipSearchError(null);
    setRelationshipResults([]);
    const timeout = setTimeout(async () => {
      const { ok, payload } = await jsonFetch(
        `/api/issueboard/issues/${encodeURIComponent(issueKey)}/search-related?q=${encodeURIComponent(relationshipSearch)}`
      );
      if (!active) return;
      if (ok && payload?.ok) setRelationshipResults(payload.results);
      else setRelationshipSearchError(payload?.error?.message || 'Could not search issues.');
      setRelationshipSearching(false);
    }, 250);
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [relationshipSearch, relationshipOpen, issueKey, relationshipSearchRetry]);

  const addRelationship = async (targetIssueKey) => {
    setRelationshipBusy(true);
    setRelationshipError(null);
    const { ok, payload } = await jsonFetch(`/api/issueboard/issues/${encodeURIComponent(issueKey)}/relationships`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetIssueKey, relationshipType })
    });
    setRelationshipBusy(false);
    if (!ok || !payload?.ok) {
      setRelationshipError(payload?.error?.message || 'Could not create the relationship.');
      return;
    }
    setRelationships(payload.relationships);
    setRelationshipSearch('');
    setRelationshipResults([]);
    setRelationshipOpen(false);
  };

  const removeRelationship = async (relationshipId) => {
    setRelationshipError(null);
    const previous = relationships;
    setRelationships((current) => current.filter((entry) => entry.id !== relationshipId));
    const { ok, payload } = await jsonFetch(`/api/issueboard/relationships/${relationshipId}`, { method: 'DELETE' });
    if (!ok || !payload?.ok) {
      setRelationships(previous);
      setRelationshipError(payload?.error?.message || 'Could not remove the relationship.');
    }
  };

  const uploadAttachment = async (file) => {
    if (uploading) return;
    setUploadError(null);
    setUploadStats(null);

    const isImg = Boolean(file.type?.startsWith('image/'));
    const maxBytes = isImg ? 5 * 1024 * 1024 : 10 * 1024 * 1024;
    if (file.size > maxBytes) {
      setUploadError(isImg ? 'Images must be 5 MB or smaller.' : 'Documents and files must be 10 MB or smaller.');
      return;
    }

    setUploading(true);
    try {
      let uploadBlob = file;
      const canCompress =
        isImg && ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) && file.size > 1.5 * 1024 * 1024;

      if (canCompress) {
        try {
          const compressed = await imageCompression(file, {
            maxSizeMB: 4.5,
            maxWidthOrHeight: 2560,
            useWebWorker: true,
            fileType: file.type
          });
          if (compressed && compressed.size < file.size) {
            uploadBlob = compressed;
            setUploadStats({ originalSize: file.size, compressedSize: compressed.size });
          }
        } catch {
          // Compression fallback to original
        }
      }

      const mime = normalizeAttachmentMime(uploadBlob.type || file.type, file.name);
      if (!ACCEPTED_ATTACHMENT_MIME_TYPES.includes(mime)) {
        setUploadError(UNSUPPORTED_ATTACHMENT_MESSAGE);
        return;
      }
      const authResult = await jsonFetch(`/api/issueboard/issues/${encodeURIComponent(issueKey)}/attachments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          originalFilename: file.name,
          mimeType: mime,
          byteSize: uploadBlob.size
        })
      });
      if (!authResult.ok || !authResult.payload?.ok) {
        setUploadError(authResult.payload?.error?.message || 'Could not authorize the upload.');
        return;
      }
      const { attachmentId, signedUrl } = authResult.payload;

      const putResponse = await fetch(signedUrl, {
        method: 'PUT',
        headers: { 'Content-Type': mime },
        body: uploadBlob
      });
      if (!putResponse.ok) {
        setUploadError('The upload did not complete. Try again.');
        return;
      }

      const finalizeResult = await jsonFetch(
        `/api/issueboard/issues/${encodeURIComponent(issueKey)}/attachments/${attachmentId}/finalize`,
        { method: 'POST' }
      );
      if (!finalizeResult.ok || !finalizeResult.payload?.ok) {
        setUploadError(finalizeResult.payload?.error?.message || 'The attachment could not be verified after upload.');
        return;
      }

      const listResult = await jsonFetch(`/api/issueboard/issues/${encodeURIComponent(issueKey)}/attachments`);
      if (listResult.ok && listResult.payload?.ok) setAttachments(listResult.payload.attachments);
    } catch {
      setUploadError('Could not upload that attachment.');
    } finally {
      setUploading(false);
    }
  };

  const removeAttachment = (attachmentId, displayName) => {
    setConfirmDialog({
      title: 'Delete attachment?',
      message: `Remove "${displayName || 'this attachment'}" from ${issueKey}? This cannot be undone.`,
      confirmLabel: 'Delete attachment',
      onConfirm: async () => {
        setConfirmDialog(null);
        setUploadError(null);
        const previous = attachments;
        setAttachments((current) => current.filter((entry) => entry.id !== attachmentId));
        const { ok, payload } = await jsonFetch(
          `/api/issueboard/issues/${encodeURIComponent(issueKey)}/attachments/${attachmentId}`,
          { method: 'DELETE' }
        );
        if (!ok || !payload?.ok) {
          setAttachments(previous);
          setUploadError(payload?.error?.message || 'Could not delete the attachment.');
        }
      }
    });
  };

  const [archiving, setArchiving] = useState(false);
  const setArchived = async (archived, skipUndo = false) => {
    if (!data.issue || saving) return;
    setArchiving(true);
    setSaveError(null);
    const { ok, payload } = await jsonFetch(`/api/issueboard/issues/${encodeURIComponent(issueKey)}/archive`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ archived })
    });
    if (!ok || !payload?.ok) {
      setSaveError(payload?.error?.message || 'Could not update the archived state.');
      setArchiving(false);
      return;
    }
    if (payload.issue) {
      setData((current) => ({ ...current, issue: payload.issue }));
      onIssueChanged?.(payload.issue);
    }
    setArchiving(false);
    if (skipUndo) {
      setPropertyUndo(null);
      setSaveNotice(archived ? 'Issue archived again.' : 'Issue restored.');
    } else {
      setPropertyUndo({
        label: archived ? 'Issue archived' : 'Issue restored',
        onUndo: () => setArchived(!archived, true)
      });
    }
  };
  const toggleArchived = () => {
    if (!data.issue || archiving) return;
    setArchived(!data.issue.archivedAt);
  };

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const deleteIssue = async () => {
    if (!data.issue || deleting || saving) return;
    setDeleting(true);
    setSaveError(null);
    const { ok, payload } = await jsonFetch(`/api/issueboard/issues/${encodeURIComponent(issueKey)}`, {
      method: 'DELETE'
    });
    if (!ok || !payload?.ok) {
      setSaveError(payload?.error?.message || 'Could not delete the issue.');
      setDeleting(false);
      setConfirmingDelete(false);
      return;
    }
    skipNavigationGuard.current = true;
    try {
      sessionStorage.removeItem(`issueboard-description:${issueKey}`);
    } catch {
      /* Storage may be disabled. */
    }
    onIssueChanged?.(null);
    if (embedded && onClose) {
      onClose();
      return;
    }
    router.push(returnTo).catch(() => {
      skipNavigationGuard.current = false;
    });
  };

  const issue = data.issue;
  const parentIssue = issue?.parentIssueId
    ? projectIssues.find((entry) => entry.id === issue.parentIssueId) || null
    : null;
  const openLinkedIssue = (nextKey, event) => {
    if (!onOpenIssue) return;
    if (event && (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)) return;
    event?.preventDefault();
    if (hasDraft) setPendingRoute({ kind: 'open', issueKey: nextKey });
    else onOpenIssue(nextKey);
  };
  const closeIssue = () => {
    if (embedded && onClose) {
      if (hasDraft) setPendingRoute({ kind: 'close' });
      else onClose();
      return;
    }
    router.push(returnTo).catch(() => {});
  };
  useEffect(() => {
    if (!requestCloseRef) return undefined;
    requestCloseRef.current = () => {
      if (hasDraft) setPendingRoute({ kind: 'close' });
      else onClose?.();
    };
    return () => {
      requestCloseRef.current = null;
    };
  }, [hasDraft, onClose, requestCloseRef]);
  const reloadSubtasks = async () => {
    const { ok, payload } = await jsonFetch(`/api/issueboard/issues/${encodeURIComponent(issueKey)}/subtasks`);
    if (ok && payload?.ok) setSubtasks(payload.subtasks);
  };
  const setChecklistCompletion = async (id, isComplete) => {
    if (checklistBusy || pendingChecklist.length) return;
    setPendingChecklist((current) => [...current, id]);
    const target = checklist.find((item) => item.id === id);
    setChecklist((items) => items.map((item) => (item.id === id ? { ...item, isComplete } : item)));
    setChecklistError(null);
    const { ok, payload } = await jsonFetch(`/api/issueboard/checklist-items/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isComplete })
    });
    setPendingChecklist((current) => current.filter((entry) => entry !== id));
    if (!ok || !payload?.ok) {
      setChecklist((items) => items.map((item) => (item.id === id ? { ...item, isComplete: !isComplete } : item)));
      setChecklistError(payload?.error?.message || 'Could not update the checklist item.');
      return;
    }
    if (target?.linkedSubtaskId) reloadSubtasks();
    onIssueChanged?.();
  };
  const deleteChecklistItem = (id) => {
    if (checklistBusy || pendingChecklist.length) return;
    setMenuFor(null);
    setConfirmDialog({
      title: 'Delete checklist item?',
      message: 'Remove this checklist item? This cannot be undone.',
      confirmLabel: 'Delete item',
      onConfirm: async () => {
        setConfirmDialog(null);
        setChecklistBusy(true);
        setChecklistError(null);
        const { ok, payload } = await jsonFetch(`/api/issueboard/checklist-items/${id}`, { method: 'DELETE' });
        setChecklistBusy(false);
        if (!ok || !payload?.ok) {
          setChecklistError(payload?.error?.message || 'Could not delete the checklist item.');
          return;
        }
        setChecklist((items) => items.filter((item) => item.id !== id));
      }
    });
  };
  const createSubtask = async (title) => {
    setSubtaskError(null);
    setSubtaskBusy(true);
    const todoStatus = data.statuses.find(
      (s) => s.category === 'todo' || s.name?.toLowerCase() === 'to do' || s.name?.toLowerCase() === 'todo'
    );
    const { ok, payload } = await jsonFetch('/api/issueboard/issues', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectKey: issueKey.split('-')[0],
        issueType: 'task',
        title,
        description: '',
        priority: 'medium',
        parentIssueId: issue.id,
        statusId: todoStatus?.id
      })
    });
    setSubtaskBusy(false);
    if (!ok || !payload?.ok) {
      setSubtaskError(payload?.error?.message || 'Could not create the subtask.');
      return;
    }
    let createdSubtask = payload.issue;
    if (issue.sprintId) {
      const sprintResult = await jsonFetch(`/api/issueboard/issues/${createdSubtask.key}/sprint`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sprintId: issue.sprintId })
      });
      if (sprintResult.ok && sprintResult.payload?.ok) createdSubtask = sprintResult.payload.issue;
      else setSubtaskError(`${createdSubtask.key} was created, but could not be added to the parent's sprint.`);
    }
    setSubtasks((items) => [...items, createdSubtask]);
    setMenuFor(null);
    setNewSubtaskTitle('');
    setTimeout(() => {
      subtaskInputRef.current?.focus();
    }, 0);
  };

  const submitNewSubtask = (event) => {
    event.preventDefault();
    const title = newSubtaskTitle.trim();
    if (!title || subtaskBusy) return;
    createSubtask(title);
  };

  const createLinkedSubtaskFromItem = async (itemId) => {
    if (checklistBusy || pendingChecklist.length) return;
    setMenuFor(null);
    setChecklistError(null);
    setChecklistBusy(true);
    const { ok, payload } = await jsonFetch(`/api/issueboard/checklist-items/${itemId}/subtask`, { method: 'POST' });
    setChecklistBusy(false);
    if (!ok || !payload?.ok) {
      setChecklistError(payload?.error?.message || 'Could not create a linked subtask.');
      return;
    }
    setChecklist((items) =>
      items.map((item) =>
        item.id === itemId
          ? {
              ...item,
              linkedSubtaskId: payload.issue.id,
              linkedSubtask: {
                key: payload.issue.key,
                title: payload.issue.title,
                statusCategory: payload.issue.status?.category ?? null
              }
            }
          : item
      )
    );
    setSubtasks((items) => [...items, payload.issue]);
  };

  const linkExistingSubtaskToItem = async (itemId, subtaskKey, resolution) => {
    if (checklistBusy || pendingChecklist.length) return;
    setChecklistBusy(true);
    setChecklistError(null);
    const { ok, payload } = await jsonFetch(`/api/issueboard/checklist-items/${itemId}/subtask`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(resolution ? { subtaskKey, resolution } : { subtaskKey })
    });
    setChecklistBusy(false);
    if (!ok || !payload?.ok) {
      if (payload?.error?.code === 'RESOLUTION_REQUIRED') {
        setResolutionPromptFor({ itemId, subtaskKey });
        return;
      }
      setChecklistError(payload?.error?.message || 'Could not link the subtask.');
      return;
    }
    setChecklist((items) => items.map((item) => (item.id === itemId ? payload.item : item)));
    setResolutionPromptFor(null);
    setLinkPickerFor(null);
    if (resolution === 'checklist') reloadSubtasks();
  };

  const unlinkSubtaskFromItem = async (itemId) => {
    if (checklistBusy || pendingChecklist.length) return;
    setChecklistBusy(true);
    setMenuFor(null);
    setChecklistError(null);
    const { ok, payload } = await jsonFetch(`/api/issueboard/checklist-items/${itemId}/subtask`, {
      method: 'DELETE'
    });
    setChecklistBusy(false);
    if (!ok || !payload?.ok) {
      setChecklistError(payload?.error?.message || 'Could not unlink the subtask.');
      return;
    }
    setChecklist((items) => items.map((item) => (item.id === itemId ? payload.item : item)));
  };
  const addChecklistItem = async () => {
    const body = newChecklistItem.trim();
    if (!body || checklistBusy || pendingChecklist.length) return;
    setChecklistBusy(true);
    setChecklistError(null);
    let targetChecklistId = checklistId;
    if (!targetChecklistId) {
      const created = await jsonFetch(`/api/issueboard/issues/${encodeURIComponent(issueKey)}/checklists`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Checklist' })
      });
      if (!created.ok || !created.payload?.ok) {
        setChecklistError(created.payload?.error?.message || 'Could not create the checklist.');
        setChecklistBusy(false);
        return;
      }
      targetChecklistId = created.payload.checklist.id;
      setChecklistId(targetChecklistId);
    }
    const { ok, payload } = await jsonFetch(`/api/issueboard/checklists/${targetChecklistId}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body })
    });
    setChecklistBusy(false);
    if (!ok || !payload?.ok) {
      setChecklistError(payload?.error?.message || 'Could not add the checklist item.');
      return;
    }
    setChecklist((items) => [...items, payload.item]);
    setNewChecklistItem('');
    setTimeout(() => {
      checklistInputRef.current?.focus();
    }, 0);
  };
  const beginIssueEdit = () => {
    setDescriptionNotice('');
    setDescriptionError(null);
    setDescriptionEditing(true);
  };
  const cancelDescriptionEdit = () => {
    try {
      sessionStorage.removeItem(`issueboard-description:${issueKey}`);
    } catch {
      /* Storage may be disabled. */
    }
    setDescription(data.issue?.description || '');
    setDescriptionError(null);
    descriptionReturnFocus.current = true;
    setDescriptionEditing(false);
  };
  const projectKey = issueKey.split('-')[0];
  // Until the project list arrives, show the key's project rather than "No project".
  const currentProject =
    projects.find((project) => project.key === projectKey) ||
    (projects.length ? null : { key: projectKey, name: projectKey });
  const sortedLabels = [...(data.issue?.labels || [])].sort((a, b) => a.name.localeCompare(b.name));
  const checklistVisible = checklist.length > 0 || showChecklist;
  const subtasksVisible = subtasks.length > 0 || showSubtasks;
  const attachmentsVisible = attachments.length > 0 || showAttachments || uploading || Boolean(uploadError);

  const renderFrame = (content, shellProps = {}) =>
    embedded ? (
      <div className='min-w-0'>{content}</div>
    ) : (
      <IssueboardShell
        adminEmail={adminEmail}
        currentView=''
        currentProject={currentProject}
        projects={projects}
        title={issueKey}
        {...shellProps}
      >
        {content}
      </IssueboardShell>
    );

  if (data.status === 'loading') {
    return renderFrame(
      <>
        <div aria-hidden='true' className='animate-pulse motion-reduce:animate-none'>
          <div className='h-11 w-40 rounded-lg bg-[#f7f1e3] dark:bg-[#21221f]' />
          <div
            className={`mt-6 grid gap-6 ${embedded ? 'lg:grid-cols-[minmax(0,1.7fr)_19rem]' : 'xl:grid-cols-[minmax(0,1.7fr)_20rem]'}`}
          >
            <div className='space-y-4'>
              <div className='h-9 w-3/4 rounded-lg bg-[#f7f1e3] dark:bg-[#21221f]' />
              <div className='flex gap-2'>
                <div className='h-11 w-32 rounded-full bg-[#f7f1e3] dark:bg-[#21221f]' />
                <div className='h-11 w-28 rounded-full bg-[#f7f1e3] dark:bg-[#21221f]' />
              </div>
              <div className='h-48 rounded-2xl bg-[#f7f1e3] dark:bg-[#21221f]' />
            </div>
            <div
              className={`hidden h-72 rounded-2xl bg-[#f7f1e3] dark:bg-[#21221f] ${embedded ? 'lg:block' : 'xl:block'}`}
            />
          </div>
        </div>
        <p role='status' className='sr-only'>
          Loading issue {issueKey}…
        </p>
      </>
    );
  }

  if (data.status === 'not-found') {
    return renderFrame(
      <div className='rounded-2xl border border-dashed border-[#dfd7c8] bg-[#fcf8ef] p-7 text-center dark:border-[#463f37] dark:bg-[#21221f]'>
        <h2 className='font-bold text-[#302821] dark:text-[#faf3e6]'>Issue not found</h2>
        <p className='mt-1 text-sm text-[#635648] dark:text-[#c9bbaa]'>{issueKey} does not exist or was deleted.</p>
        <div className='mt-4 flex flex-wrap justify-center gap-2'>
          <button type='button' onClick={closeIssue} className={`${PRIMARY_BUTTON} ${FOCUS_RING}`}>
            <FiArrowLeft aria-hidden='true' /> {embedded ? 'Close' : 'Back to board'}
          </button>
          {!embedded && (
            <button
              type='button'
              onClick={openAdminSearch}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#dfd7c8] px-4 text-sm font-semibold text-[#302821] hover:bg-[#f7f1e3] dark:border-[#463f37] dark:text-[#faf3e6] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
            >
              <FiSearch aria-hidden='true' /> Search issues
            </button>
          )}
        </div>
      </div>
    );
  }

  if (data.status === 'unavailable') {
    return renderFrame(
      <div
        role='alert'
        className='rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
      >
        <strong className='block'>Issue management is temporarily unavailable</strong>
        <p className='mt-1 text-sm leading-5'>{data.error}</p>
        <button type='button' className={`${PRIMARY_BUTTON} mt-3 min-h-11 ${FOCUS_RING}`} onClick={load}>
          Try again
        </button>
      </div>
    );
  }

  return renderFrame(
    <>
      {Object.keys(sectionErrors).length > 0 && (
        <div
          role='alert'
          className='mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200'
        >
          Could not load{' '}
          {Object.keys(sectionErrors)
            .map((name) => SECTION_LABELS[name] || name)
            .join(', ')}
          . Some information may be missing.{' '}
          <button
            type='button'
            disabled={sectionsLoading}
            onClick={() => loadSections(Object.keys(sectionErrors))}
            className={`ml-2 min-h-11 font-semibold underline ${FOCUS_RING}`}
          >
            Retry
          </button>
        </div>
      )}
      {sectionsLoading && (
        <p role='status' className='mb-2 text-xs text-[#635648] dark:text-[#c9bbaa]'>
          Loading related issue details…
        </p>
      )}
      {conflictFetchFailed && !conflictIssue && (
        <div
          role='alert'
          className='mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
        >
          Could not retrieve the latest issue. Your draft is preserved.{' '}
          <button
            type='button'
            disabled={conflictRetrying}
            className={`min-h-11 font-semibold underline ${FOCUS_RING}`}
            onClick={async () => {
              setConflictRetrying(true);
              const latest = await jsonFetch(`/api/issueboard/issues/${encodeURIComponent(issueKey)}`);
              if (latest.ok && latest.payload?.issue) {
                setConflictIssue(latest.payload.issue);
                setConflictFetchFailed(false);
              }
              setConflictRetrying(false);
            }}
          >
            {conflictRetrying ? 'Loading…' : 'Retry loading latest issue'}
          </button>
        </div>
      )}
      {conflictIssue && (
        <section
          role='alert'
          className='mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100'
          aria-label='Issue update conflict'
        >
          <h2 className='font-semibold'>The issue was updated elsewhere</h2>
          <p className='mt-1'>Review the saved version below. Your draft will remain available.</p>
          <details className='mt-3'>
            <summary className='cursor-pointer font-semibold'>View latest saved issue</summary>
            <p className='mt-2 font-semibold'>{conflictIssue.title}</p>
            <p>
              {conflictIssue.status?.name} · {capitalize(conflictIssue.priority)} ·{' '}
              {conflictIssue.assignee || 'Unassigned'}
            </p>
            <MarkdownPreview>{conflictIssue.description}</MarkdownPreview>
          </details>
          <button type='button' onClick={acceptLatestIssue} className={`${PRIMARY_BUTTON} mt-3 min-h-11 ${FOCUS_RING}`}>
            Keep draft and review latest
          </button>
        </section>
      )}
      {conflictReference && !conflictIssue && (
        <section
          aria-label='Latest saved issue reference'
          className='mb-4 rounded-xl border border-[#dfd7c8] bg-[#f7f1e3] p-3 text-sm text-[#302821] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]'
        >
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <span className='font-semibold'>Reference: latest saved version loaded</span>
            <button
              type='button'
              onClick={() => setConflictReference(null)}
              className={`min-h-11 rounded-lg px-2 text-xs font-semibold text-[#635648] hover:text-[#302821] dark:text-[#c9bbaa] dark:hover:text-[#faf3e6] ${FOCUS_RING}`}
            >
              Dismiss
            </button>
          </div>
          <details className='mt-1'>
            <summary className='cursor-pointer text-xs font-semibold text-[#145b43] dark:text-[#88dbb6]'>
              Compare with latest saved snapshot
            </summary>
            <div className='mt-2 space-y-1 text-xs'>
              <p className='font-semibold'>{conflictReference.title}</p>
              <p className='text-[#635648] dark:text-[#c9bbaa]'>
                {conflictReference.status?.name} · {capitalize(conflictReference.priority)} ·{' '}
                {conflictReference.assignee || 'Unassigned'}
              </p>
              <MarkdownPreview compact>{conflictReference.description}</MarkdownPreview>
            </div>
          </details>
        </section>
      )}
      {/* Top Header & Command Bar */}
      <div className='mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-[#dfd7c8] pb-3 sm:mb-4 sm:gap-3 sm:pb-4 dark:border-[#463f37]'>
        <div className='flex flex-wrap items-center gap-2'>
          {!embedded && (
            <button
              type='button'
              onClick={closeIssue}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-3 py-1.5 text-xs font-semibold text-[#302821] shadow-sm transition hover:bg-[#f7f1e3] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
            >
              <FiArrowLeft className='size-3.5' aria-hidden='true' />{' '}
              {returnTo.startsWith('/admin/issues/') ? 'Back to issue' : 'Back to board'}
            </button>
          )}
          <span
            className={`inline-flex h-6 items-center rounded-full px-2.5 text-xs font-semibold ${getIssueTypeCapsule(issue.type).classes}`}
          >
            {getIssueTypeCapsule(issue.type).label}
          </span>
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          {saveError && (
            <span role='alert' className='basis-full text-sm text-rose-700 dark:text-rose-300'>
              {saveError}
            </span>
          )}
          {(neighbours.previous || neighbours.next) && (
            <div className='flex items-center gap-1'>
              {[
                ['previous', 'Previous issue', 'K', FiChevronUp],
                ['next', 'Next issue', 'J', FiChevronDown]
              ].map(([direction, label, shortcut, Icon]) => (
                <button
                  key={direction}
                  type='button'
                  disabled={!neighbours[direction]}
                  onClick={() =>
                    openLinkedIssue(neighbours[direction]) ||
                    (!onOpenIssue && router.push(issueHref(neighbours[direction], returnTo)).catch(() => {}))
                  }
                  aria-label={`${label}${neighbours[direction] ? ` (${neighbours[direction]})` : ''}`}
                  aria-keyshortcuts={shortcut}
                  title={`${label} · ${shortcut}`}
                  className={`grid size-11 place-items-center rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] text-[#302821] hover:bg-[#f7f1e3] disabled:opacity-40 dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
                >
                  <Icon aria-hidden='true' />
                </button>
              ))}
            </div>
          )}
          <div className='relative picker-container'>
            <button
              type='button'
              aria-haspopup='menu'
              aria-expanded={issueActionsOpen}
              aria-label='Issue actions'
              onClick={(event) => {
                menuTriggerRef.current = event.currentTarget;
                setIssueActionsOpen((open) => !open);
              }}
              className={`inline-flex min-h-11 items-center gap-1 rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-3 text-xs font-semibold text-[#302821] hover:bg-[#f7f1e3] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
            >
              <FiMoreHorizontal aria-hidden='true' /> <span className='hidden min-[360px]:inline'>Actions</span>
            </button>
            {issueActionsOpen && (
              <div
                id='issue-actions-menu'
                role='menu'
                aria-label='Issue actions menu'
                onKeyDown={(event) => {
                  const items = [...event.currentTarget.querySelectorAll('[role="menuitem"]:not(:disabled)')];
                  const index = items.indexOf(document.activeElement);
                  const move = { ArrowDown: 1, ArrowUp: -1 }[event.key];
                  if (move) {
                    event.preventDefault();
                    items[(index + move + items.length) % items.length]?.focus();
                  } else if (event.key === 'Home' || event.key === 'End') {
                    event.preventDefault();
                    items[event.key === 'Home' ? 0 : items.length - 1]?.focus();
                  } else if (event.key === 'Tab') {
                    setIssueActionsOpen(false);
                  }
                }}
                className='absolute right-0 top-full z-30 mt-1.5 w-44 rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-1.5 text-xs shadow-xl dark:border-[#463f37] dark:bg-[#21221f]'
              >
                <button
                  type='button'
                  role='menuitem'
                  onClick={() => {
                    setIssueActionsOpen(false);
                    toggleArchived();
                  }}
                  disabled={archiving || saving}
                  className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-[#302821] hover:bg-[#f7f1e3] disabled:cursor-not-allowed disabled:opacity-60 dark:text-[#faf3e6] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
                >
                  {archiving ? 'Updating…' : issue.archivedAt ? 'Restore issue' : 'Archive issue'}
                </button>
                <button
                  type='button'
                  role='menuitem'
                  onClick={() => {
                    setIssueActionsOpen(false);
                    setConfirmingDelete(true);
                  }}
                  className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/50 ${FOCUS_RING}`}
                >
                  <FiTrash2 aria-hidden='true' /> Delete issue
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div
        className={`grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-4 ${
          embedded
            ? 'lg:grid-rows-[auto_1fr] lg:grid-cols-[minmax(0,1.7fr)_19rem] lg:gap-6'
            : 'xl:grid-rows-[auto_1fr] xl:grid-cols-[minmax(0,1.7fr)_20rem] xl:gap-6'
        }`}
      >
        {/* Left Primary Column */}
        <div
          className={`min-w-0 space-y-4 ${
            embedded ? 'lg:col-start-1 lg:row-start-1 lg:space-y-6' : 'xl:col-start-1 xl:row-start-1 xl:space-y-6'
          }`}
        >
          <div>
            {titleEditing ? (
              <>
                <textarea
                  autoFocus
                  rows={1}
                  maxLength={200}
                  disabled={saving}
                  value={title}
                  onChange={(event) => setTitle(event.target.value.replace(/\r?\n/g, ' '))}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      if (title.trim().length >= 3 && dirtyTitle) saveChanges();
                    } else if (event.key === 'Escape') {
                      event.preventDefault();
                      setTitle(issue.title);
                      titleReturnFocus.current = true;
                      setTitleEditing(false);
                    }
                  }}
                  aria-label='Issue title'
                  className={`block w-full min-w-0 resize-none rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-2.5 py-1.5 text-xl font-bold text-[#302821] field-sizing-content sm:text-2xl md:text-3xl dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6] ${FOCUS_RING}`}
                />
                {title.trim().length < 3 && (
                  <p role='alert' className='mt-2 text-sm text-rose-700 dark:text-rose-300'>
                    Title must be at least 3 characters.
                  </p>
                )}
                <div className='mt-2 flex justify-end gap-2'>
                  <button
                    type='button'
                    onClick={() => {
                      setTitle(issue.title);
                      titleReturnFocus.current = true;
                      setTitleEditing(false);
                    }}
                    disabled={saving}
                    className={`min-h-11 rounded-lg px-3 text-sm font-semibold text-[#635648] hover:bg-[#f7f1e3] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
                  >
                    Cancel
                  </button>
                  <button
                    type='button'
                    onClick={() => saveChanges()}
                    disabled={
                      !dirtyTitle ||
                      title.trim().length < 3 ||
                      saving ||
                      archiving ||
                      deleting ||
                      Boolean(conflictIssue)
                    }
                    className={`min-h-11 rounded-lg bg-[#145b43] px-3 text-sm font-semibold text-white hover:bg-[#104a36] disabled:opacity-50 dark:bg-[#88dbb6] dark:text-[#191a18] ${FOCUS_RING}`}
                  >
                    {saving ? 'Saving…' : 'Save title'}
                  </button>
                </div>
              </>
            ) : (
              <div className='flex min-w-0 items-start gap-2'>
                <h1 className='min-w-0 flex-1 break-words text-xl font-bold tracking-tight text-balance text-[#302821] sm:text-2xl md:text-3xl dark:text-[#faf3e6]'>
                  {title}
                </h1>
                <button
                  type='button'
                  id='edit-issue-title'
                  aria-label='Edit issue title'
                  onClick={() => setTitleEditing(true)}
                  className={`grid size-11 shrink-0 place-items-center rounded-lg text-[#635648] hover:bg-[#f7f1e3] hover:text-[#302821] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] dark:hover:text-[#faf3e6] ${FOCUS_RING}`}
                >
                  <FiEdit2 aria-hidden='true' />
                </button>
              </div>
            )}
            <p className='mt-1 text-sm text-[#635648] dark:text-[#c9bbaa]'>
              <span className='font-mono'>{issue.key}</span> · Reported{' '}
              {issue.reporter && (
                <>
                  by <span className='font-medium text-[#302821] dark:text-[#faf3e6]'>{issue.reporter}</span>{' '}
                </>
              )}
              on {new Date(issue.createdAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}
              {issue.updatedAt && issue.updatedAt !== issue.createdAt && (
                <> · updated {new Date(issue.updatedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}</>
              )}
            </p>
            {/* Read-only status & priority summary badges; edit in Properties sidebar (shortcuts: S / P). */}
            <div className='mt-3 flex flex-wrap items-center gap-2'>
              {(() => {
                const currentStatus = data.statuses.find((item) => item.id === statusId);
                const statusCapsule = getSubtaskStatusCapsule(currentStatus);
                return (
                  <span
                    className={`inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold ${statusCapsule.classes}`}
                  >
                    <span aria-hidden='true' className={`size-2 rounded-full ${statusCapsule.dot.split(' ')[0]}`} />
                    {currentStatus?.name || issue.status?.name || 'Status'}
                  </span>
                );
              })()}
              <span
                className={`inline-flex min-h-8 items-center rounded-full border px-3 text-xs font-semibold ${PRIORITY_PILL[priority] || PRIORITY_PILL.default}`}
              >
                {capitalize(priority)} priority
              </span>
              {issue.category && (
                <span
                  className='inline-flex min-h-8 items-center rounded-full px-3 text-xs font-semibold'
                  style={{
                    backgroundColor: issue.category.backgroundColor,
                    color: issue.category.textColor
                  }}
                >
                  {issue.category.name}
                </span>
              )}
              {issue.archivedAt && (
                <span className='inline-flex min-h-8 items-center rounded-full border border-[#dfd7c8] bg-[#f7f1e3] px-3 text-xs font-semibold text-[#635648] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#c9bbaa]'>
                  Archived
                </span>
              )}
              {saving && (
                <span role='status' className='text-sm text-[#635648] dark:text-[#c9bbaa]'>
                  Saving…
                </span>
              )}
            </div>
          </div>

          {/* Description */}
          <section
            aria-labelledby='issue-description-heading'
            className='min-w-0 rounded-2xl border border-[#dfd7c8] bg-[#fcf8ef] p-4 sm:p-6 dark:border-[#463f37] dark:bg-[#21221f]'
          >
            <div className='mb-3 flex items-center justify-between gap-2'>
              <h2 id='issue-description-heading' className={SECTION_HEADING}>
                Description
              </h2>
              {!descriptionEditing && (
                <button
                  type='button'
                  id='edit-issue-description'
                  onClick={beginIssueEdit}
                  aria-keyshortcuts='E'
                  className={`inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-[#145b43] hover:bg-[#e8efe7] dark:text-[#88dbb6] dark:hover:bg-[#26332b] ${FOCUS_RING}`}
                >
                  Edit description
                  <kbd className='hidden rounded border border-current/30 px-1.5 font-mono text-xs font-normal sm:inline'>
                    E
                  </kbd>
                </button>
              )}
              {descriptionEditing && (
                <span className='text-xs text-[#635648] dark:text-[#c9bbaa]' role='status'>
                  {dirtyDescription ? 'Unsaved changes' : 'Editing'}
                </span>
              )}
            </div>
            {descriptionEditing ? (
              <>
                <MarkdownEditor
                  studio
                  value={description}
                  onChange={setDescription}
                  placeholder='Describe the issue using Markdown…'
                  ariaLabel='Issue description'
                  autoFocus
                  minHeight='min-h-48'
                  readOnly={saving}
                  onSave={() => saveChanges(true)}
                  onCancel={cancelDescriptionEdit}
                />
                {descriptionError && (
                  <p role='alert' className='mt-3 text-sm text-rose-700 dark:text-rose-300'>
                    {descriptionError}
                  </p>
                )}
                <div className='sticky bottom-[calc(96px+env(safe-area-inset-bottom))] z-10 mt-3 flex flex-wrap items-center justify-end gap-2 rounded-xl border border-[#dfd7c8] bg-[#fcf8ef]/95 p-2 backdrop-blur sm:static sm:border-0 sm:bg-transparent sm:p-0 dark:border-[#463f37] dark:bg-[#21221f]/95 sm:dark:bg-transparent'>
                  <button
                    type='button'
                    disabled={saving}
                    onClick={cancelDescriptionEdit}
                    className={`min-h-11 rounded-lg px-4 text-sm font-semibold text-[#635648] hover:bg-[#f7f1e3] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
                  >
                    Cancel
                  </button>
                  <button
                    type='button'
                    disabled={
                      saving ||
                      archiving ||
                      deleting ||
                      Boolean(conflictIssue) ||
                      !dirtyDescription ||
                      description.length > 20000
                    }
                    onClick={() => saveChanges(true)}
                    className={`${PRIMARY_BUTTON} min-h-11 text-sm disabled:opacity-50 ${FOCUS_RING}`}
                  >
                    {saving ? 'Saving…' : 'Save description'}
                  </button>
                </div>
                {description.length > 20000 && (
                  <p role='alert' className='mt-2 text-sm text-rose-700 dark:text-rose-300'>
                    Description must be at most 20,000 characters.
                  </p>
                )}
              </>
            ) : (
              <div className='min-w-0 text-sm text-[#302821] dark:text-[#faf3e6]'>
                {description ? (
                  <MarkdownPreview>{description}</MarkdownPreview>
                ) : (
                  <p className='text-[#635648] dark:text-[#c9bbaa]'>
                    No description yet. Add context and acceptance criteria.
                  </p>
                )}
              </div>
            )}
            {descriptionNotice && (
              <p role='status' className='mt-3 text-sm font-medium text-[#145b43] dark:text-[#88dbb6]'>
                {descriptionNotice}
              </p>
            )}
          </section>
        </div>
        {/* Right Inspector & Relationships Panel */}
        <aside
          className={`min-w-0 space-y-4 ${
            embedded
              ? 'max-lg:order-2 lg:col-start-2 lg:row-start-1 lg:row-span-2'
              : 'max-xl:order-2 xl:col-start-2 xl:row-start-1 xl:row-span-2'
          }`}
        >
          {/* Properties Card */}
          <section
            aria-labelledby='issue-properties-heading'
            className='min-w-0 rounded-2xl border border-[#dfd7c8] bg-[#fcf8ef] p-4 sm:p-5 shadow-sm dark:border-[#463f37] dark:bg-[#21221f]'
          >
            <button
              type='button'
              aria-expanded={propertiesOpen}
              onClick={() => setPropertiesOpen((open) => !open)}
              className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-lg text-sm font-semibold text-[#302821] dark:text-[#faf3e6] ${
                embedded ? 'lg:hidden' : 'xl:hidden'
              } ${FOCUS_RING}`}
            >
              Assignee, labels and details{' '}
              <span className='ml-auto truncate text-sm font-normal text-[#635648] dark:text-[#c9bbaa]'>
                {selectedAssignees.length ? selectedAssignees.join(', ') : 'Unassigned'}
                {sortedLabels.length ? ` · ${sortedLabels.length} label${sortedLabels.length === 1 ? '' : 's'}` : ''}
              </span>
              <FiChevronDown aria-hidden='true' className={propertiesOpen ? 'rotate-180' : ''} />
            </button>
            {labelError && !propertiesOpen && (
              <p
                role='alert'
                className={`mt-2 text-sm text-rose-700 dark:text-rose-300 ${embedded ? 'lg:hidden' : 'xl:hidden'}`}
              >
                {labelError}
              </p>
            )}
            <div className={`${propertiesOpen ? 'block' : 'hidden'} space-y-4 ${embedded ? 'lg:block' : 'xl:block'}`}>
              <h2
                id='issue-properties-heading'
                className={`hidden border-b border-[#dfd7c8] pb-2 dark:border-[#463f37] ${embedded ? 'lg:block' : 'xl:block'} ${SECTION_HEADING}`}
              >
                Properties
              </h2>
              <p className='text-sm text-[#635648] dark:text-[#c9bbaa]'>
                Changes save automatically.
                <span className='hidden lg:inline'>
                  {' '}
                  Shortcuts: A assign, S status, P priority, E edit, J/K navigate, Ctrl/⌘ K search.
                </span>
              </p>
              {/* Status */}
              <div className='grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-2 text-sm'>
                <label htmlFor='issue-sidebar-status-select' className='text-xs text-[#635648] dark:text-[#c9bbaa]'>
                  Status
                </label>
                <select
                  id='issue-sidebar-status-select'
                  name='issue-status'
                  aria-keyshortcuts='S'
                  disabled={saving || archiving || deleting || Boolean(conflictIssue)}
                  value={statusId}
                  onChange={(event) => autoSaveProperty({ statusId: event.target.value }, 'status')}
                  className={`min-h-11 w-full rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-2.5 text-base font-semibold text-[#302821] disabled:cursor-not-allowed disabled:opacity-60 sm:text-xs dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6] ${FOCUS_RING}`}
                >
                  {data.statuses.map((entry) => (
                    <option
                      key={entry.id}
                      value={entry.id}
                      className='bg-[#fcf8ef] text-[#302821] dark:bg-[#191a18] dark:text-[#faf3e6]'
                    >
                      {entry.name}
                    </option>
                  ))}
                </select>
              </div>
              {/* Priority */}
              <div className='grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-2 text-sm'>
                <label htmlFor='issue-sidebar-priority-select' className='text-xs text-[#635648] dark:text-[#c9bbaa]'>
                  Priority
                </label>
                <select
                  id='issue-sidebar-priority-select'
                  name='issue-priority'
                  aria-keyshortcuts='P'
                  disabled={saving || archiving || deleting || Boolean(conflictIssue)}
                  value={priority}
                  onChange={(event) => autoSaveProperty({ priority: event.target.value }, 'priority')}
                  className={`min-h-11 w-full rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-2.5 text-base font-semibold capitalize text-[#302821] disabled:cursor-not-allowed disabled:opacity-60 sm:text-xs dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6] ${FOCUS_RING}`}
                >
                  {PRIORITY_LEVELS.map((level) => (
                    <option
                      key={level}
                      value={level}
                      className='bg-[#fcf8ef] text-[#302821] dark:bg-[#191a18] dark:text-[#faf3e6]'
                    >
                      {level.charAt(0).toUpperCase() + level.slice(1)}
                    </option>
                  ))}
                </select>
              </div>
              {/* Assignee multi-select picker */}
              <div className='grid grid-cols-[5.5rem_minmax(0,1fr)] items-start gap-2 text-sm'>
                <span className='pt-2 text-xs text-[#635648] dark:text-[#c9bbaa]'>Assignee</span>
                <div className='relative picker-container min-w-0'>
                  {selectedAssignees.length === 0 ? (
                    <div className='flex items-center justify-between gap-2'>
                      <span className='text-xs italic text-[#635648] dark:text-[#c9bbaa]'>Unassigned</span>
                      <button
                        type='button'
                        id='assignee-picker-trigger'
                        aria-expanded={assigneePickerOpen}
                        onClick={(event) => {
                          menuTriggerRef.current = event.currentTarget;
                          setAssigneePickerOpen((open) => !open);
                          setLabelPickerOpen(false);
                        }}
                        className={`shrink-0 ml-auto inline-flex items-center gap-1 min-h-11 rounded-lg border border-dashed border-[#dfd7c8] px-3 text-xs font-semibold text-[#635648] hover:border-[#145b43] hover:text-[#145b43] dark:border-[#463f37] dark:text-[#c9bbaa] dark:hover:border-[#88dbb6] dark:hover:text-[#88dbb6] ${FOCUS_RING}`}
                      >
                        <FiPlus className='size-3' aria-hidden='true' /> Assign
                      </button>
                    </div>
                  ) : (
                    <div className='flex flex-col items-start gap-1.5 min-w-0'>
                      <div className='flex flex-wrap items-center gap-1.5 min-w-0'>
                        {selectedAssignees.map((user) => {
                          const initial = user.charAt(0).toUpperCase();
                          return (
                            <span
                              key={user}
                              className='inline-flex min-h-11 items-center gap-1 rounded-xl border border-[#dfd7c8] bg-[#f7f1e3] pl-2 text-xs font-semibold text-[#302821] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6]'
                            >
                              <span
                                aria-hidden='true'
                                className='grid size-5 place-items-center rounded-full bg-[#145b43] text-xs font-bold text-white dark:bg-[#88dbb6] dark:text-[#191a18]'
                              >
                                {initial}
                              </span>
                              <span className='max-w-[90px] truncate'>{user}</span>
                              <button
                                type='button'
                                disabled={saving || archiving || deleting || Boolean(conflictIssue)}
                                onClick={() => removeAssignee(user)}
                                aria-label={`Remove assignee ${user}`}
                                className={`grid size-11 shrink-0 place-items-center rounded-lg hover:bg-[#dfd7c8]/60 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
                              >
                                <FiX className='size-4' aria-hidden='true' />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                      <button
                        type='button'
                        id='assignee-picker-trigger'
                        aria-expanded={assigneePickerOpen}
                        onClick={(event) => {
                          menuTriggerRef.current = event.currentTarget;
                          setAssigneePickerOpen((open) => !open);
                          setLabelPickerOpen(false);
                        }}
                        className={`inline-flex items-center gap-1 min-h-11 rounded-lg border border-dashed border-[#dfd7c8] px-3 text-xs font-semibold text-[#635648] hover:border-[#145b43] hover:text-[#145b43] dark:border-[#463f37] dark:text-[#c9bbaa] dark:hover:border-[#88dbb6] dark:hover:text-[#88dbb6] ${FOCUS_RING}`}
                      >
                        <FiPlus className='size-3' aria-hidden='true' /> Assign
                      </button>
                    </div>
                  )}

                  {assigneePickerOpen && (
                    <div className='absolute right-0 top-full z-20 mt-1.5 w-64 max-w-[calc(100vw-3rem)] rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-2 shadow-xl dark:border-[#463f37] dark:bg-[#21221f]'>
                      <div className='mb-2 flex items-center gap-1.5 rounded-lg border border-[#dfd7c8] bg-[#f7f1e3] px-2 py-1 dark:border-[#463f37] dark:bg-[#191a18]'>
                        <FiSearch className='size-3.5 text-[#635648] dark:text-[#c9bbaa]' aria-hidden='true' />
                        <input
                          autoFocus
                          aria-label='Filter project users'
                          value={assigneeSearch}
                          onChange={(e) => setAssigneeSearch(e.target.value)}
                          placeholder='Filter project users…'
                          className={`w-full rounded bg-transparent py-1 text-base sm:text-xs text-[#302821] placeholder:text-[#635648]/75 dark:text-[#faf3e6] dark:placeholder:text-[#c9bbaa]/75 ${FOCUS_RING}`}
                        />
                      </div>
                      <div role='listbox' aria-label='Project assignees' className='max-h-48 overflow-y-auto space-y-1'>
                        {availableUsers
                          .filter((u) => !assigneeSearch || u.name.toLowerCase().includes(assigneeSearch.toLowerCase()))
                          .map((u) => {
                            const isSelected = selectedAssignees.includes(u.name);
                            const initial = u.name.charAt(0).toUpperCase();
                            return (
                              <button
                                key={u.email || u.name}
                                type='button'
                                role='option'
                                aria-selected={isSelected}
                                onClick={() => toggleAssignee(u.name)}
                                className={`flex min-h-11 w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs transition ${FOCUS_RING} ${
                                  isSelected
                                    ? 'bg-[#e8efe7] font-bold text-[#145b43] dark:bg-[#26332b] dark:text-[#88dbb6]'
                                    : 'text-[#302821] hover:bg-[#f7f1e3] dark:text-[#faf3e6] dark:hover:bg-[#2f302b]'
                                }`}
                              >
                                <div className='flex items-center gap-2 min-w-0'>
                                  <span className='grid size-5 shrink-0 place-items-center rounded-full bg-[#145b43] text-xs font-bold text-white dark:bg-[#88dbb6] dark:text-[#191a18]'>
                                    {initial}
                                  </span>
                                  <span className='truncate'>{u.name}</span>
                                </div>
                                {isSelected && (
                                  <FiCheck className='size-3.5 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />
                                )}
                              </button>
                            );
                          })}
                        {assigneeSearch &&
                          !availableUsers.some((u) => u.name.toLowerCase() === assigneeSearch.toLowerCase()) && (
                            <button
                              type='button'
                              onClick={() => {
                                toggleAssignee(assigneeSearch);
                                setAssigneeSearch('');
                              }}
                              className={`flex min-h-11 w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-xs font-semibold text-[#145b43] hover:bg-[#e8efe7] dark:text-[#88dbb6] dark:hover:bg-[#26332b] ${FOCUS_RING}`}
                            >
                              <FiPlus className='size-3' aria-hidden='true' /> Assign custom &quot;{assigneeSearch}
                              &quot;
                            </button>
                          )}
                      </div>
                      {selectedAssignees.length > 0 && (
                        <div className='mt-2 border-t border-[#dfd7c8] pt-1.5 dark:border-[#463f37]'>
                          <button
                            type='button'
                            disabled={saving || archiving || deleting || Boolean(conflictIssue)}
                            onClick={() => autoSaveProperty({ assignee: '' }, 'assignee')}
                            className={`min-h-11 w-full rounded-md py-1 text-center text-xs font-semibold text-[#635648] hover:bg-[#f7f1e3] disabled:cursor-not-allowed disabled:opacity-50 dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
                          >
                            Clear all assignees
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Category picker (next to Labels) — neutral select + color swatch dot for reliable dark-mode contrast */}
              <div className='grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-2 text-sm'>
                <label htmlFor='issue-category-select' className='text-xs text-[#635648] dark:text-[#c9bbaa]'>
                  Category
                </label>
                <div className='flex min-w-0 items-center gap-2'>
                  <span
                    aria-hidden='true'
                    className='size-3 shrink-0 rounded-full border border-black/10'
                    style={{
                      backgroundColor: issue.category ? issue.category.backgroundColor : '#dfd7c8'
                    }}
                  />
                  <select
                    id='issue-category-select'
                    name='issue-category'
                    disabled={saving || archiving || deleting || Boolean(conflictIssue)}
                    value={issue.categoryId || ''}
                    onChange={(event) => autoSaveProperty({ categoryId: event.target.value || null }, 'category')}
                    className={`min-h-11 w-full rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-2.5 text-base font-semibold text-[#302821] disabled:cursor-not-allowed disabled:opacity-60 sm:text-xs dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6] ${FOCUS_RING}`}
                  >
                    <option value='' className='bg-[#fcf8ef] text-[#302821] dark:bg-[#191a18] dark:text-[#faf3e6]'>
                      Uncategorized
                    </option>
                    {projectCategories.map((cat) => (
                      <option
                        key={cat.id}
                        value={cat.id}
                        className='bg-[#fcf8ef] text-[#302821] dark:bg-[#191a18] dark:text-[#faf3e6]'
                      >
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Parent picker: link this issue under an epic (or another top-level issue), or unlink it. */}
              {issue.type !== 'epic' && (
                <div className='grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-2 text-sm'>
                  <label htmlFor='issue-parent-select' className='text-xs text-[#635648] dark:text-[#c9bbaa]'>
                    Parent
                  </label>
                  <select
                    id='issue-parent-select'
                    name='issue-parent'
                    disabled={saving || archiving || deleting || Boolean(conflictIssue)}
                    value={issue.parentIssueId || ''}
                    onChange={(event) => autoSaveProperty({ parentIssueId: event.target.value || null }, 'parent')}
                    className={`min-h-11 w-full min-w-0 rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-2.5 text-base font-semibold text-[#302821] disabled:cursor-not-allowed disabled:opacity-60 sm:text-xs dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6] ${FOCUS_RING}`}
                  >
                    <option value=''>No parent</option>
                    {[
                      ['Epics', parentCandidates.filter((entry) => entry.type === 'epic')],
                      [
                        'Other issues',
                        parentCandidates.filter((entry) => entry.type !== 'epic' && !entry.parentIssueId)
                      ]
                    ].map(([group, entries]) =>
                      entries.length ? (
                        <optgroup key={group} label={group}>
                          {entries.map((entry) => (
                            <option key={entry.id} value={entry.id}>
                              {entry.key} · {entry.title}
                            </option>
                          ))}
                        </optgroup>
                      ) : null
                    )}
                    {issue.parentIssueId && !parentCandidates.some((entry) => entry.id === issue.parentIssueId) && (
                      <option value={issue.parentIssueId}>Current parent</option>
                    )}
                  </select>
                </div>
              )}

              {/* Labels multi-select picker */}
              <div className='grid grid-cols-[5.5rem_minmax(0,1fr)] items-start gap-2 text-sm'>
                <span className='pt-2 text-xs text-[#635648] dark:text-[#c9bbaa]'>Labels</span>
                <div className='relative picker-container min-w-0'>
                  {sortedLabels.length === 0 ? (
                    <div className='flex items-center justify-between gap-2'>
                      <span className='text-xs italic text-[#635648] dark:text-[#c9bbaa]'>None</span>
                      <button
                        type='button'
                        id='label-picker-trigger'
                        aria-expanded={labelPickerOpen}
                        onClick={(event) => {
                          menuTriggerRef.current = event.currentTarget;
                          setLabelPickerOpen((open) => !open);
                          setAssigneePickerOpen(false);
                        }}
                        className={`shrink-0 ml-auto inline-flex items-center gap-1 min-h-11 rounded-lg border border-dashed border-[#dfd7c8] px-3 text-xs font-semibold text-[#635648] hover:border-[#145b43] hover:text-[#145b43] dark:border-[#463f37] dark:text-[#c9bbaa] dark:hover:border-[#88dbb6] dark:hover:text-[#88dbb6] ${FOCUS_RING}`}
                      >
                        <FiPlus className='size-3' aria-hidden='true' /> Label
                      </button>
                    </div>
                  ) : (
                    <div className='flex flex-col items-start gap-1.5 min-w-0 max-w-full'>
                      <div className='flex w-full min-w-0 flex-wrap items-center gap-1.5'>
                        {sortedLabels.map((label) => (
                          <span
                            key={label.id}
                            title={label.name}
                            className='inline-flex min-h-8 max-w-full items-center gap-0.5 overflow-hidden rounded-full pl-2.5 text-xs font-semibold pointer-coarse:min-h-11'
                            style={{ backgroundColor: label.backgroundColor, color: label.textColor }}
                          >
                            <span className='truncate'>{label.name}</span>
                            <button
                              type='button'
                              onClick={() => removeLabel(label.id)}
                              aria-label={`Remove label ${label.name}`}
                              disabled={labelBusy}
                              className={`grid size-8 shrink-0 place-items-center rounded-full opacity-85 hover:opacity-100 pointer-coarse:size-11 ${FOCUS_RING}`}
                            >
                              <FiX className='size-3.5' aria-hidden='true' />
                            </button>
                          </span>
                        ))}
                      </div>
                      <button
                        type='button'
                        id='label-picker-trigger'
                        aria-expanded={labelPickerOpen}
                        onClick={(event) => {
                          menuTriggerRef.current = event.currentTarget;
                          setLabelPickerOpen((open) => !open);
                          setAssigneePickerOpen(false);
                        }}
                        className={`inline-flex items-center gap-1 min-h-11 rounded-lg border border-dashed border-[#dfd7c8] px-3 text-xs font-semibold text-[#635648] hover:border-[#145b43] hover:text-[#145b43] dark:border-[#463f37] dark:text-[#c9bbaa] dark:hover:border-[#88dbb6] dark:hover:text-[#88dbb6] ${FOCUS_RING}`}
                      >
                        <FiPlus className='size-3' aria-hidden='true' /> Label
                      </button>
                    </div>
                  )}

                  {labelPickerOpen && (
                    <div className='absolute right-0 top-full z-20 mt-1.5 w-64 max-w-[calc(100vw-3rem)] rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-2 shadow-xl dark:border-[#463f37] dark:bg-[#21221f]'>
                      <div className='mb-2 flex items-center gap-1.5 rounded-lg border border-[#dfd7c8] bg-[#f7f1e3] px-2 py-1 dark:border-[#463f37] dark:bg-[#191a18]'>
                        <FiSearch className='size-3.5 text-[#635648] dark:text-[#c9bbaa]' aria-hidden='true' />
                        <input
                          autoFocus
                          aria-label='Filter project labels'
                          value={labelSearch}
                          onChange={(e) => setLabelSearch(e.target.value)}
                          placeholder='Filter project labels…'
                          className={`w-full rounded bg-transparent py-1 text-base sm:text-xs text-[#302821] placeholder:text-[#635648]/75 dark:text-[#faf3e6] dark:placeholder:text-[#c9bbaa]/75 ${FOCUS_RING}`}
                        />
                      </div>
                      <div role='listbox' aria-label='Project labels' className='max-h-48 overflow-y-auto space-y-1'>
                        {projectLabels
                          .filter((l) => !labelSearch || l.name.toLowerCase().includes(labelSearch.toLowerCase()))
                          .map((l) => {
                            const isAttached = sortedLabels.some(
                              (il) => il.id === l.id || il.name.toLowerCase() === l.name.toLowerCase()
                            );
                            return (
                              <button
                                key={l.id || l.name}
                                type='button'
                                role='option'
                                aria-selected={isAttached}
                                disabled={labelBusy}
                                onClick={() => toggleLabel(l)}
                                className={`flex min-h-11 w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs transition ${FOCUS_RING} ${
                                  isAttached
                                    ? 'bg-[#f7f1e3] font-bold text-[#302821] dark:bg-[#2f302b] dark:text-[#faf3e6]'
                                    : 'text-[#302821] hover:bg-[#f7f1e3]/70 dark:text-[#faf3e6] dark:hover:bg-[#2f302b]/60'
                                }`}
                              >
                                <span
                                  className='inline-flex items-center rounded-full px-2 py-0.5 text-xs font-bold'
                                  style={{ backgroundColor: l.backgroundColor, color: l.textColor }}
                                >
                                  {l.name}
                                </span>
                                {isAttached && (
                                  <FiCheck className='size-3.5 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />
                                )}
                              </button>
                            );
                          })}
                        {labelSearch &&
                          !projectLabels.some((l) => l.name.toLowerCase() === labelSearch.toLowerCase()) && (
                            <button
                              type='button'
                              onClick={() => addLabelWithName(labelSearch)}
                              className={`flex min-h-11 w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-xs font-semibold text-[#145b43] hover:bg-[#e8efe7] dark:text-[#88dbb6] dark:hover:bg-[#26332b] ${FOCUS_RING}`}
                            >
                              <FiPlus className='size-3' aria-hidden='true' /> Create and add &quot;{labelSearch}&quot;
                            </button>
                          )}
                      </div>
                    </div>
                  )}
                  {labelBusy && (
                    <p role='status' className='mt-1 text-sm text-[#635648] dark:text-[#c9bbaa]'>
                      Saving label…
                    </p>
                  )}
                  {labelError && (
                    <p role='alert' className='mt-1 text-xs text-rose-700 dark:text-rose-300'>
                      {labelError}
                    </p>
                  )}
                </div>
              </div>
              <div className='space-y-2 border-t border-[#dfd7c8] pt-3 text-sm dark:border-[#463f37]'>
                <h3 className='text-sm font-semibold text-[#302821] dark:text-[#faf3e6]'>Details</h3>
                <div className='flex justify-between py-0.5'>
                  <span className='text-[#635648] dark:text-[#c9bbaa]'>Estimate</span>
                  <span className='font-semibold text-[#302821] dark:text-[#faf3e6]'>
                    {typeof issue.storyPoints === 'number' ? `${issue.storyPoints} points` : 'Not estimated'}
                  </span>
                </div>
                <div className='flex justify-between py-0.5'>
                  <span className='text-[#635648] dark:text-[#c9bbaa]'>Due date</span>
                  <span className='font-semibold text-[#302821] dark:text-[#faf3e6]'>
                    {issue.dueAt
                      ? new Date(issue.dueAt).toLocaleDateString(undefined, { dateStyle: 'medium' })
                      : 'None'}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Relationships Card */}
          <section
            aria-labelledby='issue-relationships-heading'
            className='rounded-2xl border border-[#dfd7c8] bg-[#fcf8ef] p-5 shadow-sm dark:border-[#463f37] dark:bg-[#21221f]'
          >
            <div className='mb-3 flex items-center justify-between border-b border-[#dfd7c8] pb-2 dark:border-[#463f37]'>
              <h2 id='issue-relationships-heading' className={SECTION_HEADING}>
                Relationships
              </h2>
              <button
                type='button'
                aria-expanded={relationshipOpen}
                onClick={() => setRelationshipOpen((open) => !open)}
                className={`inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-bold text-[#145b43] hover:bg-[#e8efe7] dark:text-[#88dbb6] dark:hover:bg-[#26332b] ${FOCUS_RING}`}
              >
                <FiPlus aria-hidden='true' /> Link issue
              </button>
            </div>
            {parentIssue && (
              <Link
                href={issueHref(parentIssue.key, `/admin/issues/${issueKey}`)}
                onClick={(event) => openLinkedIssue(parentIssue.key, event)}
                aria-label={`Open parent issue ${parentIssue.key}: ${parentIssue.title}`}
                data-testid='parent-relationship'
                className={`mb-2 block min-h-11 rounded-xl border border-[#dfd7c8] px-3.5 py-2 hover:bg-[#f7f1e3] dark:border-[#463f37] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
              >
                <span className='flex flex-wrap items-center gap-1.5 text-xs text-[#635648] dark:text-[#c9bbaa]'>
                  has parent
                  <span className='font-mono font-semibold text-[#145b43] dark:text-[#88dbb6]'>{parentIssue.key}</span>
                  <span
                    className={`inline-flex h-5 items-center rounded-full px-2 font-semibold ${getIssueTypeCapsule(parentIssue.type).classes}`}
                  >
                    {getIssueTypeCapsule(parentIssue.type).label}
                  </span>
                </span>
                <span className='mt-0.5 line-clamp-2 text-sm text-[#302821] dark:text-[#faf3e6]'>
                  {parentIssue.title}
                </span>
              </Link>
            )}
            {relationships.length > 0 ? (
              <div className='divide-y divide-[#dfd7c8] rounded-xl border border-[#dfd7c8] dark:divide-[#463f37] dark:border-[#463f37]'>
                {relationships.map((rel) => {
                  const typeCapsule = getIssueTypeCapsule(rel.issue?.issueType);
                  return (
                    <div key={rel.id} className='flex items-start gap-1 p-1.5'>
                      <Link
                        href={issueHref(rel.issue.key, `/admin/issues/${issueKey}`)}
                        onClick={(event) => openLinkedIssue(rel.issue.key, event)}
                        className={`block min-h-11 min-w-0 flex-1 rounded-lg px-2 py-1.5 hover:bg-[#f7f1e3] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
                      >
                        <span className='flex flex-wrap items-center gap-1.5 text-xs text-[#635648] dark:text-[#c9bbaa]'>
                          {rel.label}
                          <span className='font-mono font-semibold text-[#145b43] dark:text-[#88dbb6]'>
                            {rel.issue.key}
                          </span>
                          <span
                            className={`inline-flex h-5 items-center rounded-full px-2 font-semibold ${typeCapsule.classes}`}
                          >
                            {typeCapsule.label}
                          </span>
                        </span>
                        <span className='mt-0.5 line-clamp-2 text-sm text-[#302821] dark:text-[#faf3e6]'>
                          {rel.issue.title}
                        </span>
                      </Link>
                      <button
                        type='button'
                        onClick={() => removeRelationship(rel.id)}
                        aria-label={`Remove relationship with ${rel.issue.key}`}
                        title='Remove link'
                        className={`grid size-11 shrink-0 place-items-center rounded-lg text-[#635648] hover:bg-rose-50 hover:text-rose-700 dark:text-[#c9bbaa] dark:hover:bg-rose-950/60 dark:hover:text-rose-300 ${FOCUS_RING}`}
                      >
                        <FiX aria-hidden='true' />
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              !parentIssue && <p className='text-sm text-[#635648] dark:text-[#c9bbaa]'>No linked relationships yet.</p>
            )}
            {!relationshipOpen && relationshipError && (
              <p role='alert' className='mt-2 text-sm text-rose-700 dark:text-rose-300'>
                {relationshipError}
              </p>
            )}
            {relationshipOpen && (
              <div className='mt-3 rounded-xl border border-[#dfd7c8] bg-[#f7f1e3] p-3 dark:border-[#463f37] dark:bg-[#191a18]'>
                <div className='flex flex-wrap items-center justify-between gap-2'>
                  <label className='flex items-center gap-2 text-xs font-bold text-[#302821] dark:text-[#faf3e6]'>
                    Type:
                    <select
                      value={relationshipType}
                      onChange={(event) => setRelationshipType(event.target.value)}
                      className={`min-h-11 rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-2 py-1 text-base sm:text-xs dark:border-[#463f37] dark:bg-[#21221f] ${FOCUS_RING}`}
                    >
                      <option value='relates_to'>relates to</option>
                      <option value='blocks'>blocks</option>
                      <option value='predecessor'>has predecessor</option>
                      <option value='successor'>has successor</option>
                      <option value='parent'>has parent</option>
                      <option value='child'>has child</option>
                      <option value='duplicates'>duplicates</option>
                    </select>
                  </label>
                  <button
                    type='button'
                    onClick={() => {
                      setRelationshipOpen(false);
                      setRelationshipSearch('');
                      setRelationshipResults([]);
                      setRelationshipError(null);
                    }}
                    className={`min-h-11 rounded-lg px-3 text-xs font-semibold text-[#635648] hover:bg-[#dfd7c8]/60 hover:text-[#302821] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] dark:hover:text-[#faf3e6] ${FOCUS_RING}`}
                  >
                    Cancel
                  </button>
                </div>
                <input
                  autoFocus
                  aria-label='Search issues to link'
                  value={relationshipSearch}
                  onChange={(event) => setRelationshipSearch(event.target.value)}
                  className={`mt-2.5 min-h-11 w-full rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] p-2 text-base sm:text-xs text-[#302821] placeholder:text-[#635648]/75 dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6] dark:placeholder:text-[#c9bbaa]/75 ${FOCUS_RING}`}
                  placeholder='Search by issue key (e.g. PORT-1, 1) or title…'
                />
                {relationshipSearching && (
                  <p role='status' className='mt-2 text-sm text-[#635648] dark:text-[#c9bbaa]'>
                    Searching…
                  </p>
                )}
                {relationshipSearchError && (
                  <p role='alert' className='mt-2 text-sm text-rose-700 dark:text-rose-300'>
                    {relationshipSearchError}{' '}
                    <button
                      type='button'
                      className={`min-h-11 underline ${FOCUS_RING}`}
                      onClick={() => setRelationshipSearchRetry((count) => count + 1)}
                    >
                      Retry
                    </button>
                  </p>
                )}
                {!relationshipSearching && !relationshipSearchError && !relationshipResults.length && (
                  <p className='mt-2 text-sm text-[#635648] dark:text-[#c9bbaa]'>No matching issues.</p>
                )}
                {relationshipResults.map((result) => {
                  const typeCapsule = getIssueTypeCapsule(result.issueType);
                  return (
                    <button
                      key={result.id}
                      type='button'
                      disabled={relationshipBusy}
                      onClick={() => addRelationship(result.key)}
                      title={result.title}
                      className={`mt-1.5 flex min-h-11 w-full items-center justify-between gap-2 rounded-lg bg-[#fcf8ef] p-2 text-left text-xs hover:bg-[#dfd7c8]/40 disabled:opacity-60 dark:bg-[#21221f] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
                    >
                      <span className='min-w-0 truncate'>
                        <strong className='font-mono text-[#302821] dark:text-[#faf3e6]'>{result.key}</strong>{' '}
                        <span className='text-[#635648] dark:text-[#c9bbaa]'>{result.title}</span>
                      </span>
                      <span
                        className={`shrink-0 inline-flex h-5 items-center rounded-full px-2 text-xs font-semibold ${typeCapsule.classes}`}
                      >
                        {typeCapsule.label}
                      </span>
                    </button>
                  );
                })}
                {relationshipError && (
                  <p role='alert' className='mt-2 text-xs font-semibold text-rose-700 dark:text-rose-300'>
                    {relationshipError}
                  </p>
                )}
              </div>
            )}
          </section>
        </aside>
        <div
          className={`flex min-w-0 flex-col gap-4 ${
            embedded
              ? 'max-lg:order-3 lg:col-start-1 lg:row-start-2 lg:gap-6'
              : 'max-xl:order-3 xl:col-start-1 xl:row-start-2 xl:gap-6'
          }`}
        >
          {/* Activity and Comments Card */}
          <section
            aria-labelledby='issue-comments-heading'
            className='order-2 min-w-0 rounded-2xl border border-[#dfd7c8] bg-[#fcf8ef] p-4 sm:p-6 shadow-sm dark:border-[#463f37] dark:bg-[#21221f]'
          >
            <div className='mb-4 flex items-center justify-between border-b border-[#dfd7c8] pb-3 dark:border-[#463f37]'>
              <h2 id='issue-comments-heading' className={SECTION_HEADING}>
                Comments
              </h2>
              <span className='text-xs text-[#635648] dark:text-[#c9bbaa]'>
                {comments.length} comment{comments.length === 1 ? '' : 's'}
              </span>
            </div>
            <form onSubmit={postComment} ref={commentComposerRef} tabIndex={-1}>
              <MarkdownEditor
                studio
                value={newComment}
                onChange={setNewComment}
                placeholder='Write a comment using Markdown…'
                ariaLabel='Comment'
                onSave={postComment}
                submitOnModEnter
                saveHint='post the comment'
                minHeight='min-h-24'
                readOnly={postingComment}
              />
              <div className='mt-2 flex items-center justify-end gap-2'>
                {commentError && (
                  <span role='alert' className='text-sm text-rose-700 dark:text-rose-300'>
                    {commentError}
                  </span>
                )}
                <button
                  type='submit'
                  disabled={
                    postingComment ||
                    sectionsLoading ||
                    Boolean(sectionErrors.comments) ||
                    !newComment.trim() ||
                    newComment.length > 50000
                  }
                  className={`${PRIMARY_BUTTON} min-h-11 text-sm disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`}
                >
                  {postingComment ? 'Posting…' : 'Post comment'}
                </button>
              </div>
            </form>
            {newComment.length > 50000 && (
              <p role='alert' className='mt-2 text-sm text-rose-700 dark:text-rose-300'>
                Comment must be at most 50,000 characters.
              </p>
            )}
            {commentNotice && (
              <p role='status' className='mt-3 text-sm text-[#145b43] dark:text-[#88dbb6]'>
                {commentNotice}
              </p>
            )}
            {(deletedComments.length > 0 || undoError || propertyUndo || saveNotice) && (
              <div
                className='fixed top-20 left-4 right-4 z-40 space-y-2 md:top-auto md:bottom-4 md:left-auto md:w-80'
                aria-label='Recent notifications and undo actions'
              >
                {propertyUndo && (
                  <div className='flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#463f37] bg-[#21221f] p-3 text-sm text-[#faf3e6] shadow-lg'>
                    <span role='status'>{propertyUndo.label}.</span>
                    <button
                      type='button'
                      onClick={() => {
                        const { undoPatch, onUndo } = propertyUndo;
                        setPropertyUndo(null);
                        if (onUndo) onUndo();
                        else autoSaveProperty(undoPatch, 'change', true);
                      }}
                      className={`min-h-11 rounded-lg px-3 font-semibold text-[#88dbb6] hover:bg-[#2f302b] ${FOCUS_RING}`}
                    >
                      Undo
                    </button>
                  </div>
                )}
                {saveNotice && !propertyUndo && (
                  <div className='flex items-center justify-between gap-2 rounded-xl border border-[#463f37] bg-[#21221f] p-3 text-sm text-[#faf3e6] shadow-lg'>
                    <span role='status'>{saveNotice}</span>
                    <button
                      type='button'
                      onClick={() => setSaveNotice('')}
                      aria-label='Dismiss message'
                      className={`grid size-11 shrink-0 place-items-center rounded-lg hover:bg-[#2f302b] ${FOCUS_RING}`}
                    >
                      <FiX aria-hidden='true' />
                    </button>
                  </div>
                )}
                {undoError && (
                  <div
                    role='alert'
                    className='flex items-center justify-between gap-3 rounded-xl bg-rose-900 p-3 text-sm text-white shadow-lg'
                  >
                    {undoError}
                    <button
                      type='button'
                      onClick={() => setUndoError(null)}
                      aria-label='Dismiss undo error'
                      className={`grid size-11 shrink-0 place-items-center rounded-lg ${FOCUS_RING}`}
                    >
                      <FiX aria-hidden='true' />
                    </button>
                  </div>
                )}
                {deletedComments.map((entry) => (
                  <div
                    key={entry.id}
                    className='flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#463f37] bg-[#21221f] p-3 text-sm text-[#faf3e6] shadow-lg'
                  >
                    <span>
                      <span role='status'>Comment deleted.</span>{' '}
                      <span id={`undo-deadline-${entry.id}`} className='block text-xs text-[#c9bbaa]'>
                        Undo available for {Math.max(0, Math.ceil((entry.expiresAt - undoClock) / 1000))} seconds.
                      </span>
                    </span>
                    <button
                      type='button'
                      id={`undo-comment-${entry.id}`}
                      aria-describedby={`undo-deadline-${entry.id}`}
                      disabled={undoingComments.includes(entry.id)}
                      onClick={() => undoComment(entry)}
                      className={`min-h-11 rounded-lg px-3 font-semibold text-[#88dbb6] hover:bg-[#2f302b] ${FOCUS_RING}`}
                    >
                      {undoingComments.includes(entry.id) ? 'Restoring…' : 'Undo'}
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className='mt-4 space-y-3'>
              {sectionsLoading && (
                <p role='status' className='text-sm text-[#635648] dark:text-[#c9bbaa]'>
                  Loading comments…
                </p>
              )}
              {!sectionsLoading && !sectionErrors.comments && comments.length === 0 && (
                <p className='text-sm text-[#635648] dark:text-[#c9bbaa]'>No comments yet.</p>
              )}
              {comments.map((entry) => (
                <article
                  key={entry.id}
                  id={`comment-${entry.id}`}
                  tabIndex={-1}
                  className='min-w-0 rounded-xl border border-[#dfd7c8] bg-[#f7f1e3]/40 p-3 sm:p-4 dark:border-[#463f37] dark:bg-[#191a18]/50'
                >
                  <div className='flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1'>
                    <div
                      aria-hidden='true'
                      className='grid size-8 shrink-0 place-items-center rounded-full bg-[#145b43] text-xs font-bold text-white dark:bg-[#88dbb6] dark:text-[#191a18]'
                    >
                      {entry.author?.charAt(0).toUpperCase() || 'U'}
                    </div>
                    <strong className='min-w-0 break-words text-sm font-semibold text-[#302821] dark:text-[#faf3e6]'>
                      {entry.author}
                    </strong>
                    <span className='text-xs text-[#635648] dark:text-[#c9bbaa]'>
                      {new Date(entry.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                      {entry.editedAt && ' · edited'}
                    </span>
                  </div>
                  <div className='mt-3 min-w-0 text-sm'>
                    {editingCommentId === entry.id ? (
                      <MarkdownEditor
                        studio
                        value={editingCommentBody}
                        onChange={setEditingCommentBody}
                        ariaLabel='Edit comment'
                        autoFocus
                        onSave={saveCommentEdit}
                        onCancel={() => {
                          commentReturnFocus.current = entry.id;
                          setEditingCommentId(null);
                          setCommentActionError(null);
                        }}
                        submitOnModEnter
                        saveHint='save the comment'
                        minHeight='min-h-20'
                        readOnly={savingCommentEdit}
                      />
                    ) : (
                      <MarkdownPreview compact>{entry.body}</MarkdownPreview>
                    )}
                  </div>
                  {editingCommentId === entry.id && editingCommentBody.length > 50000 && (
                    <p role='alert' className='mt-2 text-sm text-rose-700 dark:text-rose-300'>
                      Comment must be at most 50,000 characters.
                    </p>
                  )}
                  {commentActionError?.id === entry.id && (
                    <p role='alert' className='mt-2 text-sm text-rose-700 dark:text-rose-300'>
                      {commentActionError.message}
                    </p>
                  )}
                  {entry.author === adminEmail && (
                    <div className='mt-2 flex flex-wrap items-center justify-end gap-2'>
                      {confirmComment === entry.id ? (
                        <div className='flex w-full flex-wrap items-center justify-end gap-2 rounded-lg bg-rose-50 p-3 dark:bg-rose-950/40'>
                          <p className='mr-auto text-sm text-rose-800 dark:text-rose-200'>
                            Delete this comment? You can undo for 10 seconds.
                          </p>
                          <button
                            type='button'
                            disabled={Boolean(commentMutation)}
                            autoFocus
                            onClick={() => {
                              commentReturnFocus.current = entry.id;
                              setConfirmComment(null);
                            }}
                            className={`min-h-11 rounded-lg px-3 text-sm font-semibold ${FOCUS_RING}`}
                          >
                            Cancel
                          </button>
                          <button
                            type='button'
                            disabled={Boolean(commentMutation)}
                            onClick={() => removeComment(entry.id)}
                            className={`min-h-11 rounded-lg bg-rose-700 px-3 text-sm font-semibold text-white hover:bg-rose-600 ${FOCUS_RING}`}
                          >
                            {commentMutation === entry.id ? 'Deleting…' : 'Delete comment'}
                          </button>
                        </div>
                      ) : editingCommentId === entry.id ? (
                        <>
                          <button
                            type='button'
                            disabled={savingCommentEdit}
                            onClick={() => {
                              commentReturnFocus.current = entry.id;
                              setEditingCommentId(null);
                              setCommentActionError(null);
                            }}
                            className={`min-h-11 rounded-lg px-3 text-sm font-semibold text-[#635648] hover:bg-[#f7f1e3] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
                          >
                            Cancel
                          </button>
                          <button
                            type='button'
                            onClick={saveCommentEdit}
                            disabled={
                              savingCommentEdit || !editingCommentBody.trim() || editingCommentBody.length > 50000
                            }
                            className={`${PRIMARY_BUTTON} min-h-11 text-sm disabled:opacity-50 ${FOCUS_RING}`}
                          >
                            {savingCommentEdit ? 'Saving…' : 'Save comment'}
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type='button'
                            disabled={Boolean(editingCommentId || confirmComment || commentMutation)}
                            id={`edit-comment-${entry.id}`}
                            onClick={() => beginEditComment(entry)}
                            className={`min-h-11 rounded-lg px-3 text-sm font-semibold text-[#145b43] hover:bg-[#e8efe7] disabled:opacity-40 dark:text-[#88dbb6] dark:hover:bg-[#26332b] ${FOCUS_RING}`}
                          >
                            Edit
                          </button>
                          <button
                            type='button'
                            disabled={Boolean(editingCommentId || confirmComment || commentMutation)}
                            onClick={() => {
                              setConfirmComment(entry.id);
                              setCommentActionError(null);
                            }}
                            className={`min-h-11 rounded-lg px-3 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-40 dark:text-rose-300 dark:hover:bg-rose-950/60 ${FOCUS_RING}`}
                          >
                            Delete
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </article>
              ))}
            </div>
          </section>
          {/* Checklist Card */}
          {checklistVisible && (
            <section
              aria-labelledby='issue-checklist-heading'
              className='min-w-0 rounded-2xl border border-[#dfd7c8] bg-[#fcf8ef] p-4 sm:p-6 shadow-sm dark:border-[#463f37] dark:bg-[#21221f]'
            >
              <div className='mb-3 flex items-center justify-between'>
                <div className='flex min-w-0 flex-wrap items-center gap-2'>
                  <h2 id='issue-checklist-heading' className={SECTION_HEADING}>
                    Checklist
                  </h2>
                  {checklist.length > 0 && (
                    <span className='text-sm text-[#635648] dark:text-[#c9bbaa]'>
                      {checklist.filter((item) => item.isComplete).length} of {checklist.length} done
                    </span>
                  )}
                </div>
              </div>
              {checklist.length > 0 && (
                <div className='mb-4 h-1.5 w-full overflow-hidden rounded-full bg-[#dfd7c8] dark:bg-[#463f37]'>
                  <div
                    className='h-full rounded-full bg-[#145b43] transition-all duration-300 dark:bg-[#88dbb6]'
                    style={{
                      width: `${(checklist.filter((item) => item.isComplete).length / checklist.length) * 100}%`
                    }}
                  />
                </div>
              )}
              <div className='space-y-1 divide-y divide-[#dfd7c8] dark:divide-[#463f37]'>
                {checklist.map((item) => {
                  const linkedElsewhere = new Set(
                    checklist.filter((other) => other.id !== item.id).map((other) => other.linkedSubtaskId)
                  );
                  const eligibleSubtasks = subtasks.filter(
                    (subtask) => !linkedElsewhere.has(subtask.id) && subtask.id !== item.linkedSubtaskId
                  );
                  return (
                    <div key={item.id} className='group relative py-1 text-sm leading-5'>
                      <div className='flex min-h-11 items-center gap-2 rounded-lg px-1 transition hover:bg-[#f7f1e3]/70 dark:hover:bg-[#2f302b]/50'>
                        <label className='grid size-11 shrink-0 cursor-pointer place-items-center'>
                          <input
                            type='checkbox'
                            checked={item.isComplete}
                            disabled={checklistBusy || pendingChecklist.length > 0}
                            aria-label={`Complete checklist item: ${item.body}`}
                            onChange={(event) => setChecklistCompletion(item.id, event.target.checked)}
                            className='issueboard-checkbox !size-6 !basis-6 shrink-0'
                          />
                        </label>
                        <div className='min-w-0 flex-1'>
                          <div
                            className={
                              item.isComplete
                                ? 'text-[#635648]/70 line-through dark:text-[#c9bbaa]/60'
                                : 'text-[#302821] dark:text-[#faf3e6]'
                            }
                          >
                            <MarkdownPreview compact>{item.body}</MarkdownPreview>
                          </div>
                          {item.linkedSubtask && (
                            <Link
                              href={issueHref(item.linkedSubtask.key, `/admin/issues/${issueKey}`)}
                              onClick={(event) => openLinkedIssue(item.linkedSubtask.key, event)}
                              className={`mt-1 inline-flex min-h-7 items-center gap-1 rounded bg-[#f7f1e3] px-2 py-0.5 font-mono text-xs font-semibold text-[#145b43] hover:underline dark:bg-[#191a18] dark:text-[#88dbb6] ${FOCUS_RING}`}
                            >
                              <FiLayers className='size-3' aria-hidden='true' /> {item.linkedSubtask.key}
                            </Link>
                          )}
                        </div>
                        <div className='relative picker-container shrink-0'>
                          <button
                            type='button'
                            aria-haspopup='menu'
                            aria-label={`Open actions for ${item.body}`}
                            disabled={checklistBusy || pendingChecklist.length > 0}
                            aria-expanded={menuFor === item.id}
                            onClick={(event) => {
                              menuTriggerRef.current = event.currentTarget;
                              setLinkPickerFor(null);
                              setMenuFor(menuFor === item.id ? null : item.id);
                            }}
                            className={`grid size-11 shrink-0 place-items-center rounded-lg text-[#635648] hover:bg-[#f7f1e3] hover:text-[#302821] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] dark:hover:text-[#faf3e6] ${FOCUS_RING}`}
                          >
                            <FiMoreHorizontal aria-hidden='true' />
                          </button>
                          {menuFor === item.id && (
                            <QuickMenu
                              disabled={checklistBusy || pendingChecklist.length > 0}
                              linked={Boolean(item.linkedSubtask)}
                              onCreateLinked={() => createLinkedSubtaskFromItem(item.id)}
                              onLinkExisting={() => {
                                setMenuFor(null);
                                setLinkPickerFor(item.id);
                              }}
                              onUnlink={() => unlinkSubtaskFromItem(item.id)}
                              onDelete={() => deleteChecklistItem(item.id)}
                            />
                          )}
                        </div>
                      </div>
                      {linkPickerFor === item.id && (
                        <div className='ml-6 mt-1 flex flex-wrap items-center gap-2 rounded-lg border border-[#dfd7c8] bg-[#f7f1e3] p-2 text-xs dark:border-[#463f37] dark:bg-[#191a18]'>
                          {eligibleSubtasks.length === 0 ? (
                            <span className='text-[#635648] dark:text-[#c9bbaa]'>
                              No unlinked subtasks on this issue yet.
                            </span>
                          ) : (
                            <select
                              autoFocus
                              defaultValue=''
                              disabled={checklistBusy || pendingChecklist.length > 0}
                              aria-label='Choose a subtask to link'
                              onChange={(event) => {
                                if (event.target.value) linkExistingSubtaskToItem(item.id, event.target.value);
                              }}
                              className={`min-h-11 min-w-0 flex-1 rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] p-2 text-base sm:text-xs dark:border-[#463f37] dark:bg-[#21221f] ${FOCUS_RING}`}
                            >
                              <option value='' disabled>
                                Choose a subtask…
                              </option>
                              {eligibleSubtasks.map((subtask) => (
                                <option key={subtask.key} value={subtask.key}>
                                  {subtask.key} — {subtask.title}
                                </option>
                              ))}
                            </select>
                          )}
                          <button
                            type='button'
                            onClick={() => setLinkPickerFor(null)}
                            className={`min-h-11 rounded-lg px-3 font-bold text-[#302821] hover:bg-[#dfd7c8]/60 dark:text-[#faf3e6] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                      {resolutionPromptFor?.itemId === item.id && (
                        <div className='ml-6 mt-1 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'>
                          <p className='mb-2'>
                            The checklist item and {resolutionPromptFor.subtaskKey} have different completion states.
                            Which one should win?
                          </p>
                          <div className='flex flex-wrap gap-2'>
                            <button
                              type='button'
                              onClick={() =>
                                linkExistingSubtaskToItem(item.id, resolutionPromptFor.subtaskKey, 'checklist')
                              }
                              className={`min-h-11 rounded-lg bg-amber-900/10 px-3 font-bold hover:bg-amber-900/20 ${FOCUS_RING}`}
                            >
                              Use checklist item state
                            </button>
                            <button
                              type='button'
                              onClick={() =>
                                linkExistingSubtaskToItem(item.id, resolutionPromptFor.subtaskKey, 'subtask')
                              }
                              className={`min-h-11 rounded-lg bg-amber-900/10 px-3 font-bold hover:bg-amber-900/20 ${FOCUS_RING}`}
                            >
                              Use subtask state
                            </button>
                            <button
                              type='button'
                              onClick={() => setResolutionPromptFor(null)}
                              className={`min-h-11 rounded-lg px-3 font-bold hover:bg-amber-900/10 ${FOCUS_RING}`}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {/* Always visible Checklist Item Input Form */}
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  addChecklistItem();
                }}
                className='mt-3 flex gap-2'
              >
                <input
                  ref={checklistInputRef}
                  value={newChecklistItem}
                  onChange={(event) => setNewChecklistItem(event.target.value)}
                  placeholder='Add a step…'
                  aria-label='New checklist item'
                  className={`min-h-11 min-w-0 flex-1 rounded-lg border border-[#dfd7c8] bg-[#f7f1e3] px-3 py-1.5 text-base sm:text-xs text-[#302821] placeholder:text-[#635648]/75 dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6] dark:placeholder:text-[#c9bbaa]/75 ${FOCUS_RING}`}
                />
                <button
                  type='submit'
                  disabled={
                    sectionsLoading ||
                    Boolean(sectionErrors.checklist) ||
                    checklistBusy ||
                    pendingChecklist.length > 0 ||
                    !newChecklistItem.trim()
                  }
                  className={`${PRIMARY_BUTTON} min-h-11 text-sm disabled:opacity-60 ${FOCUS_RING}`}
                >
                  {checklistBusy ? 'Adding…' : 'Add'}
                </button>
              </form>
              {checklistError && (
                <p role='alert' className='mt-1 text-sm font-semibold text-rose-700 dark:text-rose-300'>
                  {checklistError}
                </p>
              )}
            </section>
          )}

          {/* Subtasks Card */}
          {subtasksVisible && (
            <section
              aria-labelledby='issue-subtasks-heading'
              className='min-w-0 rounded-2xl border border-[#dfd7c8] bg-[#fcf8ef] p-4 sm:p-6 shadow-sm dark:border-[#463f37] dark:bg-[#21221f]'
            >
              <div className='mb-3 flex items-center justify-between'>
                <div className='flex min-w-0 flex-wrap items-center gap-2'>
                  <h2 id='issue-subtasks-heading' className={SECTION_HEADING}>
                    Subtasks
                  </h2>
                  {subtasks.length > 0 && (
                    <span className='text-sm text-[#635648] dark:text-[#c9bbaa]'>
                      {subtasks.filter((subtask) => subtask.status?.category === 'done').length} of {subtasks.length}{' '}
                      done
                    </span>
                  )}
                </div>
              </div>
              {subtasks.length > 0 && (
                <div className='divide-y divide-[#dfd7c8] overflow-hidden rounded-xl border border-[#dfd7c8] bg-[#f7f1e3]/50 dark:divide-[#463f37] dark:border-[#463f37] dark:bg-[#191a18]/60'>
                  {subtasks.map((subtask) => (
                    <Link
                      key={subtask.key}
                      href={issueHref(subtask.key, `/admin/issues/${issueKey}`)}
                      onClick={(event) => openLinkedIssue(subtask.key, event)}
                      className={`grid min-h-11 grid-cols-[auto_1fr_auto] items-center gap-3 px-3 py-2 text-sm transition hover:bg-[#f7f1e3] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
                    >
                      <span
                        role='img'
                        className='grid size-5 place-items-center text-[#635648] dark:text-[#c9bbaa]'
                        title='Subtask'
                        aria-label='Subtask'
                      >
                        <FiLayers className='size-3.5' aria-hidden='true' />
                      </span>
                      <div className='min-w-0 truncate'>
                        <strong className='mr-2 font-mono text-xs text-[#302821] dark:text-[#faf3e6]'>
                          {subtask.key}
                        </strong>
                        <span className='text-xs text-[#635648] dark:text-[#c9bbaa]'>{subtask.title}</span>
                      </div>
                      {(() => {
                        const capsule = getSubtaskStatusCapsule(subtask.status);
                        return (
                          <span
                            className={`inline-flex h-5 items-center gap-1.5 rounded-full px-2.5 text-xs font-bold transition ${capsule.classes}`}
                          >
                            <span aria-hidden='true' className={`size-1.5 rounded-full shrink-0 ${capsule.dot}`} />
                            {capsule.label}
                          </span>
                        );
                      })()}
                    </Link>
                  ))}
                </div>
              )}
              {/* Always visible Add Subtask Input Form */}
              <form onSubmit={submitNewSubtask} className='mt-3 flex gap-2'>
                <input
                  ref={subtaskInputRef}
                  aria-label='New subtask title'
                  value={newSubtaskTitle}
                  onChange={(event) => setNewSubtaskTitle(event.target.value)}
                  placeholder='Add a subtask…'
                  className={`min-h-11 min-w-0 flex-1 rounded-lg border border-[#dfd7c8] bg-[#f7f1e3] px-3 py-1.5 text-base sm:text-xs text-[#302821] placeholder:text-[#635648]/75 dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6] dark:placeholder:text-[#c9bbaa]/75 ${FOCUS_RING}`}
                />
                <button
                  type='submit'
                  disabled={
                    sectionsLoading || Boolean(sectionErrors.subtasks) || subtaskBusy || !newSubtaskTitle.trim()
                  }
                  className={`${PRIMARY_BUTTON} min-h-11 text-sm disabled:opacity-60 ${FOCUS_RING}`}
                >
                  {subtaskBusy ? 'Creating…' : 'Create'}
                </button>
              </form>
              {subtaskError && (
                <p role='alert' className='mt-1 text-sm font-semibold text-rose-700 dark:text-rose-300'>
                  {subtaskError}
                </p>
              )}
            </section>
          )}

          {/* Images & Attachments Card */}
          {attachmentsVisible && (
            <section
              aria-labelledby='issue-attachments-heading'
              className='min-w-0 rounded-2xl border border-[#dfd7c8] bg-[#fcf8ef] p-4 sm:p-6 shadow-sm dark:border-[#463f37] dark:bg-[#21221f]'
            >
              <div className='mb-3 flex flex-wrap items-center justify-between gap-2'>
                <div>
                  <div className='flex flex-wrap items-center gap-2'>
                    <h2 id='issue-attachments-heading' className={SECTION_HEADING}>
                      Images & Attachments
                    </h2>
                    {uploadStats && !uploadError && (
                      <span className='rounded bg-[#e8efe7] px-2 py-0.5 font-mono text-xs font-semibold text-[#145b43] dark:bg-[#26332b] dark:text-[#88dbb6]'>
                        Compressed {formatBytes(uploadStats.originalSize)} → {formatBytes(uploadStats.compressedSize)} (
                        {Math.round((1 - uploadStats.compressedSize / uploadStats.originalSize) * 100)}% smaller)
                      </span>
                    )}
                  </div>
                  <p className='mt-0.5 text-sm text-[#635648] dark:text-[#c9bbaa]'>
                    Images up to 5 MB · other files up to 10 MB
                  </p>
                </div>
              </div>
              {uploadError && (
                <p
                  role='alert'
                  className='mb-2 min-w-0 text-sm font-semibold break-words text-rose-700 [overflow-wrap:anywhere] dark:text-rose-300'
                >
                  {uploadError}
                </p>
              )}
              <div className='grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5'>
                {attachments.map((attachment) => {
                  const failed = brokenImages.has(attachment.id);
                  const isImg = attachment.mimeType?.startsWith('image/') && !failed;
                  return (
                    <div
                      key={attachment.id}
                      className='flex min-w-0 flex-col overflow-hidden rounded-xl border border-[#dfd7c8] bg-[#f7f1e3] dark:border-[#463f37] dark:bg-[#191a18]'
                    >
                      <button
                        type='button'
                        onClick={() => setPreviewAttachment(attachment)}
                        aria-label={`Preview ${attachment.displayName}`}
                        className={`group grid aspect-[4/3] w-full place-items-center overflow-hidden ${FOCUS_RING}`}
                      >
                        {isImg ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={attachment.url}
                            alt=''
                            onError={() => setBrokenImages((set) => new Set(set).add(attachment.id))}
                            className='size-full object-cover transition duration-200 group-hover:scale-105 motion-reduce:transition-none'
                          />
                        ) : (
                          <span className='flex flex-col items-center gap-1.5 p-3 text-center'>
                            <span className='grid size-10 place-items-center rounded-xl bg-[#dfd7c8]/70 text-[#302821] dark:bg-[#2f302b] dark:text-[#faf3e6]'>
                              <FiFileText className='size-5' aria-hidden='true' />
                            </span>
                            {failed && (
                              <span className='text-xs text-[#635648] dark:text-[#c9bbaa]'>Preview unavailable</span>
                            )}
                          </span>
                        )}
                      </button>
                      <div className='flex min-w-0 items-center gap-0.5 border-t border-[#dfd7c8] py-1 pl-2.5 pr-1 dark:border-[#463f37]'>
                        <div className='min-w-0 flex-1'>
                          <p
                            title={attachment.displayName}
                            className='truncate text-xs font-semibold text-[#302821] dark:text-[#faf3e6]'
                          >
                            {attachment.displayName}
                          </p>
                          <p className='text-xs text-[#635648] dark:text-[#c9bbaa]'>
                            {formatBytes(attachment.byteSize)}
                          </p>
                        </div>
                        <a
                          href={attachment.url}
                          target='_blank'
                          rel='noreferrer'
                          download={attachment.displayName}
                          aria-label={`Download ${attachment.displayName}`}
                          title='Download'
                          className={`grid size-9 shrink-0 place-items-center rounded-lg text-[#635648] hover:bg-[#dfd7c8]/60 hover:text-[#302821] pointer-coarse:size-11 dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] dark:hover:text-[#faf3e6] ${FOCUS_RING}`}
                        >
                          <FiDownload className='size-4' aria-hidden='true' />
                        </a>
                        <button
                          type='button'
                          onClick={() => removeAttachment(attachment.id, attachment.displayName)}
                          aria-label={`Delete ${attachment.displayName}`}
                          title='Delete'
                          className={`grid size-9 shrink-0 place-items-center rounded-lg text-[#635648] hover:bg-rose-50 hover:text-rose-700 pointer-coarse:size-11 dark:text-[#c9bbaa] dark:hover:bg-rose-950/60 dark:hover:text-rose-300 ${FOCUS_RING}`}
                        >
                          <FiTrash2 className='size-4' aria-hidden='true' />
                        </button>
                      </div>
                    </div>
                  );
                })}
                <button
                  type='button'
                  onClick={() => fileInputRef.current?.click()}
                  disabled={sectionsLoading || Boolean(sectionErrors.attachments) || uploading}
                  className={`grid aspect-[4/3] place-items-center rounded-xl border border-dashed border-[#145b43]/50 bg-[#e8efe7]/50 p-3 text-center text-xs font-bold text-[#145b43] transition hover:bg-[#e8efe7] disabled:opacity-60 dark:border-[#88dbb6]/40 dark:bg-[#26332b]/50 dark:text-[#88dbb6] dark:hover:bg-[#26332b] ${FOCUS_RING}`}
                >
                  <span>
                    <FiPaperclip className='mx-auto mb-1.5 size-4' aria-hidden='true' />
                    {uploading ? 'Uploading…' : 'Attach file'}
                  </span>
                </button>
              </div>
            </section>
          )}
          {/* One quiet row instead of three empty cards; each opens its section on demand. */}
          <input
            ref={fileInputRef}
            id='issue-attachment-file-input'
            name='attachment'
            aria-label='Attach file'
            type='file'
            className='hidden'
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) uploadAttachment(file);
            }}
          />
          {(!checklistVisible || !subtasksVisible || !attachmentsVisible) && (
            <section
              aria-labelledby='issue-add-heading'
              className='order-1 min-w-0 rounded-2xl border border-dashed border-[#dfd7c8] p-4 sm:p-5 dark:border-[#463f37]'
            >
              <h2 id='issue-add-heading' className={SECTION_HEADING}>
                Break it down
              </h2>
              <p className='mt-1 max-w-[65ch] text-sm text-[#635648] dark:text-[#c9bbaa]'>
                Checklist steps are quick to-dos inside this issue. Subtasks are issues of their own, with a status and
                assignee; any step can become one later.
              </p>
              <div className='mt-3 flex flex-wrap gap-2'>
                {!checklistVisible && (
                  <button
                    type='button'
                    onClick={() => setShowChecklist(true)}
                    className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-3 text-sm font-semibold text-[#145b43] hover:bg-[#e8efe7] disabled:opacity-50 dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#88dbb6] dark:hover:bg-[#26332b] ${FOCUS_RING}`}
                  >
                    <FiCheck aria-hidden='true' /> Checklist step
                  </button>
                )}
                {!subtasksVisible && (
                  <button
                    type='button'
                    onClick={() => setShowSubtasks(true)}
                    className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-3 text-sm font-semibold text-[#145b43] hover:bg-[#e8efe7] disabled:opacity-50 dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#88dbb6] dark:hover:bg-[#26332b] ${FOCUS_RING}`}
                  >
                    <FiLayers aria-hidden='true' /> Subtask
                  </button>
                )}
                {!attachmentsVisible && (
                  <button
                    type='button'
                    disabled={sectionsLoading || Boolean(sectionErrors.attachments) || uploading}
                    onClick={() => {
                      setShowAttachments(true);
                      fileInputRef.current?.click();
                    }}
                    className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-3 text-sm font-semibold text-[#145b43] hover:bg-[#e8efe7] disabled:opacity-50 dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#88dbb6] dark:hover:bg-[#26332b] ${FOCUS_RING}`}
                  >
                    <FiPaperclip aria-hidden='true' /> Attach file
                  </button>
                )}
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Attachment Lightbox / Modal */}
      {previewAttachment && (
        <Dialog
          open={Boolean(previewAttachment)}
          onClose={() => setPreviewAttachment(null)}
          className='fixed inset-0 z-50 flex items-center justify-center bg-[#191a18]/80 p-4'
        >
          <DialogPanel className='relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#dfd7c8] bg-[#fcf8ef] shadow-2xl dark:border-[#463f37] dark:bg-[#21221f]'>
            <div className='flex flex-wrap items-center justify-between gap-2 border-b border-[#dfd7c8] px-4 py-3 dark:border-[#463f37]'>
              <div className='flex min-w-0 items-center gap-2.5 truncate'>
                <DialogTitle className='truncate text-sm font-bold text-[#302821] dark:text-[#faf3e6]'>
                  {previewAttachment.displayName}
                </DialogTitle>
                <span className='shrink-0 rounded-full bg-[#f7f1e3] px-2.5 py-0.5 text-xs font-semibold text-[#635648] dark:bg-[#191a18] dark:text-[#c9bbaa]'>
                  {formatBytes(previewAttachment.byteSize)}
                </span>
              </div>
              <div className='flex flex-wrap items-center gap-2'>
                <a
                  href={previewAttachment.url}
                  target='_blank'
                  rel='noreferrer'
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#dfd7c8] px-3 py-1.5 text-xs font-semibold text-[#302821] hover:bg-[#f7f1e3] dark:border-[#463f37] dark:text-[#faf3e6] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
                >
                  <FiExternalLink className='size-3.5' aria-hidden='true' /> Open tab
                </a>
                <a
                  href={previewAttachment.url}
                  download={previewAttachment.displayName}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-[#145b43] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#104a36] dark:bg-[#88dbb6] dark:text-[#191a18] ${FOCUS_RING}`}
                >
                  <FiDownload className='size-3.5' aria-hidden='true' /> Download
                </a>
                <button
                  type='button'
                  onClick={() => setPreviewAttachment(null)}
                  aria-label='Close preview'
                  className={`grid size-11 place-items-center rounded-lg text-[#635648] hover:bg-[#f7f1e3] hover:text-[#302821] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] dark:hover:text-[#faf3e6] ${FOCUS_RING}`}
                >
                  <FiX className='size-5' aria-hidden='true' />
                </button>
              </div>
            </div>

            <div className='grid max-h-[calc(92vh-4.5rem)] place-items-center overflow-auto bg-[#f7f1e3]/70 p-4 dark:bg-[#191a18]/70'>
              {previewAttachment.mimeType?.startsWith('image/') && !brokenImages.has(previewAttachment.id) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewAttachment.url}
                  alt={previewAttachment.displayName}
                  onError={() => setBrokenImages((prev) => new Set(prev).add(previewAttachment.id))}
                  className='max-h-[76vh] w-auto max-w-full rounded-lg object-contain shadow-md'
                />
              ) : (
                <div className='flex flex-col items-center gap-3 py-12 text-center'>
                  <div className='grid size-20 place-items-center rounded-2xl bg-[#dfd7c8]/70 text-[#302821] dark:bg-[#2f302b] dark:text-[#faf3e6]'>
                    <FiFileText className='size-10' aria-hidden='true' />
                  </div>
                  <div>
                    <p className='text-base font-bold text-[#302821] dark:text-[#faf3e6]'>
                      {previewAttachment.displayName}
                    </p>
                    <p className='mt-0.5 text-xs text-[#635648] dark:text-[#c9bbaa]'>
                      {previewAttachment.mimeType || 'Document'} • {formatBytes(previewAttachment.byteSize)}
                    </p>
                  </div>
                  <a
                    href={previewAttachment.url}
                    target='_blank'
                    rel='noreferrer'
                    download={previewAttachment.displayName}
                    className={`mt-2 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#145b43] px-5 py-2.5 text-xs font-bold text-white shadow hover:bg-[#104a36] dark:bg-[#88dbb6] dark:text-[#191a18] ${FOCUS_RING}`}
                  >
                    <FiDownload className='size-4' aria-hidden='true' /> Download file
                  </a>
                </div>
              )}
            </div>
          </DialogPanel>
        </Dialog>
      )}

      {/* Delete Issue Confirmation Dialog */}
      {confirmingDelete && (
        <Dialog
          open={confirmingDelete}
          onClose={() => !deleting && setConfirmingDelete(false)}
          className='fixed inset-0 z-50 flex items-center justify-center bg-[#191a18]/70 p-4'
        >
          <DialogPanel className='w-full max-w-md rounded-2xl border border-[#dfd7c8] bg-[#fcf8ef] p-5 shadow-2xl dark:border-[#463f37] dark:bg-[#21221f]'>
            <DialogTitle className='text-base font-bold text-[#302821] dark:text-[#faf3e6]'>
              Delete {issue.key}?
            </DialogTitle>
            <p className='mt-2 text-sm text-[#635648] dark:text-[#c9bbaa]'>
              {issue.type === 'epic'
                ? `Its ${subtasks.length} child issue${subtasks.length === 1 ? '' : 's'} will be kept.`
                : `This will delete ${issue.key}${subtasks.length > 0 ? ` and its ${subtasks.length} subtask${subtasks.length === 1 ? '' : 's'}` : ''}. This cannot be undone.`}
            </p>
            <div className='mt-4 flex flex-wrap justify-end gap-2'>
              <button
                type='button'
                disabled={deleting}
                onClick={() => setConfirmingDelete(false)}
                className={`min-h-11 rounded-lg border border-[#dfd7c8] px-4 text-sm font-semibold text-[#302821] hover:bg-[#f7f1e3] dark:border-[#463f37] dark:text-[#faf3e6] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
              >
                Cancel
              </button>
              <button
                type='button'
                disabled={deleting}
                onClick={deleteIssue}
                className={`min-h-11 rounded-lg bg-rose-700 px-4 text-sm font-bold text-white hover:bg-rose-600 disabled:opacity-60 ${FOCUS_RING}`}
              >
                {deleting ? 'Deleting…' : 'Delete issue'}
              </button>
            </div>
          </DialogPanel>
        </Dialog>
      )}

      {/* Generic Destructive Confirmation Dialog (Checklist / Attachment) */}
      {confirmDialog && (
        <Dialog
          open={Boolean(confirmDialog)}
          onClose={() => setConfirmDialog(null)}
          className='fixed inset-0 z-50 flex items-center justify-center bg-[#191a18]/70 p-4'
        >
          <DialogPanel className='w-full max-w-md rounded-2xl border border-[#dfd7c8] bg-[#fcf8ef] p-5 shadow-2xl dark:border-[#463f37] dark:bg-[#21221f]'>
            <DialogTitle className='text-base font-bold text-[#302821] dark:text-[#faf3e6]'>
              {confirmDialog.title}
            </DialogTitle>
            <p className='mt-2 text-sm text-[#635648] dark:text-[#c9bbaa]'>{confirmDialog.message}</p>
            <div className='mt-4 flex flex-wrap justify-end gap-2'>
              <button
                type='button'
                onClick={() => setConfirmDialog(null)}
                className={`min-h-11 rounded-lg border border-[#dfd7c8] px-4 text-sm font-semibold text-[#302821] hover:bg-[#f7f1e3] dark:border-[#463f37] dark:text-[#faf3e6] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
              >
                Cancel
              </button>
              <button
                type='button'
                onClick={confirmDialog.onConfirm}
                className={`min-h-11 rounded-lg bg-rose-700 px-4 text-sm font-bold text-white hover:bg-rose-600 ${FOCUS_RING}`}
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </DialogPanel>
        </Dialog>
      )}

      {/* Unsaved Draft Route Guard Dialog */}
      {pendingRoute && (
        <Dialog
          open={Boolean(pendingRoute)}
          onClose={() => setPendingRoute(null)}
          className='fixed inset-0 z-50 flex items-center justify-center bg-[#191a18]/70 p-4'
        >
          <DialogPanel className='w-full max-w-md rounded-2xl border border-[#dfd7c8] bg-[#fcf8ef] p-5 shadow-2xl dark:border-[#463f37] dark:bg-[#21221f]'>
            <DialogTitle className='text-base font-bold text-[#302821] dark:text-[#faf3e6]'>
              Leave this issue?
            </DialogTitle>
            <p className='mt-2 text-sm text-[#635648] dark:text-[#c9bbaa]'>
              Unsaved title or comment edits may be lost. Your description draft can be recovered in this tab.
            </p>
            <div className='mt-4 flex flex-wrap justify-end gap-2'>
              <button
                type='button'
                onClick={() => setPendingRoute(null)}
                className={`min-h-11 rounded-lg border border-[#dfd7c8] px-4 text-sm font-semibold text-[#302821] hover:bg-[#f7f1e3] dark:border-[#463f37] dark:text-[#faf3e6] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
              >
                Stay on issue
              </button>
              <button
                type='button'
                onClick={() => {
                  const target = pendingRoute;
                  setPendingRoute(null);
                  skipNavigationGuard.current = true;
                  if (target?.kind === 'close') {
                    onClose?.();
                    return;
                  }
                  if (target?.kind === 'open') {
                    onOpenIssue?.(target.issueKey);
                    return;
                  }
                  router.push(target).catch(() => {
                    skipNavigationGuard.current = false;
                  });
                }}
                className={`min-h-11 rounded-lg bg-[#8d422b] px-4 text-sm font-bold text-white hover:opacity-90 ${FOCUS_RING}`}
              >
                Leave without saving
              </button>
            </div>
          </DialogPanel>
        </Dialog>
      )}
    </>,
    {
      currentIssue: issue,
      title: issue.key,
      titleAs: 'p',
      onAiChanged: async () => {
        loadSections(['subtasks', 'checklist', 'comments']);
        if (!dirtyTitle && !dirtyDescription) {
          const result = await jsonFetch(`/api/issueboard/issues/${encodeURIComponent(issueKey)}`);
          if (result.ok && result.payload?.ok && result.payload.issue) {
            setData((current) => ({ ...current, issue: result.payload.issue }));
            setTitle(result.payload.issue.title);
            setDescription(result.payload.issue.description || '');
            setStatusId(result.payload.issue.status?.id || '');
            setPriority(result.payload.issue.priority);
            setAssignee(result.payload.issue.assignee || '');
            onIssueChanged?.(result.payload.issue);
          }
        }
      }
    }
  );
};

const QuickMenu = ({ linked, onCreateLinked, onLinkExisting, onUnlink, onDelete, disabled }) => {
  const menuRef = useRef(null);
  useEffect(() => {
    const first = menuRef.current?.querySelector('[role="menuitem"]:not(:disabled)');
    first?.focus();
  }, []);
  const handleKeyDown = (event) => {
    const items = [...(menuRef.current?.querySelectorAll('[role="menuitem"]:not(:disabled)') || [])];
    if (!items.length) return;
    const index = items.indexOf(document.activeElement);
    const move = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (move) {
      event.preventDefault();
      items[(index + move + items.length) % items.length]?.focus();
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      items[event.key === 'Home' ? 0 : items.length - 1]?.focus();
    }
  };
  return (
    <div
      ref={menuRef}
      role='menu'
      aria-label='Checklist item actions'
      onKeyDown={handleKeyDown}
      className='absolute right-0 top-11 z-20 w-56 rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-1.5 text-xs shadow-xl dark:border-[#463f37] dark:bg-[#21221f]'
    >
      {linked ? (
        <button
          type='button'
          role='menuitem'
          disabled={disabled}
          onClick={onUnlink}
          className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[#302821] hover:bg-[#f7f1e3] dark:text-[#faf3e6] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
        >
          <FiX aria-hidden='true' /> Unlink subtask
        </button>
      ) : (
        <>
          <button
            type='button'
            role='menuitem'
            disabled={disabled}
            onClick={onCreateLinked}
            className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[#302821] hover:bg-[#f7f1e3] dark:text-[#faf3e6] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
          >
            <FiCheck aria-hidden='true' /> Create linked subtask
          </button>
          <button
            type='button'
            role='menuitem'
            disabled={disabled}
            onClick={onLinkExisting}
            className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[#302821] hover:bg-[#f7f1e3] dark:text-[#faf3e6] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
          >
            <FiLayers aria-hidden='true' /> Link existing subtask
          </button>
        </>
      )}
      {onDelete && (
        <button
          type='button'
          role='menuitem'
          disabled={disabled}
          onClick={onDelete}
          className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/60 ${FOCUS_RING}`}
        >
          <FiTrash2 aria-hidden='true' /> Delete checklist item
        </button>
      )}
    </div>
  );
};

export default IssueDetail;
