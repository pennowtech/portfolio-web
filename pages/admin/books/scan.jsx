import React from 'react';
import { getServerSession } from 'next-auth/next';
import { FiHardDrive } from 'react-icons/fi';
import AdminLayout from '@components/admin/AdminLayout';
import LibraryScanner from '@components/admin/books/LibraryScanner';
import { authOptions, isAdminSession } from '@utils/authOptions';
import { isIssueboardDevAuthBypassEnabled, issueboardDevIdentity } from '@utils/issueboardAuth';

const BookScanPage = ({ adminEmail }) => (
  <AdminLayout
    adminEmail={adminEmail}
    title='Scan Devices & Folders | Book Library'
    description='Find e-books on a folder, drive or Kindle, review them, and save them to the library.'
    activeNav='books'
  >
    <div className='mx-auto max-w-7xl space-y-6 p-6 sm:p-8'>
      <header>
        <span className='inline-flex items-center gap-1.5 rounded-full border border-amber-500/20 bg-amber-500/10 px-2.5 py-0.5 text-xs font-bold text-amber-600 dark:text-amber-400'>
          <FiHardDrive className='size-3.5' /> Library scanner
        </span>
        <h1 className='mt-2 text-2xl font-black tracking-tight text-slate-900 dark:text-white sm:text-3xl'>
          Scan devices & folders
        </h1>
        <p className='mt-1 max-w-2xl text-sm text-slate-500 dark:text-slate-400'>
          Find e-books in a folder, drive or Kindle, check what they are and where they live, tidy up names, folders and
          duplicates, then save them to your library. Nothing changes on disk or in the database until you review and
          apply.
        </p>
      </header>
      <LibraryScanner />
    </div>
  </AdminLayout>
);

export const getServerSideProps = async ({ req, res }) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  if (isIssueboardDevAuthBypassEnabled()) return { props: { adminEmail: issueboardDevIdentity } };
  try {
    const session = await getServerSession(req, res, authOptions);
    if (!isAdminSession(session)) return { redirect: { destination: '/admin/login', permanent: false } };
    return { props: { adminEmail: session?.user?.email || '' } };
  } catch (error) {
    console.error('Failed to get session on /admin/books/scan:', error);
    return { redirect: { destination: '/admin/login', permanent: false } };
  }
};

export default BookScanPage;
