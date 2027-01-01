import { MotionConfig } from "framer-motion";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams } from "react-router-dom";
import { SiteConfigProvider } from "@/context/SiteConfigContext";
import { initErrorTracking } from "@/lib/analytics";
import { Component, type ErrorInfo, type ReactNode, lazy, Suspense, useLayoutEffect } from "react";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { SystemStatusProvider } from "@/features/system/SystemStatus";
import { CheckoutProvider } from "@/features/checkout/CheckoutProvider";

initErrorTracking();

/** Reset window scroll to top on route pathname changes (keeps hash anchors working). */
function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useLayoutEffect(() => {
    if ("scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
    if (hash) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: "auto" });
        return;
      }
    }
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [pathname, hash]);
  return null;
}

class RouteErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: "" };
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || "Something went wrong on this page." };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Route render error:", error, info.componentStack);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[60vh] flex items-center justify-center px-4 py-12">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center space-y-3 shadow-[var(--shadow-card)]">
            <h1 className="font-display text-2xl font-bold text-foreground">This page hit an error</h1>
            <p className="text-sm text-muted-foreground">{this.state.message}</p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: "" })}
                className="min-h-10 rounded-full bg-ink px-5 text-sm font-semibold text-ink-foreground"
              >
                Try again
              </button>
              <a
                href="/dashboard"
                className="inline-flex min-h-10 items-center rounded-full border border-border px-5 text-sm font-semibold text-foreground hover:bg-secondary"
              >
                Go to Home
              </a>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function RedirectApprenticeshipSlug() {
  const { slug } = useParams<{ slug: string }>();
  return <Navigate to={`/jobs/apprenticeships/${slug || ''}`} replace />;
}

function RedirectBuildSlug() {
  const { slug } = useParams<{ slug: string }>();
  return <Navigate to={`/projects/${slug || ''}`} replace />;
}

function RedirectBuildWorkspaceSlug() {
  const { slug } = useParams<{ slug: string }>();
  return <Navigate to={`/projects/${slug || ''}/workspace`} replace />;
}

