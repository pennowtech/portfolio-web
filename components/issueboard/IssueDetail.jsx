import Link from 'next/link';
import { useRouter } from 'next/router';
import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FiArrowLeft,
  FiCheck,
  FiChevronDown,
  FiDownload,
  FiEdit2,
  FiExternalLink,
  FiEye,
  FiFileText,
  FiLayers,
  FiMoreHorizontal,
  FiPaperclip,
  FiPlus,
  FiSearch,
  FiTrash2,
  FiUser,
  FiUsers,
  FiX
} from 'react-icons/fi';
import imageCompression from 'browser-image-compression';
import IssueboardShell from './IssueboardShell';
import MarkdownEditor, { MarkdownPreview } from './MarkdownEditor';
import { getSafeIssueboardReturnTo, issueHref } from '@utils/issueboardNavigation';

const undoTime = () => performance.now();

const formatBytes = (bytes) => {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

// Colors here must stay in sync with `typePresentation` in IssueboardWorkspace.jsx --
// same issue type, same color, on every screen. Tailwind needs literal class strings
// (no dynamic `text-${color}-600`), so this can't share code with that map directly,
// but the color-per-type choice below is intentionally identical to it.
const getIssueTypeCapsule = (type) => {
  const normalized = (type || 'task').toLowerCase();
  if (normalized === 'bug') {
    return {
      classes:
        'border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/60 dark:text-rose-400',
      label: 'Bug'
    };
  }
  if (normalized === 'story') {
    return {
      classes:
        'border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-950/60 dark:text-emerald-400',
      label: 'Story'
    };
  }
  if (normalized === 'epic') {
    return {
      classes:
        'border border-violet-500/30 bg-violet-500/10 text-violet-700 dark:border-violet-500/30 dark:bg-violet-950/60 dark:text-violet-400',
      label: 'Epic'
    };
  }
  if (normalized === 'subtask') {
    return {
      classes:
        'border border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:border-cyan-500/30 dark:bg-cyan-950/60 dark:text-cyan-400',
      label: 'Subtask'
    };
  }
  return {
    classes:
      'border border-blue-500/30 bg-blue-500/10 text-blue-700 dark:border-blue-500/30 dark:bg-blue-950/60 dark:text-blue-400',
    label: capitalize(normalized)
  };
};

const capitalize = (value) => (value ? value.charAt(0).toUpperCase() + value.slice(1) : value);

const getSubtaskStatusCapsule = (status) => {
  const category = (status?.category || '').toLowerCase();
  const name = (status?.name || '').toLowerCase();

  // Done: Green capsule with solid emerald dot
  if (category === 'done' || name.includes('done') || name.includes('complete') || name.includes('resolved')) {
    return {
      classes:
        'border border-emerald-500/40 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/60 dark:text-emerald-300',
      dot: 'bg-emerald-500',
      label: status?.name || 'Done'
    };
  }

  // In Progress: Vibrant Blue / Amber with pulsing dot
  if (category === 'in_progress' || name.includes('progress') || name.includes('doing') || name.includes('active')) {
    return {
      classes:
        'border border-blue-500/40 bg-blue-50 text-blue-800 dark:border-blue-500/30 dark:bg-blue-950/60 dark:text-blue-300',
      dot: 'bg-blue-500 animate-pulse ring-2 ring-blue-300 dark:ring-blue-900',
      label: status?.name || 'In Progress'
    };
  }

  // Review / QA / Testing: Purple capsule with purple dot
  if (name.includes('review') || name.includes('test') || name.includes('qa')) {
    return {
      classes:
        'border border-purple-500/40 bg-purple-50 text-purple-800 dark:border-purple-500/30 dark:bg-purple-950/60 dark:text-purple-300',
      dot: 'bg-purple-500',
      label: status?.name || 'Review'
    };
  }

  // To Do: Sky Blue capsule with sky dot
  if (category === 'todo' || name.includes('todo') || name.includes('to do') || name.includes('ready')) {
    return {
      classes:
        'border border-sky-500/40 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-950/60 dark:text-sky-300',
      dot: 'bg-sky-500',
      label: status?.name || 'To Do'
    };
  }

  // Backlog: Cool Violet / Slate capsule with violet dot
  if (category === 'backlog' || name.includes('backlog') || name.includes('triage')) {
    return {
      classes:
        'border border-violet-400/40 bg-violet-50 text-violet-800 dark:border-violet-500/30 dark:bg-violet-950/50 dark:text-violet-300',
      dot: 'bg-violet-400',
      label: status?.name || 'Backlog'
    };
  }

  // Fallback
  return {
    classes:
      'border border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
    dot: 'bg-slate-400',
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

const IssueDetail = ({ adminEmail, issueKey }) => {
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
  const [addingSubtask, setAddingSubtask] = useState(false);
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
  const [checklistEditorOpen, setChecklistEditorOpen] = useState(false);
  const [menuFor, setMenuFor] = useState(null);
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
  const returnTo = useMemo(() => getSafeIssueboardReturnTo(router.query.returnTo), [router.query.returnTo]);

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
        labels: [`${project}/labels`, (payload) => setProjectLabels(payload.labels || [])]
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
          commentComposerRef.current?.focus();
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
    }
  };

  const acceptLatestIssue = () => {
    if (!conflictIssue) return;
    const previous = data.issue;
    if (title === previous.title) setTitle(conflictIssue.title);
    if (priority === previous.priority) setPriority(conflictIssue.priority);
    if (statusId === (previous.status?.id || '')) setStatusId(conflictIssue.status?.id || '');
    if (assignee === (previous.assignee || '')) setAssignee(conflictIssue.assignee || '');
    if (description === (previous.description || '')) setDescription(conflictIssue.description || '');
    setData((current) => ({ ...current, issue: conflictIssue }));
    setConflictIssue(null);
    setDescriptionError(null);
    setSaveError(null);
    setSaveNotice('Latest issue loaded. Review your draft, then save again.');
  };

  const dirtyDescription = description !== (data.issue?.description || '');
  const dirtyProperties = Boolean(
    data.issue &&
    (title !== data.issue.title ||
      priority !== data.issue.priority ||
      statusId !== (data.issue.status?.id || '') ||
      assignee !== (data.issue.assignee || ''))
  );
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

  const hasDraft = Boolean(
    data.issue && (dirtyDescription || dirtyProperties || newComment.trim() || editingCommentId)
  );
  useEffect(() => {
    if (!hasDraft) return undefined;
    const beforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    const routeChange = (url) => {
      if (
        skipNavigationGuard.current ||
        url === router.asPath ||
        window.confirm(
          'Leave this issue? Unsaved details and comment edits may be lost. Your description draft can be recovered in this tab.'
        )
      )
        return;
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
    let next;
    if (selectedAssignees.includes(trimmed)) {
      next = selectedAssignees.filter((a) => a !== trimmed);
    } else {
      next = [...selectedAssignees, trimmed];
    }
    if (!saving) setAssignee(next.join(', '));
  };

  const removeAssignee = (name) => {
    const next = selectedAssignees.filter((a) => a !== name.trim());
    if (!saving) setAssignee(next.join(', '));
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
      return [...prev, { id: name, name, backgroundColor: '#0284c7', textColor: '#ffffff' }];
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
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [assigneePickerOpen, labelPickerOpen, menuFor, issueActionsOpen]);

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

      const mime = uploadBlob.type || file.type || 'application/octet-stream';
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

  const removeAttachment = async (attachmentId) => {
    if (!window.confirm('Delete this attachment? This cannot be undone.')) return;
    setUploadError(null);
    const previous = attachments;
    setAttachments((current) => current.filter((entry) => entry.id !== attachmentId));
    const { ok, payload } = await jsonFetch(
      `/api/issueboard/issues/${encodeURIComponent(issueKey)}/attachments/${attachmentId}`,
      { method: 'DELETE' }
    );
    if (!ok || !payload?.ok) {
      setAttachments(previous);
      setUploadError(payload?.error?.message || 'Could not delete the image.');
    }
  };

  const [archiving, setArchiving] = useState(false);
  const toggleArchived = async () => {
    if (!data.issue || archiving || saving) return;
    setArchiving(true);
    setSaveError(null);
    const { ok, payload } = await jsonFetch(`/api/issueboard/issues/${encodeURIComponent(issueKey)}/archive`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ archived: !data.issue.archivedAt })
    });
    if (!ok || !payload?.ok) {
      setSaveError(payload?.error?.message || 'Could not update the archived state.');
      setArchiving(false);
      return;
    }
    setData((current) => ({ ...current, issue: payload.issue }));
    setArchiving(false);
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
    router.push(returnTo).catch(() => {
      skipNavigationGuard.current = false;
    });
  };

  const issue = data.issue;
  const closeIssue = () => router.push(returnTo).catch(() => {});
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
  };
  const deleteChecklistItem = async (id) => {
    if (checklistBusy || pendingChecklist.length) return;
    setMenuFor(null);
    if (!window.confirm('Delete this checklist item? This cannot be undone.')) return;
    setChecklistBusy(true);
    setChecklistError(null);
    const { ok, payload } = await jsonFetch(`/api/issueboard/checklist-items/${id}`, { method: 'DELETE' });
    setChecklistBusy(false);
    if (!ok || !payload?.ok) {
      setChecklistError(payload?.error?.message || 'Could not delete the checklist item.');
      return;
    }
    setChecklist((items) => items.filter((item) => item.id !== id));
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
    setSubtasks((items) => [...items, payload.issue]);
    setMenuFor(null);
    setAddingSubtask(false);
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
  const currentProject = projects.find((project) => project.key === issueKey.split('-')[0]) || null;

  if (data.status === 'loading') {
    return (
      <IssueboardShell
        adminEmail={adminEmail}
        currentView=''
        currentProject={currentProject}
        projects={projects}
        title={issueKey}
      >
        <p role='status' className='py-6 text-sm text-slate-600 dark:text-slate-300'>
          Loading issue…
        </p>
      </IssueboardShell>
    );
  }

  if (data.status === 'not-found') {
    return (
      <IssueboardShell
        adminEmail={adminEmail}
        currentView=''
        currentProject={currentProject}
        projects={projects}
        title={issueKey}
      >
        <div className='rounded-2xl border border-dashed border-slate-300 bg-white p-7 text-center dark:border-slate-700 dark:bg-slate-900'>
          <h2 className='font-bold'>Issue not found</h2>
          <p className='mt-1 text-sm text-slate-500'>{issueKey} does not exist or was deleted.</p>
        </div>
      </IssueboardShell>
    );
  }

  if (data.status === 'unavailable') {
    return (
      <IssueboardShell
        adminEmail={adminEmail}
        currentView=''
        currentProject={currentProject}
        projects={projects}
        title={issueKey}
      >
        <div className='rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'>
          <strong className='block'>Issue management is temporarily unavailable</strong>
          <p className='mt-1 text-sm leading-5'>{data.error}</p>
          <button type='button' className='button mt-3' onClick={load}>
            Try again
          </button>
        </div>
      </IssueboardShell>
    );
  }

  return (
    <IssueboardShell
      adminEmail={adminEmail}
      currentView=''
      currentProject={currentProject}
      projects={projects}
      title={issue.key}
    >
      {Object.keys(sectionErrors).length > 0 && (
        <div
          role='alert'
          className='mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200'
        >
          Could not load{' '}
          {Object.keys(sectionErrors)
            .map(
              (name) =>
                ({ users: 'project assignees', labels: 'project labels', checklist: 'checklist items' })[name] || name
            )
            .join(', ')}
          . Some information may be missing.{' '}
          <button
            type='button'
            disabled={sectionsLoading}
            onClick={() => loadSections(Object.keys(sectionErrors))}
            className='ml-2 min-h-11 font-semibold underline'
          >
            Retry
          </button>
        </div>
      )}
      {sectionsLoading && (
        <p role='status' className='mb-2 text-xs text-slate-500'>
          Loading related issue details…
        </p>
      )}
      {conflictFetchFailed && !conflictIssue && (
        <div
          role='alert'
          className='mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm dark:bg-amber-950/40'
        >
          Could not retrieve the latest issue. Your draft is preserved.{' '}
          <button
            type='button'
            disabled={conflictRetrying}
            className='min-h-11 font-semibold underline'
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
          className='mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-800 dark:bg-amber-950/40'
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
          <button type='button' onClick={acceptLatestIssue} className='button mt-3 min-h-11'>
            Keep draft and review latest
          </button>
        </section>
      )}
      {/* Top Header & Command Bar */}
      <div className='mb-4 flex min-w-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-slate-800/80'>
        <div className='flex flex-wrap items-center gap-2'>
          <button
            type='button'
            onClick={closeIssue}
            className='inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
          >
            <FiArrowLeft className='size-3.5' />{' '}
            {returnTo.startsWith('/admin/issues/') ? 'Back to issue' : 'Back to board'}
          </button>
          <span
            className={`inline-flex h-6 items-center rounded-full px-2.5 text-xs font-semibold ${getIssueTypeCapsule(issue.type).classes}`}
          >
            {getIssueTypeCapsule(issue.type).label}
          </span>
        </div>
        <div className='flex flex-wrap items-center gap-2.5'>
          {saveError && (
            <span role='alert' className='basis-full text-sm text-rose-700 dark:text-rose-400'>
              {saveError}
            </span>
          )}
          {saveNotice && (
            <span role='status' className='text-sm text-emerald-700 dark:text-emerald-400'>
              {saveNotice}
            </span>
          )}
          {/* Status Pill Badge */}
          <span
            className={`hidden sm:inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${getSubtaskStatusCapsule(data.statuses.find((item) => item.id === statusId)).classes}`}
          >
            <span
              className={`size-1.5 rounded-full ${getSubtaskStatusCapsule(data.statuses.find((item) => item.id === statusId)).dot.split(' ')[0]}`}
            />
            {data.statuses.find((s) => s.id === statusId)?.name || 'Unknown status'}
          </span>
          {/* Priority Pill Badge */}
          <span
            className={`hidden sm:inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold ${
              priority === 'highest'
                ? 'border-rose-500/30 bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400'
                : priority === 'high'
                  ? 'border-amber-500/30 bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400'
                  : 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {capitalize(priority)}
          </span>
          {issue.archivedAt && (
            <span className='rounded-full bg-slate-200 px-2.5 py-1 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300'>
              Archived
            </span>
          )}
          <button
            type='button'
            aria-expanded={issueActionsOpen}
            aria-label='Issue actions'
            onClick={(event) => {
              menuTriggerRef.current = event.currentTarget;
              setIssueActionsOpen((open) => !open);
            }}
            className='inline-flex min-h-11 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900'
          >
            <FiMoreHorizontal /> <span className='hidden min-[360px]:inline'>Actions</span>
          </button>
          {issueActionsOpen && (
            <div className='flex flex-wrap items-center gap-2'>
              <button
                type='button'
                onClick={toggleArchived}
                disabled={archiving || saving}
                className='min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              >
                {archiving ? '…' : issue.archivedAt ? 'Restore' : 'Archive'}
              </button>
              {confirmingDelete ? (
                <span className='inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-2 py-1 text-xs dark:border-rose-800 dark:bg-rose-950/40'>
                  <span className='font-semibold text-rose-800 dark:text-rose-200'>
                    {issue.type === 'epic'
                      ? `Delete ${issue.key}? Its ${subtasks.length} child issue${subtasks.length === 1 ? '' : 's'} will be kept.`
                      : `Delete ${issue.key}${subtasks.length > 0 ? ` and its ${subtasks.length} subtask${subtasks.length === 1 ? '' : 's'}` : ''}? This cannot be undone.`}
                  </span>
                  <button
                    type='button'
                    onClick={deleteIssue}
                    disabled={deleting}
                    className='min-h-11 rounded-md bg-rose-600 px-3 font-bold text-white hover:bg-rose-500 disabled:opacity-60'
                  >
                    {deleting ? 'Deleting…' : 'Delete'}
                  </button>
                  <button
                    type='button'
                    onClick={() => setConfirmingDelete(false)}
                    disabled={deleting}
                    className='min-h-11 rounded-md px-3 font-semibold text-slate-600 hover:bg-white/70 dark:text-slate-300 dark:hover:bg-slate-800'
                  >
                    Cancel
                  </button>
                </span>
              ) : (
                <button
                  type='button'
                  onClick={() => setConfirmingDelete(true)}
                  className='min-h-11 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 shadow-sm transition hover:bg-rose-50 dark:border-rose-900 dark:bg-slate-900 dark:text-rose-300 dark:hover:bg-rose-950/40'
                >
                  Delete
                </button>
              )}
            </div>
          )}
          {dirtyProperties && (
            <button
              type='button'
              onClick={() => saveChanges()}
              disabled={
                saving || archiving || deleting || Boolean(conflictIssue) || !dirtyProperties || title.trim().length < 3
              }
              className='button text-xs disabled:cursor-not-allowed disabled:opacity-60'
            >
              {saving ? 'Saving…' : 'Save details'}
            </button>
          )}
        </div>
      </div>

      <div className='grid min-w-0 grid-cols-[minmax(0,1fr)] items-start xl:grid-rows-[auto_1fr] gap-4 xl:grid-cols-[minmax(0,1.7fr)_20rem] xl:gap-6'>
        {/* Left Primary Column */}
        <div className='min-w-0 space-y-4 xl:col-start-1 xl:row-start-1 xl:space-y-6'>
          <div>
            {titleEditing ? (
              <>
                <textarea
                  autoFocus
                  rows={1}
                  maxLength={200}
                  disabled={saving}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  aria-label='Issue title'
                  className='block w-full min-w-0 resize-none rounded-lg border border-slate-300 bg-white px-2 py-1 text-xl font-bold field-sizing-content sm:text-2xl md:text-3xl dark:border-slate-700 dark:bg-slate-900'
                />
                {title.trim().length < 3 && (
                  <p role='alert' className='mt-2 text-sm text-rose-700 dark:text-rose-300'>
                    Title must be at least 3 characters.
                  </p>
                )}
                <div className='flex justify-end gap-2'>
                  <button
                    type='button'
                    onClick={() => {
                      setTitle(issue.title);
                      titleReturnFocus.current = true;
                      setTitleEditing(false);
                    }}
                    disabled={saving}
                    className='min-h-11 px-3 text-sm font-semibold'
                  >
                    Cancel
                  </button>
                  <button
                    type='button'
                    onClick={() => saveChanges()}
                    disabled={title.trim().length < 3 || saving || archiving || deleting || Boolean(conflictIssue)}
                    className='min-h-11 px-3 text-sm font-semibold text-emerald-700 dark:text-emerald-400'
                  >
                    {saving ? 'Saving…' : 'Save details'}
                  </button>
                </div>
              </>
            ) : (
              <div className='flex min-w-0 items-start gap-2'>
                <h2 className='min-w-0 flex-1 break-words text-xl font-bold tracking-tight sm:text-2xl md:text-3xl'>
                  {title}
                </h2>
                <button
                  type='button'
                  id='edit-issue-title'
                  aria-label='Edit issue title'
                  onClick={() => setTitleEditing(true)}
                  className='grid size-11 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800'
                >
                  <FiEdit2 />
                </button>
              </div>
            )}
            <p className='mt-1 text-xs text-slate-500 dark:text-slate-400'>
              Created by{' '}
              <span className='font-medium text-slate-700 dark:text-slate-300'>
                {issue.reporter || 'Local development'}
              </span>{' '}
              · Updated{' '}
              {new Date(issue.updatedAt || issue.createdAt).toLocaleDateString(undefined, {
                dateStyle: 'medium'
              })}
            </p>
          </div>

          {/* Description */}
          <section
            aria-labelledby='issue-description-heading'
            className='min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-slate-900'
          >
            <div className='mb-3 flex items-center justify-between gap-2'>
              <h2 id='issue-description-heading' className='text-base font-semibold'>
                Description
              </h2>
              {!descriptionEditing && (
                <button
                  type='button'
                  id='edit-issue-description'
                  onClick={beginIssueEdit}
                  className='min-h-11 rounded-lg px-3 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-emerald-400 dark:hover:bg-emerald-950'
                >
                  Edit description
                </button>
              )}
              {descriptionEditing && (
                <span className='text-xs text-slate-500' role='status'>
                  {dirtyDescription ? 'Unsaved changes' : 'Editing'}
                </span>
              )}
            </div>
            {descriptionEditing ? (
              <>
                <MarkdownEditor
                  value={description}
                  onChange={setDescription}
                  placeholder='Describe the issue using Markdown…'
                  ariaLabel='Issue description'
                  autoFocus
                  minHeight='min-h-48'
                  readOnly={saving}
                  onSave={() => saveChanges(true)}
                />
                {descriptionError && (
                  <p role='alert' className='mt-3 text-sm text-rose-700 dark:text-rose-400'>
                    {descriptionError}
                  </p>
                )}
                <div className='mt-3 flex flex-wrap items-center justify-end gap-2'>
                  <button
                    type='button'
                    disabled={saving}
                    onClick={cancelDescriptionEdit}
                    className='min-h-11 rounded-lg px-4 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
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
                    className='button min-h-11 text-sm disabled:opacity-50'
                  >
                    {saving ? 'Saving…' : 'Save description'}
                  </button>
                </div>
                {description.length > 20000 && (
                  <p role='alert' className='mt-2 text-sm text-rose-700'>
                    Description must be at most 20,000 characters.
                  </p>
                )}
              </>
            ) : (
              <div className='min-w-0 text-sm text-slate-700 dark:text-slate-300'>
                {description ? (
                  <MarkdownPreview>{description}</MarkdownPreview>
                ) : (
                  <p className='text-slate-500'>No description yet. Add context and acceptance criteria.</p>
                )}
              </div>
            )}
            {descriptionNotice && (
              <p role='status' className='mt-3 text-sm font-medium text-emerald-700 dark:text-emerald-400'>
                {descriptionNotice}
              </p>
            )}
          </section>
        </div>
        {/* Right Inspector & Relationships Panel */}
        <aside className='min-w-0 space-y-4 xl:col-start-2 xl:row-start-1 xl:row-span-2'>
          {/* Properties Card */}
          <div className='min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm dark:border-slate-800/90 dark:bg-slate-900/60'>
            <button
              type='button'
              aria-expanded={propertiesOpen}
              onClick={() => setPropertiesOpen((open) => !open)}
              className='flex min-h-11 w-full items-center justify-between gap-2 text-sm font-semibold xl:hidden'
            >
              Properties{' '}
              <span className='ml-auto text-xs font-normal text-slate-500'>
                {dirtyProperties && (
                  <span className='mr-1 font-semibold text-amber-700 dark:text-amber-400'>Unsaved · </span>
                )}
                {data.statuses.find((item) => item.id === statusId)?.name} · {capitalize(priority)}
              </span>
              <FiChevronDown className={propertiesOpen ? 'rotate-180' : ''} />
            </button>
            {labelError && !propertiesOpen && (
              <p role='alert' className='mt-2 text-sm text-rose-700 xl:hidden dark:text-rose-300'>
                {labelError}
              </p>
            )}
            <div className={`${propertiesOpen ? 'block' : 'hidden'} space-y-4 xl:block`}>
              <h2 className='hidden border-b border-slate-100 pb-2 text-xs font-bold uppercase tracking-wider text-slate-500 xl:block dark:border-slate-800 dark:text-slate-400'>
                Properties
              </h2>
              <p className='text-xs text-slate-600 dark:text-slate-300'>
                {dirtyProperties ? 'Unsaved issue details' : 'Status, priority and assignee save together.'}
              </p>
              <label className='grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-2 text-sm'>
                <span className='text-xs text-slate-500'>Status</span>
                <select
                  disabled={saving}
                  value={statusId}
                  onChange={(event) => setStatusId(event.target.value)}
                  className='min-w-0 min-h-11 rounded-lg border border-slate-300 bg-transparent p-2 text-sm font-semibold text-emerald-700 outline-none focus:border-emerald-500 dark:border-slate-700 dark:text-emerald-400 dark:bg-slate-950'
                >
                  {data.statuses.map((status) => (
                    <option key={status.id} value={status.id}>
                      {status.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className='grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-2 text-sm'>
                <span className='text-xs text-slate-500'>Priority</span>
                <select
                  disabled={saving}
                  value={priority}
                  onChange={(event) => setPriority(event.target.value)}
                  className='min-w-0 min-h-11 rounded-lg border border-slate-300 bg-transparent p-2 text-sm font-semibold outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-950'
                >
                  {['highest', 'high', 'medium', 'low', 'lowest'].map((level) => (
                    <option key={level} value={level}>
                      {capitalize(level)}
                    </option>
                  ))}
                </select>
              </label>
              {/* Assignee multi-select picker */}
              <div className='grid grid-cols-[5.5rem_minmax(0,1fr)] items-start gap-2 text-sm'>
                <span className='pt-1 text-xs text-slate-500'>Assignee</span>
                <div className='relative picker-container min-w-0'>
                  {selectedAssignees.length === 0 ? (
                    <div className='flex items-center justify-between gap-2'>
                      <span className='text-xs italic text-slate-400 dark:text-slate-500'>Unassigned</span>
                      <button
                        type='button'
                        id='assignee-picker-trigger'
                        aria-expanded={assigneePickerOpen}
                        onClick={(event) => {
                          menuTriggerRef.current = event.currentTarget;
                          setAssigneePickerOpen((open) => !open);
                          setLabelPickerOpen(false);
                        }}
                        className='shrink-0 ml-auto inline-flex items-center gap-1 min-h-11 rounded-lg border border-dashed border-slate-300 px-3 text-xs font-semibold text-slate-600 hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:text-slate-400 dark:hover:border-emerald-500 dark:hover:text-emerald-400'
                      >
                        <FiPlus className='size-2.5' /> Assign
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
                              className='inline-flex min-h-11 items-center gap-1 rounded-xl border border-slate-200 bg-slate-100 pl-2 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                            >
                              <span className='grid size-4 place-items-center rounded-full bg-emerald-700 text-[9px] font-bold text-white'>
                                {initial}
                              </span>
                              <span className='max-w-[90px] truncate'>{user}</span>
                              <button
                                type='button'
                                onClick={() => removeAssignee(user)}
                                aria-label={`Remove assignee ${user}`}
                                className='grid size-11 shrink-0 place-items-center rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700'
                              >
                                <FiX className='size-4' />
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
                        className='inline-flex items-center gap-1 min-h-11 rounded-lg border border-dashed border-slate-300 px-3 text-xs font-semibold text-slate-600 hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:text-slate-400 dark:hover:border-emerald-500 dark:hover:text-emerald-400'
                      >
                        <FiPlus className='size-2.5' /> Assign
                      </button>
                    </div>
                  )}

                  {assigneePickerOpen && (
                    <div className='absolute right-0 top-full z-20 mt-1.5 w-64 max-w-[calc(100vw-3rem)] rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900'>
                      <div className='mb-2 flex items-center gap-1.5 rounded-lg border border-slate-200 px-2 py-1 dark:border-slate-700'>
                        <FiSearch className='size-3 text-slate-400' />
                        <input
                          autoFocus
                          value={assigneeSearch}
                          onChange={(e) => setAssigneeSearch(e.target.value)}
                          placeholder='Filter project users…'
                          className='w-full bg-transparent text-xs outline-none'
                        />
                      </div>
                      <div className='max-h-48 overflow-y-auto space-y-1'>
                        {availableUsers
                          .filter((u) => !assigneeSearch || u.name.toLowerCase().includes(assigneeSearch.toLowerCase()))
                          .map((u) => {
                            const isSelected = selectedAssignees.includes(u.name);
                            const initial = u.name.charAt(0).toUpperCase();
                            return (
                              <button
                                key={u.email || u.name}
                                type='button'
                                aria-pressed={isSelected}
                                onClick={() => toggleAssignee(u.name)}
                                className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs transition ${
                                  isSelected
                                    ? 'bg-emerald-50 font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                                }`}
                              >
                                <div className='flex items-center gap-2 min-w-0'>
                                  <span className='grid size-5 shrink-0 place-items-center rounded-full bg-gradient-to-br from-emerald-600 to-teal-700 text-[10px] font-bold text-white'>
                                    {initial}
                                  </span>
                                  <span className='truncate'>{u.name}</span>
                                </div>
                                {isSelected && <FiCheck className='size-3.5 text-emerald-600 dark:text-emerald-400' />}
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
                              className='flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40'
                            >
                              <FiPlus className='size-3' /> Assign custom &quot;{assigneeSearch}&quot;
                            </button>
                          )}
                      </div>
                      {selectedAssignees.length > 0 && (
                        <div className='mt-2 border-t border-slate-100 pt-1.5 dark:border-slate-800'>
                          <button
                            type='button'
                            onClick={() => !saving && setAssignee('')}
                            className='w-full rounded-md py-1 text-center text-[11px] font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                          >
                            Clear all assignees
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Labels multi-select picker */}
              <div className='grid grid-cols-[5.5rem_minmax(0,1fr)] items-start gap-2 text-sm'>
                <span className='pt-1 text-xs text-slate-500'>
                  Labels <span className='block text-xs'>Save immediately</span>
                </span>
                <div className='relative picker-container min-w-0'>
                  {!issue.labels || issue.labels.length === 0 ? (
                    <div className='flex items-center justify-between gap-2'>
                      <span className='text-xs italic text-slate-400 dark:text-slate-500'>None</span>
                      <button
                        type='button'
                        id='label-picker-trigger'
                        aria-expanded={labelPickerOpen}
                        onClick={(event) => {
                          menuTriggerRef.current = event.currentTarget;
                          setLabelPickerOpen((open) => !open);
                          setAssigneePickerOpen(false);
                        }}
                        className='shrink-0 ml-auto inline-flex items-center gap-1 min-h-11 rounded-lg border border-dashed border-slate-300 px-3 text-xs font-semibold text-slate-600 hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:text-slate-400 dark:hover:border-emerald-500 dark:hover:text-emerald-400'
                      >
                        <FiPlus className='size-2.5' /> Label
                      </button>
                    </div>
                  ) : (
                    <div className='flex flex-col items-start gap-1.5 min-w-0 max-w-full'>
                      <div className='flex flex-col items-start gap-1 w-full min-w-0'>
                        {issue.labels.map((label) => (
                          <div key={label.id} className='w-full min-w-0 max-w-full overflow-hidden'>
                            <span
                              title={label.name}
                              className='inline-flex min-h-11 max-w-full items-center gap-1 rounded-xl pl-2 text-xs font-bold overflow-hidden'
                              style={{ backgroundColor: label.backgroundColor, color: label.textColor }}
                            >
                              <span className='truncate'>{label.name}</span>
                              <button
                                type='button'
                                onClick={() => removeLabel(label.id)}
                                aria-label={`Remove label ${label.name}`}
                                disabled={labelBusy}
                                className='grid size-11 shrink-0 place-items-center opacity-80 hover:opacity-100'
                              >
                                <FiX className='size-4' />
                              </button>
                            </span>
                          </div>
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
                        className='inline-flex items-center gap-1 min-h-11 rounded-lg border border-dashed border-slate-300 px-3 text-xs font-semibold text-slate-600 hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:text-slate-400 dark:hover:border-emerald-500 dark:hover:text-emerald-400'
                      >
                        <FiPlus className='size-2.5' /> Label
                      </button>
                    </div>
                  )}

                  {labelPickerOpen && (
                    <div className='absolute right-0 top-full z-20 mt-1.5 w-64 max-w-[calc(100vw-3rem)] rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900'>
                      <div className='mb-2 flex items-center gap-1.5 rounded-lg border border-slate-200 px-2 py-1 dark:border-slate-700'>
                        <FiSearch className='size-3 text-slate-400' />
                        <input
                          autoFocus
                          value={labelSearch}
                          onChange={(e) => setLabelSearch(e.target.value)}
                          placeholder='Filter project labels…'
                          className='w-full bg-transparent text-xs outline-none'
                        />
                      </div>
                      <div className='max-h-48 overflow-y-auto space-y-1'>
                        {projectLabels
                          .filter((l) => !labelSearch || l.name.toLowerCase().includes(labelSearch.toLowerCase()))
                          .map((l) => {
                            const isAttached = issue.labels?.some(
                              (il) => il.id === l.id || il.name.toLowerCase() === l.name.toLowerCase()
                            );
                            return (
                              <button
                                key={l.id || l.name}
                                type='button'
                                aria-pressed={isAttached}
                                disabled={labelBusy}
                                onClick={() => toggleLabel(l)}
                                className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs transition ${
                                  isAttached
                                    ? 'bg-slate-100 font-bold dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                <span
                                  className='inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold'
                                  style={{ backgroundColor: l.backgroundColor, color: l.textColor }}
                                >
                                  {l.name}
                                </span>
                                {isAttached && <FiCheck className='size-3.5 text-emerald-600 dark:text-emerald-400' />}
                              </button>
                            );
                          })}
                        {labelSearch &&
                          !projectLabels.some((l) => l.name.toLowerCase() === labelSearch.toLowerCase()) && (
                            <button
                              type='button'
                              onClick={() => addLabelWithName(labelSearch)}
                              className='flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40'
                            >
                              <FiPlus className='size-3' /> Create and add &quot;{labelSearch}&quot;
                            </button>
                          )}
                      </div>
                    </div>
                  )}
                  {labelBusy && (
                    <p role='status' className='mt-1 text-sm text-slate-500'>
                      Saving label…
                    </p>
                  )}
                  {labelError && (
                    <p role='alert' className='mt-1 text-xs text-rose-600 dark:text-rose-300'>
                      {labelError}
                    </p>
                  )}
                </div>
              </div>
              <div className='space-y-2 border-t border-slate-100 pt-2 text-xs dark:border-slate-800'>
                <div className='flex justify-between py-1'>
                  <span className='text-slate-500'>Estimate</span>
                  <span className='font-semibold text-slate-800 dark:text-slate-200'>
                    {typeof issue.storyPoints === 'number' ? `${issue.storyPoints} points` : 'Not estimated'}
                  </span>
                </div>
                <div className='flex justify-between py-1'>
                  <span className='text-slate-500'>Due date</span>
                  <span className='font-semibold text-slate-800 dark:text-slate-200'>
                    {issue.dueAt
                      ? new Date(issue.dueAt).toLocaleDateString(undefined, { dateStyle: 'medium' })
                      : 'None'}
                  </span>
                </div>
                <div className='flex justify-between py-1'>
                  <span className='text-slate-500'>Reporter</span>
                  <span className='font-semibold text-slate-800 dark:text-slate-200'>{issue.reporter}</span>
                </div>
                <div className='flex justify-between py-1'>
                  <span className='text-slate-500'>Created</span>
                  <span className='font-semibold text-slate-800 dark:text-slate-200'>
                    {new Date(issue.createdAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}
                  </span>
                </div>
              </div>
              <button
                type='button'
                disabled={
                  saving ||
                  archiving ||
                  deleting ||
                  Boolean(conflictIssue) ||
                  !dirtyProperties ||
                  title.trim().length < 3
                }
                onClick={() => saveChanges()}
                className='button min-h-11 w-full text-sm disabled:opacity-50'
              >
                {saving ? 'Saving…' : 'Save details'}
              </button>
              {dirtyProperties && (
                <button
                  type='button'
                  disabled={saving}
                  onClick={resetDetails}
                  className='min-h-11 w-full rounded-lg border border-slate-300 text-sm font-semibold dark:border-slate-700'
                >
                  Discard changes
                </button>
              )}
            </div>
          </div>

          {/* Relationships Card */}
          <div className='rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800/90 dark:bg-slate-900/60'>
            <div className='flex items-center justify-between mb-3 border-b border-slate-100 pb-2 dark:border-slate-800'>
              <span className='text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400'>
                Relationships
              </span>
              <button
                type='button'
                onClick={() => setRelationshipOpen((open) => !open)}
                className='inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-bold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/60'
              >
                <FiPlus /> Link issue
              </button>
            </div>
            {relationships.length > 0 ? (
              <div className='divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800'>
                {relationships.map((rel) => {
                  const typeCapsule = getIssueTypeCapsule(rel.issue?.issueType);
                  return (
                    <div key={rel.id} className='flex items-center justify-between gap-2 p-2.5 text-xs'>
                      <span className='flex min-w-0 items-center gap-1.5 truncate'>
                        <span className='shrink-0 text-slate-500'>{rel.label}</span>
                        <span
                          className={`shrink-0 inline-flex h-5 items-center rounded-full px-2 text-[10px] font-bold uppercase tracking-wider ${typeCapsule.classes}`}
                        >
                          {typeCapsule.label}
                        </span>
                        <Link
                          href={issueHref(rel.issue.key, `/admin/issues/${issueKey}`)}
                          className='shrink-0 font-mono font-semibold text-emerald-700 hover:underline dark:text-emerald-400'
                        >
                          {rel.issue.key}
                        </Link>
                        <span title={rel.issue.title} className='truncate text-slate-700 dark:text-slate-300'>
                          {rel.issue.title}
                        </span>
                      </span>
                      <button
                        type='button'
                        onClick={() => removeRelationship(rel.id)}
                        aria-label={`Remove relationship with ${rel.issue.key}`}
                        className='shrink-0 rounded px-1.5 py-0.5 font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/60'
                      >
                        Remove
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className='text-sm text-slate-600 dark:text-slate-400'>No linked relationships yet.</p>
            )}
            {!relationshipOpen && relationshipError && (
              <p role='alert' className='mt-2 text-sm text-rose-700 dark:text-rose-300'>
                {relationshipError}
              </p>
            )}
            {relationshipOpen && (
              <div className='mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950'>
                <div className='flex items-center justify-between gap-2'>
                  <label className='text-xs font-bold text-slate-700 dark:text-slate-300'>
                    Type:
                    <select
                      value={relationshipType}
                      onChange={(event) => setRelationshipType(event.target.value)}
                      className='ml-2 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900'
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
                    className='min-h-11 rounded-lg px-3 text-xs font-semibold text-slate-500 hover:bg-slate-200 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                  >
                    Cancel
                  </button>
                </div>
                <input
                  autoFocus
                  value={relationshipSearch}
                  onChange={(event) => setRelationshipSearch(event.target.value)}
                  className='mt-2.5 w-full rounded-lg border border-slate-300 bg-white p-2 text-xs dark:border-slate-700 dark:bg-slate-900'
                  placeholder='Search by issue key (e.g. PORT-1, 1) or title…'
                />
                {relationshipSearching && (
                  <p role='status' className='mt-2 text-sm text-slate-500'>
                    Searching…
                  </p>
                )}
                {relationshipSearchError && (
                  <p role='alert' className='mt-2 text-sm text-rose-700 dark:text-rose-300'>
                    {relationshipSearchError}{' '}
                    <button
                      type='button'
                      className='underline'
                      onClick={() => setRelationshipSearchRetry((count) => count + 1)}
                    >
                      Retry
                    </button>
                  </p>
                )}
                {!relationshipSearching && !relationshipSearchError && !relationshipResults.length && (
                  <p className='mt-2 text-sm text-slate-500'>No matching issues.</p>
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
                      className='mt-1.5 flex w-full items-center justify-between gap-2 rounded-lg bg-white p-2 text-left text-xs hover:bg-slate-100 disabled:opacity-60 dark:bg-slate-900 dark:hover:bg-slate-800'
                    >
                      <span className='min-w-0 truncate'>
                        <strong className='font-mono'>{result.key}</strong>{' '}
                        <span className='text-slate-700 dark:text-slate-300'>{result.title}</span>
                      </span>
                      <span
                        className={`shrink-0 inline-flex h-5 items-center rounded-full px-2 text-[10px] font-bold uppercase tracking-wider ${typeCapsule.classes}`}
                      >
                        {typeCapsule.label}
                      </span>
                    </button>
                  );
                })}
                {relationshipError && (
                  <p role='alert' className='mt-2 text-xs font-semibold text-rose-600 dark:text-rose-300'>
                    {relationshipError}
                  </p>
                )}
              </div>
            )}
          </div>
        </aside>
        <div className='min-w-0 space-y-4 xl:col-start-1 xl:row-start-2 xl:space-y-6'>
          {/* Checklist Card */}
          <section className='min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm dark:border-slate-800/90 dark:bg-slate-900/60'>
            <div className='mb-3 flex items-center justify-between'>
              <div className='flex min-w-0 flex-wrap items-center gap-2'>
                <span className='text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400'>
                  Checklist
                </span>
                <span className='font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400'>
                  {checklist.filter((item) => item.isComplete).length} of {checklist.length} done (
                  {checklist.length
                    ? Math.round((checklist.filter((item) => item.isComplete).length / checklist.length) * 100)
                    : 0}
                  %)
                </span>
              </div>
              <button
                type='button'
                onClick={() => checklistInputRef.current?.focus()}
                className='min-h-11 shrink-0 rounded-lg px-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/60'
              >
                + Add item
              </button>
            </div>
            {checklist.length > 0 && (
              <div className='mb-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800'>
                <div
                  className='h-full rounded-full bg-emerald-500 transition-all duration-300'
                  style={{
                    width: `${(checklist.filter((item) => item.isComplete).length / checklist.length) * 100}%`
                  }}
                />
              </div>
            )}
            <div className='space-y-1 divide-y divide-slate-100 dark:divide-slate-800/60'>
              {checklist.map((item) => {
                const linkedElsewhere = new Set(
                  checklist.filter((other) => other.id !== item.id).map((other) => other.linkedSubtaskId)
                );
                const eligibleSubtasks = subtasks.filter(
                  (subtask) => !linkedElsewhere.has(subtask.id) && subtask.id !== item.linkedSubtaskId
                );
                return (
                  <div key={item.id} className='group relative py-1 text-sm leading-5'>
                    <div className='flex min-h-11 items-center gap-2 rounded-lg px-1 transition hover:bg-slate-50 dark:hover:bg-slate-800/30'>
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
                              ? 'text-slate-400 line-through dark:text-slate-500'
                              : 'text-slate-800 dark:text-slate-200'
                          }
                        >
                          <MarkdownPreview compact>{item.body}</MarkdownPreview>
                        </div>
                        {item.linkedSubtask && (
                          <Link
                            href={issueHref(item.linkedSubtask.key, `/admin/issues/${issueKey}`)}
                            className='inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-700 hover:underline dark:bg-slate-800 dark:text-cyan-400'
                          >
                            <FiLayers className='size-3' /> {item.linkedSubtask.key}
                          </Link>
                        )}
                      </div>
                      <button
                        type='button'
                        aria-label={`Open actions for ${item.body}`}
                        disabled={checklistBusy || pendingChecklist.length > 0}
                        aria-expanded={menuFor === item.id}
                        onClick={(event) => {
                          menuTriggerRef.current = event.currentTarget;
                          setLinkPickerFor(null);
                          setMenuFor(menuFor === item.id ? null : item.id);
                        }}
                        className='grid size-10 shrink-0 place-items-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                      >
                        <FiMoreHorizontal />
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
                    {linkPickerFor === item.id && (
                      <div className='ml-6 mt-1 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs dark:border-slate-700 dark:bg-slate-950'>
                        {eligibleSubtasks.length === 0 ? (
                          <span className='text-slate-500'>No unlinked subtasks on this issue yet.</span>
                        ) : (
                          <select
                            autoFocus
                            defaultValue=''
                            disabled={checklistBusy || pendingChecklist.length > 0}
                            aria-label='Choose a subtask to link'
                            onChange={(event) => {
                              if (event.target.value) linkExistingSubtaskToItem(item.id, event.target.value);
                            }}
                            className='min-w-0 flex-1 rounded-lg border border-slate-300 bg-white p-1.5 dark:border-slate-700 dark:bg-slate-900'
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
                          className='rounded-lg px-2 py-1 font-bold hover:bg-slate-200 dark:hover:bg-slate-800'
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
                        <div className='flex gap-2'>
                          <button
                            type='button'
                            onClick={() =>
                              linkExistingSubtaskToItem(item.id, resolutionPromptFor.subtaskKey, 'checklist')
                            }
                            className='rounded-lg bg-amber-900/10 px-2 py-1 font-bold hover:bg-amber-900/20'
                          >
                            Use checklist item state
                          </button>
                          <button
                            type='button'
                            onClick={() =>
                              linkExistingSubtaskToItem(item.id, resolutionPromptFor.subtaskKey, 'subtask')
                            }
                            className='rounded-lg bg-amber-900/10 px-2 py-1 font-bold hover:bg-amber-900/20'
                          >
                            Use subtask state
                          </button>
                          <button
                            type='button'
                            onClick={() => setResolutionPromptFor(null)}
                            className='rounded-lg px-2 py-1 font-bold hover:bg-amber-900/10'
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
                placeholder='New checklist item (e.g. Write integration test)…'
                aria-label='New checklist item'
                className='min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100'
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
                className='button min-h-11 text-sm disabled:opacity-60'
              >
                {checklistBusy ? 'Adding…' : 'Add'}
              </button>
            </form>
            {checklistError && (
              <p role='alert' className='mt-1 text-sm font-semibold text-rose-600 dark:text-rose-300'>
                {checklistError}
              </p>
            )}
          </section>

          {/* Subtasks Card */}
          <section className='min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm dark:border-slate-800/90 dark:bg-slate-900/60'>
            <div className='mb-3 flex items-center justify-between'>
              <div className='flex min-w-0 flex-wrap items-center gap-2'>
                <span className='text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400'>
                  Subtasks
                </span>
                <span className='font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400'>
                  {subtasks.filter((subtask) => subtask.status?.category === 'done').length} of {subtasks.length}{' '}
                  completed
                </span>
              </div>
              <button
                type='button'
                onClick={() => subtaskInputRef.current?.focus()}
                className='min-h-11 shrink-0 rounded-lg px-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/60'
              >
                + Add subtask
              </button>
            </div>
            {subtasks.length > 0 && (
              <div className='divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-slate-50/50 dark:divide-slate-800/80 dark:border-slate-800 dark:bg-slate-950/60'>
                {subtasks.map((subtask) => (
                  <Link
                    key={subtask.key}
                    href={issueHref(subtask.key, `/admin/issues/${issueKey}`)}
                    className='grid min-h-10 grid-cols-[auto_1fr_auto] items-center gap-3 px-3 py-2 text-sm transition last:border-0 hover:bg-slate-100/70 dark:hover:bg-slate-800/40'
                  >
                    <span
                      className='grid size-5 place-items-center text-cyan-600 dark:text-cyan-400'
                      title='Subtask'
                      aria-label='Subtask'
                    >
                      <FiLayers className='size-3.5' />
                    </span>
                    <div className='min-w-0 truncate'>
                      <strong className='mr-2 font-mono text-xs text-slate-800 dark:text-slate-200'>
                        {subtask.key}
                      </strong>
                      <span className='text-xs text-slate-700 dark:text-slate-300'>{subtask.title}</span>
                    </div>
                    {(() => {
                      const capsule = getSubtaskStatusCapsule(subtask.status);
                      return (
                        <span
                          className={`inline-flex h-5 items-center gap-1.5 rounded-full px-2.5 text-[10px] font-bold transition ${capsule.classes}`}
                        >
                          <span className={`size-1.5 rounded-full shrink-0 ${capsule.dot}`} />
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
                value={newSubtaskTitle}
                onChange={(event) => setNewSubtaskTitle(event.target.value)}
                placeholder='New subtask title (e.g. Wire automated rollback error handling)…'
                className='min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100'
              />
              <button
                type='submit'
                disabled={sectionsLoading || Boolean(sectionErrors.subtasks) || subtaskBusy || !newSubtaskTitle.trim()}
                className='button min-h-11 text-sm disabled:opacity-60'
              >
                {subtaskBusy ? 'Creating…' : 'Create'}
              </button>
            </form>
            {subtaskError && (
              <p role='alert' className='mt-1 text-sm font-semibold text-rose-600 dark:text-rose-300'>
                {subtaskError}
              </p>
            )}
          </section>

          {/* Images & Attachments Card */}
          <section className='min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm dark:border-slate-800/90 dark:bg-slate-900/60'>
            <div className='mb-3 flex flex-wrap items-center justify-between gap-2'>
              <div>
                <div className='flex flex-wrap items-center gap-2'>
                  <span className='text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400'>
                    Images & Attachments
                  </span>
                  {uploadStats && !uploadError && (
                    <span className='rounded bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400'>
                      Compressed {formatBytes(uploadStats.originalSize)} → {formatBytes(uploadStats.compressedSize)} (
                      {Math.round((1 - uploadStats.compressedSize / uploadStats.originalSize) * 100)}% smaller)
                    </span>
                  )}
                </div>
                <p className='mt-0.5 text-[11px] font-medium text-slate-400 dark:text-slate-500'>
                  Images max 5 MB • Documents & files max 10 MB
                </p>
              </div>
              <button
                type='button'
                onClick={() => fileInputRef.current?.click()}
                className='min-h-11 shrink-0 rounded-lg px-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/60'
              >
                + Upload file
              </button>
            </div>
            <input
              ref={fileInputRef}
              type='file'
              className='hidden'
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) uploadAttachment(file);
              }}
            />
            {uploadError && (
              <p role='alert' className='mb-2 text-sm font-semibold text-rose-600 dark:text-rose-300'>
                {uploadError}
              </p>
            )}
            <div className='grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5'>
              {attachments.map((attachment) => {
                const isImg = attachment.mimeType?.startsWith('image/');
                return (
                  <div
                    key={attachment.id}
                    className='group relative flex aspect-[4/3] flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-950'
                  >
                    {isImg ? (
                      <button
                        type='button'
                        onClick={() => setPreviewAttachment(attachment)}
                        className='size-full cursor-pointer text-left focus:outline-none'
                        title={`Click to open preview: ${attachment.displayName}`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={attachment.url}
                          alt={attachment.displayName}
                          className='size-full object-cover transition duration-200 group-hover:scale-105'
                        />
                      </button>
                    ) : (
                      <button
                        type='button'
                        onClick={() => setPreviewAttachment(attachment)}
                        className='flex size-full cursor-pointer flex-col items-center justify-center p-3 text-center transition focus:outline-none group-hover:bg-slate-200/50 dark:group-hover:bg-slate-900/50'
                        title={`Click to open: ${attachment.displayName}`}
                      >
                        <div className='mb-2 grid size-10 place-items-center rounded-xl bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'>
                          <FiFileText className='size-5' />
                        </div>
                        <span className='w-full truncate px-1 text-xs font-semibold text-slate-800 dark:text-slate-200'>
                          {attachment.displayName}
                        </span>
                        <span className='mt-0.5 text-[10px] text-slate-400'>{formatBytes(attachment.byteSize)}</span>
                      </button>
                    )}

                    {/* Quick action buttons on hover */}
                    <div className='pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between p-1.5 opacity-100 transition md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100'>
                      <button
                        type='button'
                        onClick={() => setPreviewAttachment(attachment)}
                        aria-label={`Preview ${attachment.displayName}`}
                        className='pointer-events-auto rounded bg-slate-950/80 p-1 text-white shadow hover:bg-slate-800'
                        title='Preview / Open'
                      >
                        <FiEye className='size-3.5' />
                      </button>
                      <div className='pointer-events-auto flex items-center gap-1'>
                        <a
                          href={attachment.url}
                          target='_blank'
                          rel='noreferrer'
                          download={attachment.displayName}
                          aria-label={`Download ${attachment.displayName}`}
                          className='rounded bg-slate-950/80 p-1 text-white shadow hover:bg-emerald-600'
                          title='Download / Open tab'
                        >
                          <FiDownload className='size-3.5' />
                        </a>
                        <button
                          type='button'
                          onClick={() => removeAttachment(attachment.id)}
                          aria-label={`Delete ${attachment.displayName}`}
                          className='rounded bg-slate-950/80 p-1 text-white shadow hover:bg-rose-600'
                          title='Delete'
                        >
                          <FiTrash2 className='size-3.5' />
                        </button>
                      </div>
                    </div>

                    {/* Bottom filename badge on hover */}
                    <div className='pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/50 to-transparent p-1.5 pt-4 text-[10px] text-white opacity-0 transition group-hover:opacity-100'>
                      <p className='truncate font-medium'>{attachment.displayName}</p>
                      <p className='text-[9px] text-slate-300'>{formatBytes(attachment.byteSize)}</p>
                    </div>
                  </div>
                );
              })}
              <button
                type='button'
                onClick={() => fileInputRef.current?.click()}
                disabled={sectionsLoading || Boolean(sectionErrors.attachments) || uploading}
                className='grid aspect-[4/3] place-items-center rounded-xl border border-dashed border-emerald-400 bg-emerald-50/50 p-3 text-center text-xs font-bold text-emerald-700 transition hover:bg-emerald-50 disabled:opacity-60 dark:border-emerald-500/40 dark:bg-emerald-500/5 dark:text-emerald-400 dark:hover:bg-emerald-500/10'
              >
                <span>
                  <FiPaperclip className='mx-auto mb-1.5 size-4' />
                  {uploading ? 'Uploading…' : '+ Attach file'}
                </span>
              </button>
            </div>
          </section>

          {/* Activity and Comments Card */}
          <section className='min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm dark:border-slate-800/90 dark:bg-slate-900/60'>
            <div className='mb-4 flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800'>
              <span className='text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400'>
                Activity & Comments
              </span>
              <span className='text-xs text-slate-500 dark:text-slate-400'>
                {comments.length} comment{comments.length === 1 ? '' : 's'}
              </span>
            </div>
            <form onSubmit={postComment} ref={commentComposerRef} tabIndex={-1}>
              <MarkdownEditor
                value={newComment}
                onChange={setNewComment}
                placeholder='Write a comment using Markdown…'
                ariaLabel='Comment'
                onSave={postComment}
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
                  className='button min-h-11 text-sm disabled:cursor-not-allowed disabled:opacity-60'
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
              <p role='status' className='mt-3 text-sm text-slate-700 dark:text-slate-200'>
                {commentNotice}
              </p>
            )}
            {(deletedComments.length > 0 || undoError) && (
              <div
                className='fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 right-4 z-40 space-y-2 sm:left-auto sm:w-80'
                aria-label='Recently deleted comments'
              >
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
                      className='grid size-11 shrink-0 place-items-center'
                    >
                      <FiX />
                    </button>
                  </div>
                )}
                {deletedComments.map((entry) => (
                  <div
                    key={entry.id}
                    className='flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700 bg-slate-900 p-3 text-sm text-white shadow-lg dark:border-slate-600'
                  >
                    <span>
                      <span role='status'>Comment deleted.</span>{' '}
                      <span id={`undo-deadline-${entry.id}`} className='block text-xs text-slate-300'>
                        Undo available for {Math.max(0, Math.ceil((entry.expiresAt - undoClock) / 1000))} seconds.
                      </span>
                    </span>
                    <button
                      type='button'
                      id={`undo-comment-${entry.id}`}
                      aria-describedby={`undo-deadline-${entry.id}`}
                      disabled={undoingComments.includes(entry.id)}
                      onClick={() => undoComment(entry)}
                      className='min-h-11 rounded-lg px-3 font-semibold text-emerald-300 hover:bg-slate-700 focus-visible:ring-2 focus-visible:ring-emerald-300'
                    >
                      {undoingComments.includes(entry.id) ? 'Restoring…' : 'Undo'}
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className='mt-4 space-y-3'>
              {sectionsLoading && (
                <p role='status' className='text-sm text-slate-500'>
                  Loading comments…
                </p>
              )}
              {!sectionsLoading && !sectionErrors.comments && comments.length === 0 && (
                <p className='text-sm text-slate-500'>No comments yet.</p>
              )}
              {comments.map((entry) => (
                <article
                  key={entry.id}
                  id={`comment-${entry.id}`}
                  tabIndex={-1}
                  className='min-w-0 rounded-xl border border-slate-200 p-3 sm:p-4 dark:border-slate-800'
                >
                  <div className='flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1'>
                    <div
                      aria-hidden='true'
                      className='grid size-8 shrink-0 place-items-center rounded-full bg-emerald-700 text-xs font-bold text-white'
                    >
                      {entry.author?.charAt(0).toUpperCase() || 'U'}
                    </div>
                    <strong className='min-w-0 break-all text-sm font-semibold'>{entry.author}</strong>
                    <span className='text-xs text-slate-500'>
                      {new Date(entry.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                      {entry.editedAt && ' · edited'}
                    </span>
                  </div>
                  <div className='mt-3 min-w-0 text-sm'>
                    {editingCommentId === entry.id ? (
                      <MarkdownEditor
                        value={editingCommentBody}
                        onChange={setEditingCommentBody}
                        ariaLabel='Edit comment'
                        autoFocus
                        onSave={saveCommentEdit}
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
                    <p role='alert' className='mt-2 text-sm text-rose-700 dark:text-rose-400'>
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
                            className='min-h-11 rounded-lg px-3 text-sm font-semibold'
                          >
                            Cancel
                          </button>
                          <button
                            type='button'
                            disabled={Boolean(commentMutation)}
                            onClick={() => removeComment(entry.id)}
                            className='min-h-11 rounded-lg bg-rose-700 px-3 text-sm font-semibold text-white'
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
                            className='min-h-11 rounded-lg px-3 text-sm font-semibold'
                          >
                            Cancel
                          </button>
                          <button
                            type='button'
                            onClick={saveCommentEdit}
                            disabled={
                              savingCommentEdit || !editingCommentBody.trim() || editingCommentBody.length > 50000
                            }
                            className='button min-h-11 text-sm disabled:opacity-50'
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
                            className='min-h-11 rounded-lg px-3 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-40 dark:text-emerald-400'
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
                            className='min-h-11 rounded-lg px-3 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-40 dark:text-rose-300'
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
        </div>
      </div>

      {/* Attachment Lightbox / Modal */}
      {previewAttachment && (
        <Dialog
          open={Boolean(previewAttachment)}
          onClose={() => setPreviewAttachment(null)}
          className='fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4'
        >
          <DialogPanel className='relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900'>
            <div className='flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800'>
              <div className='flex min-w-0 items-center gap-2.5 truncate'>
                <DialogTitle className='truncate text-sm font-bold text-slate-800 dark:text-slate-100'>
                  {previewAttachment.displayName}
                </DialogTitle>
                <span className='shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300'>
                  {formatBytes(previewAttachment.byteSize)}
                </span>
              </div>
              <div className='flex items-center gap-2'>
                <a
                  href={previewAttachment.url}
                  target='_blank'
                  rel='noreferrer'
                  className='inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
                >
                  <FiExternalLink className='size-3.5' /> Open tab
                </a>
                <a
                  href={previewAttachment.url}
                  download={previewAttachment.displayName}
                  className='inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-500'
                >
                  <FiDownload className='size-3.5' /> Download
                </a>
                <button
                  type='button'
                  onClick={() => setPreviewAttachment(null)}
                  aria-label='Close preview'
                  className='grid size-11 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                >
                  <FiX className='size-5' />
                </button>
              </div>
            </div>

            <div className='grid max-h-[calc(92vh-4.5rem)] place-items-center overflow-auto bg-slate-950/5 p-4 dark:bg-slate-950/50'>
              {previewAttachment.mimeType?.startsWith('image/') ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewAttachment.url}
                  alt={previewAttachment.displayName}
                  className='max-h-[76vh] w-auto max-w-full rounded-lg object-contain shadow-md'
                />
              ) : (
                <div className='flex flex-col items-center gap-3 py-12 text-center'>
                  <div className='grid size-20 place-items-center rounded-2xl bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'>
                    <FiFileText className='size-10' />
                  </div>
                  <div>
                    <p className='text-base font-bold text-slate-800 dark:text-slate-100'>
                      {previewAttachment.displayName}
                    </p>
                    <p className='mt-0.5 text-xs text-slate-500'>
                      {previewAttachment.mimeType || 'Document'} • {formatBytes(previewAttachment.byteSize)}
                    </p>
                  </div>
                  <a
                    href={previewAttachment.url}
                    target='_blank'
                    rel='noreferrer'
                    download={previewAttachment.displayName}
                    className='mt-2 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white shadow hover:bg-emerald-500'
                  >
                    <FiDownload className='size-4' /> Download file
                  </a>
                </div>
              )}
            </div>
          </DialogPanel>
        </Dialog>
      )}
    </IssueboardShell>
  );
};

const SectionHeading = ({ title, count, action, normalTitle = false, onAction, editing = false }) => (
  <div className='mb-3 mt-8 flex items-center justify-between'>
    <h3 className={normalTitle ? 'text-base font-normal' : 'font-bold'}>
      {title}
      {count && (
        <span className='ml-2 inline-flex h-5 items-center rounded-full bg-slate-100 px-2 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300'>
          {count}
        </span>
      )}
      {editing && (
        <span className='ml-2 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400'>
          Editing checklist
        </span>
      )}
    </h3>
    {action && (
      <button
        type='button'
        onClick={onAction}
        className='inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950'
      >
        <FiPlus /> {action}
      </button>
    )}
  </div>
);

const QuickMenu = ({ linked, onCreateLinked, onLinkExisting, onUnlink, onDelete, disabled }) => (
  <div className='absolute right-0 top-10 z-20 w-56 rounded-xl border border-slate-200 bg-white p-1.5 text-xs shadow-xl dark:border-slate-700 dark:bg-slate-900'>
    {linked ? (
      <button
        type='button'
        disabled={disabled}
        onClick={onUnlink}
        className='flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800'
      >
        <FiX /> Unlink subtask
      </button>
    ) : (
      <>
        <button
          type='button'
          disabled={disabled}
          onClick={onCreateLinked}
          className='flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800'
        >
          <FiCheck /> Create linked subtask
        </button>
        <button
          type='button'
          disabled={disabled}
          onClick={onLinkExisting}
          className='flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800'
        >
          <FiLayers /> Link existing subtask
        </button>
      </>
    )}
    {onDelete && (
      <button
        type='button'
        disabled={disabled}
        onClick={onDelete}
        className='flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950'
      >
        <FiTrash2 /> Delete checklist item
      </button>
    )}
  </div>
);

export default IssueDetail;
