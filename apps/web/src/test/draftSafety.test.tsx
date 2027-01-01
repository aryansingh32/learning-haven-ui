import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { readDraft, setStorageOwner, writeDraft } from '@/lib/userStorage';

const apiGet = vi.fn();
const apiPost = vi.fn();
vi.mock('@/services/api.svc', () => ({
  api: { get: (...a: unknown[]) => apiGet(...a), post: (...a: unknown[]) => apiPost(...a), put: vi.fn() },
}));

let currentUser = { id: 'user-b', email: 'b@example.com', full_name: 'Bee' };
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: currentUser, isAuthenticated: true }) }));
vi.mock('@/hooks/usePageCms', () => ({ usePageCms: (_: string, d: unknown) => ({ content: d }) }));
vi.mock('@/features/checkout/CheckoutProvider', () => ({ useCheckout: () => ({ open: vi.fn() }) }));

const fetchNotes = vi.fn();
vi.mock('@/data/notebook', () => ({ fetchChapterNotes: () => fetchNotes(), saveChapterNotes: vi.fn() }));
vi.mock('@/features/learning/api/routes.service', () => ({
  routesService: { getFolio: vi.fn().mockResolvedValue({ cards: [], courses: [] }) },
}));

const fetchMeta = vi.fn();
const startAttempt = vi.fn();
vi.mock('@/data/testSeries', () => ({
  fetchTestMeta: () => fetchMeta(),
  startTestAttempt: () => startAttempt(),
  saveAnswer: vi.fn().mockResolvedValue({ status: 'visited' }),
  submitTestAttempt: vi.fn(),
  fetchAttempt: vi.fn(),
}));

const channelOn = vi.fn();
vi.mock('@/lib/supabase', () => {
  const channel = { on: (...a: unknown[]) => { channelOn(...a); return channel; }, subscribe: () => channel };
  return { supabase: { channel: () => channel, removeChannel: vi.fn() } };
});
vi.mock('@/lib/tracker', () => ({ tracker: { track: vi.fn(), trackPageView: vi.fn(), trackTimeOnPage: vi.fn() } }));
vi.mock('@/features/apprenticeship/api/apprenticeship.service', () => ({
  apprenticeshipService: {
    getProjectWorkspace: vi.fn().mockResolvedValue({
      workspace: { project: { title: 'P' }, progress: { enrollment_id: 'e1' } },
    }),
    getGithubStatus: vi.fn().mockResolvedValue({ connected: true }),
    getEnrollment: vi.fn().mockResolvedValue({}),
    getMySubmissions: vi.fn().mockResolvedValue({ submissions: [{ id: 's1' }] }),
    getSubmissionStages: vi.fn().mockResolvedValue({ stages: [] }),
    getCommunityPosts: vi.fn(),
  },
}));

import ResumePage from '@/pages/ResumePage';
import CBTTestPage from '@/pages/testseries/CBTTestPage';
import WorkspacePage from '@/pages/WorkspacePage';
import { FolioDrawer } from '@/features/learning/components/SpellbookDrawer';
import { NotesModal } from '@/components/NotesModal';

function mount(ui: React.ReactElement, path = '/', route = '/') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={route} element={ui} />
          <Route path="/folio" element={<p>folio page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
});

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  apiPost.mockResolvedValue({});
  currentUser = { id: 'user-b', email: 'b@example.com', full_name: 'Bee' };
  setStorageOwner(currentUser.id);
});

describe('per-account drafts', () => {
  it('hands a guest draft to one account only', () => {
    setStorageOwner(null);
    writeDraft('code', 'guest work');
    setStorageOwner('a');
    expect(readDraft('code')).toBe('guest work');
    setStorageOwner('b');
    expect(readDraft('code')).toBeNull();
    setStorageOwner(null);
    expect(readDraft('code')).toBeNull();
  });
});