// BH-002: Lazy-load all route-level pages so Vite can split them into separate
// chunks. Previously everything was imported statically, producing a single
// 1.64 MB / 482 KB-gzip bundle that every learner had to download on first load.
const AppLayout = lazy(() => import("@/components/AppLayout").then(m => ({ default: m.AppLayout })));
const GuestAwareLayout = lazy(() => import("@/components/GuestAwareLayout").then(m => ({ default: m.GuestAwareLayout })));
const AuthLayout = lazy(() => import("@/components/layouts/AuthLayout").then(m => ({ default: m.AuthLayout })));
const SignIn = lazy(() => import("@/pages/auth/SignIn"));
const SignUp = lazy(() => import("@/pages/auth/SignUp"));
const Onboarding = lazy(() => import("@/pages/Onboarding"));
const CodeExecutorTest = lazy(() => import("@/modules/CodeExecutor/test-page"));
const Index = lazy(() => import("./pages/Index"));
const InvoicePage = lazy(() => import("./pages/InvoicePage"));
const TopicsPage = lazy(() => import("./pages/TopicsPage"));
const AICoachPage = lazy(() => import("./pages/AICoachPage"));
const ReferralsPage = lazy(() => import("./pages/ReferralsPage"));
const CertificatesPage = lazy(() => import("./pages/CertificatesPage"));
const ProfilePage = lazy(() => import("./pages/ProfilePage"));
const NotFound = lazy(() => import("./pages/NotFound"));
const Pricing = lazy(() => import("./pages/Pricing"));
const LearnChapterPage = lazy(() => import("./pages/LearnChapterPage"));
const ChaptersOverviewPage = lazy(() => import("./pages/ChaptersOverviewPage"));
const RouteOverviewPage = lazy(() => import("./pages/RouteOverviewPage"));
const NotebookPage = lazy(() => import("./pages/NotebookPage"));
const MockTestPage = lazy(() => import("./pages/MockTestPage"));
const TestSeriesCatalogPage = lazy(() => import("./pages/testseries/TestSeriesCatalogPage"));
const CBTTestPage = lazy(() => import("./pages/testseries/CBTTestPage"));
const MyCollegeLayout = lazy(() => import("./pages/campus/MyCollegeLayout"));
const MyCollegePage = lazy(() => import("./pages/campus/MyCollegePage"));
const MyCollegeTestsPage = lazy(() => import("./pages/campus/MyCollegeTestsPage"));
const MyCollegeLearnPage = lazy(() => import("./pages/campus/MyCollegeLearnPage"));
const MyCollegeResultsPage = lazy(() => import("./pages/campus/MyCollegeResultsPage"));
const CampusExamPage = lazy(() => import("./pages/campus/CampusExamPage"));
const CampusResultPage = lazy(() => import("./pages/campus/CampusResultPage"));
const CollegeDrivesPage = lazy(() => import('./pages/campus/CollegeDrivesPage'));
const CommunityPage = lazy(() => import('./pages/community/CommunityPage'));
const BundlePage = lazy(() => import('./features/bundles/bundles').then((m) => ({ default: m.BundlePage })));
const CommunityThreadPage = lazy(() => import('./pages/community/CommunityThreadPage'));
const CommunityTeamPage = lazy(() => import('./pages/community/CommunityTeamPage'));
const SettingsPage = lazy(() => import('./pages/settings/SettingsPage'));
const NotificationSettingsPage = lazy(() => import('./pages/settings/NotificationSettingsPage'));
const AccountSettingsPage = lazy(() => import('./pages/settings/AccountSettingsPage'));
const CollegeSettingsPage = lazy(() => import('./pages/settings/CollegeSettingsPage'));
const PortfolioSettingsPage = lazy(() => import('./pages/settings/PortfolioSettingsPage'));
const PublicPortfolioPage = lazy(() => import('./pages/PublicPortfolioPage'));
const ForgotPasswordPage = lazy(() => import('./pages/auth/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('./pages/auth/ResetPasswordPage'));
const VerifyEmailPage = lazy(() => import('./pages/auth/VerifyEmailPage'));
const ProblemPage = lazy(() => import("./pages/ProblemPage"));
const CoursesCatalogPage = lazy(() => import("./pages/CoursesCatalogPage"));
const AllPathsPage = lazy(() => import("./pages/AllPathsPage"));
const JobsPage = lazy(() => import("./pages/JobsPage"));
const ResumePage = lazy(() => import("./pages/ResumePage"));
const LandingPage = lazy(() => import("./pages/LandingPage"));
const ApprenticeshipProgramPage = lazy(() => import("./pages/ApprenticeshipProgramPage"));
const ApprenticeshipDashboardPage = lazy(() => import("./pages/ApprenticeshipDashboardPage"));
const ApprenticeshipEnrollmentPage = lazy(() => import("./pages/ApprenticeshipEnrollmentPage"));
const WorkspacePage = lazy(() => import("./pages/WorkspacePage"));
const ApprenticeshipCertificatePage = lazy(() => import("./pages/ApprenticeshipCertificatePage"));
const CertificateVerifyPage = lazy(() => import("./pages/CertificateVerifyPage"));
const ProjectsPage = lazy(() => import("./pages/ProjectsPage"));
const BuildChallengePage = lazy(() => import("./pages/BuildChallengePage"));
const BuildWorkspacePage = lazy(() => import("./pages/BuildWorkspacePage"));
const SubscriptionPage = lazy(() => import("./pages/SubscriptionPage"));
const PhaseCompletionPage = lazy(() => import("./pages/PhaseCompletionPage"));
const ProtectedRoute = lazy(() => import("@/components/ProtectedRoute").then(m => ({ default: m.ProtectedRoute })));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Default React Query staleTime is 0, which refetches on every route
      // mount and window refocus. 30s is enough to stop refetch storms on
      // normal navigation while still keeping data reasonably fresh; any
      // query that needs tighter or looser freshness can still override it.
      staleTime: 30 * 1000,
    },
  },
});

