import React, { useRef, useState } from 'react';
import {
  FiChevronDown,
  FiChevronRight,
  FiDownload,
  FiExternalLink,
  FiHash,
  FiInfo,
  FiLoader,
  FiPlus,
  FiRefreshCw,
  FiTrash2,
  FiUpload,
  FiX
} from 'react-icons/fi';
import {
  installAiSkill,
  normalizeSkillSlug,
  parseSkillMarkdown,
  toggleAiSkillEnabled,
  uninstallAiSkill
} from '@utils/admin/aiSkillsStore';

const AiSkillsModal = ({ skills, onSkillsChange, onInsertSkill, onClose }) => {
  const fileInputRef = useRef(null);
  const [url, setUrl] = useState('');
  const [installing, setInstalling] = useState(false);
  const [updatingId, setUpdatingId] = useState('');
  const [expandedId, setExpandedId] = useState('');
  const [showCustom, setShowCustom] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [prompt, setPrompt] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const importFromUrl = async (targetUrl, updatingSkillId = '') => {
    const trimmed = String(targetUrl || '').trim();
    if (!trimmed) return;
    setError('');
    setNotice('');
    if (updatingSkillId) setUpdatingId(updatingSkillId);
    else setInstalling(true);
    try {
      const response = await fetch('/api/admin/ai/skills/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Origin': window.location.origin },
        body: JSON.stringify({ url: trimmed })
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) {
        throw new Error(payload?.error?.message || 'Could not import skill from URL.');
      }
      const next = installAiSkill(payload.skill);
      onSkillsChange(next);
      setUrl('');
      setNotice(`Installed #${payload.skill.slug} (${payload.skill.hash}).`);
    } catch (err) {
      setError(err.message || 'Could not install skill.');
    } finally {
      setInstalling(false);
      setUpdatingId('');
    }
  };

  const handleUploadFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setNotice('');
    try {
      const raw = await file.text();
      const fallback = file.name.replace(/\.md$/i, '');
      const meta = parseSkillMarkdown(raw, fallback);
      const next = installAiSkill({
        slug: meta.slug,
        name: meta.name,
        description: meta.description,
        version: meta.version,
        license: meta.license,
        sourceUrl: '',
        prompt: meta.body || raw
      });
      onSkillsChange(next);
      setNotice(`Installed #${meta.slug} from ${file.name}.`);
    } catch (err) {
      setError(err.message || 'Could not read SKILL.md file.');
    }
  };

  const handleAddCustom = (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const next = installAiSkill({
        name,
        slug: slug || normalizeSkillSlug(name),
        description,
        prompt
      });
      onSkillsChange(next);
      setNotice(`Saved custom skill #${slug || normalizeSkillSlug(name)}.`);
      setName('');
      setSlug('');
      setDescription('');
      setPrompt('');
      setShowCustom(false);
    } catch (err) {
      setError(err.message || 'Could not save skill.');
    }
  };

  return (
    <div
      className='fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-3 backdrop-blur-[2px]'
      role='dialog'
      aria-modal='true'
      aria-labelledby='ai-skills-title'
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className='flex max-h-[86vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#dfd7c8] bg-[#fcf8ef] text-[#302821] shadow-2xl dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6]'>
        <div className='flex items-center justify-between border-b border-[#dfd7c8] px-4 py-3 dark:border-[#463f37]'>
          <div className='flex items-center gap-2'>
            <FiHash className='size-4 text-[#d38b30]' aria-hidden='true' />
            <h2 id='ai-skills-title' className='text-sm font-bold'>
              AI Skills &amp; Plugins
            </h2>
          </div>
          <div className='flex items-center gap-1'>
            <button
              type='button'
              onClick={() => setShowHelp(true)}
              aria-label='How to use and manage skills'
              title='Help: how to use & manage skills'
              className='grid size-8 place-items-center rounded-lg text-[#635648] hover:bg-[#f7f1e3] hover:text-[#145b43] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] dark:hover:text-[#88dbb6]'
            >
              <FiInfo className='size-4' aria-hidden='true' />
            </button>
            <button
              type='button'
              onClick={onClose}
              aria-label='Close skills manager'
              className='grid size-8 place-items-center rounded-lg text-[#635648] hover:bg-[#f7f1e3] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b]'
            >
              <FiX className='size-4' />
            </button>
          </div>
        </div>

        <div className='flex-1 space-y-4 overflow-y-auto p-4 text-xs'>
          {/* Install real SKILL.md from GitHub / URL / file */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              importFromUrl(url);
            }}
            className='space-y-2 rounded-xl border border-[#dfd7c8] bg-[#f7f1e3]/70 p-3 dark:border-[#463f37] dark:bg-[#21221f]/70'
          >
            <div className='font-bold'>Install from GitHub or raw SKILL.md URL</div>
            <div className='flex flex-wrap gap-2'>
              <input
                type='url'
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder='https://github.com/cathrynlavery/diagram-design'
                className='min-h-9 min-w-[200px] flex-1 rounded-lg border border-[#dfd7c8] bg-white px-2.5 text-xs dark:border-[#463f37] dark:bg-[#191a18]'
              />
              <button
                type='submit'
                disabled={installing || !url.trim()}
                className='inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#145b43] px-3 font-bold text-white hover:bg-[#197053] disabled:opacity-50'
              >
                {installing ? (
                  <FiLoader className='size-3.5 animate-spin' aria-hidden='true' />
                ) : (
                  <FiDownload className='size-3.5' aria-hidden='true' />
                )}
                Install
              </button>
            </div>
            <div className='flex flex-wrap items-center gap-2 pt-0.5'>
              <button
                type='button'
                onClick={() => fileInputRef.current?.click()}
                className='inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[#dfd7c8] bg-white px-2.5 font-semibold hover:border-[#d38b30] dark:border-[#463f37] dark:bg-[#191a18]'
              >
                <FiUpload className='size-3.5' aria-hidden='true' />
                Upload SKILL.md
              </button>
              <button
                type='button'
                onClick={() => setShowCustom((v) => !v)}
                className='inline-flex min-h-8 items-center gap-1 rounded-lg px-2 font-semibold text-[#635648] hover:underline dark:text-[#c9bbaa]'
              >
                <FiPlus className='size-3.5' aria-hidden='true' />
                {showCustom ? 'Hide custom form' : 'Write custom skill'}
              </button>
              <input
                ref={fileInputRef}
                type='file'
                accept='.md,text/markdown,text/plain'
                onChange={handleUploadFile}
                className='sr-only'
                tabIndex={-1}
              />
            </div>
          </form>

          {error && (
            <p
              role='alert'
              className='rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
            >
              {error}
            </p>
          )}
          {notice && (
            <p
              role='status'
              className='rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
            >
              {notice}
            </p>
          )}

          {/* Optional custom skill form */}
          {showCustom && (
            <form
              onSubmit={handleAddCustom}
              className='space-y-2 rounded-xl border border-[#dfd7c8] bg-white/80 p-3 dark:border-[#463f37] dark:bg-[#21221f]'
            >
              <div className='font-bold'>Write custom skill</div>
              <div className='grid grid-cols-2 gap-2'>
                <input
                  type='text'
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!slug) setSlug(normalizeSkillSlug(e.target.value));
                  }}
                  placeholder='Display name'
                  className='min-h-9 rounded-lg border border-[#dfd7c8] bg-white px-2.5 text-xs dark:border-[#463f37] dark:bg-[#191a18]'
                />
                <input
                  type='text'
                  value={slug}
                  onChange={(e) => setSlug(normalizeSkillSlug(e.target.value))}
                  placeholder='slug (e.g. my-skill)'
                  className='min-h-9 rounded-lg border border-[#dfd7c8] bg-white px-2.5 font-mono text-xs dark:border-[#463f37] dark:bg-[#191a18]'
                />
              </div>
              <input
                type='text'
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder='Short description (optional)'
                className='min-h-9 w-full rounded-lg border border-[#dfd7c8] bg-white px-2.5 text-xs dark:border-[#463f37] dark:bg-[#191a18]'
              />
              <textarea
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder='Full skill instructions injected when #slug is used…'
                className='w-full rounded-lg border border-[#dfd7c8] bg-white px-2.5 py-2 text-xs dark:border-[#463f37] dark:bg-[#191a18]'
              />
              <button
                type='submit'
                className='inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#145b43] px-3 font-bold text-white hover:bg-[#197053]'
              >
                <FiPlus className='size-3.5' aria-hidden='true' /> Save skill
              </button>
            </form>
          )}

          {/* Installed skills list */}
          <div className='space-y-2'>
            <div className='text-[11px] font-bold uppercase tracking-wide text-[#635648] dark:text-[#c9bbaa]'>
              Installed ({skills.length})
            </div>
            {skills.length === 0 ? (
              <div className='rounded-xl border border-dashed border-[#dfd7c8] p-4 text-center text-[#635648] dark:border-[#463f37] dark:text-[#c9bbaa]'>
                <p className='font-semibold'>No skills installed yet.</p>
                <p className='mt-1 text-[11px]'>
                  Paste a GitHub repo URL (like{' '}
                  <code className='font-mono'>https://github.com/cathrynlavery/diagram-design</code>) or upload a local{' '}
                  <code className='font-mono'>SKILL.md</code> file to install it with a SHA-256 hash.
                </p>
              </div>
            ) : (
              <ul className='space-y-2'>
                {skills.map((skill) => {
                  const isExpanded = expandedId === skill.id;
                  return (
                    <li
                      key={skill.id}
                      className='space-y-2 rounded-xl border border-[#dfd7c8] bg-white/80 p-2.5 dark:border-[#463f37] dark:bg-[#21221f]'
                    >
                      <div className='flex items-start justify-between gap-2'>
                        <div className='min-w-0 flex-1 space-y-0.5'>
                          <div className='flex flex-wrap items-center gap-1.5'>
                            <button
                              type='button'
                              onClick={() => {
                                onInsertSkill(skill.slug);
                                onClose();
                              }}
                              className='font-mono font-bold text-[#145b43] hover:underline dark:text-[#88dbb6]'
                              title={`Insert #${skill.slug} into chat`}
                            >
                              #{skill.slug}
                            </button>
                            <span className='font-semibold'>{skill.name}</span>
                            {skill.version && (
                              <span className='text-[10px] text-[#635648] dark:text-[#c9bbaa]'>v{skill.version}</span>
                            )}
                            <span
                              title={skill.sha256 ? `SHA-256: ${skill.sha256}` : `Hash: ${skill.hash}`}
                              className='rounded bg-[#f7f1e3] px-1.5 py-0.5 font-mono text-[10px] text-[#635648] dark:bg-[#2f302b] dark:text-[#c9bbaa]'
                            >
                              {skill.hash}
                            </span>
                          </div>
                          {skill.description && (
                            <p className='text-[11px] text-[#635648] dark:text-[#c9bbaa]'>{skill.description}</p>
                          )}
                          <div className='flex flex-wrap items-center gap-3 pt-0.5 text-[10px]'>
                            <button
                              type='button'
                              onClick={() => setExpandedId(isExpanded ? '' : skill.id)}
                              className='inline-flex items-center gap-0.5 font-semibold text-[#635648] hover:underline dark:text-[#c9bbaa]'
                            >
                              {isExpanded ? (
                                <FiChevronDown className='size-3' />
                              ) : (
                                <FiChevronRight className='size-3' />
                              )}
                              {isExpanded ? 'Hide instructions' : 'View instructions'}
                            </button>
                            {skill.sourceUrl && (
                              <a
                                href={skill.sourceUrl}
                                target='_blank'
                                rel='noreferrer'
                                className='inline-flex items-center gap-1 text-[#145b43] hover:underline dark:text-[#88dbb6]'
                              >
                                <FiExternalLink className='size-2.5' /> Source
                              </a>
                            )}
                          </div>
                        </div>
                        <div className='flex shrink-0 items-center gap-1'>
                          {skill.sourceUrl && (
                            <button
                              type='button'
                              disabled={updatingId === skill.id}
                              onClick={() => importFromUrl(skill.sourceUrl, skill.id)}
                              title='Re-fetch latest SKILL.md from source URL'
                              aria-label={`Update #${skill.slug}`}
                              className='grid size-7 place-items-center rounded-lg text-[#635648] hover:bg-[#f7f1e3] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b]'
                            >
                              {updatingId === skill.id ? (
                                <FiLoader className='size-3.5 animate-spin' />
                              ) : (
                                <FiRefreshCw className='size-3.5' />
                              )}
                            </button>
                          )}
                          <input
                            type='checkbox'
                            checked={skill.enabled}
                            onChange={(e) => onSkillsChange(toggleAiSkillEnabled(skill.id, e.target.checked))}
                            aria-label={`Enable #${skill.slug}`}
                            className='size-4 accent-[#145b43]'
                          />
                          <button
                            type='button'
                            onClick={() => onSkillsChange(uninstallAiSkill(skill.id))}
                            aria-label={`Uninstall #${skill.slug}`}
                            className='grid size-7 place-items-center rounded-lg text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40'
                          >
                            <FiTrash2 className='size-3.5' />
                          </button>
                        </div>
                      </div>
                      {isExpanded && (
                        <pre className='max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] p-2 font-mono text-[10px] leading-relaxed dark:border-[#463f37] dark:bg-[#191a18]'>
                          {skill.prompt}
                        </pre>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>

      {showHelp && (
        <div
          className='fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]'
          role='dialog'
          aria-modal='true'
          aria-labelledby='ai-skills-help-title'
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowHelp(false);
          }}
        >
          <div className='flex max-h-[82vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[#dfd7c8] bg-[#fcf8ef] text-[#302821] shadow-2xl dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6]'>
            <div className='flex items-center justify-between border-b border-[#dfd7c8] px-4 py-3 dark:border-[#463f37]'>
              <div className='flex items-center gap-2'>
                <FiInfo className='size-4 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />
                <h3 id='ai-skills-help-title' className='text-sm font-bold'>
                  Using &amp; Managing AI Skills
                </h3>
              </div>
              <button
                type='button'
                onClick={() => setShowHelp(false)}
                aria-label='Close help popup'
                className='grid size-8 place-items-center rounded-lg text-[#635648] hover:bg-[#f7f1e3] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b]'
              >
                <FiX className='size-4' />
              </button>
            </div>

            <div className='flex-1 space-y-4 overflow-y-auto p-4 text-xs leading-relaxed'>
              <section className='space-y-1.5'>
                <h4 className='font-bold text-[#145b43] dark:text-[#88dbb6]'>1. How to install</h4>
                <ul className='list-disc space-y-1 pl-4 text-[#302821] dark:text-[#faf3e6]/90'>
                  <li>
                    <strong>GitHub URL:</strong> Paste a repo link (e.g.{' '}
                    <code className='rounded bg-[#f7f1e3] px-1 font-mono text-[10px] dark:bg-[#2f302b]'>
                      https://github.com/cathrynlavery/diagram-design
                    </code>
                    ) or a direct <code className='font-mono text-[10px]'>.md</code> URL and click{' '}
                    <strong>Install</strong>. Nested <code className='font-mono text-[10px]'>SKILL.md</code> files are
                    discovered automatically.
                  </li>
                  <li>
                    <strong>Local file:</strong> Click <strong>Upload SKILL.md</strong> to import a markdown skill from
                    your computer or phone.
                  </li>
                  <li>
                    <strong>Custom skill:</strong> Use <strong>Write custom skill</strong> to save your own reusable
                    prompt instructions under a <code className='font-mono text-[10px]'>#slug</code>.
                  </li>
                </ul>
              </section>

              <section className='space-y-1.5'>
                <h4 className='font-bold text-[#145b43] dark:text-[#88dbb6]'>2. How to use in chat</h4>
                <ul className='list-disc space-y-1 pl-4 text-[#302821] dark:text-[#faf3e6]/90'>
                  <li>
                    Type <code className='rounded bg-[#f7f1e3] px-1 font-mono text-[10px] dark:bg-[#2f302b]'>#</code> in
                    any AI chat (Library, Articles, or Issueboard) to pick from enabled skills.
                  </li>
                  <li>
                    Or click a <code className='font-mono text-[10px]'>#slug</code> inside this modal to insert it
                    directly into your message.
                  </li>
                  <li>
                    You can combine multiple skills in one prompt (for example:{' '}
                    <code className='rounded bg-[#f7f1e3] px-1 font-mono text-[10px] dark:bg-[#2f302b]'>
                      #humanizer #summary rewrite these notes
                    </code>
                    ). Their full instructions are injected automatically when you send.
                  </li>
                </ul>
              </section>

              <section className='space-y-1.5'>
                <h4 className='font-bold text-[#145b43] dark:text-[#88dbb6]'>3. How to manage</h4>
                <ul className='list-disc space-y-1 pl-4 text-[#302821] dark:text-[#faf3e6]/90'>
                  <li>
                    <strong>Enable / disable:</strong> Use the checkbox on any row to turn a skill on or off without
                    removing it.
                  </li>
                  <li>
                    <strong>Inspect &amp; hash:</strong> Click <strong>View instructions</strong> to review the imported
                    text, and hover the hash badge to see the full <strong>SHA-256</strong> revision hash.
                  </li>
                  <li>
                    <strong>Update:</strong> Click the refresh icon (<FiRefreshCw className='inline size-3' />) to
                    re-fetch the latest <code className='font-mono text-[10px]'>SKILL.md</code> from its source URL.
                  </li>
                  <li>
                    <strong>Uninstall:</strong> Click the trash icon (<FiTrash2 className='inline size-3' />) to remove
                    a skill permanently.
                  </li>
                </ul>
              </section>

              <section className='rounded-xl border border-[#dfd7c8] bg-[#f7f1e3]/70 p-2.5 text-[11px] text-[#635648] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#c9bbaa]'>
                <strong>Note:</strong> Only the root <code className='font-mono text-[10px]'>SKILL.md</code>{' '}
                instructions are imported (external scripts or referenced sub-files are not executed in web chat), and
                installed skills are saved per browser in <code className='font-mono text-[10px]'>localStorage</code>.
              </section>
            </div>

            <div className='flex justify-end border-t border-[#dfd7c8] px-4 py-2.5 dark:border-[#463f37]'>
              <button
                type='button'
                onClick={() => setShowHelp(false)}
                className='inline-flex min-h-8 items-center rounded-lg bg-[#145b43] px-3 text-xs font-bold text-white hover:bg-[#197053]'
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AiSkillsModal;
