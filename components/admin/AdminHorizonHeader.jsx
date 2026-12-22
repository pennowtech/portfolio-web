import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  FiSearch,
  FiPlus,
  FiEdit3,
  FiTrello,
  FiBookOpen,
  FiChevronDown,
  FiSun,
  FiMoon,
  FiLogOut
} from 'react-icons/fi';
import { useTheme } from 'next-themes';
import { signOut } from 'next-auth/react';
import { isMacPlatform } from '@utils/admin/adminSearchData';

const TABS = [
  {
    id: 'articles',
    label: 'Articles',
    icon: FiEdit3,
    href: '/admin/articles',
    matcher: (path) => path.startsWith('/admin/articles')
  },
  {
    id: 'issues',
    label: 'Issues',
    icon: FiTrello,
    href: '/admin/issues',
    matcher: (path) => path.startsWith('/admin/issues')
  },
  {
    id: 'books',
    label: 'Library',
    icon: FiBookOpen,
    href: '/admin/books',
    matcher: (path) => path.startsWith('/admin/books')
  }
];

export const AdminHorizonHeader = ({ adminEmail, onOpenCommandPalette, onOpenQuickAdd }) => {
  const [isMac, setIsMac] = useState(false);
  useEffect(() => setIsMac(isMacPlatform()), []);
  const router = useRouter();
  const currentPath = router.pathname;
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const quickAddRef = useRef(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Close Quick Add dropdown on outside click or Escape
  useEffect(() => {
    if (!quickAddOpen) return undefined;
    const handleClickOutside = (e) => {
      if (quickAddRef.current && !quickAddRef.current.contains(e.target)) {
        setQuickAddOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setQuickAddOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [quickAddOpen]);

  return (
    <header className='relative z-30 flex h-13 shrink-0 items-center justify-between border-b border-[#dfd7c8] bg-[#fcf8ef]/95 px-4 text-[#302821] backdrop-blur-xl dark:border-[#463f37] dark:bg-[#21221f]/95 dark:text-[#faf3e6]'>
      {/* Left: Breadcrumbs / Title */}
      <div className='flex items-center gap-3'>
        <Link
          href='/admin'
          className='flex items-center gap-2 text-xs font-bold tracking-tight text-[#302821] transition hover:text-[#145b43] dark:text-[#faf3e6] dark:hover:text-[#88dbb6]'
        >
          <span className='rounded-md border border-[#145b43]/30 bg-[#145b43]/12 px-1.5 py-0.5 font-mono text-[11px] text-[#145b43] dark:border-[#88dbb6]/30 dark:bg-[#88dbb6]/15 dark:text-[#88dbb6]'>
            ADMIN
          </span>
          <span className='hidden font-semibold text-[#635648] dark:text-[#c9bbaa] sm:inline'>SinghBuildsTech</span>
        </Link>
      </div>

      {/* Center Stage: Segmented Panoramic Tabs */}
      <nav
        aria-label='Studio Navigation'
        className='hidden items-center rounded-xl border border-[#dfd7c8] bg-[#f7f1e3] p-1 md:flex dark:border-[#463f37] dark:bg-[#191a18]'
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.matcher(currentPath);

          return (
            <Link
              key={tab.id}
              href={tab.href}
              className={`relative flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 ${
                isActive
                  ? 'bg-[#fcf8ef] text-[#302821] shadow-sm dark:bg-[#2a2b27] dark:text-[#faf3e6]'
                  : 'text-[#635648] hover:bg-[#dfd7c8]/40 hover:text-[#302821] dark:text-[#c9bbaa] dark:hover:bg-[#2a2b27]/60 dark:hover:text-[#faf3e6]'
              }`}
            >
              <Icon
                className={`size-3.5 ${isActive ? 'text-[#145b43] dark:text-[#88dbb6]' : 'text-[#635648] dark:text-[#c9bbaa]'}`}
              />
              <span>{tab.label}</span>

              {isActive && (
                <span className='absolute inset-x-3 -bottom-1 h-0.5 rounded-full bg-[#145b43] dark:bg-[#88dbb6]' />
              )}
            </Link>
          );
        })}
      </nav>

      {/* Right: Omnisearch Trigger, + Quick Add Dropdown, Theme Toggle, Profile */}
      <div className='flex items-center gap-2.5'>
        {/* Search trigger (Ctrl/⌘ K) */}
        <button
          type='button'
          onClick={onOpenCommandPalette}
          aria-label='Search admin'
          aria-keyshortcuts={isMac ? 'Meta+K' : 'Control+K'}
          className='flex min-h-9 items-center gap-2 rounded-lg border border-[#dfd7c8] bg-[#f7f1e3] px-2.5 text-sm text-[#635648] transition-colors hover:border-[#8d422b]/40 hover:text-[#302821] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30] pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:justify-center dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#c9bbaa] dark:hover:border-[#f2b799]/40 dark:hover:text-[#faf3e6]'
        >
          <FiSearch aria-hidden='true' className='size-4' />
          <span className='hidden lg:inline'>Search</span>
          <kbd className='hidden rounded border border-[#dfd7c8] bg-[#fcf8ef] px-1 font-sans text-[11px] font-medium text-[#635648] pointer-fine:inline dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#c9bbaa]'>
            {isMac ? '⌘K' : 'Ctrl K'}
          </kbd>
        </button>

        {/* Global "+ Quick Add" Dropdown Menu */}
        <div className='relative' ref={quickAddRef}>
          <button
            type='button'
            aria-haspopup='menu'
            aria-expanded={quickAddOpen}
            onClick={() => setQuickAddOpen((prev) => !prev)}
            className='inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#dfd7c8] bg-[#f7f1e3] px-2.5 py-1.5 text-xs font-bold text-[#302821] transition hover:border-[#145b43] hover:text-[#145b43] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30] active:scale-95 dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6] dark:hover:border-[#88dbb6] dark:hover:text-[#88dbb6]'
          >
            <FiPlus className='size-3.5 stroke-[2.5]' aria-hidden='true' />
            <span className='hidden sm:inline'>Quick Add</span>
            <FiChevronDown
              aria-hidden='true'
              className={`size-3 transition duration-150 ${quickAddOpen ? 'rotate-180' : ''}`}
            />
          </button>

          {quickAddOpen && (
            <div
              role='menu'
              aria-label='Create new item'
              className='absolute right-0 top-full z-50 mt-1.5 w-52 rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-1.5 shadow-xl dark:border-[#463f37] dark:bg-[#21221f]'
            >
              <div className='px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-[#635648] dark:text-[#c9bbaa]'>
                Create New
              </div>
              <button
                type='button'
                role='menuitem'
                onClick={() => {
                  setQuickAddOpen(false);
                  onOpenQuickAdd?.('article');
                }}
                className='flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[#302821] transition hover:bg-[#145b43]/10 hover:text-[#145b43] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#faf3e6] dark:hover:bg-[#88dbb6]/15 dark:hover:text-[#88dbb6]'
              >
                <span className='grid size-6 place-items-center rounded-md border border-[#145b43]/25 bg-[#145b43]/10 text-[#145b43] dark:border-[#88dbb6]/30 dark:bg-[#88dbb6]/15 dark:text-[#88dbb6]'>
                  <FiEdit3 className='size-3' aria-hidden='true' />
                </span>
                <div>
                  <div className='leading-tight'>Write Article</div>
                  <div className='text-[11px] font-normal text-[#635648] dark:text-[#c9bbaa]'>Markdown authoring</div>
                </div>
              </button>

              <button
                type='button'
                role='menuitem'
                onClick={() => {
                  setQuickAddOpen(false);
                  onOpenQuickAdd?.('issue');
                }}
                className='flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[#302821] transition hover:bg-[#d38b30]/12 hover:text-[#8d422b] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#faf3e6] dark:hover:bg-[#f2b799]/15 dark:hover:text-[#f2b799]'
              >
                <span className='grid size-6 place-items-center rounded-md border border-[#d38b30]/35 bg-[#d38b30]/12 text-[#8d422b] dark:border-[#f2b799]/30 dark:bg-[#f2b799]/15 dark:text-[#f2b799]'>
                  <FiTrello className='size-3' aria-hidden='true' />
                </span>
                <div>
                  <div className='leading-tight'>Create Issue</div>
                  <div className='text-[11px] font-normal text-[#635648] dark:text-[#c9bbaa]'>Task, bug, or story</div>
                </div>
              </button>

              <button
                type='button'
                role='menuitem'
                onClick={() => {
                  setQuickAddOpen(false);
                  onOpenQuickAdd?.('book');
                }}
                className='flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[#302821] transition hover:bg-[#d38b30]/12 hover:text-[#8d422b] focus-visible:outline-2 focus-visible:outline-[#d38b30] dark:text-[#faf3e6] dark:hover:bg-[#f2b799]/15 dark:hover:text-[#f2b799]'
              >
                <span className='grid size-6 place-items-center rounded-md border border-[#d38b30]/35 bg-[#d38b30]/12 text-[#8d422b] dark:border-[#f2b799]/30 dark:bg-[#f2b799]/15 dark:text-[#f2b799]'>
                  <FiBookOpen className='size-3' aria-hidden='true' />
                </span>
                <div>
                  <div className='leading-tight'>Add Book Record</div>
                  <div className='text-[11px] font-normal text-[#635648] dark:text-[#c9bbaa]'>
                    Library catalog &amp; reading log
                  </div>
                </div>
              </button>
            </div>
          )}
        </div>

        {/* Theme Toggle Button */}
        {mounted && (
          <button
            type='button'
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            className='flex size-8 items-center justify-center rounded-lg border border-[#dfd7c8] bg-[#f7f1e3] text-[#635648] transition hover:text-[#8d422b] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#c9bbaa] dark:hover:text-[#f2b799]'
            title='Toggle theme'
            aria-label='Toggle theme'
          >
            {theme === 'dark' ? <FiSun className='size-3.5' /> : <FiMoon className='size-3.5' />}
          </button>
        )}

        {/* Admin Profile & Logout */}
        <div className='flex items-center gap-1.5 pl-1'>
          <div
            title={adminEmail || 'Admin'}
            className='grid size-7 place-items-center rounded-full bg-[#145b43] text-[11px] font-bold text-white'
          >
            {(adminEmail || 'A').charAt(0).toUpperCase()}
          </div>
          <button
            type='button'
            onClick={() => signOut({ callbackUrl: '/admin/login' })}
            className='flex size-7 items-center justify-center rounded-lg text-[#635648] transition hover:bg-[#8d422b]/12 hover:text-[#8d422b] dark:text-[#c9bbaa] dark:hover:bg-[#f2b799]/15 dark:hover:text-[#f2b799]'
            title='Sign Out'
            aria-label='Sign Out'
          >
            <FiLogOut className='size-3.5' />
          </button>
        </div>
      </div>
    </header>
  );
};

export default AdminHorizonHeader;