// Minimal full-page loading fallback used while lazy chunks download
function PageLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

/**
 * Query keys are not per account, and a session that ends without a page load
 * would leave the last account's data cached for whoever signs in next.
 */
function ResetCacheOnAccountChange() {
  const { user } = useAuth();
  const client = useQueryClient();
  const previous = useRef<string | null>(null);
  useEffect(() => {
    const id = user?.id ?? null;
    if (previous.current && previous.current !== id) client.clear();
    previous.current = id;
  }, [user?.id, client]);
  return null;
}

const App = () => (
  <MotionConfig reducedMotion="user">
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <SiteConfigProvider>
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ScrollToTop />
        <AuthProvider>
          <ResetCacheOnAccountChange />
          {/* BH-002: Suspense boundary required for all React.lazy() components */}
          <SystemStatusProvider>
          <CheckoutProvider>
          <RouteErrorBoundary>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              {import.meta.env.DEV && <Route path="/test-editor" element={<CodeExecutorTest />} />}

              <Route element={<AuthLayout />}>
                <Route path="/signin" element={<SignIn />} />
                <Route path="/signup" element={<SignUp />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/verify-email" element={<VerifyEmailPage />} />
                <Route path="/onboarding" element={<Onboarding />} />
              </Route>

              <Route path="/" element={<LandingPage />} />
              <Route path="/pricing" element={<Pricing />} />
              <Route
                path="/courses"
                element={
                  <GuestAwareLayout>
                    <CoursesCatalogPage />
                  </GuestAwareLayout>
                }
              />
              <Route
                path="/routes/:slug"
                element={
                  <GuestAwareLayout>
                    <RouteOverviewPage />
                  </GuestAwareLayout>
                }
              />
              <Route
                path="/folio"
                element={
                  <GuestAwareLayout>
                    <NotebookPage />
                  </GuestAwareLayout>
                }
              />
              <Route
                path="/chapter/:chapterId"
                element={
                  <GuestAwareLayout>
                    <LearnChapterPage />
                  </GuestAwareLayout>
                }
              />
              <Route path="/certificates/:code" element={<ApprenticeshipCertificatePage />} />
              <Route path="/certificates/verify/:code" element={<CertificateVerifyPage />} />
              <Route path="/u/:handle" element={<PublicPortfolioPage />} />

              {/* Legacy redirects */}
              <Route path="/apprenticeships" element={<Navigate to="/jobs?tab=apprenticeships" replace />} />
              <Route path="/apprenticeships/:slug" element={<RedirectApprenticeshipSlug />} />
              <Route path="/build" element={<Navigate to="/projects" replace />} />
              <Route path="/build/:slug" element={<RedirectBuildSlug />} />

              {/* Full-screen build workspace (CodeCrafters-style) */}
              <Route
                path="/projects/:slug/workspace"
                element={
                  <ProtectedRoute>
                    <BuildWorkspacePage />
                  </ProtectedRoute>
                }
              />
              <Route path="/build/:slug/workspace" element={<RedirectBuildWorkspaceSlug />} />

              {/* Full-screen coding workspace for a practice problem */}
              <Route
                path="/problems/:slug"
                element={
                  <ProtectedRoute>
                    <ProblemPage />
                  </ProtectedRoute>
                }
              />

              {/* Printable GST invoice — no nav chrome */}
              <Route
                path="/billing/invoices/:paymentId"
                element={
                  <ProtectedRoute>
                    <InvoicePage />
                  </ProtectedRoute>
                }
              />

              {/* Full-screen college (Forge Campus) test — proctored, no nav chrome */}
              <Route
                path="/college/tests/:assignmentId"
                element={
                  <ProtectedRoute>
                    <CampusExamPage />
                  </ProtectedRoute>
                }
              />

              {/* Full-screen CBT exam (no nav chrome, matches the workspace pattern above) */}
              <Route
                path="/test-series/tests/:testId"
                element={
                  <ProtectedRoute>
                    <CBTTestPage />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/*"
                element={
                  <ProtectedRoute>
                    <AppLayout>
                      <Routes>
                        <Route path="/dashboard" element={<Index />} />
                        <Route path="/topics" element={<TopicsPage />} />
                        <Route path="/courses/all" element={<AllPathsPage />} />
                        <Route path="/course/:courseId/chapters" element={<ChaptersOverviewPage />} />
                        <Route path="/course/:courseId/folio" element={<NotebookPage />} />
                        <Route path="/course/:courseId/notebook" element={<NotebookPage />} />
                        <Route path="/course/:courseId/mock-test" element={<MockTestPage />} />
                        <Route path="/test-series" element={<TestSeriesCatalogPage />} />
                        <Route path="/college" element={<MyCollegeLayout />}>
                          <Route index element={<MyCollegePage />} />
                          <Route path="tests" element={<MyCollegeTestsPage />} />
                          <Route path="learn" element={<MyCollegeLearnPage />} />
                          <Route path="results" element={<MyCollegeResultsPage />} />
                          <Route path="placements" element={<CollegeDrivesPage />} />
                          <Route path="drives" element={<CollegeDrivesPage />} />
                        </Route>
                        <Route path="/college/attempts/:attemptId" element={<CampusResultPage />} />
                        <Route path="/community" element={<CommunityPage />} />
                        <Route path="/bundles/:slug" element={<BundlePage />} />
                        <Route path="/community/:orgId/threads/:threadId" element={<CommunityThreadPage />} />
                        <Route path="/community/:orgId/teams/:teamId" element={<CommunityTeamPage />} />
                        <Route path="/settings" element={<SettingsPage />}>
                          <Route index element={<Navigate to="account" replace />} />
                          <Route path="account" element={<AccountSettingsPage embedded />} />
                          <Route path="college" element={<CollegeSettingsPage embedded />} />
                          <Route path="portfolio" element={<PortfolioSettingsPage embedded />} />
                          <Route path="notifications" element={<NotificationSettingsPage embedded />} />
                        </Route>
                        <Route path="/chapters" element={<Navigate to="/courses" replace />} />
                        <Route path="/projects" element={<ProjectsPage />} />
                        <Route path="/projects/:slug" element={<BuildChallengePage />} />
                        <Route path="/jobs" element={<JobsPage />} />
                        <Route path="/jobs/apprenticeships/:slug" element={<ApprenticeshipProgramPage />} />
                        <Route path="/apprenticeship/dashboard" element={<ApprenticeshipDashboardPage />} />
                        <Route path="/apprenticeship/enrollments/:enrollmentId" element={<ApprenticeshipEnrollmentPage />} />
                        <Route path="/apprenticeship/projects/:projectId" element={<WorkspacePage />} />
                        <Route path="/ai-coach" element={<AICoachPage />} />
                        <Route path="/resume" element={<ResumePage />} />
                        <Route path="/referrals" element={<ReferralsPage />} />
                        <Route path="/certificates" element={<CertificatesPage />} />
                        <Route path="/profile" element={<ProfilePage />} />
                        <Route path="/achievements" element={<Navigate to="/profile?tab=achievements" replace />} />
                        <Route path="/leaderboard" element={<Navigate to="/profile?tab=achievements" replace />} />
                        <Route path="/subscription" element={<SubscriptionPage />} />
                        <Route path="/phase-complete/:phaseId" element={<PhaseCompletionPage />} />
                        <Route path="/visualizer" element={<Navigate to="/courses" replace />} />
                        <Route path="*" element={<NotFound />} />
                      </Routes>
                    </AppLayout>
                  </ProtectedRoute>
                }
              />
            </Routes>
          </Suspense>
          </RouteErrorBoundary>
          </CheckoutProvider>
          </SystemStatusProvider>
        </AuthProvider>
        </BrowserRouter>
      </SiteConfigProvider>
    </TooltipProvider>
  </QueryClientProvider>
  </MotionConfig>
);

export default App;
