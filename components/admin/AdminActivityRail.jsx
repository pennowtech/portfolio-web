import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { FiSearch, FiGrid, FiEdit3, FiTrello, FiBookOpen, FiSettings, FiSidebar, FiExternalLink } from 'react-icons/fi';
import { openAdminSearch } from '@utils/admin/adminSearchData';

const SettingsModal = dynamic(() => import('./SettingsModal'), { ssr: false });

const NAV_ITEMS = [
  {
    id: 'dashboard',
    label: 'Overview Dashboard',
    href: '/admin',
    icon: FiGrid,
    matcher: (path) => path === '/admin',
    activeColor:
      'bg-[#145b43]/12 text-[#145b43] border border-[#145b43]/30 dark:bg-[#88dbb6]/15 dark:text-[#88dbb6] dark:border-[#88dbb6]/35',
    notchColor: 'bg-[#145b43] dark:bg-[#88dbb6]'
  },
  {
    id: 'articles',
    label: 'Articles',
    href: '/admin/articles',
    icon: FiEdit3,
    matcher: (path) => path.startsWith('/admin/articles'),
    activeColor:
      'bg-[#145b43]/12 text-[#145b43] border border-[#145b43]/30 dark:bg-[#88dbb6]/15 dark:text-[#88dbb6] dark:border-[#88dbb6]/35',
    notchColor: 'bg-[#145b43] dark:bg-[#88dbb6]'
  },
  {
    id: 'issues',
    label: 'Issues',
    href: '/admin/issues',
    icon: FiTrello,
    matcher: (path) => path.startsWith('/admin/issues'),
    activeColor:
      'bg-[#145b43]/12 text-[#145b43] border border-[#145b43]/30 dark:bg-[#88dbb6]/15 dark:text-[#88dbb6] dark:border-[#88dbb6]/35',
    notchColor: 'bg-[#145b43] dark:bg-[#88dbb6]'
  },
  {
    id: 'books',
    label: 'Library',
    href: '/admin/books',
    icon: FiBookOpen,
    matcher: (path) => path.startsWith('/admin/books'),
    activeColor:
      'bg-[#145b43]/12 text-[#145b43] border border-[#145b43]/30 dark:bg-[#88dbb6]/15 dark:text-[#88dbb6] dark:border-[#88dbb6]/35',
    notchColor: 'bg-[#145b43] dark:bg-[#88dbb6]'
  }
];

export const AdminActivityRail = ({ sidebarExpanded, onToggleSidebar, hideToggle = false }) => {
  const router = useRouter();
  const currentPath = router.pathname;
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <aside
      aria-label='Activity Rail'
      className='relative z-30 flex h-full w-[54px] shrink-0 flex-col items-center justify-between border-r border-[#dfd7c8] bg-[#f7f1e3] py-3 text-[#635648] select-none dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#c9bbaa]'
    >
      {/* Top Brand Mark */}
      <div className='flex flex-col items-center gap-4'>
        <Link
          href='/admin'
          title='SinghBuildsTech Admin Command Center'
          className='group relative flex size-9 items-center justify-center rounded-xl bg-[#145b43] text-white transition-transform duration-200 hover:scale-105'
        >
          <span className='font-mono text-sm font-black tracking-tight'>SB</span>
          <span className='absolute -bottom-0.5 -right-0.5 size-2 rounded-full bg-[#88dbb6] ring-2 ring-[#f7f1e3] dark:ring-[#21221f]' />
        </Link>

        <div className='h-px w-6 bg-[#dfd7c8] dark:bg-[#463f37]' />

        {/* Search: reachable on every admin page */}
        <button
          type='button'
          onClick={openAdminSearch}
          aria-label='Search admin'
          title='Search (Ctrl K)'
          className='flex size-10 items-center justify-center rounded-xl text-[#635648] transition-colors hover:bg-[#dfd7c8]/60 hover:text-[#302821] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] dark:hover:text-[#faf3e6]'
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
                  className={`relative flex size-10 items-center justify-center rounded-xl transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30] ${
                    isActive
                      ? item.activeColor
                      : 'text-[#635648] hover:bg-[#dfd7c8]/60 hover:text-[#302821] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] dark:hover:text-[#faf3e6]'
                  }`}
                  aria-label={item.label}
                >
                  <Icon className='size-5' />
                  {isActive && <span className={`absolute -left-1.5 h-5 w-1 rounded-r-full ${item.notchColor}`} />}
                </Link>

                {/* Tooltip on hover */}
                <div className='pointer-events-none absolute left-full z-50 ml-2.5 hidden whitespace-nowrap rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-2.5 py-1 text-xs font-semibold text-[#302821] shadow-lg group-hover:block dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]'>
                  {item.label}
                </div>
              </div>
            );
          })}
        </nav>
      </div>

      {/* Bottom Utilities */}
      <div className='flex flex-col items-center gap-2'>
        {!hideToggle && (
          <button
            type='button'
            onClick={onToggleSidebar}
            title={sidebarExpanded ? 'Collapse Context Shelf (⌥B)' : 'Expand Context Shelf (⌥B)'}
            className={`flex size-9 items-center justify-center rounded-lg transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30] ${
              sidebarExpanded
                ? 'bg-[#145b43]/12 text-[#145b43] hover:bg-[#145b43]/20 dark:bg-[#88dbb6]/15 dark:text-[#88dbb6] dark:hover:bg-[#2f302b]'
                : 'text-[#635648] hover:bg-[#dfd7c8]/60 hover:text-[#302821] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] dark:hover:text-[#faf3e6]'
            }`}
            aria-label='Toggle Context Drawer'
          >
            <FiSidebar className='size-4' />
          </button>
        )}

        <Link
          href='/'
          target='_blank'
          title='View Public Portfolio'
          aria-label='View Public Portfolio'
          className='flex size-9 items-center justify-center rounded-lg text-[#635648] transition hover:bg-[#dfd7c8]/60 hover:text-[#302821] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] dark:hover:text-[#faf3e6]'
        >
          <FiExternalLink className='size-4' />
        </Link>

        <div className='h-px w-6 bg-[#dfd7c8] dark:bg-[#463f37]' />

        <button
          type='button'
          onClick={() => setSettingsOpen(true)}
          title='Settings'
          aria-label='Settings'
          className='flex size-9 items-center justify-center rounded-lg text-[#635648] transition hover:bg-[#dfd7c8]/60 hover:text-[#302821] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] dark:hover:text-[#faf3e6]'
        >
          <FiSettings className='size-4' />
        </button>
      </div>

      {settingsOpen && <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />}
    </aside>
  );
};

export default AdminActivityRail;
