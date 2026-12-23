import Head from 'next/head';
import AdminSpatialPalette from '@components/admin/AdminSpatialPalette';
import IssueboardWorkspace from '@components/issueboard/IssueboardWorkspace';
import { authOptions, isAdminSession } from '@utils/authOptions';
import { isIssueboardDevAuthBypassEnabled, issueboardDevIdentity } from '@utils/issueboardAuth';
import { getServerSession } from 'next-auth/next';

const IssueboardPage = ({ adminEmail }) => (
  <>
    <Head>
      <title>Issueboard | SinghBuildsTech</title>
      <meta name='description' content='Private SinghBuildsTech project and issue-management workspace.' />
      <meta name='robots' content='noindex, nofollow, noarchive' />
    </Head>
    <IssueboardWorkspace adminEmail={adminEmail} />
    {/* These pages don't use AdminLayout; mount search (Ctrl/⌘ K) directly. */}
    <AdminSpatialPalette
      quickAddKinds={['issue']}
      onOpenQuickAdd={() => window.dispatchEvent(new CustomEvent('issueboard:open-create'))}
    />
  </>
);

export const getServerSideProps = async ({ req, res }) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  if (isIssueboardDevAuthBypassEnabled()) {
    return { props: { adminEmail: issueboardDevIdentity } };
  }
  try {
    const session = await getServerSession(req, res, authOptions);
    if (!isAdminSession(session)) return { redirect: { destination: '/admin/login', permanent: false } };
    return { props: { adminEmail: session?.user?.email || '' } };
  } catch (error) {
    console.error('Failed to get session on /admin/issues:', error);
    return { redirect: { destination: '/admin/login', permanent: false } };
  }
};

// IssueboardShell renders its own <main>; keep _app from wrapping it in a second one.
IssueboardPage.ownMain = true;

export default IssueboardPage;
