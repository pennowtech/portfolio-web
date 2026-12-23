import { useCallback, useEffect, useState } from 'react';
import {
  FiAlertTriangle,
  FiArrowDown,
  FiArrowUp,
  FiCheck,
  FiCloud,
  FiCode,
  FiDatabase,
  FiExternalLink,
  FiImage,
  FiLock,
  FiPlus,
  FiRefreshCw,
  FiSave,
  FiShield,
  FiSlack,
  FiTrash2,
  FiUser,
  FiUserPlus,
  FiUsers,
  FiX
} from 'react-icons/fi';

const surface = 'rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900';
const control =
  'mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 disabled:bg-slate-100 disabled:text-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:disabled:bg-slate-800';

const PageIntro = ({ title, description, action, icon: Icon, onAction, actionDisabled = false }) => (
  <div className='mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between'>
    <div>
      <h2 className='text-xl font-bold tracking-tight'>{title}</h2>
      <p className='mt-1 text-sm text-slate-500 dark:text-slate-400'>{description}</p>
    </div>
    {action && (
      <button
        type='button'
        onClick={onAction}
        disabled={actionDisabled}
        className='button inline-flex w-fit items-center gap-2 text-sm disabled:cursor-wait disabled:opacity-60'
      >
        <Icon aria-hidden='true' /> {action}
      </button>
    )}
  </div>
);

const settingsSections = [
  'Details',
  'Users',
  'Workflow',
  'Issue types',
  'Priorities',
  'Categories',
  'Labels',
  'Access',
  'Danger zone'
];

const Field = ({ label, children, full = false }) => (
  <label className={`text-xs font-semibold text-slate-700 dark:text-slate-300 ${full ? 'sm:col-span-2' : ''}`}>
    {label}
    {children}
  </label>
);

const ISSUE_TYPE_OPTIONS = ['task', 'story', 'bug', 'epic', 'feature', 'improvement', 'research'];
const PRIORITY_OPTIONS = ['highest', 'high', 'medium', 'low', 'lowest'];
const capitalize = (value) => value.charAt(0).toUpperCase() + value.slice(1);

const DetailsPanel = ({ project, form, onFieldChange, saveError }) => (
  <>
    <PanelHeading title='Project details' description='Names, defaults, and dates shown throughout the workspace.' />
    <div className='grid gap-4 sm:grid-cols-2'>
      <Field label='Project name'>
        <input className={control} value={form.name} onChange={(event) => onFieldChange('name', event.target.value)} />
      </Field>
      <Field label='Project key'>
        <input className={control} value={project.key} disabled />
      </Field>
      <Field label='Description' full>
        <textarea
          className={`${control} min-h-24 resize-y`}
          value={form.description}
          onChange={(event) => onFieldChange('description', event.target.value)}
        />
      </Field>
      <Field label='Default issue type'>
        <select
          className={control}
          value={form.defaultIssueType}
          onChange={(event) => onFieldChange('defaultIssueType', event.target.value)}
        >
          {ISSUE_TYPE_OPTIONS.map((type) => (
            <option key={type} value={type}>
              {capitalize(type)}
            </option>
          ))}
        </select>
      </Field>
      <Field label='Default priority'>
        <select
          className={control}
          value={form.defaultPriority}
          onChange={(event) => onFieldChange('defaultPriority', event.target.value)}
        >
          {PRIORITY_OPTIONS.map((priority) => (
            <option key={priority} value={priority}>
              {capitalize(priority)}
            </option>
          ))}
        </select>
      </Field>
    </div>
    {saveError && <p className='mt-4 text-xs font-semibold text-rose-600 dark:text-rose-300'>{saveError}</p>}
  </>
);

const CATEGORY_OPTIONS = [
  ['backlog', 'Backlog'],
  ['todo', 'To do'],
  ['in_progress', 'In progress'],
  ['done', 'Done']
];
const categoryLabel = (value) => CATEGORY_OPTIONS.find(([key]) => key === value)?.[1] || value;
const DEFAULT_STATUS_FORM = { name: '', category: 'todo', color: '#64748b', wipLimit: '' };
const toStatusPayload = (form) => ({
  name: form.name.trim(),
  category: form.category,
  color: form.color,
  wipLimit: form.wipLimit === '' ? undefined : Number(form.wipLimit)
});

