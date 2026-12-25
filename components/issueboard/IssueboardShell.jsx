import Link from 'next/link';
import { useRouter } from 'next/router';
import { signOut } from 'next-auth/react';
import { useEffect, useRef, useState } from 'react';
import { Dialog, DialogPanel, DialogTitle, Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { useTheme } from 'next-themes';
import {
  FiActivity,
  FiArrowLeft,
  FiCalendar,
  FiChevronDown,
  FiColumns,
  FiCpu,
  FiFolder,
  FiHome,
  FiList,
  FiMenu,
  FiMoon,
  FiPlus,
  FiSearch,
  FiSettings,
  FiSun,
  FiX
} from 'react-icons/fi';
import { LuSparkles } from 'react-icons/lu';
import SettingsModal from '@components/admin/SettingsModal';
import AdminMobileNav from '@components/admin/AdminMobileNav';
import { BookAiProvider } from '@components/admin/books/ai/BookAiContext';
import BookAiPanel from '@components/admin/books/ai/BookAiPanel';
import {
  ISSUE_AI_CHANGED_EVENT,
  openPanelForBook,
  registerChatBridge,
  useHasAttentionNeeded
} from '@components/admin/books/ai/chatStore';
import { openAdminSearch } from '@utils/admin/adminSearchData';
import { workspaceHref } from '@utils/issueboardNavigation';

const PRIMARY_NAV = [
  { view: 'overview', label: 'Overview', icon: FiHome },
  { view: 'backlog', label: 'Backlog', icon: FiList },
  { view: 'board', label: 'Sprint board', icon: FiColumns },
  { view: 'calendar', label: 'Due dates', icon: FiCalendar }
];

const SECONDARY_NAV = [
  { view: 'reports', label: 'Reports', icon: FiActivity },
  { view: 'projects', label: 'Projects', icon: FiFolder },
  { view: 'integrations', label: 'Integrations & health', icon: FiCpu },
  { view: 'settings', label: 'Workspace settings', icon: FiSettings }
];

export const FOCUS_RING =
  'focus-visible:outline focus-visible:outline-3 focus-visible:outline-[#9a5a08] focus-visible:outline-offset-2 dark:focus-visible:outline-[#d38b30]';

// A 44px icon button; the label names the theme it switches to.
const ThemeButton = () => {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const isDark = mounted && resolvedTheme === 'dark';
  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';
  return (
    <button
      type='button'
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
      aria-label={label}
      title={label}
      className={`grid min-h-[44px] min-w-[44px] place-items-center rounded-lg text-[#faf3e6]/85 hover:bg-white/10 hover:text-white ${FOCUS_RING}`}
    >
      {isDark ? <FiSun aria-hidden='true' className='size-4' /> : <FiMoon aria-hidden='true' className='size-4' />}
    </button>
  );
};

const Sidebar = ({
  adminEmail,
  currentView,
  currentProject,
  projects = [],
  allProjects = false,
  inDrawer = false,
  onNavigate
}) => {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const navExtra = currentProject ? { project: currentProject.key } : {};
  const secondaryActive = SECONDARY_NAV.some((item) => item.view === currentView);

  return (
    <aside className='flex h-full w-full max-w-[17rem] shrink-0 flex-col overflow-y-auto bg-[#145b43] px-4 py-5 text-[#faf3e6] dark:bg-[#17291f]'>
      <div className='mb-4 border-b border-white/15 pb-3'>
        <Link
          href='/admin'
          className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-1 text-xs font-semibold text-[#faf3e6]/85 transition hover:text-white ${FOCUS_RING}`}
        >
          <FiArrowLeft className='size-3.5' aria-hidden='true' /> Admin Command Hub
        </Link>
      </div>

      <Menu as='div' className='relative'>
        <MenuButton
          disabled={projects.length === 0}
          className={`flex min-h-[44px] w-full items-center justify-between rounded-xl border border-white/20 bg-black/15 px-3 py-2 text-left disabled:cursor-default ${FOCUS_RING}`}
        >
          <span className='min-w-0'>
            <span className='sr-only'>Project: </span>
            <strong className='block truncate text-sm'>
              {allProjects ? 'All projects' : currentProject?.name || 'No project'}
            </strong>
          </span>
          {projects.length > 0 && <FiChevronDown aria-hidden='true' className='shrink-0' />}
        </MenuButton>
        <MenuItems
          anchor='bottom start'
          className='z-[60] mt-1.5 w-[var(--button-width)] overflow-hidden rounded-xl border border-white/15 bg-[#0f4533] font-sans text-[#faf3e6] shadow-xl focus:outline-none'
        >
          {projects.length > 1 && (
            <MenuItem>
              <Link
                href={workspaceHref('overview', { project: 'all' })}
                onClick={onNavigate}
                className={`flex min-h-[44px] items-center justify-between gap-2 px-3 py-2 text-sm data-[focus]:bg-white/10 ${
                  allProjects ? 'bg-black/25 font-semibold text-white' : 'text-[#faf3e6]/85'
                }`}
              >
                <span>All projects</span>
                <span className='shrink-0 text-xs text-[#faf3e6]/70'>Overview</span>
              </Link>
            </MenuItem>
          )}
          {projects.map((project) => (
            <MenuItem key={project.key}>
              <Link
                href={workspaceHref(currentView, { project: project.key })}
                onClick={onNavigate}
                className={`flex min-h-[44px] items-center justify-between gap-2 px-3 py-2 text-sm data-[focus]:bg-white/10 ${
                  !allProjects && project.key === currentProject?.key
                    ? 'bg-black/25 font-semibold text-white'
                    : 'text-[#faf3e6]/85'
                }`}
              >
                <span className='min-w-0 truncate'>{project.name}</span>
                <span className='shrink-0 font-mono text-xs font-bold uppercase text-[#faf3e6]/70'>{project.key}</span>
              </Link>
            </MenuItem>
          ))}
          <MenuItem>
            <Link
              href={workspaceHref('projects')}
              onClick={onNavigate}
              className='flex min-h-[44px] items-center border-t border-white/15 px-3 py-2 text-xs font-semibold text-[#9fe6c4] data-[focus]:bg-white/10'
            >
              Manage projects
            </Link>
          </MenuItem>
        </MenuItems>
      </Menu>

      <p className='mb-2 mt-6 px-2 text-xs font-semibold text-[#faf3e6]/80'>Plan and deliver</p>
      <nav aria-label='Issueboard navigation' className='space-y-1'>
        {PRIMARY_NAV.map(({ view, label, icon: Icon }) => (
          <Link
            key={view}
            aria-current={currentView === view ? 'page' : undefined}
            href={workspaceHref(view, navExtra)}
            onClick={onNavigate}
            className={`flex min-h-[44px] items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${FOCUS_RING} ${
              currentView === view
                ? 'bg-black/25 font-semibold text-white'
                : 'text-[#faf3e6]/80 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Icon aria-hidden='true' />
            {label}
          </Link>
        ))}

        <details className='pt-3' open={secondaryActive || undefined}>
          <summary
            className={`flex min-h-[44px] cursor-pointer list-none items-center justify-between rounded-lg px-2 text-xs font-semibold text-[#faf3e6]/80 hover:text-white ${FOCUS_RING}`}
          >
            <span>Workspace</span>
            <FiChevronDown aria-hidden='true' className='size-3.5' />
          </summary>
          <div className='mt-1 space-y-1'>
            {SECONDARY_NAV.map(({ view, label, icon: Icon }) => (
              <Link
                key={view}
                aria-current={currentView === view ? 'page' : undefined}
                href={workspaceHref(view, navExtra)}
                onClick={onNavigate}
                className={`flex min-h-[44px] items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${FOCUS_RING} ${
                  currentView === view
                    ? 'bg-black/25 font-semibold text-white'
                    : 'text-[#faf3e6]/80 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon aria-hidden='true' />
                {label}
              </Link>
            ))}
          </div>
        </details>
      </nav>

      {/* On phones the bottom bar's More sheet already holds account and display controls. */}
      <div className={`mt-auto border-t border-white/15 pt-4 ${inDrawer ? 'hidden md:block' : ''}`}>
        <p className='truncate text-xs text-[#faf3e6]/75'>{adminEmail}</p>
        <div className='mt-2 flex items-center justify-between gap-1'>
          <ThemeButton />
          <button
            type='button'
            onClick={() => setSettingsOpen(true)}
            title='Account preferences'
            aria-label='Account preferences'
            className={`grid min-h-[44px] min-w-[44px] place-items-center rounded-lg text-[#faf3e6]/85 hover:bg-white/10 hover:text-white ${FOCUS_RING}`}
          >
            <FiSettings aria-hidden='true' className='size-4' />
          </button>
          <button
            type='button'
            onClick={() => signOut({ callbackUrl: '/admin/login' })}
            className={`inline-flex min-h-[44px] items-center rounded-lg px-2.5 text-xs font-semibold text-[#faf3e6]/85 hover:bg-white/10 hover:text-white ${FOCUS_RING}`}
          >
            Sign out
          </button>
        </div>
      </div>

      <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </aside>
  );
};

const IssueboardShell = ({
  adminEmail,
  currentView = 'overview',
  currentProject,
  projects,
  title,
  titleAs: TitleTag = 'h1',
  breadcrumb,
  allProjects = false,
  subtitle,
  titleControl,
  headerActions,
  currentIssue = null,
  onAiChanged = null,
  onCreate,
  createDisabled = false,
  createMenuItems = null,
  compactMobileHeader = false,
  children
}) => {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const aiContextRef = useRef({ projectKey: null, issueKey: null });
  const attention = useHasAttentionNeeded('issues');
  const useCompactHeader = currentView === 'board' || compactMobileHeader;

  useEffect(() => {
    aiContextRef.current = {
      projectKey: currentProject?.key || null,
      issueKey: currentIssue?.key || null
    };
  }, [currentProject?.key, currentIssue?.key]);

  useEffect(
    () =>
      registerChatBridge('issues', {
        endpoint: '/api/admin/issueboard-ai-chat',
        clientTools: [],
        getContext: () => ({
          payload: {
            projectKey: aiContextRef.current.projectKey,
            issueKey: aiContextRef.current.issueKey
          },
          snapshot: null
        })
      }),
    []
  );

  useEffect(() => {
    if (!onAiChanged) return undefined;
    const handler = (event) => onAiChanged(event?.detail);
    window.addEventListener(ISSUE_AI_CHANGED_EVENT, handler);
    return () => window.removeEventListener(ISSUE_AI_CHANGED_EVENT, handler);
  }, [onAiChanged]);

  const handleOpenAi = () => {
    openPanelForBook({
      scope: 'issues',
      bookId: currentIssue?.key || currentProject?.key || null,
      title: currentIssue?.key
        ? `${currentIssue.key}: ${currentIssue.title || 'Issue'}`
        : currentProject?.name || currentProject?.key || 'Issueboard'
    });
  };

  useEffect(() => setMenuOpen(false), [router.asPath]);

  // The search hint shows the shortcut for this keyboard: ⌘K on Apple devices, Ctrl K elsewhere.
  const [searchShortcut, setSearchShortcut] = useState('Ctrl K');
  useEffect(() => {
    if (/Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)) setSearchShortcut('⌘K');
  }, []);

  return (
    <BookAiProvider scope='issues' project={currentProject} issue={currentIssue}>
      <div
        data-admin-shell
        className='relative flex h-dvh overflow-hidden bg-[#fcf8ef] font-sans text-[#302821] dark:bg-[#191a18] dark:text-[#faf3e6]'
      >
        <a
          href='#issueboard-main'
          className='fixed left-3 top-3 z-[80] -translate-y-[200%] rounded-lg bg-[#145b43] px-4 py-3 text-sm font-semibold text-white focus:translate-y-0 focus:outline focus:outline-3 focus:outline-[#9a5a08] dark:focus:outline-[#d38b30]'
        >
          Skip to content
        </a>
        <div className='fixed inset-y-0 left-0 z-40 hidden w-[17rem] lg:block'>
          <Sidebar
            adminEmail={adminEmail}
            currentView={currentView}
            currentProject={currentProject}
            projects={projects}
            allProjects={allProjects}
          />
        </div>
        <Dialog open={menuOpen} onClose={() => setMenuOpen(false)} className='fixed inset-0 z-50 lg:hidden'>
          <div className='absolute inset-0 bg-[#191a18]/60' aria-hidden='true' />
          <DialogPanel className='relative h-full w-[min(86vw,17rem)] font-sans'>
            <DialogTitle className='sr-only'>Issueboard navigation</DialogTitle>
            <Sidebar
              onNavigate={() => setMenuOpen(false)}
              adminEmail={adminEmail}
              currentView={currentView}
              currentProject={currentProject}
              projects={projects}
              allProjects={allProjects}
              inDrawer
            />
            <button
              type='button'
              aria-label='Close menu'
              onClick={() => setMenuOpen(false)}
              className={`absolute right-2 top-2 grid min-h-[44px] min-w-[44px] place-items-center rounded-lg text-white hover:bg-white/15 ${FOCUS_RING}`}
            >
              <FiX aria-hidden='true' />
            </button>
          </DialogPanel>
        </Dialog>

        <div className='flex h-dvh min-w-0 flex-1 flex-col overflow-hidden lg:pl-[17rem]'>
          <header
            className={`z-30 flex min-h-14 shrink-0 items-center bg-[#fcf8ef] py-1.5 dark:bg-[#21221f] sm:min-h-16 sm:border-b sm:border-[#dfd7c8] sm:py-2 dark:sm:border-[#463f37] md:px-7 ${
              useCompactHeader
                ? `flex-nowrap gap-x-2 px-3 sm:flex-wrap sm:gap-x-2.5 sm:gap-y-2 sm:px-4 ${
                    currentView === 'board' ? 'border-b-0' : 'border-b border-[#e5dccb] dark:border-[#34302b]'
                  }`
                : 'flex-wrap gap-x-2.5 gap-y-2 border-b border-[#dfd7c8] px-4 dark:border-[#463f37]'
            }`}
          >
            <button
              type='button'
              aria-label='Open issueboard views'
              onClick={() => setMenuOpen(true)}
              className={`grid size-[44px] shrink-0 place-items-center rounded-xl border border-[#8c7d68]/70 bg-[#f7f1e3] text-[#302821] hover:bg-[#e5dccb]/60 lg:hidden dark:border-[#7a6e5f]/70 dark:bg-[#191a18] dark:text-[#faf3e6] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
            >
              <FiMenu aria-hidden='true' className='size-5' />
            </button>
            <div className='min-w-0 flex-1'>
              <span className='hidden text-xs text-[#635648] dark:text-[#c9bbaa] sm:block'>
                {breadcrumb || `Issueboard${currentProject ? ` / ${currentProject.name}` : ''}`}
              </span>
              <div className='flex items-center gap-2'>
                {/* Pages whose content carries the real heading (e.g. an issue's title) render this as a label. */}
                <TitleTag
                  className={
                    titleControl
                      ? 'sr-only'
                      : 'truncate text-xl font-semibold tracking-tight text-[#302821] dark:text-[#faf3e6]'
                  }
                >
                  {title}
                </TitleTag>
                {titleControl}
                {subtitle && (
                  <span className='hidden items-center rounded-md border border-[#dfd7c8] bg-[#f7f1e3] px-2 py-0.5 text-xs font-medium text-[#635648] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#c9bbaa] md:inline-flex'>
                    {subtitle}
                  </span>
                )}
              </div>
            </div>

            {headerActions && (
              <div
                className={`order-last w-full flex-wrap items-center gap-2 lg:order-none lg:w-auto ${useCompactHeader ? 'hidden sm:flex' : 'flex'}`}
              >
                {headerActions}
              </div>
            )}

            <button
              type='button'
              onClick={() => {
                if (useCompactHeader && window.matchMedia('(max-width: 767px)').matches) {
                  window.dispatchEvent(
                    new CustomEvent(
                      currentView === 'board' ? 'issueboard:open-board-filter' : 'issueboard:open-backlog-filter'
                    )
                  );
                  return;
                }
                openAdminSearch();
              }}
              aria-label={
                currentView === 'board'
                  ? 'Search or filter sprint issues'
                  : useCompactHeader
                    ? 'Search or filter backlog issues'
                    : 'Search all workspace content'
              }
              aria-keyshortcuts='Control+K Meta+K'
              className={`inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center text-sm font-semibold text-[#302821] transition hover:bg-[#f7f1e3] md:flex-row md:gap-2 md:rounded-xl md:border md:border-[#8c7d68]/70 md:bg-[#f7f1e3] md:px-3 dark:text-[#faf3e6] dark:hover:bg-[#2f302b] dark:md:border-[#7a6e5f]/70 dark:md:bg-[#191a18] ${
                useCompactHeader
                  ? 'rounded-full gap-2'
                  : currentView === 'backlog'
                    ? 'flex-col gap-0.5 rounded-xl border border-[#8c7d68]/70 bg-[#f7f1e3] px-1 dark:border-[#7a6e5f]/70 dark:bg-[#191a18]'
                    : 'gap-2 rounded-xl border border-[#8c7d68]/70 bg-[#f7f1e3] dark:border-[#7a6e5f]/70 dark:bg-[#191a18]'
              } ${FOCUS_RING}`}
            >
              <FiSearch aria-hidden='true' className={useCompactHeader ? 'size-5 md:size-4' : ''} />
              {currentView === 'backlog' && !useCompactHeader && (
                <span className='text-[11px] leading-none md:hidden'>All</span>
              )}
              <span className='hidden md:inline'>Search</span>
              <kbd
                aria-hidden='true'
                className='hidden rounded border border-[#dfd7c8] px-1.5 py-0.5 font-sans text-xs text-[#635648] md:inline dark:border-[#463f37] dark:text-[#c9bbaa]'
              >
                {searchShortcut}
              </kbd>
            </button>

            <button
              type='button'
              onClick={handleOpenAi}
              aria-label='Ask AI'
              title='Ask AI — create/update tasks, checklists, and subtasks'
              className={`relative inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 px-0 text-sm font-semibold text-[#145b43] transition hover:bg-[#145b43]/10 sm:rounded-xl sm:border sm:border-[#8c7d68]/70 sm:bg-[#f7f1e3] sm:px-3 dark:text-[#88dbb6] dark:hover:bg-[#88dbb6]/10 dark:sm:border-[#7a6e5f]/70 dark:sm:bg-[#191a18] ${
                useCompactHeader
                  ? 'rounded-full'
                  : 'rounded-xl border border-[#8c7d68]/70 bg-[#f7f1e3] dark:border-[#7a6e5f]/70 dark:bg-[#191a18]'
              } ${FOCUS_RING}`}
            >
              <LuSparkles aria-hidden='true' className='size-5 sm:size-4' />
              <span className='hidden sm:inline'>Ask AI</span>
              {attention && (
                <span
                  className={`absolute right-1.5 top-1.5 size-2 rounded-full ${attention === 'ask' ? 'bg-[#9a5a08] dark:bg-[#f0b35e]' : 'bg-[#145b43] motion-safe:animate-pulse dark:bg-[#88dbb6]'}`}
                />
              )}
            </button>

            {onCreate && createMenuItems?.length > 0 && (
              <Menu as='div' className='relative shrink-0 md:hidden'>
                <MenuButton
                  disabled={createDisabled}
                  aria-label='Create new item'
                  title={createDisabled ? 'Creation is unavailable in this view' : 'Create new issue, epic, or sprint'}
                  className={`inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full bg-[#145b43] text-white transition hover:bg-[#104a36] disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
                >
                  <FiPlus aria-hidden='true' className='size-5' />
                </MenuButton>
                <MenuItems
                  anchor='bottom end'
                  portal
                  className='z-[80] w-48 origin-top-right rounded-2xl border border-[#dfd7c8] bg-[#fffcf5] p-1.5 font-sans text-[#302821] shadow-xl [--anchor-gap:8px] [--anchor-padding:12px] focus:outline-none dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]'
                >
                  {createMenuItems.map((item) => {
                    const ItemIcon = item.icon || FiPlus;
                    return (
                      <MenuItem key={item.label} disabled={item.disabled}>
                        {({ focus }) => (
                          <button
                            type='button'
                            onClick={item.onSelect}
                            disabled={item.disabled}
                            className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-semibold disabled:opacity-50 ${
                              focus ? 'bg-[#f7f1e3] text-[#145b43] dark:bg-[#2f302b] dark:text-[#88dbb6]' : ''
                            }`}
                          >
                            <ItemIcon
                              aria-hidden='true'
                              className={`size-4 shrink-0 ${item.iconClassName || 'text-[#145b43] dark:text-[#88dbb6]'}`}
                            />
                            <span>{item.label}</span>
                          </button>
                        )}
                      </MenuItem>
                    );
                  })}
                </MenuItems>
              </Menu>
            )}
            {onCreate && (
              <button
                type='button'
                onClick={onCreate}
                disabled={createDisabled}
                aria-label='Create issue'
                title={createDisabled ? 'Issue creation is unavailable in this view' : 'Create issue'}
                className={`min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 bg-[#145b43] text-sm font-semibold text-white transition hover:bg-[#104a36] disabled:cursor-not-allowed disabled:opacity-50 ${
                  createMenuItems?.length > 0 ? 'hidden md:inline-flex' : 'inline-flex'
                } ${
                  useCompactHeader ? 'rounded-full px-0 sm:rounded-xl sm:px-3.5' : 'rounded-xl px-3.5'
                } ${FOCUS_RING}`}
              >
                <FiPlus aria-hidden='true' className={useCompactHeader ? 'size-5 sm:size-4' : ''} />
                <span className={useCompactHeader ? 'hidden sm:inline' : ''}>
                  Create<span className='hidden sm:inline'> issue</span>
                </span>
              </button>
            )}
          </header>

          <main
            id='issueboard-main'
            tabIndex={-1}
            className={`mx-auto min-h-0 w-full max-w-[100rem] flex-1 focus:outline-none md:p-6 md:pb-6 ${
              useCompactHeader
                ? // Phone views scroll inside their own panes; on desktop only the sprint board does.
                  `relative flex flex-col overflow-hidden pb-[calc(65px+env(safe-area-inset-bottom))] md:px-6 md:pt-6 ${
                    currentView === 'board' ? '' : 'md:overflow-y-auto md:overscroll-y-contain'
                  }`
                : 'relative overflow-y-auto overscroll-y-contain p-4 pb-[calc(88px+env(safe-area-inset-bottom))]'
            }`}
          >
            {children}
          </main>
        </div>

        <div className='md:hidden'>
          <AdminMobileNav onOpenQuickAdd={onCreate ? () => onCreate() : undefined} onOpenSearch={openAdminSearch} />
        </div>
        <BookAiPanel hideLauncher />
      </div>
    </BookAiProvider>
  );
};

export default IssueboardShell;
