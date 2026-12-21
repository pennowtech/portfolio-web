import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { FiSearch, FiGrid, FiEdit3, FiTrello, FiBookOpen, FiSettings, FiSidebar, FiExternalLink } from 'react-icons/fi';
import SettingsModal from './SettingsModal';
import { openAdminSearch } from '@utils/admin/adminSearchData';

const NAV_ITEMS = [
  {
    id: 'dashboard',
    label: 'Overview Dashboard',
    href: '/admin',
    icon: FiGrid,
    matcher: (path) => path === '/admin',
    activeColor: 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40',
    notchColor: 'bg-emerald-400'
  },
  {
    id: 'articles',
    label: 'Articles',
    href: '/admin/articles',
    icon: FiEdit3,
    matcher: (path) => path.startsWith('/admin/articles'),
    activeColor: 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40',
    notchColor: 'bg-emerald-400'
  },
  {
    id: 'issues',
    label: 'Issues',
    href: '/admin/issues',
    icon: FiTrello,
    matcher: (path) => path.startsWith('/admin/issues'),
    activeColor: 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/40',
    notchColor: 'bg-cyan-400'
  },
  {
    id: 'books',
    label: 'Library',
    href: '/admin/books',
    icon: FiBookOpen,
    matcher: (path) => path.startsWith('/admin/books'),
    activeColor: 'bg-amber-500/15 text-amber-700 border border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-400',
    notchColor: 'bg-amber-400'
  }
];

export const AdminActivityRail = ({ sidebarExpanded, onToggleSidebar, hideToggle = false }) => {
  const router = useRouter();
  const currentPath = router.pathname;
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <aside
      aria-label='Activity Rail'
      className='relative z-30 flex h-full w-[54px] shrink-0 flex-col items-center justify-between border-r border-slate-200 bg-slate-50 text-slate-600 py-3 select-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400'
    >
      {/* Top Brand Mark */}
      <div className='flex flex-col items-center gap-4'>
        <Link
          href='/admin'
          title='SinghBuildsTech Admin Command Center'
          className='group relative flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white shadow-lg shadow-emerald-500/20 transition-all duration-200 hover:scale-105'
        >
          <span className='font-mono text-sm font-black tracking-tight'>SB</span>
          <span className='absolute -bottom-0.5 -right-0.5 size-2 rounded-full bg-emerald-400 ring-2 ring-white dark:ring-slate-900' />
        </Link>

        <div className='h-px w-6 bg-slate-200 dark:bg-slate-800' />

        {/* Search: reachable on every admin page, including phones and the article pages without a header */}
        <button
          type='button'
          onClick={openAdminSearch}
          aria-label='Search admin'
          title='Search (Ctrl K)'
          className='flex size-10 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
        >
          <FiSearch aria-hidden='true' className='size-5' />
        </button>

        {/* Primary Macro Domain Icons */}
        <nav className='flex flex-col items-center gap-1.5'>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.matcher(currentPath);

            return (
              <div key={item.id} className='group relative flex items-center justify-center'>
                <Link
                  href={item.href}
                  className={`relative flex size-10 items-center justify-center rounded-xl transition-all duration-150 ${
                    isActive
                      ? item.activeColor
                      : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                  }`}
                  aria-label={item.label}
                >
                  <Icon className='size-5' />
                  {/* Glowing active notch */}
                  {isActive && <span className={`absolute -left-1.5 h-5 w-1 rounded-r-full ${item.notchColor}`} />}
                </Link>

                {/* Tooltip on hover */}
                <div className='pointer-events-none absolute left-full ml-2.5 hidden whitespace-nowrap rounded-lg border border-slate-200 bg-white text-slate-800 shadow-xl dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100 px-2.5 py-1 text-xs font-semibold backdrop-blur-md group-hover:block z-50'>
                  {item.label}
                </div>
              </div>
            );
          })}
        </nav>
      </div>

      {/* Bottom Utilities */}
      <div className='flex flex-col items-center gap-2'>
        {/* Toggle Context Sidebar Drawer */}
        {!hideToggle && (
          <button
            type='button'
            onClick={onToggleSidebar}
            title={sidebarExpanded ? 'Collapse Context Shelf (⌥B)' : 'Expand Context Shelf (⌥B)'}
            className={`flex size-9 items-center justify-center rounded-lg transition ${
              sidebarExpanded
                ? 'text-emerald-600 bg-emerald-50 hover:bg-emerald-100 dark:text-emerald-400 dark:bg-transparent dark:hover:bg-slate-800'
                : 'text-slate-500 hover:bg-slate-200 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
            }`}
            aria-label='Toggle Context Drawer'
          >
            <FiSidebar className='size-4' />
          </button>
        )}

        {/* Portfolio Live Link */}
        <Link
          href='/'
          target='_blank'
          title='View Public Portfolio'
          className='flex size-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-800 hover:text-slate-300'
        >
          <FiExternalLink className='size-4' />
        </Link>

        <div className='h-px w-6 bg-slate-200 dark:bg-slate-800' />

        {/* Common Settings -- AI provider and Google Books, always available here */}
        <button
          type='button'
          onClick={() => setSettingsOpen(true)}
          title='Settings'
          aria-label='Settings'
          className='flex size-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-200 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
        >
          <FiSettings className='size-4' />
        </button>
      </div>

      <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </aside>
  );
};

export default AdminActivityRail;
