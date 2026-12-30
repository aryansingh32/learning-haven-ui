import { lazy, Suspense } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { studentAppUrl, forgeAdminUrl } from '@/api/client';
import { EmptyState, Loading } from '@/components/common';
import Layout from '@/components/Layout';
import { Button } from '@/components/ui/button';
import { useCampus, useOrg } from '@/context/CampusContext';
import { collegePortalUrl } from '@/lib/collegeHost';
import CampusLanding from '@/pages/CampusLanding';
import Login from '@/pages/Login';

const Overview = lazy(() => import('@/pages/Overview'));
const Guide = lazy(() => import('@/pages/Guide'));
const Academic = lazy(() => import('@/pages/Academic'));
const Roles = lazy(() => import('@/pages/Roles'));
const People = lazy(() => import('@/pages/People'));
const Batches = lazy(() => import('@/pages/Batches'));
const Tests = lazy(() => import('@/pages/Tests'));
const QuestionBank = lazy(() => import('@/pages/QuestionBank'));
const QuestionTypeStudio = lazy(() => import('@/pages/QuestionTypeStudio'));
const ExamBuilder = lazy(() => import('@/pages/ExamBuilder'));
const ExamTemplates = lazy(() => import('@/pages/ExamTemplates'));
const Operations = lazy(() => import('@/pages/Operations'));
const ControllerDashboard = lazy(() => import('@/pages/ControllerDashboard'));
const Evaluation = lazy(() => import('@/pages/Evaluation'));
const ResultsHub = lazy(() => import('@/pages/ResultsHub'));
const SecurityCentre = lazy(() => import('@/pages/SecurityCentre'));
const AnalyticsHub = lazy(() => import('@/pages/AnalyticsHub'));
const PlacementHub = lazy(() => import('@/pages/PlacementHub'));
const NotificationsHub = lazy(() => import('@/pages/NotificationsHub'));
const Integrations = lazy(() => import('@/pages/Integrations'));
const Compliance = lazy(() => import('@/pages/Compliance'));
const TestEditor = lazy(() => import('@/pages/TestEditor'));
const Assignments = lazy(() => import('@/pages/Assignments'));
const AssignmentResults = lazy(() => import('@/pages/AssignmentResults'));
const LiveBoard = lazy(() => import('@/pages/LiveBoard'));
const Marking = lazy(() => import('@/pages/Marking'));
const Analysis = lazy(() => import('@/pages/Analysis'));
const Integrity = lazy(() => import('./pages/Integrity'));
const Insights = lazy(() => import('@/pages/Insights'));
const Activity = lazy(() => import('@/pages/Activity'));
const Placements = lazy(() => import('@/pages/Placements'));
const StudentReport = lazy(() => import('@/pages/StudentReport'));
const Courses = lazy(() => import('@/pages/Courses'));
const CourseProgress = lazy(() => import('@/pages/CourseProgress'));
const Settings = lazy(() => import('@/pages/Settings'));
const Content = lazy(() => import('@/pages/content/Content'));
const Community = lazy(() => import('@/pages/Community'));
const CourseEditor = lazy(() => import('@/pages/content/CourseEditor'));
const ProblemEditor = lazy(() => import('@/pages/content/ProblemEditor'));

function Home() {
  const { staffOrgs, allStaffOrgs, me, signOut, hostCollege } = useCampus();
  if (staffOrgs.length > 0) return <Navigate to={`/o/${staffOrgs[0].orgId}/overview`} replace />;
  const isStudent = me?.memberships.some((m) => m.role === 'student');
  if (hostCollege && isStudent) {
    return (
      <main className="mx-auto max-w-lg px-4 py-24">
        <EmptyState
          title="Campus is for college staff"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button asChild><a href={`${studentAppUrl.replace(/\/+$/, '')}/college`}>Go to my tests</a></Button>
              <Button variant="outline" onClick={signOut}>Sign out</Button>
            </div>
          }
        >
          Your tests and results for {hostCollege.name} are in the Forge app.
        </EmptyState>
      </main>
    );
  }
  // On a college's own address: a closed college or someone from elsewhere.
  if (hostCollege) {
    const otherPortal = allStaffOrgs[0];
    return (
      <main className="mx-auto max-w-lg px-4 py-24">
        <EmptyState
          title={`You're not on ${hostCollege.name}'s staff list`}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {otherPortal && (
                <Button asChild>
                  <a href={collegePortalUrl(otherPortal.slug)}>Open {otherPortal.orgName} portal</a>
                </Button>
              )}
              <Button variant="outline" onClick={signOut}>Sign out</Button>
            </div>
          }
        >
          {otherPortal
            ? 'You work with another college on Forge Campus. Open your own college\'s subdomain address to reach its workspace.'
            : 'Ask your college\'s Campus admin to add your email to the staff roster, then sign in again.'}
        </EmptyState>
      </main>
    );
  }
  const closed = me?.unavailableColleges?.find((c) => c.role !== 'student');
  // Forge staff manage colleges from Forge's admin panel; the Campus portal is only each college's own workspace.
  const title = closed ? `${closed.orgName} is ${closed.status}`
    : me?.isPlatformAdmin ? 'Colleges are managed in the Forge admin panel'
    : isStudent ? 'Campus is for college staff' : 'You are not on a college staff list yet';
  const body = closed ? (closed.status === 'suspended' ? 'Forge has paused this college. Contact Forge to restore access; nothing has been deleted.' : 'This college has been archived by Forge.')
    : me?.isPlatformAdmin ? 'The Campus portal is each college\'s own workspace. Create colleges, change seats, suspend or reactivate them, and grant course licences from the Colleges section of the Forge admin panel.'
    : isStudent ? 'Your tests and results are in the Forge app.'
    : 'Ask your college admin to add your email to the staff roster, then sign in again.';
  return (
    <main className="mx-auto max-w-lg px-4 py-24">
      <EmptyState
        title={title}
        action={
          <div className="flex justify-center gap-2">
            {me?.isPlatformAdmin && !closed && <Button asChild><a href={`${forgeAdminUrl}/colleges`}>Open Forge admin</a></Button>}
            {isStudent && <Button asChild><a href={`${studentAppUrl.replace(/\/+$/, '')}/college`}>Go to my tests</a></Button>}
            <Button variant="outline" onClick={signOut}>Sign out</Button>
          </div>
        }
      >
        {body}
      </EmptyState>
    </main>
  );
}