const StatusEditRow = ({ form, onChange, onSave, onCancel, busy }) => (
  <div className='grid grid-cols-2 items-center gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2.5 last:border-0 dark:border-slate-800 dark:bg-slate-950 sm:grid-cols-[auto_1fr_9rem_5rem_auto]'>
    <input
      type='color'
      value={form.color}
      onChange={(event) => onChange({ ...form, color: event.target.value })}
      className='h-8 w-8 rounded border border-slate-300 dark:border-slate-700'
      aria-label='Status color'
    />
    <input
      value={form.name}
      onChange={(event) => onChange({ ...form, name: event.target.value })}
      placeholder='Status name'
      className='min-w-0 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900'
    />
    <select
      value={form.category}
      onChange={(event) => onChange({ ...form, category: event.target.value })}
      className='rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900'
    >
      {CATEGORY_OPTIONS.map(([value, label]) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </select>
    <input
      type='number'
      min='1'
      value={form.wipLimit}
      onChange={(event) => onChange({ ...form, wipLimit: event.target.value })}
      placeholder='WIP'
      className='min-w-0 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900'
    />
    <div className='col-span-2 flex justify-end gap-1 sm:col-span-1'>
      <button
        type='button'
        onClick={onSave}
        disabled={busy || !form.name.trim()}
        className='rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60'
      >
        Save
      </button>
      <button
        type='button'
        onClick={onCancel}
        disabled={busy}
        className='rounded-lg px-2 py-1.5 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800'
      >
        <FiX />
      </button>
    </div>
  </div>
);

const WorkflowPanel = ({ project }) => {
  const [status, setStatus] = useState('loading');
  const [statuses, setStatuses] = useState([]);
  const [error, setError] = useState(null);
  const [adding, setAdding] = useState(false);
  const [newForm, setNewForm] = useState(DEFAULT_STATUS_FORM);
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(DEFAULT_STATUS_FORM);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setStatus('loading');
    const response = await fetch(`/api/issueboard/projects/${encodeURIComponent(project.key)}/statuses`, {
      headers: { Accept: 'application/json' }
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.ok) {
      setError(payload?.error?.message || 'Could not load workflow statuses.');
      setStatus('error');
      return;
    }
    setStatuses(payload.statuses);
    setStatus('ready');
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.key]);

  const createStatus = async () => {
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/issueboard/projects/${encodeURIComponent(project.key)}/statuses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(toStatusPayload(newForm))
    });
    const payload = await response.json().catch(() => null);
    setBusy(false);
    if (!response.ok || !payload?.ok) {
      setError(payload?.error?.message || 'Could not create the status.');
      return;
    }
    setStatuses((current) => [...current, payload.status]);
    setAdding(false);
    setNewForm(DEFAULT_STATUS_FORM);
  };

  const beginEdit = (targetStatus) => {
    setEditingId(targetStatus.id);
    setEditForm({
      name: targetStatus.name,
      category: targetStatus.category,
      color: targetStatus.color,
      wipLimit: targetStatus.wipLimit ? String(targetStatus.wipLimit) : ''
    });
  };

  const saveEdit = async () => {
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/issueboard/statuses/${editingId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(toStatusPayload(editForm))
    });
    const payload = await response.json().catch(() => null);
    setBusy(false);
    if (!response.ok || !payload?.ok) {
      setError(payload?.error?.message || 'Could not save the status.');
      return;
    }
    setStatuses((current) => current.map((entry) => (entry.id === payload.status.id ? payload.status : entry)));
    setEditingId(null);
  };

  const deleteStatus = async (statusId) => {
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/issueboard/statuses/${statusId}`, { method: 'DELETE' });
    const payload = await response.json().catch(() => null);
    setBusy(false);
    if (!response.ok || !payload?.ok) {
      setError(payload?.error?.message || 'Could not delete the status.');
      return;
    }
    setStatuses((current) => current.filter((entry) => entry.id !== statusId));
  };

  const move = async (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= statuses.length) return;
    const reordered = [...statuses];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    setStatuses(reordered);
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/issueboard/projects/${encodeURIComponent(project.key)}/statuses/reorder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ statusIds: reordered.map((entry) => entry.id) })
    });
    const payload = await response.json().catch(() => null);
    setBusy(false);
    if (!response.ok || !payload?.ok) {
      setError(payload?.error?.message || 'Could not reorder statuses.');
      setStatuses(statuses);
      return;
    }
    setStatuses(payload.statuses);
  };

  return (
    <>
      <PanelHeading
        title='Workflow statuses'
        description='Control the order and work-in-progress limits used by sprint lanes.'
        action='Add status'
        onAction={() => setAdding((open) => !open)}
      />
      {status === 'loading' && <p className='text-sm text-slate-500'>Loading…</p>}
      {status === 'error' && <p className='text-sm font-semibold text-rose-600 dark:text-rose-300'>{error}</p>}
      {status === 'ready' && (
        <div className='overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800'>
          {statuses.map((entry, index) =>
            editingId === entry.id ? (
              <StatusEditRow
                key={entry.id}
                form={editForm}
                onChange={setEditForm}
                onSave={saveEdit}
                onCancel={() => setEditingId(null)}
                busy={busy}
              />
            ) : (
              <div
                key={entry.id}
                className='grid grid-cols-[auto_auto_1fr_auto] items-center gap-3 border-b border-slate-100 px-3 py-2.5 last:border-0 dark:border-slate-800 sm:grid-cols-[auto_auto_1fr_8rem_5rem_auto]'
              >
                <div className='flex flex-col'>
                  <button
                    type='button'
                    onClick={() => move(index, -1)}
                    disabled={index === 0 || busy}
                    aria-label={`Move ${entry.name} up`}
                    className='text-slate-400 hover:text-slate-700 disabled:opacity-30 dark:hover:text-slate-200'
                  >
                    <FiArrowUp className='size-3.5' />
                  </button>
                  <button
                    type='button'
                    onClick={() => move(index, 1)}
                    disabled={index === statuses.length - 1 || busy}
                    aria-label={`Move ${entry.name} down`}
                    className='text-slate-400 hover:text-slate-700 disabled:opacity-30 dark:hover:text-slate-200'
                  >
                    <FiArrowDown className='size-3.5' />
                  </button>
                </div>
                <span className='size-2.5 rounded-full' style={{ backgroundColor: entry.color }} />
                <strong className='truncate text-sm'>{entry.name}</strong>
                <span className='hidden text-xs text-slate-500 sm:block'>{categoryLabel(entry.category)}</span>
                <span className='text-right text-xs text-slate-500'>
                  {entry.wipLimit ? `WIP ${entry.wipLimit}` : '—'}
                </span>
                <div className='flex justify-end gap-1'>
                  <button
                    type='button'
                    onClick={() => beginEdit(entry)}
                    className='rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                  >
                    Edit
                  </button>
                  <button
                    type='button'
                    onClick={() => deleteStatus(entry.id)}
                    disabled={busy}
                    aria-label={`Delete ${entry.name}`}
                    className='rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 dark:hover:bg-rose-950'
                  >
                    <FiTrash2 className='size-3.5' />
                  </button>
                </div>
              </div>
            )
          )}
          {adding && (
            <StatusEditRow
              form={newForm}
              onChange={setNewForm}
              onSave={createStatus}
              onCancel={() => setAdding(false)}
              busy={busy}
            />
          )}
        </div>
      )}
      {status === 'ready' && error && (
        <p className='mt-2 text-xs font-semibold text-rose-600 dark:text-rose-300'>{error}</p>
      )}
    </>
  );
};

const SimpleRows = ({ rows, action }) => (
  <div className='space-y-2'>
    {rows.map(({ name, detail, color }) => (
      <div
        key={name}
        className='flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2.5 dark:border-slate-800'
      >
        <span className={`size-3 rounded-full ${color}`} />
        <div className='min-w-0 flex-1'>
          <strong className='block text-sm'>{name}</strong>
          <span className='text-xs text-slate-500'>{detail}</span>
        </div>
        <button
          type='button'
          className='rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
        >
          {action}
        </button>
      </div>
    ))}
  </div>
);

const PanelHeading = ({ title, description, action, onAction }) => (
  <div className='mb-5 flex items-start justify-between gap-3'>
    <div>
      <h3 className='font-bold'>{title}</h3>
      <p className='mt-1 text-sm text-slate-500'>{description}</p>
    </div>
    {action && (
      <button
        type='button'
        onClick={onAction}
        className='inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950'
      >
        <FiPlus /> {action}
      </button>
    )}
  </div>
);

const LABEL_PALETTE = [
  { backgroundColor: '#ede9fe', textColor: '#5b21b6' },
  { backgroundColor: '#dbeafe', textColor: '#1e40af' },
  { backgroundColor: '#d1fae5', textColor: '#065f46' },
  { backgroundColor: '#fce7f3', textColor: '#9d174d' },
  { backgroundColor: '#cffafe', textColor: '#155e75' },
  { backgroundColor: '#ffedd5', textColor: '#9a3412' }
];

const LabelEditRow = ({ form, onChange, onSave, onCancel, busy }) => (
  <div className='space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950'>
    <input
      value={form.name}
      onChange={(event) => onChange({ ...form, name: event.target.value })}
      placeholder='Label name'
      className='w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900'
    />
    <div className='flex flex-wrap items-center gap-2'>
      {LABEL_PALETTE.map((swatch) => (
        <button
          key={swatch.backgroundColor}
          type='button'
          onClick={() => onChange({ ...form, backgroundColor: swatch.backgroundColor, textColor: swatch.textColor })}
          aria-label={`Use color ${swatch.backgroundColor}`}
          className={`size-6 rounded-full border-2 ${form.backgroundColor === swatch.backgroundColor ? 'border-emerald-600' : 'border-transparent'}`}
          style={{ backgroundColor: swatch.backgroundColor }}
        />
      ))}
      <div className='ml-auto flex gap-1'>
        <button
          type='button'
          onClick={onSave}
          disabled={busy || !form.name.trim()}
          className='rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60'
        >
          Save
        </button>
        <button
          type='button'
          onClick={onCancel}
          disabled={busy}
          className='rounded-lg px-2 py-1.5 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800'
        >
          <FiX />
        </button>
      </div>
    </div>
  </div>
);

const LabelsPanel = ({ project }) => {
  const [status, setStatus] = useState('loading');
  const [labels, setLabels] = useState([]);
  const [error, setError] = useState(null);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setStatus('loading');
    const response = await fetch(`/api/issueboard/projects/${encodeURIComponent(project.key)}/labels`, {
      headers: { Accept: 'application/json' }
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.ok) {
      setError(payload?.error?.message || 'Could not load labels.');
      setStatus('error');
      return;
    }
    setLabels(payload.labels);
    setStatus('ready');
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.key]);

  const createLabel = async () => {
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/issueboard/projects/${encodeURIComponent(project.key)}/labels`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ name: newName })
    });
    const payload = await response.json().catch(() => null);
    setBusy(false);
    if (!response.ok || !payload?.ok) {
      setError(payload?.error?.message || 'Could not create the label.');
      return;
    }
    setLabels((current) => [...current, payload.label].sort((a, b) => a.name.localeCompare(b.name)));
    setAdding(false);
    setNewName('');
  };

  const beginEdit = (label) => {
    setEditingId(label.id);
    setEditForm({ name: label.name, backgroundColor: label.backgroundColor, textColor: label.textColor });
  };

  const saveEdit = async () => {
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/issueboard/labels/${editingId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(editForm)
    });
    const payload = await response.json().catch(() => null);
    setBusy(false);
    if (!response.ok || !payload?.ok) {
      setError(payload?.error?.message || 'Could not save the label.');
      return;
    }
    setLabels((current) =>
      current
        .map((entry) => (entry.id === payload.label.id ? payload.label : entry))
        .sort((a, b) => a.name.localeCompare(b.name))
    );
    setEditingId(null);
  };

  const deleteLabel = async (labelId) => {
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/issueboard/labels/${labelId}`, { method: 'DELETE' });
    const payload = await response.json().catch(() => null);
    setBusy(false);
    if (!response.ok || !payload?.ok) {
      setError(payload?.error?.message || 'Could not delete the label.');
      return;
    }
    setLabels((current) => current.filter((entry) => entry.id !== labelId));
  };

  return (
    <>
      <PanelHeading
        title='Labels'
        description='Reusable categories. API-supplied unknown labels are created automatically.'
        action='Create label'
        onAction={() => setAdding((open) => !open)}
      />
      {status === 'loading' && <p className='text-sm text-slate-500'>Loading…</p>}
      {status === 'error' && <p className='text-sm font-semibold text-rose-600 dark:text-rose-300'>{error}</p>}
      {status === 'ready' && (
        <div className='space-y-2'>
          {adding && (
            <LabelEditRow
              form={{ name: newName, backgroundColor: LABEL_PALETTE[0].backgroundColor }}
              onChange={(form) => setNewName(form.name)}
              onSave={createLabel}
              onCancel={() => setAdding(false)}
              busy={busy}
            />
          )}
          {labels.length === 0 && !adding && <p className='text-sm text-slate-500'>No labels yet.</p>}
          {labels.map((label) =>
            editingId === label.id ? (
              <LabelEditRow
                key={label.id}
                form={editForm}
                onChange={setEditForm}
                onSave={saveEdit}
                onCancel={() => setEditingId(null)}
                busy={busy}
              />
            ) : (
              <div
                key={label.id}
                className='flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2.5 dark:border-slate-800'
              >
                <span
                  className='inline-flex rounded-full px-2.5 py-1 text-xs font-bold'
                  style={{ backgroundColor: label.backgroundColor, color: label.textColor }}
                >
                  {label.name}
                </span>
                <div className='ml-auto flex gap-1'>
                  <button
                    type='button'
                    onClick={() => beginEdit(label)}
                    className='rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                  >
                    Edit
                  </button>
                  <button
                    type='button'
                    onClick={() => deleteLabel(label.id)}
                    disabled={busy}
                    aria-label={`Delete ${label.name}`}
                    className='rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 dark:hover:bg-rose-950'
                  >
                    <FiTrash2 className='size-3.5' />
                  </button>
                </div>
              </div>
            )
          )}
        </div>
      )}
      {status === 'ready' && error && (
        <p className='mt-2 text-xs font-semibold text-rose-600 dark:text-rose-300'>{error}</p>
      )}
    </>
  );
};

const CATEGORY_PALETTE = [
  { backgroundColor: '#dcfce7', textColor: '#14532d' },
  { backgroundColor: '#fef3c7', textColor: '#78350f' },
  { backgroundColor: '#ffedd5', textColor: '#9a3412' },
  { backgroundColor: '#fae8ff', textColor: '#701a75' },
  { backgroundColor: '#ffe4e6', textColor: '#881337' },
  { backgroundColor: '#e2e8f0', textColor: '#1e293b' },
  { backgroundColor: '#ecfccb', textColor: '#365314' },
  { backgroundColor: '#f5efe2', textColor: '#4a3d31' }
];

const CategoryEditRow = ({ form, onChange, onSave, onCancel, busy }) => (
  <div className='space-y-2 rounded-xl border border-[#dfd7c8] bg-[#f7f1e3]/70 p-3 dark:border-[#463f37] dark:bg-[#191a18]'>
    <input
      value={form.name}
      onChange={(event) => onChange({ ...form, name: event.target.value })}
      placeholder='Category name (e.g. Library, Issueboard, Website)'
      aria-label='Category name'
      className='min-h-10 w-full rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-2.5 py-1.5 text-sm text-[#302821] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]'
    />
    <div className='flex flex-wrap items-center gap-2'>
      {CATEGORY_PALETTE.map((swatch) => (
        <button
          key={swatch.backgroundColor}
          type='button'
          onClick={() => onChange({ ...form, backgroundColor: swatch.backgroundColor, textColor: swatch.textColor })}
          aria-label={`Use category color ${swatch.backgroundColor}`}
          className={`size-6 rounded-full border-2 ${form.backgroundColor === swatch.backgroundColor ? 'border-[#145b43] dark:border-[#88dbb6]' : 'border-transparent'}`}
          style={{ backgroundColor: swatch.backgroundColor }}
        />
      ))}
      <div className='ml-auto flex gap-1'>
        <button
          type='button'
          onClick={onSave}
          disabled={busy || !form.name.trim()}
          className='min-h-9 rounded-lg bg-[#145b43] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#104a36] disabled:cursor-wait disabled:opacity-60 dark:bg-[#88dbb6] dark:text-[#191a18]'
        >
          Save
        </button>
        <button
          type='button'
          onClick={onCancel}
          disabled={busy}
          aria-label='Cancel category edit'
          className='min-h-9 rounded-lg px-2 py-1.5 text-xs font-bold hover:bg-[#dfd7c8]/60 dark:hover:bg-[#2f302b]'
        >
          <FiX />
        </button>
      </div>
    </div>
  </div>
);

const CategoriesPanel = ({ project, onChanged }) => {
  const [status, setStatus] = useState('loading');
  const [categories, setCategories] = useState([]);
  const [error, setError] = useState(null);
  const [adding, setAdding] = useState(false);
  const [newForm, setNewForm] = useState({ name: '', ...CATEGORY_PALETTE[0] });
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setStatus('loading');
    const response = await fetch(`/api/issueboard/projects/${encodeURIComponent(project.key)}/categories`, {
      headers: { Accept: 'application/json' }
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.ok) {
      setError(payload?.error?.message || 'Could not load categories.');
      setStatus('error');
      return;
    }
    setCategories(payload.categories || []);
    setStatus('ready');
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.key]);

  const handleCreate = async () => {
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/issueboard/projects/${encodeURIComponent(project.key)}/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        name: newForm.name.trim(),
        backgroundColor: newForm.backgroundColor,
        textColor: newForm.textColor
      })
    });
    const payload = await response.json().catch(() => null);
    setBusy(false);
    if (!response.ok || !payload?.ok) {
      setError(payload?.error?.message || 'Could not create category.');
      return;
    }
    setCategories((current) => [...current, payload.category].sort((a, b) => a.name.localeCompare(b.name)));
    setAdding(false);
    setNewForm({ name: '', ...CATEGORY_PALETTE[0] });
    onChanged?.();
  };

  const handleSaveEdit = async () => {
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/issueboard/categories/${encodeURIComponent(editingId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        name: editForm.name.trim(),
        backgroundColor: editForm.backgroundColor,
        textColor: editForm.textColor
      })
    });
    const payload = await response.json().catch(() => null);
    setBusy(false);
    if (!response.ok || !payload?.ok) {
      setError(payload?.error?.message || 'Could not update category.');
      return;
    }
    setCategories((current) => current.map((entry) => (entry.id === payload.category.id ? payload.category : entry)));
    setEditingId(null);
    setEditForm(null);
    onChanged?.();
  };

  const handleDelete = async (categoryId) => {
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/issueboard/categories/${encodeURIComponent(categoryId)}`, {
      method: 'DELETE',
      headers: { Accept: 'application/json' }
    });
    const payload = await response.json().catch(() => null);
    setBusy(false);
    if (!response.ok || !payload?.ok) {
      setError(payload?.error?.message || 'Could not delete category.');
      return;
    }
    setCategories((current) => current.filter((entry) => entry.id !== categoryId));
    onChanged?.();
  };

  return (
    <>
      <div className='flex flex-wrap items-start justify-between gap-2'>
        <PanelHeading
          title='Issue categories'
          description='Define colored product areas (e.g. Library, Website, Issueboard) shown as capsules on the Backlog board.'
        />
        <button
          type='button'
          onClick={() => {
            setAdding(true);
            setEditingId(null);
            setNewForm({ name: '', ...CATEGORY_PALETTE[categories.length % CATEGORY_PALETTE.length] });
          }}
          className='inline-flex min-h-10 shrink-0 items-center gap-1 rounded-xl bg-[#145b43] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#104a36] dark:bg-[#88dbb6] dark:text-[#191a18]'
        >
          <FiPlus className='size-3.5' aria-hidden='true' /> Add category
        </button>
      </div>
      {status === 'loading' && <p className='text-sm text-[#635648] dark:text-[#c9bbaa]'>Loading categories…</p>}
      {status === 'error' && <p className='text-sm text-rose-600 dark:text-rose-300'>{error}</p>}
      {status === 'ready' && (
        <div className='mt-3 space-y-2'>
          {adding && (
            <CategoryEditRow
              form={newForm}
              onChange={setNewForm}
              onSave={handleCreate}
              onCancel={() => setAdding(false)}
              busy={busy}
            />
          )}
          {categories.length === 0 && !adding && (
            <p className='text-sm text-[#635648] dark:text-[#c9bbaa]'>
              No categories yet. Add one to color-code issues on the Backlog board.
            </p>
          )}
          {categories.map((category) =>
            editingId === category.id ? (
              <CategoryEditRow
                key={category.id}
                form={editForm}
                onChange={setEditForm}
                onSave={handleSaveEdit}
                onCancel={() => setEditingId(null)}
                busy={busy}
              />
            ) : (
              <div
                key={category.id}
                className='flex items-center gap-3 rounded-xl border border-[#dfd7c8] px-3 py-2.5 dark:border-[#463f37]'
              >
                <span
                  className='inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold leading-none'
                  style={{ backgroundColor: category.backgroundColor, color: category.textColor }}
                >
                  {category.name}
                </span>
                <div className='ml-auto flex gap-1'>
                  <button
                    type='button'
                    onClick={() => {
                      setEditingId(category.id);
                      setEditForm({
                        name: category.name,
                        backgroundColor: category.backgroundColor,
                        textColor: category.textColor
                      });
                      setAdding(false);
                    }}
                    className='min-h-9 rounded-lg px-2.5 py-1 text-xs font-semibold text-[#635648] hover:bg-[#f7f1e3] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b]'
                  >
                    Edit
                  </button>
                  <button
                    type='button'
                    onClick={() => handleDelete(category.id)}
                    disabled={busy}
                    aria-label={`Delete ${category.name}`}
                    className='min-h-9 rounded-lg p-1.5 text-[#635648] hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 dark:text-[#c9bbaa] dark:hover:bg-rose-950'
                  >
                    <FiTrash2 className='size-3.5' />
                  </button>
                </div>
              </div>
            )
          )}
        </div>
      )}
      {status === 'ready' && error && (
        <p className='mt-2 text-xs font-semibold text-rose-600 dark:text-rose-300'>{error}</p>
      )}
    </>
  );
};

