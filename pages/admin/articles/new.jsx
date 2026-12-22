import React, { useEffect, useState } from 'react';
import AdminLayout from '@components/admin/AdminLayout';
import ArticleEditor from '@components/ArticleEditor';
import { authOptions, isAdminSession } from '@utils/authOptions';
import { isIssueboardDevAuthBypassEnabled, issueboardDevIdentity } from '@utils/issueboardAuth';
import { getServerSession } from 'next-auth/next';

const NewArticlePage = ({ adminEmail, defaultPublicationDate }) => {
  const [focusMode, setFocusMode] = useState(false);
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 850px)');
    const sync = () => setMobile(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);
  return (
    <AdminLayout
      adminEmail={adminEmail}
      title='Write Article | SinghBuildsTech'
      description='Private SinghBuildsTech author workspace.'
      hideContextSidebar={true}
      hideHeader={true}
      focusMode={mobile || focusMode}
    >
      <ArticleEditor
        adminEmail={adminEmail}
        defaultPublicationDate={defaultPublicationDate}
        mobile={mobile}
        focusMode={!mobile && focusMode}
        onFocusModeChange={setFocusMode}
      />
    </AdminLayout>
  );
};

export const getServerSideProps = async ({ req, res }) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');

  if (isIssueboardDevAuthBypassEnabled()) {
    return {
      props: {
        adminEmail: issueboardDevIdentity,
        defaultPublicationDate: new Date().toISOString().slice(0, 10)
      }
    };
  }

  try {
    const session = await getServerSession(req, res, authOptions);
    if (!isAdminSession(session)) return { redirect: { destination: '/admin/login', permanent: false } };
    return {
      props: { adminEmail: session?.user?.email || '', defaultPublicationDate: new Date().toISOString().slice(0, 10) }
    };
  } catch (error) {
    console.error('Failed to get session on /admin/articles/new:', error);
    return { redirect: { destination: '/admin/login', permanent: false } };
  }
};

export default NewArticlePage;
