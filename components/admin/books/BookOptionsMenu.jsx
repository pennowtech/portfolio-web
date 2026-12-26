import { Menu, MenuButton, MenuItem, MenuItems, MenuSeparator } from '@headlessui/react';
import { FiBookmark, FiDownload, FiEdit2, FiLayers, FiMoreVertical, FiShare2, FiTrash2 } from 'react-icons/fi';

const itemBase = 'flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm';
const itemClass = `${itemBase} text-stone-800 data-[focus]:bg-stone-100 dark:text-stone-200 dark:data-[focus]:bg-stone-800`;

// The "⋮" menu on every book card, table row and mobile tile. Headless UI closes it on an
// outside click or tap, on Escape, and after an item is chosen.
export default function BookOptionsMenu({
  book,
  onEdit,
  onMove,
  onRemoveFromWishlist,
  onShare,
  onExport,
  onDelete,
  className = '',
  buttonClassName = ''
}) {
  const items = [
    onEdit && { label: 'Edit details', Icon: FiEdit2, run: onEdit },
    onMove && { label: 'Move to collection', Icon: FiLayers, run: onMove },
    onRemoveFromWishlist &&
      book.status === 'wishlist' && { label: 'Remove from wishlist', Icon: FiBookmark, run: onRemoveFromWishlist },
    onShare && { label: 'Share link', Icon: FiShare2, run: onShare },
    onExport && { label: 'Export details (JSON)', Icon: FiDownload, run: onExport }
  ].filter(Boolean);

  return (
    <Menu as='div' className={`relative shrink-0 ${className}`}>
      <MenuButton
        aria-label={`More options for ${book.title}`}
        title='More options'
        className={`grid size-11 place-items-center rounded-lg text-stone-600 hover:bg-stone-100 hover:text-stone-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 data-[open]:bg-stone-100 data-[open]:text-stone-950 dark:text-stone-300 dark:hover:bg-stone-800 dark:hover:text-white dark:data-[open]:bg-stone-800 dark:data-[open]:text-white ${buttonClassName}`}
      >
        <FiMoreVertical className='size-4' aria-hidden='true' />
      </MenuButton>
      <MenuItems
        anchor='bottom end'
        portal
        // Marks the portalled panel as card actions so a press here never starts a long-press drag.
        data-book-actions
        className='z-[90] w-56 max-w-[calc(100vw-1.5rem)] rounded-xl border border-stone-200 bg-white p-1.5 shadow-lg outline-none [--anchor-gap:4px] [--anchor-padding:12px] dark:border-stone-700 dark:bg-stone-900'
      >
        {items.map(({ label, Icon, run }) => (
          <MenuItem key={label}>
            <button type='button' onClick={() => run(book)} className={itemClass}>
              <Icon className='size-4 shrink-0 text-stone-500 dark:text-stone-400' aria-hidden='true' />
              {label}
            </button>
          </MenuItem>
        ))}
        {onDelete && (
          <>
            {items.length > 0 && <MenuSeparator className='my-1 h-px bg-stone-200 dark:bg-stone-700' />}
            <MenuItem>
              <button
                type='button'
                onClick={() => onDelete(book)}
                className={`${itemBase} text-rose-700 data-[focus]:bg-rose-50 dark:text-rose-400 dark:data-[focus]:bg-rose-950/40`}
              >
                <FiTrash2 className='size-4 shrink-0' aria-hidden='true' />
                Delete book…
              </button>
            </MenuItem>
          </>
        )}
      </MenuItems>
    </Menu>
  );
}