describe('ResumePage', () => {
  it('does not save anything when the saved resume fails to load', async () => {
    writeDraft('forge_resume', JSON.stringify({ personalInfo: { fullName: 'Old' } }));
    apiGet.mockRejectedValue(new Error('offline'));
    mount(<ResumePage />);
    expect(await screen.findByText(/could not be loaded/i, undefined, { timeout: 5000 })).toBeInTheDocument();
    await wait(1700);
    expect(apiPost).not.toHaveBeenCalled();
  }, 15000);

  it("never uploads another person's browser resume", async () => {
    localStorage.setItem('dsa_os_resume_v2', JSON.stringify({ personalInfo: { fullName: 'Ay', email: 'a@example.com' } }));
    apiGet.mockResolvedValue({ resume: null });
    mount(<ResumePage />);
    await waitFor(() => expect(apiPost).toHaveBeenCalled(), { timeout: 4000 });
    expect(JSON.stringify(apiPost.mock.calls)).not.toContain('a@example.com');
  }, 15000);

  it('keeps edits the server never received', async () => {
    const draft = { personalInfo: { fullName: 'Unsynced Bee', email: 'b@example.com' }, experience: [], projects: [], education: [], certificates: [], languages: [], references: [], skills: {} };
    writeDraft('forge_resume', JSON.stringify(draft));
    writeDraft('forge_resume_unsynced', '1');
    apiGet.mockResolvedValue({ resume: { personalInfo: { fullName: 'Stale' } } });
    mount(<ResumePage />);
    await waitFor(() => expect(apiPost).toHaveBeenCalled(), { timeout: 4000 });
    expect(JSON.stringify(apiPost.mock.calls.at(-1))).toContain('Unsynced Bee');
  }, 15000);
});

describe('Folio drawer', () => {
  it('cannot save over a note that failed to load', async () => {
    fetchNotes.mockRejectedValue(new Error('offline'));
    mount(<FolioDrawer open onClose={vi.fn()} initialTab="notes" chapterId="c1" />);
    expect(await screen.findByText(/could not be loaded/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /save notes/i, hidden: true })).toBeDisabled();
  });

  it('opens the full folio', async () => {
    mount(<FolioDrawer open onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: /full folio/i, hidden: true }));
    expect(await screen.findByText('folio page')).toBeInTheDocument();
  });
});

describe('NotesModal', () => {
  it('keeps what was saved', async () => {
    const props = { onOpenChange: vi.fn(), problemId: 'p1', problemTitle: 'Two Sum' };
    const first = mount(<NotesModal open {...props} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'use a map' } });
    fireEvent.click(screen.getByRole('button', { name: /save notes/i }));
    first.unmount();
    mount(<NotesModal open {...props} />);
    expect(screen.getByRole('textbox')).toHaveValue('use a map');
  });
});

describe('CBTTestPage', () => {
  it('moves from instructions into the test without breaking hook order', async () => {
    fetchMeta.mockResolvedValue({ title: 'Mock 1', durationSeconds: 600, questionCount: 1 });
    startAttempt.mockResolvedValue({
      status: 'in_progress', attemptId: 'at1', answers: [], test: { title: 'Mock 1' },
      expiresAt: new Date(Date.now() + 600000).toISOString(),
      questions: [{ id: 'q1', body: 'What is 2+2?', questionType: 'nat', marks: 1, negativeMarks: 0 }],
    });
    mount(<CBTTestPage />, '/t/1', '/t/:testId');
    fireEvent.click(await screen.findByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /begin test/i }));
    expect(await screen.findByText('What is 2+2?')).toBeInTheDocument();
  });
});

describe('WorkspacePage', () => {
  it('registers broadcast handlers the realtime client can call', async () => {
    mount(<WorkspacePage />, '/w/p1', '/w/:projectId');
    fireEvent.mouseDown(await screen.findByRole('tab', { name: 'Tests' }), { button: 0 });
    await waitFor(() => expect(channelOn).toHaveBeenCalled());
    expect(channelOn).toHaveBeenCalledWith('broadcast', { event: 'stage_result' }, expect.any(Function));
    expect(channelOn).toHaveBeenCalledWith('broadcast', { event: 'verification_complete' }, expect.any(Function));
  });
});
