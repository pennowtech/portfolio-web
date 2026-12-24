import React, { useState, useRef } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import { useTheme } from 'next-themes';
import { signOut } from 'next-auth/react';
import { LuSparkles } from 'react-icons/lu';
import {
  FiBookOpen,
  FiBook,
  FiSmartphone,
  FiTrello,
  FiX,
  FiBarChart2,
  FiEdit3,
  FiExternalLink,
  FiHome,
  FiLogOut,
  FiMoon,
  FiMoreHorizontal,
  FiSearch,
  FiSettings,
  FiSun
} from 'react-icons/fi';
import SettingsModal from '../SettingsModal';
import { openAdminSearch } from '@utils/admin/adminSearchData';
import { openPanelForBook } from './ai/chatStore';
import { useBookAiContext } from './ai/BookAiContext';
import s from './MobileBookshelf.module.css';

const dismiss = (event) => event.currentTarget.closest('dialog')?.close();
export const menuItem = (Icon, label, action, hint) =>
  typeof action === 'string' ? (
    <Link href={action} onClick={dismiss}>
      <Icon />
      {hint ? (
        <span>
          {label}
          <small>{hint}</small>
        </span>
      ) : (
        label
      )}
    </Link>
  ) : (
    <button
      type='button'
      onClick={(event) => {
        dismiss(event);
        action();
      }}
    >
      <Icon />
      {hint ? (
        <span>
          {label}
          <small>{hint}</small>
        </span>
      ) : (
        label
      )}
    </button>
  );

export default function BookNavigation({ onHome, onStats, onOpenSearch = openAdminSearch }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [settings, setSettings] = useState(false);
  const dialog = useRef(null);
  const router = useRouter();
  const study = router.pathname === '/admin/books/study';
  const { focusedBook } = useBookAiContext();
  const close = () => dialog.current.close();

  return (
    <>
      <nav className={s.nav} aria-label='Library navigation'>
        <button aria-current={onHome ? 'page' : undefined} onClick={onHome || (() => router.push('/admin/books'))}>
          <FiBookOpen />
          Library
        </button>
        <button onClick={onStats || (() => router.push('/admin/books?panel=stats'))}>
          <FiBarChart2 />
          Stats
        </button>
        <Link href='/admin/books/study' aria-current={study ? 'page' : undefined}>
          <FiBook />
          Study
        </Link>
        <button
          onClick={() =>
            study
              ? document.getElementById('study-chat')?.scrollIntoView()
              : openPanelForBook({ bookId: focusedBook?.id || null, title: focusedBook?.title || 'Bookshelf chat' })
          }
        >
          <LuSparkles />
          Ask AI
        </button>
        <button onClick={() => dialog.current.showModal()}>
          <FiMoreHorizontal />
          More
        </button>
      </nav>

      <dialog
        ref={dialog}
        className={s.sheet}
        aria-label='More'
        onClick={(e) => {
          if (e.target === dialog.current && e.clientY < e.currentTarget.getBoundingClientRect().top) close();
        }}
      >
        <div className={s.head}>
          <h2>More</h2>
          <button aria-label='Close menu' onClick={close}>
            <FiX />
          </button>
        </div>
        <div className={s.menu}>
          <>
            <h3>Workspace</h3>
            {menuItem(
              FiSearch,
              'Search all',
              () => (onOpenSearch || openAdminSearch)(),
              'Books, issues, articles & dashboard'
            )}
            {menuItem(FiHome, 'Admin dashboard', '/admin')}
            {menuItem(FiEdit3, 'Articles', '/admin/articles')}
            {menuItem(FiTrello, 'Issues', '/admin/issues')}
            {menuItem(FiSmartphone, 'On my devices', '/admin/books/devices')}
            <h3>Account and display</h3>
            {menuItem(FiSettings, 'Settings', () => setSettings(true))}
            {menuItem(
              resolvedTheme === 'dark' ? FiSun : FiMoon,
              resolvedTheme === 'dark' ? 'Light mode' : 'Dark mode',
              () => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')
            )}
            {menuItem(FiExternalLink, 'View website', '/')}
            {menuItem(FiLogOut, 'Sign out', () => signOut({ callbackUrl: '/admin/login' }))}
          </>
        </div>
      </dialog>
      <SettingsModal isOpen={settings} onClose={() => setSettings(false)} />
    </>
  );
}
