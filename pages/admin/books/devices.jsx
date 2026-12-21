import React from 'react';
import Link from 'next/link';
import { getServerSession } from 'next-auth/next';
import { FiArrowLeft, FiHardDrive, FiSmartphone } from 'react-icons/fi';
import AdminLayout from '@components/admin/AdminLayout';
import DevicesCatalog from '@components/admin/books/DevicesCatalog';
import { authOptions, isAdminSession } from '@utils/authOptions';
import { isIssueboardDevAuthBypassEnabled, issueboardDevIdentity } from '@utils/issueboardAuth';

const BookDevicesPage = ({ adminEmail }) => (
  <AdminLayout
    adminEmail={adminEmail}
    title='On my devices | Book Library'
    description='Every e-book found on your phone, Kindle, drives and folders.'
    activeNav='books'
  >
    <div className='mx-auto max-w-7xl md:space-y-6 md:p-8'>
      <header className='hidden md:flex flex-wrap items-end justify-between gap-4'>
        <div>
          <span className='inline-flex items-center gap-1.5 rounded-full border border-amber-500/20 bg-amber-500/10 px-2.5 py-0.5 text-xs font-bold text-amber-600 dark:text-amber-400'>
            <FiSmartphone className='size-3.5' /> Device catalog
          </span>
          <h1 className='mt-2 text-2xl font-black tracking-tight text-slate-900 dark:text-white sm:text-3xl'>
            On my devices
          </h1>
          <p className='mt-1 max-w-2xl text-sm text-slate-500 dark:text-slate-400'>
            Every e-book the scanner has found on your phone, Kindle, drives and folders — searchable any time, even
            when the device isn’t connected. Rescan a device to refresh its list.
          </p>
        </div>
        <div className='flex flex-wrap gap-2'>
          <Link
            href='/admin/books'
            className='inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
          >
            <FiArrowLeft /> Library
          </Link>
          <Link
            href='/admin/books/scan'
            className='inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-bold text-black hover:bg-amber-400'
          >
            <FiHardDrive /> Scan a device
          </Link>
          <Link
            href='/admin/books/add-from-device'
            className='inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
          >
            <FiSmartphone /> Add from this device
          </Link>
        </div>
      </header>
      <DevicesCatalog />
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
    console.error('Failed to get session on /admin/books/devices:', error);
    return { redirect: { destination: '/admin/login', permanent: false } };
  }
};

export default BookDevicesPage;
