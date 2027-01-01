import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('@/context/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ theme: 'light', setTheme: vi.fn(), toggleTheme: vi.fn() }) }));
vi.mock('@/hooks/useCatalogSettings', () => ({ useCatalogSettings: () => ({ data: null }) }));
vi.mock('@/lib/gsap', () => ({ useCalmEntrance: () => {} }));

vi.mock('@/data/chapters', () => ({
  fetchPhases: vi.fn().mockResolvedValue([]),
  fetchMyCourseEnrollments: vi.fn().mockResolvedValue({ enrollments: [] }),
}));

vi.mock('@/features/learning/api/routes.service', () => ({
  routesService: {
    listRoutes: vi.fn(),
    getRoute: vi.fn(),
    listSpellbook: vi.fn(),
    getFolio: vi.fn(),
    getGuestChapter: vi.fn(),
    saveChallengeDraft: vi.fn(),
    runChallenge: vi.fn(),
    submitChallenge: vi.fn(),
  },
}));

const mockFetchChapterNotes = vi.fn().mockResolvedValue({ content: 'Existing note', updated_at: null });
const mockSaveChapterNotes = vi.fn().mockResolvedValue({ content: 'Updated note', updated_at: '2026-12-30T10:00:00Z' });
vi.mock('@/data/notebook', () => ({
  fetchChapterNotes: (...args: unknown[]) => mockFetchChapterNotes(...args),
  saveChapterNotes: (...args: unknown[]) => mockSaveChapterNotes(...args),
}));

const mockOpenCheckout = vi.fn();
vi.mock('@/features/checkout/CheckoutProvider', () => ({
  useCheckout: () => ({ open: mockOpenCheckout }),
}));

vi.mock('@/features/learning/api/learning.service', () => ({
  learningService: {
    getCourses: vi.fn().mockResolvedValue({ courses: [] }),
    getChapters: vi.fn().mockResolvedValue({ chapters: [] }),
    getGamificationSummary: vi.fn().mockResolvedValue(null),
  },
}));

vi.mock('@/features/build-haven/api/build-haven.service', () => ({
  buildHavenService: {
    listChallenges: vi.fn().mockResolvedValue({ challenges: [] }),
    getChallengeBySlug: vi.fn(),
    getWorkspace: vi.fn(),
    getLeaderboard: vi.fn(),
    startChallenge: vi.fn(),
    saveEditorDraft: vi.fn().mockResolvedValue({ id: 'enr-1', editor_draft_saved_at: '2026-12-31T10:00:00Z' }),
    submitEditorStage: vi.fn(),
    unlockStageSolution: vi.fn(),
  },
}));

vi.mock('@monaco-editor/react', () => ({
  default: ({ value, onChange, path }: { value?: string; onChange?: (v: string) => void; path?: string }) => (
    <textarea
      data-testid="mock-monaco-editor"
      aria-label={`Code editor ${path || ''}`.trim()}
      value={value ?? ''}
      onChange={(e) => onChange?.(e.target.value)}
    />
  ),
  DiffEditor: () => <div data-testid="mock-monaco-diff">Reference Diff</div>,
  loader: { config: vi.fn() },
}));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

import CoursesCatalogPage from '@/pages/CoursesCatalogPage';
import RouteOverviewPage from '@/pages/RouteOverviewPage';
import { ChallengeSplitWorkspace } from '@/features/learning/components/ChallengeSplitWorkspace';
import { ProjectStageStep } from '@/features/learning/components/ProjectStageStep';
import { AuthGateDialog } from '@/features/learning/components/AuthGateDialog';
import { SpellbookDrawer as FolioDrawer } from '@/features/learning/components/SpellbookDrawer';
import { useAuth } from '@/context/AuthContext';
import { routesService } from '@/features/learning/api/routes.service';
import { buildHavenService } from '@/features/build-haven/api/build-haven.service';
import { randomUuid } from '@/lib/utils';
import {
  buildRouteOriginState,
  readNavOrigin,
  resolveChapterBackTarget,
  resolveCourseBackTarget,
} from '@/lib/routeNav';

beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
  }
  if (!HTMLDialogElement.prototype.close) {
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
  }
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
});

