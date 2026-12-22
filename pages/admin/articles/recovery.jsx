import React from 'react';
import AdminLayout from '@components/admin/AdminLayout';
import DraftRecoveryPage from '@components/admin/DraftRecoveryPage';
import usePhoneLayout from '@components/admin/books/usePhoneLayout';
import { authOptions, isAdminSession } from '@utils/authOptions';
import { isIssueboardDevAuthBypassEnabled, issueboardDevIdentity } from '@utils/issueboardAuth';
import { getServerSession } from 'next-auth/next';

const RecoveryPage = ({ adminEmail }) => {
  const isCompact = usePhoneLayout();
  return (
    <AdminLayout
      focusMode={isCompact !== false}
      adminEmail={adminEmail}
      title='Draft History | SinghBuildsTech'
      description='Private SinghBuildsTech draft history and recovery.'
      hideContextSidebar={true}
      hideHeader={true}
    >
      {isCompact === null ? (
        <div
          className='min-h-dvh bg-[#fcf8ef] p-6 text-sm text-[#635648] dark:bg-[#191a18] dark:text-[#c9bbaa]'
          role='status'
        >
          Opening draft history…
        </div>
      ) : (
        <DraftRecoveryPage adminEmail={adminEmail} mobile={isCompact === true} />
      )}
    </AdminLayout>
  );
};

export const getServerSideProps = async ({ req, res }) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');

  if (isIssueboardDevAuthBypassEnabled()) return { props: { adminEmail: issueboardDevIdentity } };

  try {
    const session = await getServerSession(req, res, authOptions);
    if (!isAdminSession(session)) return { redirect: { destination: '/admin/login', permanent: false } };
    return { props: { adminEmail: session?.user?.email || '' } };
  } catch (error) {
    console.error('Failed to get session on /admin/articles/recovery:', error);
    return { redirect: { destination: '/admin/login', permanent: false } };
  }
};

// AdminLayout renders its own <main>; tell _app not to wrap the page in a second one.
RecoveryPage.ownMain = true;

export default RecoveryPage;