/** Keep people out of colleges they don't belong to, even by typing a URL. */
function OrgGate() {
  const { orgId } = useParams();
  const { membership } = useOrg(orgId);
  if (!membership) return <Navigate to="/" replace />;
  return <Layout />;
}

function NotFound({ to, label }: { to: string; label: string }) {
  return (
    <div className="mx-auto max-w-lg py-16">
      <EmptyState title="Page not found" action={<Button asChild variant="outline"><Link to={to}>{label}</Link></Button>}>
        That address doesn’t exist in Forge Campus. Check the link or go back.
      </EmptyState>
    </div>
  );
}

export default function App() {
  const { hostSlug, session, loadingMe, collegeLookupFailed, retryingCollegeLookup, retryCollegeLookup } = useCampus();

  // Bare portal address (e.g. localhost:5175 without <slug>.): render the Forge for Campuses
  // landing page only. No college sign-in or tenant data is accessible without a college subdomain.
  if (!hostSlug) {
    return (
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<CampusLanding />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    );
  }

  if (collegeLookupFailed) {
    return (
      <main className="mx-auto max-w-lg px-4 py-24">
        <div role="alert" className="mb-4 space-y-2">
          <h1 className="text-xl font-semibold">We couldn’t check your Campus access</h1>
          <p className="text-sm text-muted-foreground">Try again to load your college workspace.</p>
        </div>
        <Button onClick={retryCollegeLookup} disabled={retryingCollegeLookup}>
          {retryingCollegeLookup && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Try again
        </Button>
      </main>
    );
  }
  if (!session) return <Login />;
  if (loadingMe) return <Loading label="Loading your colleges…" />;

  return (
    <BrowserRouter>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/o/:orgId" element={<OrgGate />}>
            <Route index element={<Navigate to="overview" replace />} />
            <Route path="overview" element={<Overview />} />
            <Route path="guide" element={<Guide />} />
            <Route path="academic" element={<Academic />} />
            <Route path="roles" element={<Roles />} />
            <Route path="people" element={<People />} />
            <Route path="batches" element={<Batches />} />
            <Route path="tests" element={<Tests />} />
            <Route path="question-bank" element={<QuestionBank />} />
            <Route path="question-types" element={<QuestionTypeStudio />} />
            <Route path="exam-builder" element={<ExamBuilder />} />
            <Route path="exam-builder/:examId" element={<ExamBuilder />} />
            <Route path="exam-templates" element={<ExamTemplates />} />
            <Route path="operations" element={<Operations />} />
            <Route path="controller" element={<ControllerDashboard />} />
            <Route path="evaluation" element={<Evaluation />} />
            <Route path="results" element={<ResultsHub />} />
            <Route path="security" element={<SecurityCentre />} />
            <Route path="analytics-hub" element={<AnalyticsHub />} />
            <Route path="placement-hub" element={<PlacementHub />} />
            <Route path="notifications" element={<NotificationsHub />} />
            <Route path="integrations" element={<Integrations />} />
            <Route path="compliance" element={<Compliance />} />
            <Route path="tests/:testId" element={<TestEditor />} />
            <Route path="assignments" element={<Assignments />} />
            <Route path="assignments/:assignmentId" element={<AssignmentResults />} />
            <Route path="assignments/:assignmentId/live" element={<LiveBoard />} />
            <Route path="assignments/:assignmentId/marking" element={<Marking />} />
            <Route path="assignments/:assignmentId/analysis" element={<Analysis />} />
            <Route path="assignments/:assignmentId/integrity" element={<Integrity />} />
            <Route path="insights" element={<Insights />} />
            <Route path="activity" element={<Activity />} />
            <Route path="placements" element={<Placements />} />
            <Route path="placements/:driveId" element={<Placements />} />
            <Route path="insights/students/:studentId" element={<StudentReport />} />
            <Route path="courses" element={<Courses />} />
            <Route path="courses/:assignmentId" element={<CourseProgress />} />
            <Route path="content" element={<Content />} />
            <Route path="community" element={<Community />} />
            <Route path="content/courses/:courseId" element={<CourseEditor />} />
            <Route path="content/problems/:problemId" element={<ProblemEditor />} />
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<NotFound to="overview" label="Back to overview" />} />
          </Route>
          <Route path="*" element={<main className="px-4"><NotFound to="/" label="Go home" /></main>} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