const UsersPanel = ({ project }) => {
  const [users, setUsers] = useState([]);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState(null);
  const [adding, setAdding] = useState(false);
  const [newUser, setNewUser] = useState({ name: '', email: '', role: 'Developer' });
  const [busy, setBusy] = useState(false);

  const loadUsers = useCallback(async () => {
    setStatus('loading');
    setError(null);
    try {
      const response = await fetch(`/api/issueboard/projects/${encodeURIComponent(project.key)}/users`);
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) {
        setStatus('error');
        setError(payload?.error?.message || 'Could not load project users.');
        return;
      }
      setUsers(payload.users || []);
      setStatus('ready');
    } catch {
      setStatus('error');
      setError('Could not reach user management service.');
    }
  }, [project.key]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const addUser = async (event) => {
    event.preventDefault();
    const name = newUser.name.trim();
    const email = newUser.email.trim();
    if (!name || !email || busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/issueboard/projects/${encodeURIComponent(project.key)}/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, role: newUser.role })
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) {
        setError(payload?.error?.message || 'Could not add user.');
        setBusy(false);
        return;
      }
      setUsers(payload.users || []);
      setNewUser({ name: '', email: '', role: 'Developer' });
      setAdding(false);
    } catch {
      setError('Could not reach the user service.');
    } finally {
      setBusy(false);
    }
  };

  const removeUser = async (userEmail) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/issueboard/projects/${encodeURIComponent(project.key)}/users?userEmail=${encodeURIComponent(userEmail)}`,
        { method: 'DELETE' }
      );
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) {
        setError(payload?.error?.message || 'Could not remove user.');
        setBusy(false);
        return;
      }
      setUsers(payload.users || []);
    } catch {
      setError('Could not reach the user service.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PanelHeading
        title='Project users & team'
        description='Team members and collaborators assigned to this project. These users automatically populate the assignee picker on issues.'
        action={adding ? 'Close form' : '+ Add user'}
        onAction={() => setAdding((open) => !open)}
      />
      {status === 'loading' && <p className='text-sm text-slate-500'>Loading team members…</p>}
      {status === 'error' && <p className='text-sm font-semibold text-rose-600 dark:text-rose-300'>{error}</p>}
      {status === 'ready' && (
        <div className='space-y-4'>
          {adding && (
            <form
              onSubmit={addUser}
              className='rounded-xl border border-emerald-500/30 bg-emerald-50/50 p-4 dark:border-emerald-500/20 dark:bg-emerald-950/20'
            >
              <h4 className='mb-3 text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300'>
                Add new team member
              </h4>
              <div className='grid gap-3 sm:grid-cols-3'>
                <div>
                  <label className='block text-xs font-semibold text-slate-700 dark:text-slate-300'>Full name</label>
                  <input
                    autoFocus
                    required
                    value={newUser.name}
                    onChange={(e) => setNewUser((prev) => ({ ...prev, name: e.target.value }))}
                    placeholder='e.g. Alex Morgan'
                    className='mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-900'
                  />
                </div>
                <div>
                  <label className='block text-xs font-semibold text-slate-700 dark:text-slate-300'>
                    Email address
                  </label>
                  <input
                    required
                    type='email'
                    value={newUser.email}
                    onChange={(e) => setNewUser((prev) => ({ ...prev, email: e.target.value }))}
                    placeholder='alex@example.com'
                    className='mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-900'
                  />
                </div>
                <div>
                  <label className='block text-xs font-semibold text-slate-700 dark:text-slate-300'>Project role</label>
                  <select
                    value={newUser.role}
                    onChange={(e) => setNewUser((prev) => ({ ...prev, role: e.target.value }))}
                    className='mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-900'
                  >
                    {[
                      'Lead Developer',
                      'Developer',
                      'Designer',
                      'Product Manager',
                      'QA Engineer',
                      'Admin',
                      'Contributor'
                    ].map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className='mt-3 flex items-center justify-end gap-2'>
                <button
                  type='button'
                  onClick={() => setAdding(false)}
                  className='rounded-lg px-3 py-1.5 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800'
                >
                  Cancel
                </button>
                <button
                  type='submit'
                  disabled={busy || !newUser.name.trim() || !newUser.email.trim()}
                  className='button text-xs font-bold disabled:opacity-60'
                >
                  {busy ? 'Adding…' : 'Add user'}
                </button>
              </div>
            </form>
          )}

          <div className='divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900'>
            {users.length === 0 ? (
              <p className='p-4 text-xs text-slate-500'>No users added to this project yet.</p>
            ) : (
              users.map((user) => {
                const initials = user.name
                  ? user.name
                      .split(' ')
                      .filter(Boolean)
                      .map((n) => n[0])
                      .slice(0, 2)
                      .join('')
                      .toUpperCase()
                  : 'U';
                return (
                  <div
                    key={user.email}
                    className='flex items-center justify-between p-3 transition hover:bg-slate-50/50 dark:hover:bg-slate-800/40'
                  >
                    <div className='flex items-center gap-3'>
                      <div className='grid size-8 place-items-center rounded-full bg-gradient-to-br from-emerald-600 to-teal-700 text-xs font-bold text-white shadow-sm'>
                        {initials}
                      </div>
                      <div>
                        <div className='flex items-center gap-2'>
                          <strong className='text-xs font-semibold text-slate-900 dark:text-slate-100'>
                            {user.name}
                          </strong>
                          <span className='inline-flex h-5 items-center rounded-full border border-slate-200 bg-slate-100 px-2.5 text-[10px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'>
                            {user.role}
                          </span>
                        </div>
                        <p className='font-mono text-[11px] text-slate-500 dark:text-slate-400'>{user.email}</p>
                      </div>
                    </div>
                    <button
                      type='button'
                      onClick={() => removeUser(user.email)}
                      disabled={busy}
                      aria-label={`Remove ${user.name} from project`}
                      className='rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:hover:bg-rose-950/50 dark:hover:text-rose-400'
                    >
                      <FiTrash2 className='size-3.5' />
                    </button>
                  </div>
                );
              })
            )}
          </div>
          {error && <p className='text-xs font-semibold text-rose-600 dark:text-rose-400'>{error}</p>}
        </div>
      )}
    </>
  );
};

const SettingsPanel = ({
  section,
  project,
  form,
  onFieldChange,
  saveError,
  archiveState,
  onArchive,
  onCancelArchive,
  onCategoriesChanged
}) => {
  if (section === 'Details')
    return <DetailsPanel project={project} form={form} onFieldChange={onFieldChange} saveError={saveError} />;
  if (section === 'Users') return <UsersPanel project={project} />;
  if (section === 'Workflow') return <WorkflowPanel project={project} />;
  if (section === 'Issue types')
    return (
      <>
        <PanelHeading
          title='Issue types'
          description='Choose the work types available when creating an issue.'
          action='Add type'
        />
        <SimpleRows
          action='Edit'
          rows={[
            { name: 'Task', detail: 'General work item', color: 'bg-blue-500' },
            { name: 'Story', detail: 'User-facing outcome', color: 'bg-emerald-500' },
            { name: 'Bug', detail: 'Unexpected behavior', color: 'bg-rose-500' },
            { name: 'Epic', detail: 'Large body of related work', color: 'bg-violet-500' }
          ]}
        />
      </>
    );
  if (section === 'Priorities')
    return (
      <>
        <PanelHeading
          title='Priorities'
          description='Order and color-code the urgency levels used by this project.'
          action='Add priority'
        />
        <SimpleRows
          action='Edit'
          rows={[
            { name: 'Highest', detail: 'Immediate attention', color: 'bg-rose-600' },
            { name: 'High', detail: 'Resolve soon', color: 'bg-orange-500' },
            { name: 'Medium', detail: 'Standard priority', color: 'bg-amber-500' },
            { name: 'Low', detail: 'Can wait', color: 'bg-sky-500' }
          ]}
        />
      </>
    );
  if (section === 'Categories') return <CategoriesPanel project={project} onChanged={onCategoriesChanged} />;
  if (section === 'Labels') return <LabelsPanel project={project} />;
  if (section === 'Access')
    return (
      <>
        <PanelHeading
          title='Project access'
          description='Access is enforced server-side and limited to approved identities.'
        />
        <div className='rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/40'>
          <div className='flex gap-3'>
            <FiShield className='mt-0.5 shrink-0 text-emerald-700' />
            <div>
              <strong className='text-sm'>Administrator-only</strong>
              <p className='mt-1 text-sm text-slate-600 dark:text-slate-300'>
                Google-authenticated administrators currently have full project access. Future roles remain
                project-scoped.
              </p>
            </div>
          </div>
        </div>
      </>
    );
  return (
    <>
      <PanelHeading
        title='Danger zone'
        description='Archiving hides the project from the workspace and prevents new work while preserving issues and audit history.'
      />
      <div className='rounded-xl border border-rose-200 p-4 dark:border-rose-900'>
        <strong className='text-sm text-rose-700 dark:text-rose-300'>Archive this project</strong>
        <p className='mt-1 text-sm text-slate-500'>
          Hide {project.name} and prevent new work while preserving issues and audit history.
        </p>
        {archiveState.error && (
          <p className='mt-2 text-xs font-semibold text-rose-600 dark:text-rose-300'>{archiveState.error}</p>
        )}
        {archiveState.confirming ? (
          <div className='mt-4 flex flex-wrap items-center gap-2'>
            <span className='text-xs font-semibold text-rose-700 dark:text-rose-300'>Archive {project.name}?</span>
            <button
              type='button'
              onClick={onArchive}
              disabled={archiveState.busy}
              className='rounded-lg bg-rose-700 px-3 py-2 text-xs font-bold text-white hover:bg-rose-800 disabled:cursor-wait disabled:opacity-60'
            >
              {archiveState.busy ? 'Archiving…' : 'Yes, archive it'}
            </button>
            <button
              type='button'
              onClick={onCancelArchive}
              disabled={archiveState.busy}
              className='rounded-lg px-3 py-2 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800'
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type='button'
            onClick={onArchive}
            className='mt-4 rounded-lg border border-rose-300 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950'
          >
            Archive project
          </button>
        )}
      </div>
    </>
  );
};

export const ProjectSettingsView = ({ project, onProjectUpdated, onProjectArchived, onCategoriesChanged }) => {
  const [section, setSection] = useState('Details');
  const [form, setForm] = useState({
    name: project.name,
    description: project.description || '',
    defaultIssueType: project.defaultIssueType,
    defaultPriority: project.defaultPriority
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [archiveState, setArchiveState] = useState({ confirming: false, busy: false, error: null });

  const onFieldChange = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  const saveDetails = async () => {
    setSaving(true);
    setSaveError(null);
    const response = await fetch(`/api/issueboard/projects/${encodeURIComponent(project.key)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(form)
    });
    const payload = await response.json().catch(() => null);
    setSaving(false);
    if (!response.ok || !payload?.ok) {
      setSaveError(payload?.error?.message || 'Could not save project settings.');
      return;
    }
    onProjectUpdated?.(payload.project);
  };

  const onArchive = async () => {
    if (!archiveState.confirming) {
      setArchiveState({ confirming: true, busy: false, error: null });
      return;
    }
    setArchiveState((current) => ({ ...current, busy: true, error: null }));
    const response = await fetch(`/api/issueboard/projects/${encodeURIComponent(project.key)}/archive`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ archived: true })
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.ok) {
      setArchiveState({
        confirming: true,
        busy: false,
        error: payload?.error?.message || 'Could not archive the project.'
      });
      return;
    }
    setArchiveState({ confirming: false, busy: false, error: null });
    onProjectArchived?.();
  };
  const onCancelArchive = () => setArchiveState({ confirming: false, busy: false, error: null });

  return (
    <section>
      <PageIntro
        title='Project settings'
        description={`Configure ${project.name} without weakening shared security rules.`}
        action={section === 'Details' ? (saving ? 'Saving…' : 'Save settings') : undefined}
        onAction={saveDetails}
        actionDisabled={saving}
        icon={FiSave}
      />
      <div className='grid gap-4 lg:grid-cols-[13rem_minmax(0,1fr)]'>
        <nav
          className={`${surface} flex gap-1 overflow-x-auto p-2 lg:block lg:space-y-1`}
          aria-label='Project settings sections'
        >
          {settingsSections.map((item) => (
            <button
              key={item}
              type='button'
              onClick={() => setSection(item)}
              className={`shrink-0 rounded-lg px-3 py-2 text-left text-sm transition lg:w-full ${section === item ? (item === 'Danger zone' ? 'bg-rose-50 font-semibold text-rose-700 dark:bg-rose-950' : 'bg-emerald-50 font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200') : 'text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800'}`}
            >
              {item}
            </button>
          ))}
        </nav>
        <article className={`${surface} min-w-0 p-5 md:p-6`}>
          <SettingsPanel
            section={section}
            project={project}
            form={form}
            onFieldChange={onFieldChange}
            onCategoriesChanged={onCategoriesChanged}
            saveError={saveError}
            archiveState={archiveState}
            onArchive={onArchive}
            onCancelArchive={onCancelArchive}
          />
        </article>
      </div>
    </section>
  );
};

