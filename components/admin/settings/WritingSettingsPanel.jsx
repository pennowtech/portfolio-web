import React, { useId } from 'react';
import { FiCheck } from 'react-icons/fi';
import { AI_PERSONAS } from '../aiPersonas';
import { FOCUS_RING, HINT_CLASS, INPUT_CLASS, LABEL_CLASS, SUBHEADING_CLASS } from './settingsUi';

const creativityWord = (t) => (t <= 0.2 ? 'Precise' : t <= 0.5 ? 'Balanced' : t <= 0.8 ? 'Varied' : 'Loose');

// Writing defaults used by AI Rephrase and the writing assistants: tone
// personas, how much the model may vary its wording, and the standing
// instructions sent with every request. Controlled by SettingsModal, which
// owns the config and saves it automatically.
export const WritingSettingsPanel = ({ config, update }) => {
  const baseId = useId();
  const personas = config.personas || [];

  const togglePersona = (id) =>
    update((prev) => ({
      ...prev,
      personas: prev.personas.includes(id) ? prev.personas.filter((p) => p !== id) : [...prev.personas, id]
    }));

  return (
    <div className='space-y-7'>
      <fieldset aria-describedby={`${baseId}-personas-hint`}>
        <legend className={`${SUBHEADING_CLASS} mb-1 flex w-full items-baseline justify-between gap-3`}>
          Tone personas
          <span className='text-xs font-normal text-[#635648] dark:text-[#c9bbaa]'>{personas.length} selected</span>
        </legend>
        <p id={`${baseId}-personas-hint`} className={`${HINT_CLASS} mb-3 mt-0`}>
          The tones AI Rephrase offers first when you select text. You can still change them for each rephrase.
        </p>
        <div className='grid grid-cols-1 gap-2 sm:grid-cols-2'>
          {AI_PERSONAS.map((persona) => {
            const checked = personas.includes(persona.id);
            const inputId = `${baseId}-persona-${persona.id}`;
            return (
              <label
                key={persona.id}
                htmlFor={inputId}
                className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-3 transition has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#d38b30] ${
                  checked
                    ? 'border-[#145b43] bg-[#e8efe7] dark:border-[#88dbb6] dark:bg-[#26332b]'
                    : 'border-[#dfd7c8] bg-[#fcf8ef] hover:bg-[#f7f1e3] dark:border-[#463f37] dark:bg-[#21221f] dark:hover:bg-[#2f302b]'
                }`}
              >
                <input
                  id={inputId}
                  type='checkbox'
                  checked={checked}
                  onChange={() => togglePersona(persona.id)}
                  className='peer sr-only'
                />
                <span
                  aria-hidden='true'
                  className={`mt-0.5 grid size-4 shrink-0 place-items-center rounded border ${
                    checked
                      ? 'border-[#145b43] bg-[#145b43] text-white dark:border-[#88dbb6] dark:bg-[#88dbb6] dark:text-[#191a18]'
                      : 'border-[#8a7d6e] bg-white dark:border-[#9b8f80] dark:bg-[#191a18]'
                  }`}
                >
                  {checked && <FiCheck className='size-3' />}
                </span>
                <span className='min-w-0'>
                  <span className='block text-sm font-semibold text-[#302821] dark:text-[#faf3e6]'>
                    {persona.label}
                  </span>
                  <span className='mt-0.5 block text-xs leading-relaxed text-[#635648] dark:text-[#c9bbaa]'>
                    {persona.desc}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div>
        <div className='flex items-baseline justify-between gap-3'>
          <label htmlFor={`${baseId}-temp`} className={LABEL_CLASS}>
            Creativity
          </label>
          <span className='text-sm tabular-nums text-[#635648] dark:text-[#c9bbaa]'>
            {creativityWord(config.temperature)} · {Number(config.temperature).toFixed(2)}
          </span>
        </div>
        <input
          id={`${baseId}-temp`}
          type='range'
          min='0'
          max='1'
          step='0.05'
          value={config.temperature}
          aria-valuetext={`${creativityWord(config.temperature)}, ${Number(config.temperature).toFixed(2)}`}
          aria-describedby={`${baseId}-temp-hint`}
          onChange={(e) => update((p) => ({ ...p, temperature: parseFloat(e.target.value) }))}
          className={`h-11 w-full cursor-pointer accent-[#145b43] dark:accent-[#88dbb6] sm:h-8 ${FOCUS_RING}`}
        />
        <div className='flex justify-between text-xs text-[#635648] dark:text-[#c9bbaa]' aria-hidden='true'>
          <span>Precise</span>
          <span>Varied</span>
        </div>
        <p id={`${baseId}-temp-hint`} className={HINT_CLASS}>
          Lower keeps wording close and repeatable. Higher lets the model rephrase more freely. 0.3 suits technical
          writing.
        </p>
      </div>

      <div>
        <label htmlFor={`${baseId}-prompt`} className={LABEL_CLASS}>
          Instructions sent with every request
        </label>
        <textarea
          id={`${baseId}-prompt`}
          value={config.systemPrompt}
          onChange={(e) => update((p) => ({ ...p, systemPrompt: e.target.value }))}
          rows={4}
          aria-describedby={`${baseId}-prompt-hint`}
          className={`${INPUT_CLASS} min-h-28 py-2.5 leading-relaxed`}
        />
        <p id={`${baseId}-prompt-hint`} className={HINT_CLASS}>
          Who the assistant should be and how it should write. This is the system prompt.
        </p>
      </div>
    </div>
  );
};

export default WritingSettingsPanel;
