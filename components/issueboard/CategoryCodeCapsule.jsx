import { createContext, Fragment, useContext, useMemo, useState } from 'react';
import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { FiCheck } from 'react-icons/fi';
import { categoryCodeMap } from '@utils/issueboard/categoryCodes';

// Supplies the project's categories and the save function to every capsule below it, so
// backlog rows and board cards can offer the category menu without threading props.
const CategoryEditContext = createContext(null);

export const CategoryEditProvider = ({ categories = [], onChangeCategory, children }) => {
  const value = useMemo(
    () => ({ categories, codes: categoryCodeMap(categories), onChangeCategory }),
    [categories, onChangeCategory]
  );
  return <CategoryEditContext.Provider value={value}>{children}</CategoryEditContext.Provider>;
};

const CAPSULE =
  'inline-flex h-[18px] min-w-[1.75rem] shrink-0 items-center justify-center rounded-full px-1.5 font-mono text-[10px] font-bold leading-none tracking-wide';

const CodeChip = ({ category, code }) =>
  category ? (
    <span
      style={{ backgroundColor: category.backgroundColor, color: category.textColor }}
      className={`${CAPSULE} ring-1 ring-inset ring-black/10`}
    >
      {code}
    </span>
  ) : (
    <span
      className={`${CAPSULE} border border-dashed border-[#8c7d68] text-[#635648] dark:border-[#7a6e5f] dark:text-[#c9bbaa]`}
    >
      —
    </span>
  );

// Codename capsule for an issue's category. Clicking it opens a menu of the project's
// categories; without a provider, or when readOnly, it is a plain label.
export const CategoryCodeCapsule = ({ issue, readOnly = false, className = '' }) => {
  const context = useContext(CategoryEditContext);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const categoryId = issue?.categoryId || issue?.category?.id || null;
  const category =
    (categoryId && context?.categories.find((entry) => entry.id === categoryId)) || issue?.category || null;
  const code =
    (category && context?.codes.get(category.id)) || (category ? category.name.slice(0, 3).toUpperCase() : '');
  const label = category ? category.name : 'No category';
  const editable = Boolean(context?.onChangeCategory) && !readOnly;

  if (!editable) {
    if (!category) return null;
    return (
      <span title={`Category: ${label}`} className={`inline-flex ${className}`}>
        <CodeChip category={category} code={code} />
        <span className='sr-only'>Category: {label}</span>
      </span>
    );
  }

  const choose = async (nextId, close) => {
    if (busy) return;
    if ((nextId || null) === categoryId) {
      close();
      return;
    }
    setBusy(true);
    setError('');
    try {
      await context.onChangeCategory(issue, nextId || null);
      close();
    } catch (err) {
      setError(err?.message || 'Could not change the category.');
    } finally {
      setBusy(false);
    }
  };

  const options = [...context.categories].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <Popover className={`relative inline-flex shrink-0 ${className}`} onClick={(event) => event.stopPropagation()}>
      {({ open, close }) => (
        <>
          <PopoverButton
            type='button'
            disabled={busy}
            title={`Category: ${label}. Click to change`}
            aria-label={`Category for ${issue.key}: ${label}. Change category`}
            aria-busy={busy}
            // The visible capsule is small; the pseudo-element widens the tap target.
            className={`relative inline-flex rounded-full outline-none before:absolute before:-inset-x-1 before:-inset-y-2.5 before:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9a5a08] disabled:opacity-60 dark:focus-visible:outline-[#d38b30] ${
              open ? 'ring-2 ring-[#302821]/40 dark:ring-[#faf3e6]/40' : 'hover:brightness-95'
            }`}
          >
            <CodeChip category={category} code={busy ? '…' : code} />
          </PopoverButton>
          <PopoverPanel
            anchor='bottom start'
            portal
            onClick={(event) => event.stopPropagation()}
            className='z-[80] max-h-[min(18rem,60vh)] w-56 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-1.5 text-xs text-[#302821] shadow-lg outline-none [--anchor-gap:6px] [--anchor-padding:12px] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]'
          >
            <p className='px-2.5 pb-1 pt-0.5 text-[11px] font-semibold text-[#635648] dark:text-[#c9bbaa]'>
              Category for {issue.key}
            </p>
            {error && (
              <p
                role='alert'
                className='mb-1 break-words rounded-lg bg-rose-50 p-2 text-xs text-rose-800 dark:bg-rose-950 dark:text-rose-200'
              >
                {error}
              </p>
            )}
            {options.length === 0 && (
              <p className='px-2.5 py-2 text-[#635648] dark:text-[#c9bbaa]'>
                No categories yet. Add them in Project settings → Categories.
              </p>
            )}
            {[...options, null].map((option) => {
              if (!option && options.length === 0 && !categoryId) return null;
              const optionId = option?.id || null;
              const current = optionId === categoryId;
              return (
                <Fragment key={optionId || 'none'}>
                  {!option && options.length > 0 && (
                    <div aria-hidden='true' className='my-1 border-t border-[#dfd7c8] dark:border-[#463f37]' />
                  )}
                  <button
                    type='button'
                    disabled={busy}
                    aria-current={current ? 'true' : undefined}
                    onClick={(event) => {
                      event.stopPropagation();
                      choose(optionId, close);
                    }}
                    className='flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 text-left outline-none hover:bg-[#f7f1e3] focus-visible:bg-[#f7f1e3] disabled:opacity-60 aria-current:bg-[#e1eee7] dark:hover:bg-[#2f302b] dark:focus-visible:bg-[#2f302b] dark:aria-current:bg-[#145b43]/40'
                  >
                    <CodeChip category={option} code={option ? context.codes.get(option.id) : ''} />
                    <span className='min-w-0 flex-1 break-words'>{option ? option.name : 'No category'}</span>
                    {current && <FiCheck className='size-3.5 shrink-0' aria-hidden='true' />}
                  </button>
                </Fragment>
              );
            })}
          </PopoverPanel>
        </>
      )}
    </Popover>
  );
};
