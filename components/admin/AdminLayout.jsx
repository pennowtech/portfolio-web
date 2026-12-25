import React, { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import Head from 'next/head';
import { useRouter } from 'next/router';
import AdminActivityRail from './AdminActivityRail';
import AdminContextSidebar from './AdminContextSidebar';
import AdminHorizonHeader from './AdminHorizonHeader';
import AdminSpatialPalette from './AdminSpatialPalette';
import BookNavigation from './books/BookNavigation';
import AdminMobileNav from './AdminMobileNav';
import usePhoneLayout from './books/usePhoneLayout';
import mobileStyles from './books/MobileBookshelf.module.css';
import BookAiPanel from './books/ai/BookAiPanel';
import { openAdminSearch } from '@utils/admin/adminSearchData';

const QuickAddModal = dynamic(() => import('./QuickAddModal'), { ssr: false });

const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || '';

export const AdminLayout = ({
  children,
  title = 'Admin Command Center | SinghBuildsTech',
  description = 'Private SinghBuildsTech administration console.',
  adminEmail = '',
  defaultSidebarExpanded = true,
  hideContextSidebar = false,
  hideHeader = false,
  focusMode = false,
  // Optional live counts for the context sidebar's shelf links ({ all, technical, … }); hidden when absent.
  shelfCounts = null,
  // Optional real connection state for the sidebar footer: 'ok' | 'loading' | 'warning' | 'error'.
  syncState = null,
  // A page that embeds its own BookAiPanel inline (e.g. Study Studio) sets
  // this so the floating docked one doesn't also appear -- otherwise the
  // same chat would have two separate on-screen entry points.
  hideBookAiPanel = false,
  hideBookAiLauncher = false
}) => {
  const router = useRouter();
  // The book assistant panel only makes sense where there's book data to
  // ground it in -- gated on the route rather than a passed-in prop so it
  // can't silently stop appearing if a call site's activeNav drifts.
  const isBooksSection = router.pathname.startsWith('/admin/books');
  const [sidebarExpanded, setSidebarExpanded] = useState(defaultSidebarExpanded);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddMounted, setQuickAddMounted] = useState(false);
  const [quickAddMode, setQuickAddMode] = useState('issue');
  // Below the md breakpoint the context sidebar is an off-canvas drawer, closed by default; the
  // saved preference only applies to the docked desktop sidebar.
  const isCompact = usePhoneLayout();
  const phoneLibrary = isBooksSection && isCompact;
  const phoneAdminHome = router.pathname === '/admin' && isCompact;
  const pendingAdminHome = router.pathname === '/admin' && isCompact === null;
  const showAdminNav = !focusMode && !phoneLibrary && !phoneAdminHome && !pendingAdminHome;
  const secondaryPage = phoneLibrary && router.pathname !== '/admin/books';
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Close the drawer after navigating or on Escape.
  useEffect(() => {
    setDrawerOpen(false);
  }, [router.asPath]);
  useEffect(() => {
    if (!drawerOpen) return undefined;
    const onKey = (e) => e.key === 'Escape' && setDrawerOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  // Load sidebar preference from localStorage
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('sb_admin_sidebar_expanded');
      if (saved !== null) {
        setSidebarExpanded(saved === 'true');
      }
    } catch {
      // ignore
    }
  }, []);

  const handleToggleSidebar = () => {
    if (window.matchMedia('(max-width: 767px)').matches) {
      setDrawerOpen((open) => !open);
      return;
    }
    setSidebarExpanded((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('sb_admin_sidebar_expanded', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleOpenQuickAdd = (mode = 'issue') => {
    if (mode === 'article') {
      router.push('/admin/articles/new');
      return;
    }
    setQuickAddMode(mode || 'issue');
    setQuickAddMounted(true);
    setQuickAddOpen(true);
  };

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Ctrl/⌘ K and Alt 1/2/3 are handled by AdminSpatialPalette.
      // ⌥B or Alt+B -> Toggle Context Sidebar
      if (e.altKey && (e.key === 'b' || e.key === 'B')) {
        e.preventDefault();
        handleToggleSidebar();
        return;
      }
      // ⌥A or Alt+A -> Toggle Ask AI panel on Books pages
      if (isBooksSection && e.altKey && (e.key === 'a' || e.key === 'A')) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('sb:toggle-book-ai'));
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [router, isBooksSection]);

  if (isBooksSection && isCompact === null)
    return (
      <div className={mobileStyles.loading} role='status'>
        Opening library…
      </div>
    );
  return (
    <div
      data-admin-shell
      className='relative flex h-dvh w-screen overflow-hidden bg-[#fcf8ef] font-sans text-[#302821] antialiased selection:bg-[#145b43]/25 selection:text-[#145b43] dark:bg-[#191a18] dark:text-[#faf3e6] dark:selection:text-[#88dbb6]'
    >
      <Head>
        <title>{title}</title>
        <meta name='description' content={description} />
        <meta name='robots' content='noindex, nofollow, noarchive' />
      </Head>

      {/* TIER 1: 54px Iconic Activity Rail (Artefact 3) */}
      {showAdminNav && (
        <AdminActivityRail
          sidebarExpanded={isCompact ? drawerOpen : sidebarExpanded}
          onToggleSidebar={handleToggleSidebar}
          hideToggle={hideContextSidebar}
        />
      )}

      {/* TIER 2: 230px Contextual Shelf & Sub-tree Drawer (Artefact 3) — docked on desktop */}
      {showAdminNav && !hideContextSidebar && isCompact === false && (
        <AdminContextSidebar
          expanded={sidebarExpanded}
          onOpenQuickAdd={handleOpenQuickAdd}
          shelfCounts={shelfCounts}
          syncState={syncState}
        />
      )}

      {/* Phones: the same sidebar as an off-canvas drawer over the content, closed by default */}
      {showAdminNav && !hideContextSidebar && isCompact && drawerOpen && (
        <div className='fixed inset-0 z-40 flex' role='dialog' aria-modal='true' aria-label='Section navigation'>
          <button
            type='button'
            aria-label='Close navigation'
            onClick={() => setDrawerOpen(false)}
            className='absolute inset-0 bg-[#191a18]/50'
          />
          <div className='relative ml-[54px] h-full shadow-[8px_0_24px_rgba(15,23,42,0.18)]'>
            <AdminContextSidebar
              expanded
              onOpenQuickAdd={handleOpenQuickAdd}
              shelfCounts={shelfCounts}
              syncState={syncState}
            />
          </div>
        </div>
      )}

      {/* MAIN VIEWPORT CANVAS */}
      <div className='flex min-w-0 flex-1 flex-col overflow-hidden bg-[#fcf8ef] dark:bg-[#191a18]'>
        {/* TOP: Horizon Glass Panoramic Header (Artefact 4) */}
        {showAdminNav && !hideHeader && (
          <AdminHorizonHeader
            adminEmail={adminEmail}
            onOpenCommandPalette={openAdminSearch}
            onOpenQuickAdd={handleOpenQuickAdd}
          />
        )}

        {/* CONTENT CANVAS */}
        <main className='relative flex-1 overflow-y-auto overscroll-y-contain bg-[#fcf8ef] dark:bg-[#191a18]'>
          {secondaryPage ? (
            <div className={mobileStyles.subpage}>
              {children}
              <BookNavigation />
            </div>
          ) : phoneAdminHome ? (
            <div className={mobileStyles.subpage}>
              {children}
              <AdminMobileNav onOpenQuickAdd={handleOpenQuickAdd} onOpenSearch={openAdminSearch} />
            </div>
          ) : (
            children
          )}
        </main>
      </div>

      {/* Search (Ctrl/⌘ K, Alt 1/2/3): portals itself over the page */}
      <AdminSpatialPalette onOpenQuickAdd={handleOpenQuickAdd} />

      {/* UNIFIED QUICK ADD MODAL */}
      {(quickAddOpen || quickAddMounted) && (
        <QuickAddModal isOpen={quickAddOpen} initialMode={quickAddMode} onClose={() => setQuickAddOpen(false)} />
      )}

      {/* BOOK ASSISTANT: docked chat panel, only on the bookshelf pages */}
      {isBooksSection && !hideBookAiPanel && router.pathname !== '/admin/books/study' && (
        <BookAiPanel hideLauncher={hideBookAiLauncher || phoneLibrary} />
      )}

      {/* Released version: only shown when the sidebar footer (which also carries it) is hidden,
          preventing duplicate badges and collision with the floating Ask AI pill on /admin/books. */}
      {APP_VERSION && hideContextSidebar && !focusMode && !phoneLibrary && !phoneAdminHome && (
        <span
          title={`Released version v${APP_VERSION}`}
          className='pointer-events-none fixed bottom-1.5 right-1.5 z-20 rounded border border-[#dfd7c8] bg-[#fcf8ef]/90 px-1.5 py-0.5 font-mono text-[11px] text-[#635648] backdrop-blur-sm dark:border-[#463f37] dark:bg-[#21221f]/90 dark:text-[#c9bbaa]'
        >
          v{APP_VERSION}
        </span>
      )}
    </div>
  );
};

export default AdminLayout;