function renderWithQuery(ui: React.ReactElement, initialEntries: string[] = ['/']) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Forge Route & Split Workspace UX', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    (useAuth as any).mockReturnValue({ user: null, isAuthenticated: false });
    const emptyFolio = {
      cards: [],
      access: { mode: 'free', allowed: true, upgrade_required: false, has_paid_plan: false },
      courses: [],
    };
    (routesService.listSpellbook as any).mockResolvedValue(emptyFolio);
    (routesService.getFolio as any).mockResolvedValue(emptyFolio);
  });

  it('CoursesCatalogPage renders the active Backend route alongside non-clickable Coming soon routes', async () => {
    (routesService.listRoutes as any).mockResolvedValue({
      routes: [
        {
          id: 'r-backend',
          slug: 'backend',
          title: 'Backend Engineering',
          tagline: 'HTTP servers, PostgreSQL durability, and failure debugging',
          description: 'Build a simulated payments API and survive traffic spikes.',
          status: 'active',
          sort_order: 1,
          default_project_id: 'proj-1',
          project_slug: 'simulated-payments',
          project_title: 'Simulated Payments Backend',
          project_tagline: 'Idempotency & crash recovery',
          project_stage_count: 6,
          course_count: 1,
          chapter_count: 3,
          estimated_hours: 18,
        },
        {
          id: 'r-devops',
          slug: 'devops',
          title: 'DevOps & Containers',
          tagline: 'Linux namespaces, pipelines, and rollouts',
          description: null,
          status: 'coming_soon',
          sort_order: 2,
          default_project_id: null,
          project_slug: null,
          project_title: null,
          project_tagline: null,
          project_stage_count: 0,
          course_count: 0,
          chapter_count: 0,
          estimated_hours: 16,
        },
      ],
    });

    renderWithQuery(<CoursesCatalogPage />, ['/courses']);

    expect(await screen.findByText('Backend Engineering')).toBeInTheDocument();
    expect(screen.getByText('DevOps & Containers')).toBeInTheDocument();
    expect(screen.getAllByText(/Coming soon/i).length).toBeGreaterThan(0);

    const backendBtn = screen.getByRole('button', { name: /Backend Engineering/i });
    expect(backendBtn).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /DevOps & Containers/i })).not.toBeInTheDocument();
    const comingSoonCard = screen.getByText('DevOps & Containers').closest('[aria-disabled="true"]');
    expect(comingSoonCard).not.toBeNull();
  });

  it('RouteOverviewPage shows explicit simulation disclaimer, ordered chapters, and Break Rounds', async () => {
    (routesService.getRoute as any).mockResolvedValue({
      route: {
        id: 'r-backend',
        slug: 'backend',
        title: 'Backend Engineering',
        tagline: 'TypeScript & PostgreSQL',
        description: 'Build a real service and defend it against load failures.',
        status: 'active',
        sort_order: 1,
        default_project_id: 'proj-1',
        project_slug: 'simulated-payments',
        project_title: 'Simulated Payments Backend',
        project_tagline: 'No real money',
        project_stage_count: 4,
        course_count: 1,
        chapter_count: 3,
        estimated_hours: 18,
        badge_label: 'Active Route',
        primary_cta_label: 'Start Learning',
        projects_cta_label: 'Projects',
        safety_disclaimer: 'No real money · No real UPI · No bank integrations',
        ui_config: { auto_expand_challenge: true, default_route_tab: 'curriculum' },
      },
      courses: [
        {
          id: 'course-1',
          title: 'Backend Payments Foundations',
          slug: 'backend-payments-foundations',
          description: null,
          difficulty_level: 'intermediate',
          is_premium: true,
          track_order: 1,
          est_hours: 12,
          chapters: [
            {
              id: 'ch-1',
              course_id: 'course-1',
              chapter_number: 1,
              title: 'Talking HTTP',
              topic_tag: 'http',
              difficulty: 'beginner',
              story_hook: 'Checkout requests are hitting your node service.',
              est_minutes: 45,
              content_version: 1,
              project_stage_id: 'st-1',
              access_tier: 'free',
              locked_by_plan: false,
              steps: [
                { id: 's1', step_number: 1, type: 'story', title: 'Story', step_version: 1 },
                { id: 's2', step_number: 2, type: 'challenge', title: 'Challenge', step_version: 1 },
              ],
              progress: null,
            },
          ],
        },
      ],
      project: {
        id: 'proj-1',
        slug: 'simulated-payments',
        title: 'Simulated Payments Backend',
        description: 'HTTP API with idempotent POST /payments.',
        short_tagline: 'No real UPI',
        product_contract: '## Contract\n- `GET /health` -> 200',
        available_modes: ['editor', 'traditional'],
        default_mode: 'editor',
        stages: [
          {
            id: 'st-1',
            stage_number: 1,
            short_id: 'st-1',
            title: 'Stage 1: Talking HTTP',
            difficulty: 'easy',
            description: 'Expose GET /health and POST /payments',
            stage_kind: 'project_stage',
            access_tier: 'free',
            stage_version: 1,
            passed: false,
            locked_by_plan: false,
          },
          {
            id: 'br-1',
            stage_number: 4,
            short_id: 'br-1',
            title: 'Break Round 1: Double Charge Under Load',
            difficulty: 'medium',
            description: 'Concurrent retries create duplicate payments.',
            stage_kind: 'break_round',
            access_tier: 'free',
            stage_version: 1,
            passed: false,
            locked_by_plan: false,
          },
        ],
        enrollment: null,
      },
      banners: [
        {
          id: 'bn-1',
          route_id: 'r-backend',
          title: 'Master HTTP before concurrency stress tests',
          body: 'Work through chapters in order first.',
          badge_label: 'Guided Path',
          tone: 'info',
          placement: 'top',
          cta_label: 'Jump to Projects',
          cta_action_type: 'tab_projects',
          cta_target: 'simulated-payments',
          order_index: 1,
          is_active: true,
        },
      ],
      nodes: [
        {
          id: 'node-1',
          route_id: 'r-backend',
          parent_node_id: null,
          unit_label: 'Unit 1 · HTTP Foundations',
          node_kind: 'chapter',
          title: 'Talking HTTP Node',
          subtitle: 'Chapter 1 · Free preview',
          description_md: 'Build raw HTTP routes first.',
          icon_name: 'server',
          accent_tone: 'primary',
          layout_lane: 'auto',
          order_index: 10,
          linked_course_id: 'course-1',
          linked_chapter_id: 'ch-1',
          linked_program_id: null,
          linked_stage_number: null,
          custom_url: null,
          click_behavior: 'inspector',
          resources_json: [{ label: 'MDN HTTP', url: 'https://developer.mozilla.org', kind: 'doc' }],
          metadata_json: {},
          is_published: true,
          linked_course_slug: 'backend-payments-foundations',
          linked_course_title: 'Backend Payments Foundations',
          linked_chapter_number: 1,
          linked_chapter_title: 'Talking HTTP',
          user_status: 'todo',
        },
        {
          id: 'node-2',
          route_id: 'r-backend',
          parent_node_id: 'node-1',
          unit_label: 'Unit 1 · HTTP Foundations',
          node_kind: 'roadmap_topic',
          title: 'Integer Paise Representation',
          subtitle: 'Core Skill Topic',
          description_md: 'Avoid floating-point rounding bugs.',
          icon_name: 'shield',
          accent_tone: 'learn',
          layout_lane: 'auto',
          order_index: 20,
          linked_course_id: 'course-1',
          linked_chapter_id: 'ch-1',
          linked_program_id: null,
          linked_stage_number: null,
          custom_url: null,
          click_behavior: 'inspector',
          resources_json: [],
          metadata_json: {},
          is_published: true,
          linked_course_slug: 'backend-payments-foundations',
          linked_chapter_number: 1,
          user_status: 'todo',
        },
      ],
      has_paid_plan: false,
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/routes/backend']}>
          <Routes>
            <Route path="/routes/:slug" element={<RouteOverviewPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByText(/No real money · No real UPI · No bank integrations/i)).toBeInTheDocument();
    expect(screen.getByText('Master HTTP before concurrency stress tests')).toBeInTheDocument();
    expect(screen.getAllByText('Talking HTTP Node').length).toBeGreaterThan(0);
    // Redundant Curriculum tab and search/filter boxes are removed; draggable Map View + Projects remain cleanly
    expect(screen.queryByRole('tab', { name: /Curriculum/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Learning Path/i })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /Projects \(1\)/i })).toBeInTheDocument();

    // Interactive pannable world map & camera controls render cleanly
    const worldMap = screen.getByTestId('route-world-map');
    expect(worldMap).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Zoom in/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Zoom out/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Fit entire map/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Center active milestone/i })).toBeInTheDocument();

    // Links to course slug URL (no predictable UUIDs) and Back to Learn
    expect(screen.getByRole('link', { name: /Backend Payments Foundations/i })).toHaveAttribute(
      'href',
      '/course/backend-payments-foundations/chapters'
    );
    expect(screen.getByRole('button', { name: /Start Learning/i })).toBeInTheDocument();
    const backLink = screen.getByRole('link', { name: /Back to Learn/i });
    expect(backLink).toHaveAttribute('href', '/courses');

    // Click interactive roadmap topic pill on the map -> opens Inspector Drawer with markdown & course/chapter actions
    fireEvent.click(screen.getAllByRole('button', { name: /Integer Paise Representation/i })[0]);
    expect(await screen.findByTestId('route-node-inspector')).toBeInTheDocument();
    expect(screen.getByText('Avoid floating-point rounding bugs.')).toBeInTheDocument();

    // Switch to roadmap.sh Tree view cleanly
    fireEvent.click(screen.getByRole('button', { name: /Roadmap tree/i }));
    expect(await screen.findByText('Interactive Topic Map')).toBeInTheDocument();

    // Clicking banner CTA switches to Projects tab under the route
    fireEvent.click(screen.getByRole('button', { name: /Jump to Projects/i }));
    expect(await screen.findByText('Break Round 1: Double Charge Under Load')).toBeInTheDocument();
  });

  it('RouteOverviewPage coming_soon view provides a working Back to Learn link', async () => {
    (routesService.getRoute as any).mockResolvedValue({
      route: {
        id: 'r-devops',
        slug: 'devops',
        title: 'DevOps & Containers',
        tagline: 'Kubernetes and Linux isolation',
        description: null,
        status: 'coming_soon',
        sort_order: 2,
        default_project_id: null,
        project_slug: null,
        project_title: null,
        project_tagline: null,
        project_stage_count: 0,
        course_count: 0,
        chapter_count: 0,
        estimated_hours: 14,
      },
      courses: [],
      project: null,
      has_paid_plan: false,
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/routes/devops']}>
          <Routes>
            <Route path="/routes/:slug" element={<RouteOverviewPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByText(/DevOps & Containers/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Back to Learn/i })).toHaveAttribute('href', '/courses');
  });

  it('ChallengeSplitWorkspace switches tabs, preserves code on Stuck? and guest Run, and renders Sent/Expected/Actual failures', async () => {
    const onRun = vi.fn();
    const onSubmit = vi.fn();

    renderWithQuery(
      <ChallengeSplitWorkspace
        draftStorageKey="test-ch1-draft"
        title="Talking HTTP Challenge"
        instructionsMd="Implement GET /health returning 200."
        contractMd="GET /health -> 200"
        hints={['Inspect req.url before sending a 404.']}
        tutorialMd="Write clean route handlers first."
        starterFiles={{ 'src/server.ts': 'export const ok = false;\n' }}
        isGuest={true}
        runState={{
          status: 'failed',
          category: 'test_failed',
          summary: '1 of 2 checks failed',
          checks: [
            {
              name: 'GET /health status',
              passed: false,
              sent: 'GET /health',
              expected: '200 OK',
              actual: '404 Not Found',
            },
          ],
        }}
        onRun={onRun}
        onSubmit={onSubmit}
      />
    );

    // Desktop + mobile wrappers mount tabs in jsdom (one hidden via CSS); verify tab attributes cleanly.
    expect(screen.getAllByRole('tab', { name: 'Instructions' })[0]).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByRole('tab', { name: 'Contract' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('tab', { name: /Hints/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('tab', { name: 'Tutorial' }).length).toBeGreaterThan(0);

    // Edit editor draft as a guest
    const editors = screen.getAllByTestId('mock-monaco-editor') as HTMLTextAreaElement[];
    fireEvent.change(editors[0], { target: { value: 'export const ok = true;\n' } });
    expect(editors[0].value).toBe('export const ok = true;\n');

    // Click Stuck? -> switches to Hints tab without wiping user code
    fireEvent.click(screen.getByRole('button', { name: /Stuck\?/i }));
    await waitFor(() => {
      expect(screen.getAllByText('Inspect req.url before sending a 404.').length).toBeGreaterThan(0);
    });
    expect((screen.getAllByTestId('mock-monaco-editor')[0] as HTMLTextAreaElement).value).toBe('export const ok = true;\n');

    // Click Run -> passes preserved code draft and never wipes it
    fireEvent.click(screen.getAllByRole('button', { name: /^Run$/i })[0]);
    expect(onRun).toHaveBeenCalledWith({ 'src/server.ts': 'export const ok = true;\n' });
    expect((screen.getAllByTestId('mock-monaco-editor')[0] as HTMLTextAreaElement).value).toBe('export const ok = true;\n');

    // Verify failure output renders Sent / Expected / Actual and category label
    expect(screen.getAllByText('Tests failed').length).toBeGreaterThan(0);
    expect(screen.getAllByText('GET /health').length).toBeGreaterThan(0);
    expect(screen.getAllByText('200 OK').length).toBeGreaterThan(0);
    expect(screen.getAllByText('404 Not Found').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /^Folio$/i })).toBeInTheDocument();
  });

  it('ChallengeSplitWorkspace expands via Portal with strictly 2 Mac buttons (Minimize & Maximize/Restore, no Red close) and hides duplicate inline orbs', async () => {
    const outerNode = (
      <div className="space-y-4">
        <ChallengeSplitWorkspace
          draftStorageKey="test-mac-window"
          title="HTTP Server Challenge"
          instructionsMd="Return 200 OK"
          starterFiles={{ 'src/server.ts': 'export const ok = 1;\n' }}
          orbNodes={[
            { id: '1', label: 'Story', shortLabel: '1', status: 'completed' },
            { id: '2', label: 'Challenge', shortLabel: '2', status: 'active' },
          ]}
          runState={{ status: 'idle' }}
          onRun={vi.fn()}
          onSubmit={vi.fn()}
        />
      </div>
    );
    renderWithQuery(outerNode);

    const ws = screen.getByTestId('challenge-split-workspace');
    expect(ws).toHaveAttribute('data-window-mode', 'inline');
    // Only 2 window control buttons (Minimize + Maximize), NO duplicate inline orbs before expand
    const controls = screen.getByRole('group', { name: /Workspace window controls/i });
    expect(controls.querySelectorAll('button')).toHaveLength(2);
    expect(screen.queryByRole('navigation', { name: /Chapter steps/i })).not.toBeInTheDocument();

    // Click inside workspace expands to full-viewport Boot.dev portal directly under document.body
    fireEvent.click(ws);
    const expandedWs = screen.getByTestId('challenge-split-workspace');
    expect(expandedWs).toHaveAttribute('data-window-mode', 'fullscreen');
    expect(expandedWs.parentElement).toBe(document.body);
    expect(screen.getByRole('navigation', { name: /Chapter steps/i })).toBeInTheDocument();

    // Green button toggles directly back to inline
    fireEvent.click(screen.getByRole('button', { name: /Restore inline view/i }));
    expect(screen.getByTestId('challenge-split-workspace')).toHaveAttribute('data-window-mode', 'inline');

    // Re-expand and test Amber minimize -> rich minimized carousel + dock pill + sidebar-hover suppress -> Green restore fullscreen
    const suppressSpy = vi.fn();
    window.addEventListener('forge:suppress-sidebar-hover', suppressSpy);
    fireEvent.click(screen.getByTestId('challenge-split-workspace'));
    fireEvent.click(screen.getByRole('button', { name: /Minimize Challenge IDE/i }));
    expect(suppressSpy).toHaveBeenCalled();
    expect(screen.getByTestId('challenge-minimized-banner')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /Minimized workspace deck/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Go to slide 1:/i })).toHaveAttribute('aria-current', 'true');
    fireEvent.click(screen.getByRole('button', { name: /Next slide/i }));
    expect(screen.getByRole('button', { name: /Go to slide 2:/i })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByTestId('challenge-dock-pill')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Restore fullscreen IDE/i }));
    expect(screen.getByTestId('challenge-split-workspace')).toHaveAttribute('data-window-mode', 'fullscreen');
    window.removeEventListener('forge:suppress-sidebar-hover', suppressSpy);
  });

  it('routeNav helpers preserve route origin back target instead of dropping learners on /courses', () => {
    const fromRoute = buildRouteOriginState('backend', 'Backend Engineering');
    const backFromCourse = resolveCourseBackTarget({
      origin: readNavOrigin(fromRoute, ''),
      routeSlug: 'backend',
      routeTitle: 'Backend Engineering',
    });
    expect(backFromCourse.path).toBe('/routes/backend');
    expect(backFromCourse.label).toBe('Back to Backend Engineering');

    // Even without router state (e.g. reload on /course/slug/chapters), API routeSlug keeps back on /routes/backend
    const backAfterReload = resolveCourseBackTarget({
      origin: readNavOrigin(null, ''),
      routeSlug: 'backend',
      routeTitle: 'Backend Engineering',
    });
    expect(backAfterReload.path).toBe('/routes/backend');

    // Standalone course without route still falls back cleanly to /courses
    const standalone = resolveCourseBackTarget({
      origin: readNavOrigin(null, ''),
      routeSlug: null,
      routeTitle: null,
    });
    expect(standalone.path).toBe('/courses');

    // Chapter launched from route returns straight back to route; chapter launched from syllabus returns to syllabus
    const chFromRoute = resolveChapterBackTarget({
      origin: readNavOrigin(fromRoute, ''),
      coursePathSlug: 'backend-payments-foundations',
      courseTitle: 'Backend Payments Foundations',
      routeSlug: 'backend',
      routeTitle: 'Backend Engineering',
    });
    expect(chFromRoute.path).toBe('/routes/backend');
    expect(chFromRoute.label).toBe('Back to Backend Engineering');
  });

  it('FolioDrawer unifies Pattern Cards and Notes for free learners and enforces Pro gate only when admin switches to premium', async () => {
    (useAuth as any).mockReturnValue({ user: { id: 'u1' }, isAuthenticated: true });
    (routesService.getFolio as any).mockResolvedValueOnce({
      access: { mode: 'free', allowed: true, upgrade_required: false, has_paid_plan: false },
      cards: [
        {
          id: 'c1',
          slug: 'http-status',
          title: 'HTTP Status Semantics',
          topic_tag: 'http',
          summary_md: 'Use 201 for created resources.',
          code_snippet: 'res.writeHead(201);',
          unlocked: true,
        },
      ],
      courses: [
        { id: 'course-1', title: 'Backend Foundations', slug: 'backend-foundations', total_chapters: 3, notes_count: 1, completed_chapters: 1 },
      ],
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const firstRender = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <FolioDrawer open={true} onClose={vi.fn()} chapterId="ch-1" chapterTitle="Talking HTTP" courseId="course-1" />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByText('HTTP Status Semantics')).toBeInTheDocument();
    expect(screen.getByText('Free access')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Chapter Notes/i }));
    expect(await screen.findByDisplayValue('Existing note')).toBeInTheDocument();

    firstRender.unmount();

    // Now simulate admin switching Forge Folio to Premium-only for free learner
    (routesService.getFolio as any).mockResolvedValueOnce({
      access: { mode: 'premium', allowed: false, upgrade_required: true, has_paid_plan: false },
      cards: [],
      courses: [],
    });
    const qc2 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc2}>
        <MemoryRouter>
          <FolioDrawer open={true} onClose={vi.fn()} chapterId="ch-1" chapterTitle="Talking HTTP" courseId="course-1" />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const unlockBtn = await screen.findByRole('button', { name: /Upgrade to unlock Folio/i });
    fireEvent.click(unlockBtn);
    expect(mockOpenCheckout).toHaveBeenCalledTimes(1);
  });

  it('AuthGateDialog renders local draft safety note and invokes onClose cleanly', () => {
    const onClose = vi.fn();
    renderWithQuery(<AuthGateDialog open={true} onClose={onClose} />);

    expect(screen.getByText('Sign in to run code on the server')).toBeInTheDocument();
    expect(screen.getByText(/Code saved in browser storage/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Keep reading' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('ChallengeSplitWorkspace multi-lesson mode switches lessons, preserves per-lesson drafts, reveals reference diff, and saves inline Notes', async () => {
    (useAuth as any).mockReturnValue({ user: { id: 'u-1' }, isAuthenticated: true });
    const onRun = vi.fn();
    const onSubmit = vi.fn();
    const onRevealSolution = vi.fn().mockResolvedValue({
      'main.py': 'print("Hello Hero")\n',
    });

    renderWithQuery(
      <ChallengeSplitWorkspace
        draftStorageKey="test-multi-lesson"
        title="Python Greeting Lab"
        chapterId="ch-py-1"
        chapterTitle="First Print"
        language="python"
        lessons={[
          {
            id: 'l1',
            title: 'Say Hi',
            concept_tag: 'Print',
            doc_md: 'Use `print("Hello Hero")` to show text.',
            short_docs_md: '## Cheat Sheet\n- `print()` writes a line.',
            assignment_md: 'Print `Hello Hero`!',
            hints: ['Check quotes around Hello Hero.'],
            starter_files: { 'main.py': 'print("")\n' },
            has_solution: true,
          },
          {
            id: 'l2',
            title: 'Add Coins',
            concept_tag: 'Math',
            doc_md: 'Return `a + b` from `add_coins`.',
            assignment_md: 'Finish `add_coins(a, b)`.',
            starter_files: { 'main.py': 'def add_coins(a, b):\n    return 0\n' },
            has_solution: true,
          },
        ]}
        passedLessonIds={['l1']}
        onRevealSolution={onRevealSolution}
        onRun={onRun}
        onSubmit={onSubmit}
      />
    );

    // Multi-lesson switcher renders L1 & L2 with passed progress counter
    expect(screen.getByText('1/2 passed')).toBeInTheDocument();
    expect(screen.getAllByText('Lesson 1 of 2 · Print').length).toBeGreaterThan(0);

    // Edit L1 draft
    const l1Editors = screen.getAllByTestId('mock-monaco-editor') as HTMLTextAreaElement[];
    fireEvent.change(l1Editors[0], { target: { value: 'print("My L1 edit")\n' } });

    // Switch to L2 via Lesson button
    fireEvent.click(screen.getByRole('button', { name: 'L2' }));
    await waitFor(() => {
      expect(screen.getAllByText('Lesson 2 of 2 · Math').length).toBeGreaterThan(0);
    });
    expect((screen.getAllByTestId('mock-monaco-editor')[0] as HTMLTextAreaElement).value).toContain('def add_coins');

    // Run passes lesson ID ('l2')
    fireEvent.click(screen.getAllByRole('button', { name: /^Run$/i })[0]);
    expect(onRun).toHaveBeenCalledWith(
      { 'main.py': 'def add_coins(a, b):\n    return 0\n' },
      'l2'
    );

    // Switch back to L1 -> edits preserved AND Short Docs + Notes + Solution diff work cleanly
    fireEvent.click(screen.getByRole('button', { name: 'L1' }));
    await waitFor(() => {
      expect((screen.getAllByTestId('mock-monaco-editor')[0] as HTMLTextAreaElement).value).toBe('print("My L1 edit")\n');
    });

    fireEvent.click(screen.getAllByRole('tab', { name: 'Short Docs' })[0]);
    expect(screen.getAllByText(/Cheat Sheet/i).length).toBeGreaterThan(0);

    fireEvent.click(screen.getAllByRole('tab', { name: 'Notes' })[0]);
    const notesBoxes = await screen.findAllByLabelText('Chapter study notes');
    expect((notesBoxes[0] as HTMLTextAreaElement).value).toBe('Existing note');
    fireEvent.change(notesBoxes[0], { target: { value: 'Remember quotes!' } });
    fireEvent.click(screen.getAllByRole('button', { name: /Save notes/i })[0]);
    await waitFor(() => {
      expect(mockSaveChapterNotes).toHaveBeenCalledWith('ch-py-1', 'Remember quotes!');
    });

    fireEvent.click(screen.getAllByRole('button', { name: /^Solution$/i })[0]);
    await waitFor(() => {
      expect(onRevealSolution).toHaveBeenCalledWith('l1');
      expect(screen.getAllByTestId('mock-monaco-diff').length).toBeGreaterThan(0);
    });

    // Switch back to Instructions tab and confirm DocSection tools dock right above the tabs cleanly without truncated title
    fireEvent.click(screen.getAllByRole('tab', { name: 'Instructions' })[0]);
    await waitFor(() => {
      const dock = screen.getByTestId('challenge-doc-tools-dock');
      const bar = dock.querySelector('[data-testid="study-guide-bar"]');
      expect(bar).not.toBeNull();
      expect(bar?.textContent || '').not.toContain('Py Print');
      expect(dock.querySelector('button[aria-label="Copy lesson guide"]')).not.toBeNull();
    });
  });

  it('ChallengeSplitWorkspace respects modular workspaceConfig unit_label=Chapter and ProjectStageStep reuses it for multi-chapter stages', async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: { id: 'u-1', full_name: 'Maya' },
      isAuthenticated: true,
    } as any);
    vi.mocked(buildHavenService.getWorkspace).mockResolvedValue({
      workspace: {
        id: 'prog-1',
        slug: 'python-cli-service-builder',
        challenge: {
          id: 'prog-1',
          slug: 'python-cli-service-builder',
          title: 'RoboPet Builder',
          difficulty: 'beginner',
          status: 'active',
          languages: [{ language: 'python' }],
          stages: [
            {
              id: 'stage-uuid-1',
              stage_number: 1,
              title: 'Stage 1 Multi-Chapter',
              starter_files: { 'main.py': 'print(0)\n' },
              workspace_config: {
                unit_label: 'Chapter',
                show_notes_tab: false,
                submit_label: 'Verify Chapter',
              },
              passed_lessons: ['s1-c1'],
              lessons: [
                {
                  id: 's1-c1',
                  title: 'Setup Greeter',
                  doc_md: '### Chapter 1 Setup',
                  starter_files: { 'main.py': 'print("c1")\n' },
                },
                {
                  id: 's1-c2',
                  title: 'Count Coins',
                  doc_md: '### Chapter 2 Coins',
                  starter_files: { 'main.py': 'print("c2")\n' },
                },
              ],
            },
          ],
        },
        enrollment: {
          id: 'enr-1',
          status: 'in_progress',
          language: 'python',
          build_mode: 'editor',
          current_stage: 1,
          completed_stages: [],
        },
      },
    } as any);
    vi.mocked(buildHavenService.submitEditorStage).mockResolvedValue({
      attempt: {},
      status: 'passed',
      output: 'OK',
      failure_category: null,
      feedback: { summary: 'Passed!' },
      metrics: {},
      stage_version: 1,
      failed_attempts: 0,
      solution_available: true,
      enrollment: null,
      lesson_id: 's1-c2',
      passed_lessons: ['s1-c1', 's1-c2'],
      all_lessons_passed: true,
    });

    const onPassed = vi.fn();
    const localQc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter>
        <QueryClientProvider client={localQc}>
          <ProjectStageStep
            chapterId="ch-stage-3"
            programSlug="python-cli-service-builder"
            stageNumber={1}
            language="python"
            isCompleted={false}
            onPassed={onPassed}
          />
        </QueryClientProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText('Chapter 1 of 2').length).toBeGreaterThan(0);
      expect(screen.getAllByRole('heading', { name: 'Setup Greeter' }).length).toBeGreaterThan(0);
    });
    expect(screen.getByRole('button', { name: 'Ch2' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Notes' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Verify Chapter/i }).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Ch2' }));
    await waitFor(() => {
      expect(screen.getAllByText('Chapter 2 of 2').length).toBeGreaterThan(0);
      expect(screen.getAllByRole('heading', { name: 'Count Coins' }).length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getAllByRole('button', { name: /Verify Chapter/i })[0]);
    await waitFor(() => {
      expect(buildHavenService.submitEditorStage).toHaveBeenCalledWith(
        'enr-1',
        'stage-uuid-1',
        { 'main.py': 'print("c2")\n' },
        'submit',
        's1-c2'
      );
      expect(onPassed).toHaveBeenCalledTimes(1);
    });
  });

  it('randomUuid falls back safely to a valid v4 UUID when crypto.randomUUID is unavailable', () => {
    const origDesc = Object.getOwnPropertyDescriptor(globalThis.crypto, 'randomUUID');
    Object.defineProperty(globalThis.crypto, 'randomUUID', {
      value: undefined,
      configurable: true,
    });
    try {
      const id = randomUuid();
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    } finally {
      if (origDesc) {
        Object.defineProperty(globalThis.crypto, 'randomUUID', origDesc);
      }
    }
  });
});
