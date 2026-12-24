import React, { useRef, useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useTheme } from 'next-themes';
import { signOut } from 'next-auth/react';
import {
  FiBookOpen,
  FiEdit3,
  FiExternalLink,
  FiGrid,
  FiLogOut,
  FiMoon,
  FiMoreHorizontal,
  FiPlus,
  FiSearch,
  FiSettings,
  FiSun,
  FiTrello,
  FiX
} from 'react-icons/fi';
import SettingsModal from './SettingsModal';
import { openAdminSearch } from '@utils/admin/adminSearchData';
import s from './books/MobileBookshelf.module.css';

const dismiss = (event) => event.currentTarget.closest('dialog')?.close();
const FOCUS_RING =
  'focus-visible:outline focus-visible:outline-3 focus-visible:outline-[#d38b30] focus-visible:outline-offset-2';

export default function AdminMobileNav({ onOpenQuickAdd, onOpenSearch = openAdminSearch }) {
  const { resolvedTheme, setTheme } = useTheme();
  // The theme is only known on the client; render a neutral label until mounted to avoid a hydration mismatch.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const isDark = mounted && resolvedTheme === 'dark';
  const [settingsOpen, setSettingsOpen] = useState(false);
  const dialog = useRef(null);
  const router = useRouter();
  const path = router.pathname;
  const close = () => dialog.current?.close();

  const handleBackdropClick = (e) => {
    if (e.target !== dialog.current) return;
    const r = e.currentTarget.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
      close();
    }
  };

  return (
    <>
      <nav className={s.nav} aria-label='Admin navigation'>
        <Link href='/admin' aria-current={path === '/admin' ? 'page' : undefined} className={FOCUS_RING}>
          <FiGrid />
          Hub
        </Link>
        <Link
          href='/admin/articles'
          aria-current={path.startsWith('/admin/articles') ? 'page' : undefined}
          className={FOCUS_RING}
        >
          <FiEdit3 />
          Articles
        </Link>
        <Link
          href='/admin/issues'
          aria-current={path.startsWith('/admin/issues') ? 'page' : undefined}
          className={FOCUS_RING}
        >
          <FiTrello />
          Issues
        </Link>
        <Link
          href='/admin/books'
          aria-current={path.startsWith('/admin/books') ? 'page' : undefined}
          className={FOCUS_RING}
        >
          <FiBookOpen />
          Library
        </Link>
        <button type='button' onClick={() => dialog.current?.showModal()} className={FOCUS_RING}>
          <FiMoreHorizontal />
          More
        </button>
      </nav>

      <dialog
        ref={dialog}
        className={`${s.sheet} font-sans`}
        aria-labelledby='admin-more-title'
        onClick={handleBackdropClick}
      >
        <div className={s.head}>
          <h2 id='admin-more-title' className='font-sans! text-2xl! font-semibold! tracking-tight!'>
            More
          </h2>
          <button type='button' aria-label='Close' onClick={close} className={FOCUS_RING}>
            <FiX />
          </button>
        </div>
        <div className={s.menu}>
          <h3 className='pb-1 pt-2 text-xs font-semibold text-[#635648] dark:text-[#c9bbaa]'>Actions</h3>
          <button
            type='button'
            className={FOCUS_RING}
            onClick={(e) => {
              dismiss(e);
              (onOpenSearch || openAdminSearch)();
            }}
          >
            <FiSearch />
            <span>
              Search all
              <small className='block text-xs text-[#635648] dark:text-[#c9bbaa]'>
                Issues, articles, books &amp; dashboard
              </small>
            </span>
          </button>
          <Link href='/admin/articles/new' onClick={dismiss} className={FOCUS_RING}>
            <FiEdit3 />
            <span>
              Write new article
              <small className='block text-xs text-[#635648] dark:text-[#c9bbaa]'>Open Notion article studio</small>
            </span>
          </Link>
          {onOpenQuickAdd && (
            <button
              type='button'
              className={FOCUS_RING}
              onClick={(e) => {
                dismiss(e);
                onOpenQuickAdd('issue');
              }}
            >
              <FiPlus aria-hidden='true' />
              Quick add issue
            </button>
          )}

          <h3 className='pb-1 pt-3 text-xs font-semibold text-[#635648] dark:text-[#c9bbaa]'>Account and display</h3>
          <button
            type='button'
            className={FOCUS_RING}
            onClick={(e) => {
              dismiss(e);
              setSettingsOpen(true);
            }}
          >
            <FiSettings />
            Settings
          </button>
          <button
            type='button'
            className={FOCUS_RING}
            onClick={(e) => {
              dismiss(e);
              setTheme(isDark ? 'light' : 'dark');
            }}
          >
            {isDark ? <FiSun /> : <FiMoon />}
            {isDark ? 'Light mode' : 'Dark mode'}
          </button>
          <Link href='/' onClick={dismiss} className={FOCUS_RING}>
            <FiExternalLink />
            <span>
              Portfolio site
              <small className='block text-xs text-[#635648] dark:text-[#c9bbaa]'>Exit admin console</small>
            </span>
          </Link>
          <button
            type='button'
            className={FOCUS_RING}
            onClick={(e) => {
              dismiss(e);
              signOut({ callbackUrl: '/admin/login' });
            }}
          >
            <FiLogOut />
            Sign out
          </button>
        </div>
      </dialog>
      <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </>
  );
}