const HealthRow = ({ label, value, healthy = false }) => (
  <div className='flex items-center justify-between gap-4 border-t border-slate-100 py-2.5 text-sm first:border-0 dark:border-slate-800'>
    <span className='text-slate-500'>{label}</span>
    <strong
      className={`text-right text-xs ${healthy ? 'inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300' : ''}`}
    >
      {healthy && <FiCheck aria-hidden='true' />}
      {value}
    </strong>
  </div>
);

const IntegrationCard = ({ icon: Icon, name, description, status, statusTone = 'green', action, children }) => (
  <article className={`${surface} min-w-0 p-5`}>
    <div className='flex items-start justify-between gap-3'>
      <div className='flex min-w-0 gap-3'>
        <span className='grid size-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-lg text-slate-700 dark:bg-slate-800 dark:text-slate-200'>
          <Icon />
        </span>
        <div>
          <span
            className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${statusTone === 'green' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' : statusTone === 'blue' ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}
          >
            {status}
          </span>
          <h3 className='mt-2 font-bold'>{name}</h3>
          <p className='mt-0.5 text-xs leading-5 text-slate-500'>{description}</p>
        </div>
      </div>
      <button
        type='button'
        disabled={status === 'Deferred'}
        className='shrink-0 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800'
      >
        {action}
      </button>
    </div>
    <div className='mt-5'>{children}</div>
  </article>
);

export const IntegrationsHealthView = () => {
  const [health, setHealth] = useState(null);
  const [checking, setChecking] = useState(false);

  const runHealthCheck = async () => {
    setChecking(true);
    try {
      const response = await fetch('/api/issueboard/health', { headers: { Accept: 'application/json' } });
      const payload = await response.json();
      setHealth(payload);
    } catch {
      setHealth({
        ok: false,
        status: 'unavailable',
        error: { message: 'The health check could not be reached.' },
        components: {}
      });
    } finally {
      setChecking(false);
    }
  };

  const databaseStatus = health?.components?.database?.status;
  const storageStatus = health?.components?.storage?.status;
  const schemaStatus = health?.components?.schema?.status;
  const supabaseStatus = health
    ? health.ok
      ? 'Connected'
      : health.status === 'unconfigured'
        ? 'Not configured'
        : 'Unavailable'
    : 'Not checked';

  return (
    <section>
      <PageIntro
        title='Integrations and health'
        description='Private configuration state, capacity, and recovery guidance.'
        action={checking ? 'Checking…' : 'Run health check'}
        icon={FiRefreshCw}
        onAction={runHealthCheck}
        actionDisabled={checking}
      />
      {health && (
        <div
          className={`mb-5 flex gap-3 rounded-2xl border p-4 ${health.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100' : 'border-rose-200 bg-rose-50 text-rose-950 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-100'}`}
          role='status'
        >
          {health.ok ? (
            <FiCheck className='mt-0.5 shrink-0 text-xl' />
          ) : (
            <FiAlertTriangle className='mt-0.5 shrink-0 text-xl' />
          )}
          <div>
            <strong className='text-sm'>
              {health.ok ? 'All issueboard services are ready' : 'Issueboard services need attention'}
            </strong>
            <p className='mt-1 text-xs opacity-75'>
              {health.error?.message || `Checked ${new Date(health.checkedAt).toLocaleString()}`}
            </p>
            {health.requestId && <p className='mt-1 text-[10px] opacity-60'>Request ID: {health.requestId}</p>}
          </div>
        </div>
      )}
      <div className='mb-5 flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100'>
        <FiAlertTriangle className='mt-0.5 shrink-0 text-xl' aria-hidden='true' />
        <div>
          <strong className='text-sm'>Free Plan availability</strong>
          <p className='mt-1 text-sm leading-5 text-amber-900/75 dark:text-amber-100/70'>
            Supabase can pause low-activity projects. Provider unavailability is shown as maintenance—not as an empty
            board. Upgrade for availability-sensitive use.
          </p>
        </div>
      </div>
      <div className='grid gap-4 xl:grid-cols-2'>
        <IntegrationCard
          icon={FiDatabase}
          name='Supabase'
          description='PostgreSQL and private issue attachments'
          status={supabaseStatus}
          statusTone={health?.ok ? 'green' : health ? 'gray' : 'blue'}
          action='Configure'
        >
          <div className='mb-4'>
            <div className='mb-2 flex justify-between text-xs'>
              <span className='text-slate-500'>Private storage</span>
              <strong>184 MB / 1 GB</strong>
            </div>
            <div className='h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800'>
              <span className='block h-full w-[18.4%] rounded-full bg-emerald-500' />
            </div>
          </div>
          <HealthRow label='Database' value={databaseStatus || 'Not checked'} healthy={databaseStatus === 'ready'} />
          <HealthRow
            label='Private bucket'
            value={storageStatus || 'Not checked'}
            healthy={storageStatus === 'ready'}
          />
          <HealthRow label='Schema' value={schemaStatus || 'Not checked'} healthy={schemaStatus === 'current'} />
          <HealthRow
            label='Last checked'
            value={health?.checkedAt ? new Date(health.checkedAt).toLocaleTimeString() : 'Not checked'}
          />
        </IntegrationCard>
        <IntegrationCard
          icon={FiSlack}
          name='Slack'
          description='Structured issue creation from mobile and desktop'
          status='Connected'
          action='Configure'
        >
          <HealthRow label='Request signatures' value='Enforced' healthy />
          <HealthRow label='Allowed workspace' value='1 configured' />
          <HealthRow label='Allowed users' value='1 configured' />
          <HealthRow label='Last issue' value='PORT-74 · 2h ago' />
        </IntegrationCard>
        <IntegrationCard
          icon={FiImage}
          name='Image pipeline'
          description='Browser compression and signed direct uploads'
          status='Website'
          statusTone='blue'
          action='Test upload'
        >
          <HealthRow label='Compression target' value='1 MB / 1920 px' />
          <HealthRow label='Upload route' value='Direct' healthy />
          <HealthRow label='Pending cleanup' value='0 objects' />
        </IntegrationCard>
        <IntegrationCard
          icon={FiCloud}
          name='Discord'
          description='Optional adapter after Slack acceptance'
          status='Deferred'
          statusTone='gray'
          action='Not configured'
        >
          <HealthRow label='Runtime access' value='Disabled' />
          <HealthRow label='Priority' value='Future' />
        </IntegrationCard>
        <div className='xl:col-span-2'>
          <IntegrationCard
            icon={FiCode}
            name='Issue API'
            description='Create issues directly from approved services, CLI, scripts, and mobile apps'
            status='Ready'
            statusTone='green'
            action='Active'
          >
            <div className='grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,.85fr)]'>
              <div>
                <div className='flex flex-wrap items-center gap-2 rounded-xl bg-slate-950 px-3 py-2.5 font-mono text-xs text-slate-100'>
                  <span className='rounded bg-emerald-500/20 px-1.5 py-0.5 font-bold text-emerald-300'>POST</span>
                  <span>/api/issues</span>
                </div>
                <p className='mt-3 text-xs leading-5 text-slate-500'>
                  Server-to-server and client requests require scoped authentication via Bearer token or X-API-Key
                  header. Supports full CORS for React Native and desktop clients.
                </p>
                <div className='mt-4 grid gap-2 sm:grid-cols-2'>
                  <HealthRow label='Authentication' value='Bearer API key' healthy />
                  <HealthRow label='CORS' value='Enabled (*)' healthy />
                  <HealthRow label='Request format' value='JSON & multipart' healthy />
                  <HealthRow label='Attachments' value='Images & files (10MB)' healthy />
                </div>
              </div>
              <div>
                <h4 className='text-xs font-bold uppercase tracking-wide text-slate-500'>Request parameters</h4>
                <div className='mt-2 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800'>
                  {[
                    ['projectKey', 'string', 'Required', 'Target project key (e.g. "PORT")'],
                    ['title', 'string', 'Required', 'Issue title (min 3 chars)'],
                    ['issueType', 'string', 'Optional', 'task, story, bug, epic, subtask'],
                    ['description', 'markdown', 'Optional', 'Description with markdown'],
                    ['priority', 'string', 'Optional', 'highest, high, medium, low, lowest'],
                    ['assignee', 'string', 'Optional', 'Assignee name or email'],
                    ['storyPoints', 'number', 'Optional', 'Estimate points'],
                    ['dueAt', 'datetime', 'Optional', 'Due date ISO string'],
                    ['parentIssueKey', 'string', 'Optional', 'Parent issue key (e.g. "PORT-12")'],
                    ['sprint', 'string', 'Optional', '"active" or target sprint ID'],
                    ['status', 'string', 'Optional', 'Status name (e.g. "To do")'],
                    ['labels', 'string[]', 'Optional', 'Auto-created if new'],
                    ['checklist', 'string[]', 'Optional', 'Checklist items'],
                    ['attachments', 'object[] / file', 'Optional', 'Base64 array or multipart files']
                  ].map(([name, type, requirement, detail]) => (
                    <div
                      key={name}
                      className='grid grid-cols-[minmax(7rem,1fr)_auto] gap-x-3 border-b border-slate-100 px-3 py-2 last:border-0 dark:border-slate-800'
                    >
                      <code className='min-w-0 break-all text-xs font-semibold text-emerald-700 dark:text-emerald-300'>
                        {name}
                      </code>
                      <span
                        className={`text-[10px] font-bold ${requirement === 'Required' ? 'text-rose-600 dark:text-rose-300' : 'text-slate-400'}`}
                      >
                        {requirement}
                      </span>
                      <span className='text-[10px] text-slate-400'>{type}</span>
                      <span className='text-right text-[10px] text-slate-500'>{detail}</span>
                    </div>
                  ))}
                </div>
                <p className='mt-3 flex gap-2 text-xs leading-5 text-slate-500'>
                  <FiLock className='mt-0.5 shrink-0' />
                  Files and images are validated via Sharp, encrypted, and stored in private storage (up to 5MB for
                  images, 10MB for files).
                </p>
              </div>
            </div>
          </IntegrationCard>
        </div>
      </div>
      <div className={`${surface} mt-4 grid gap-4 p-5 md:grid-cols-[1fr_auto] md:items-center`}>
        <div className='flex gap-3'>
          <FiShield className='mt-0.5 shrink-0 text-emerald-700' />
          <div>
            <strong className='text-sm'>Recovery checklist</strong>
            <p className='mt-1 text-sm text-slate-500'>
              Resume Supabase, verify schema and bucket access, then test one signed upload before reopening mutations.
            </p>
          </div>
        </div>
        <button
          type='button'
          className='inline-flex w-fit items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950'
        >
          Open operations guide <FiExternalLink />
        </button>
      </div>
    </section>
  );
};
