import React, { useState } from 'react';
import { FiHash, FiPlus, FiTrash2, FiX } from 'react-icons/fi';
import {
  deleteCustomAiSkill,
  normalizeSkillSlug,
  saveCustomAiSkill,
  toggleAiSkillEnabled
} from '@utils/admin/aiSkillsStore';

const AiSkillsModal = ({ skills, onSkillsChange, onInsertSkill, onClose }) => {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [prompt, setPrompt] = useState('');
  const [error, setError] = useState('');

  const handleAdd = (e) => {
    e.preventDefault();
    setError('');
    try {
      const next = saveCustomAiSkill({
        name,
        slug: slug || normalizeSkillSlug(name),
        description,
        prompt
      });
      onSkillsChange(next);
      setName('');
      setSlug('');
      setDescription('');
      setPrompt('');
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
      <div className='flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#dfd7c8] bg-[#fcf8ef] text-[#302821] shadow-2xl dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6]'>
        <div className='flex items-center justify-between border-b border-[#dfd7c8] px-4 py-3 dark:border-[#463f37]'>
          <div className='flex items-center gap-2'>
            <FiHash className='size-4 text-[#d38b30]' aria-hidden='true' />
            <h2 id='ai-skills-title' className='text-sm font-bold'>
              AI Skills &amp; Plugins
            </h2>
          </div>
          <button
            type='button'
            onClick={onClose}
            aria-label='Close skills manager'
            className='grid size-8 place-items-center rounded-lg text-[#635648] hover:bg-[#f7f1e3] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b]'
          >
            <FiX className='size-4' />
          </button>
        </div>

        <div className='flex-1 space-y-4 overflow-y-auto p-4 text-xs'>
          <p className='text-[#635648] dark:text-[#c9bbaa]'>
            Reference any enabled skill in chat using <code className='font-mono font-bold'>#slug</code> (e.g.{' '}
            <code className='font-mono'>#humanizer</code> or <code className='font-mono'>#diagram-design</code>). Each
            skill carries a content hash for tracking revisions.
          </p>

          <ul className='space-y-2'>
            {skills.map((skill) => (
              <li
                key={skill.id}
                className='flex items-start justify-between gap-3 rounded-xl border border-[#dfd7c8] bg-white/80 p-2.5 dark:border-[#463f37] dark:bg-[#21221f]'
              >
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
                    <span
                      title='Content hash (FNV-1a 32-bit)'
                      className='rounded bg-[#f7f1e3] px-1.5 py-0.5 font-mono text-[10px] text-[#635648] dark:bg-[#2f302b] dark:text-[#c9bbaa]'
                    >
                      {skill.hash}
                    </span>
                    {skill.builtIn && (
                      <span className='rounded bg-[#d38b30]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#8a5514] dark:text-[#f2c078]'>
                        Built-in
                      </span>
                    )}
                  </div>
                  {skill.description && (
                    <p className='text-[11px] text-[#635648] dark:text-[#c9bbaa]'>{skill.description}</p>
                  )}
                </div>
                <div className='flex shrink-0 items-center gap-1.5'>
                  <input
                    type='checkbox'
                    checked={skill.enabled}
                    onChange={(e) => onSkillsChange(toggleAiSkillEnabled(skill.id, e.target.checked))}
                    aria-label={`Enable #${skill.slug}`}
                    className='size-4 accent-[#145b43]'
                  />
                  {!skill.builtIn && (
                    <button
                      type='button'
                      onClick={() => onSkillsChange(deleteCustomAiSkill(skill.id))}
                      aria-label={`Delete custom skill #${skill.slug}`}
                      className='grid size-7 place-items-center rounded-lg text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40'
                    >
                      <FiTrash2 className='size-3.5' />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>

          <form
            onSubmit={handleAdd}
            className='space-y-2 rounded-xl border border-[#dfd7c8] bg-[#f7f1e3]/60 p-3 dark:border-[#463f37] dark:bg-[#21221f]/60'
          >
            <div className='flex items-center gap-1.5 font-bold'>
              <FiPlus className='size-3.5' aria-hidden='true' /> Add custom skill / plugin
            </div>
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
                placeholder='slug (e.g. concise)'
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
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder='Skill prompt instructions injected when #slug is used…'
              className='w-full rounded-lg border border-[#dfd7c8] bg-white px-2.5 py-2 text-xs dark:border-[#463f37] dark:bg-[#191a18]'
            />
            {error && (
              <p role='alert' className='font-medium text-rose-700 dark:text-rose-400'>
                {error}
              </p>
            )}
            <button
              type='submit'
              className='inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#145b43] px-3 font-bold text-white hover:bg-[#197053]'
            >
              <FiPlus className='size-3.5' aria-hidden='true' /> Save skill
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

export default AiSkillsModal;
