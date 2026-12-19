import React from 'react';
import Link from 'next/link';
import { getServerSession } from 'next-auth/next';
import { FiArrowLeft } from 'react-icons/fi';
import AdminLayout from '@components/admin/AdminLayout';
import DeviceBookPicker from '@components/admin/books/DeviceBookPicker';
import { authOptions, isAdminSession } from '@utils/authOptions';
import { isIssueboardDevAuthBypassEnabled, issueboardDevIdentity } from '@utils/issueboardAuth';

const AddFromDevicePage = ({ adminEmail }) => (
  <AdminLayout
    adminEmail={adminEmail}
    title='Add books from this device | Book Library'
    description='Pick e-books on this phone, tablet or computer and add them to the library.'
    activeNav='books'
  >
    <div className='mx-auto max-w-3xl space-y-6 p-4 sm:p-8'>
      <header className='space-y-2'>
        <Link
          href='/admin/books'
          className='inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold text-stone-700 hover:text-stone-950 dark:text-stone-300 dark:hover:text-white'
        >
          <FiArrowLeft aria-hidden='true' /> Library
        </Link>
        <h1 className='text-2xl font-black tracking-tight text-stone-900 dark:text-white sm:text-3xl'>
          Add books from this device
        </h1>
        <p className='max-w-prose text-sm text-stone-600 dark:text-stone-400'>
          Pick the e-books on the phone, tablet or computer you’re using now. Their details are read here, looked up
          online, and saved under the location name you choose.
        </p>
      </header>
      <DeviceBookPicker />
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
    console.error('Failed to get session on /admin/books/add-from-device:', error);
    return { redirect: { destination: '/admin/login', permanent: false } };
  }
};

export default AddFromDevicePage;
