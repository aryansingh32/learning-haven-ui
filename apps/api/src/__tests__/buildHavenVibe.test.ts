/**
 * Integration-style tests for BuildHavenService.submitVibeStage — the
 * orchestration layer around the real Playwright engine (tested separately,
 * with a real browser, in vibeVerifier.test.ts). Here we mock Supabase and
 * the verification engine itself to exercise the decision logic: ownership,
 * rate limiting, stage/enrollment validation, and progress advancement.
 */
import { createSupabaseChainMock } from './helpers/supabaseChainMock';

const { supabase: supabaseMock, mockNextResponse, calls } = createSupabaseChainMock();

// Add `.is()` support locally without modifying shared test helper.
const originalFrom = supabaseMock.from.bind(supabaseMock);
supabaseMock.from = (table: string) => {
  const builder = originalFrom(table);
  builder.is = (...args: unknown[]) => {
    calls.push({ table, method: 'is', args });
    return builder;
  };
  return builder;
};

const mockPoolQuery = jest.fn();
jest.mock('../config/database', () => ({
  supabase: supabaseMock,
  pool: { query: (...args: unknown[]) => mockPoolQuery(...args), connect: jest.fn(), on: jest.fn() },
}));

const mockCheckEntitlement = jest.fn();
jest.mock('../modules/entitlements/entitlements.service', () => ({
  EntitlementsService: {
    checkEntitlement: (...args: unknown[]) => mockCheckEntitlement(...args),
  },
}));

const mockRunVibeVerification = jest.fn();
jest.mock('../modules/build-haven/vibeVerifier', () => {
  const actual = jest.requireActual('../modules/build-haven/vibeVerifier');
  return {
    ...actual,
    runVibeVerification: (...args: unknown[]) => mockRunVibeVerification(...args),
  };
});

import { BuildHavenService } from '../modules/build-haven/service';

const USER_ID = '00000000-0000-0000-0000-000000000001';
const OTHER_USER_ID = '00000000-0000-0000-0000-000000000099';
const ENROLLMENT_ID = 'enrollment-1';
const STAGE_ID = 'stage-1';
const PROGRAM_ID = 'program-1';

function baseEnrollment(overrides: Record<string, unknown> = {}) {
  return {
    id: ENROLLMENT_ID,
    user_id: USER_ID,
    program_id: PROGRAM_ID,
    build_mode: 'vibe',
    current_stage: 2,
    completed_stages: [1],
    total_stages: 3,
    ...overrides,
  };
}

function baseStage(overrides: Record<string, unknown> = {}) {
  return {
    id: STAGE_ID,
    program_id: PROGRAM_ID,
    stage_number: 2,
    verification_type: 'contract',
    acceptance_contract: { journeys: [{ id: 'j1', label: 'Journey 1', public: true, steps: [] }] },
    ...overrides,
  };
}

/** Queue the standard happy-path sequence up through the stage lookup. */
function queueThroughStageLookup(opts: { enrollment?: Record<string, unknown>; stage?: Record<string, unknown> } = {}) {
  mockNextResponse({ data: opts.enrollment ?? baseEnrollment() }); // enrollment select
  mockNextResponse({ count: 0 }); // rate limit count
  mockNextResponse({ data: opts.stage ?? baseStage() }); // stage select
}

beforeEach(() => {
  jest.clearAllMocks();
  calls.length = 0;
  mockPoolQuery.mockReset();
  mockPoolQuery.mockResolvedValue({ rows: [] });
  (global as any).fetch = jest.fn();
});

describe('submitVibeStage — validation', () => {
  it('throws with 403 when the enrollment belongs to a different user', async () => {
    mockNextResponse({ data: baseEnrollment({ user_id: OTHER_USER_ID }) });

    await expect(
      BuildHavenService.submitVibeStage({
        enrollmentId: ENROLLMENT_ID,
        stageId: STAGE_ID,
        userId: USER_ID,
        submissionSource: 'live_url',
        submissionRef: 'https://app.example.com',
      })
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('throws when the enrollment does not exist', async () => {
    mockNextResponse({ data: null });

    await expect(
      BuildHavenService.submitVibeStage({
        enrollmentId: ENROLLMENT_ID,
        stageId: STAGE_ID,
        userId: USER_ID,
        submissionSource: 'live_url',
        submissionRef: 'https://app.example.com',
      })
    ).rejects.toThrow('Enrollment not found');
  });

  it('throws when the enrollment is traditional-mode, not vibe', async () => {
    mockNextResponse({ data: baseEnrollment({ build_mode: 'traditional' }) });

    await expect(
      BuildHavenService.submitVibeStage({
        enrollmentId: ENROLLMENT_ID,
        stageId: STAGE_ID,
        userId: USER_ID,
        submissionSource: 'live_url',
        submissionRef: 'https://app.example.com',
      })
    ).rejects.toThrow('not in vibe mode');
  });

  it('throws when the enrollment has hit the hourly rate limit', async () => {
    mockNextResponse({ data: baseEnrollment() });
    mockNextResponse({ count: 20 }); // at the cap

    await expect(
      BuildHavenService.submitVibeStage({
        enrollmentId: ENROLLMENT_ID,
        stageId: STAGE_ID,
        userId: USER_ID,
        submissionSource: 'live_url',
        submissionRef: 'https://app.example.com',
      })
    ).rejects.toThrow('Rate limit exceeded');
  });

  it('throws when the stage does not exist', async () => {
    mockNextResponse({ data: baseEnrollment() });
    mockNextResponse({ count: 0 });
    mockNextResponse({ data: null });

    await expect(
      BuildHavenService.submitVibeStage({
        enrollmentId: ENROLLMENT_ID,
        stageId: STAGE_ID,
        userId: USER_ID,
        submissionSource: 'live_url',
        submissionRef: 'https://app.example.com',
      })
    ).rejects.toThrow('Stage not found');
  });

  it('throws when the stage belongs to a different program than the enrollment', async () => {
    queueThroughStageLookup({ stage: baseStage({ program_id: 'some-other-program' }) });

    await expect(
      BuildHavenService.submitVibeStage({
        enrollmentId: ENROLLMENT_ID,
        stageId: STAGE_ID,
        userId: USER_ID,
        submissionSource: 'live_url',
        submissionRef: 'https://app.example.com',
      })
    ).rejects.toThrow('does not belong to this enrollment');
  });

  it('throws when the stage is a traditional docker_test stage, not a contract stage', async () => {
    queueThroughStageLookup({ stage: baseStage({ verification_type: 'docker_test' }) });

    await expect(
      BuildHavenService.submitVibeStage({
        enrollmentId: ENROLLMENT_ID,
        stageId: STAGE_ID,
        userId: USER_ID,
        submissionSource: 'live_url',
        submissionRef: 'https://app.example.com',
      })
    ).rejects.toThrow('not a vibe/contract stage');
  });

  it('throws when submitting for a stage that is not the enrollment\'s current stage', async () => {
    queueThroughStageLookup({ stage: baseStage({ stage_number: 1 }) });

    await expect(
      BuildHavenService.submitVibeStage({
        enrollmentId: ENROLLMENT_ID,
        stageId: STAGE_ID,
        userId: USER_ID,
        submissionSource: 'live_url',
        submissionRef: 'https://app.example.com',
      })
    ).rejects.toThrow('only submit your current stage');
  });
});

describe('submitVibeStage — live_url happy paths', () => {
  it('advances enrollment progress when the engine returns verdict "passed"', async () => {
    queueThroughStageLookup();
    mockRunVibeVerification.mockResolvedValueOnce({
      verdict: 'passed',
      gates_passed: 1,
      gates_total: 1,
      score_pct: 100,
      gate_results: [{ journeyId: 'j1', label: 'Journey 1', passed: true, steps_passed: 3, steps_total: 3 }],
      logs_tail: 'ok',
      duration_ms: 1200,
      submission_source: 'live_url',
      submission_ref: 'https://app.example.com',
    });
    mockNextResponse({ count: 0 }); // build_stage_results count
    mockNextResponse({ data: null }); // build_stage_results insert
    mockPoolQuery.mockResolvedValueOnce({ rows: [{ id: ENROLLMENT_ID, current_stage: 3, completed_stages: [1, 2] }] });

    const result = await BuildHavenService.submitVibeStage({
      enrollmentId: ENROLLMENT_ID,
      stageId: STAGE_ID,
      userId: USER_ID,
      submissionSource: 'live_url',
      submissionRef: 'https://app.example.com',
    });

    expect(result.verdict).toBe('passed');
    expect(mockRunVibeVerification).toHaveBeenCalledWith(
      expect.objectContaining({ submissionRef: 'https://app.example.com' })
    );
    expect(mockPoolQuery).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE public.build_enrollments'),
      [ENROLLMENT_ID, 2]
    );
  });

  it('does not advance progress when the engine returns verdict "failed"', async () => {
    queueThroughStageLookup();
    mockRunVibeVerification.mockResolvedValueOnce({
      verdict: 'failed',
      gates_passed: 0,
      gates_total: 1,
      score_pct: 0,
      gate_results: [{ journeyId: 'j1', label: 'Journey 1', passed: false, steps_passed: 0, steps_total: 3, failure_reason: 'nope' }],
      logs_tail: 'failed',
      duration_ms: 900,
      submission_source: 'live_url',
      submission_ref: 'https://app.example.com',
    });
    mockNextResponse({ count: 2 }); // build_stage_results count
    mockNextResponse({ data: null }); // build_stage_results insert
    mockNextResponse({ data: null }); // build_enrollments update (last_push_at only)

    const result = await BuildHavenService.submitVibeStage({
      enrollmentId: ENROLLMENT_ID,
      stageId: STAGE_ID,
      userId: USER_ID,
      submissionSource: 'live_url',
      submissionRef: 'https://app.example.com',
    });

    expect(result.verdict).toBe('failed');
    expect(mockPoolQuery).not.toHaveBeenCalled();
  });

  it('propagates a SubmissionUrlError from the engine (private/invalid URL) without swallowing it', async () => {
    queueThroughStageLookup();
    const { SubmissionUrlError } = jest.requireActual('../modules/build-haven/vibeVerifier');
    mockRunVibeVerification.mockRejectedValueOnce(new SubmissionUrlError('bad url'));

    await expect(
      BuildHavenService.submitVibeStage({
        enrollmentId: ENROLLMENT_ID,
        stageId: STAGE_ID,
        userId: USER_ID,
        submissionSource: 'live_url',
        submissionRef: 'http://localhost:3000',
      })
    ).rejects.toThrow('bad url');
  });
});

describe('submitVibeStage — github_push', () => {
  it('returns and persists "pending_review" (not a silent pass or fake fail) for a real public repo', async () => {
    queueThroughStageLookup();
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ private: false }),
    });
    mockNextResponse({ count: 0 });
    mockNextResponse({ data: null });
    mockNextResponse({ data: null }); // last_push_at update — pending_review must not advance progress

    const result = await BuildHavenService.submitVibeStage({
      enrollmentId: ENROLLMENT_ID,
      stageId: STAGE_ID,
      userId: USER_ID,
      submissionSource: 'github_push',
      submissionRef: 'https://github.com/octocat/hello-world',
    });

    expect(result.verdict).toBe('pending_review');
    expect(mockPoolQuery).not.toHaveBeenCalled();
    const insertCall = calls.find((c) => c.table === 'build_stage_results' && c.method === 'insert');
    expect(insertCall?.args[0]).toMatchObject({ status: 'pending_review' });
  });

  it('rejects concurrent submissions for the same enrollment with 429', async () => {
    let releaseRun!: () => void;
    const gatePromise = new Promise<void>((resolve) => { releaseRun = resolve; });

    // First call queues up through stage lookup and blocks inside runVibeVerification
    queueThroughStageLookup();
    mockRunVibeVerification.mockImplementationOnce(async () => {
      await gatePromise;
      return {
        verdict: 'failed',
        gates_passed: 0,
        gates_total: 1,
        score_pct: 0,
        gate_results: [],
        logs_tail: 'done',
        duration_ms: 10,
        submission_source: 'live_url',
        submission_ref: 'https://app.example.com',
      };
    });

    const firstPromise = BuildHavenService.submitVibeStage({
      enrollmentId: ENROLLMENT_ID,
      stageId: STAGE_ID,
      userId: USER_ID,
      submissionSource: 'live_url',
      submissionRef: 'https://app.example.com',
    });

    // Wait a tick so the first call acquires the in-flight lock
    await new Promise((r) => setImmediate(r));

    // Second call checks enrollment ownership, then hits the in-flight guard
    mockNextResponse({ data: baseEnrollment() });
    await expect(
      BuildHavenService.submitVibeStage({
        enrollmentId: ENROLLMENT_ID,
        stageId: STAGE_ID,
        userId: USER_ID,
        submissionSource: 'live_url',
        submissionRef: 'https://app.example.com',
      })
    ).rejects.toMatchObject({ statusCode: 429 });

    mockNextResponse({ count: 0 });
    mockNextResponse({ data: null });
    mockNextResponse({ data: null });
    releaseRun();
    await firstPromise;
  });

  it('returns "failed" for a repo GitHub reports as not found', async () => {
    queueThroughStageLookup();
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) });
    mockNextResponse({ count: 0 });
    mockNextResponse({ data: null });
    mockNextResponse({ data: null });

    const result = await BuildHavenService.submitVibeStage({
      enrollmentId: ENROLLMENT_ID,
      stageId: STAGE_ID,
      userId: USER_ID,
      submissionSource: 'github_push',
      submissionRef: 'https://github.com/octocat/does-not-exist',
    });

    expect(result.verdict).toBe('failed');
    expect(result.gate_results[0].failure_reason).toMatch(/not found/i);
  });

  it('rejects a non-GitHub URL before making any network call', async () => {
    queueThroughStageLookup();
    mockNextResponse({ count: 0 });
    mockNextResponse({ data: null });
    mockNextResponse({ data: null });

    const result = await BuildHavenService.submitVibeStage({
      enrollmentId: ENROLLMENT_ID,
      stageId: STAGE_ID,
      userId: USER_ID,
      submissionSource: 'github_push',
      submissionRef: 'https://gitlab.com/octocat/hello-world',
    });

    expect(result.verdict).toBe('failed');
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe('BuildHavenService security & correctness fixes', () => {
  it('getChallengeBySlug uses explicit public stage columns and strips non-public journeys & admin_only steps', async () => {
    mockNextResponse({ data: { id: PROGRAM_ID, slug: 'redis', title: 'Redis' } }); // program
    mockNextResponse({
      data: [
        {
          id: STAGE_ID,
          stage_number: 1,
          title: 'Stage 1',
          acceptance_contract: {
            journeys: [
              {
                id: 'pub',
                label: 'Public',
                public: true,
                steps: [
                  { action: 'goto', target: '/' },
                  { action: 'expect_visible', target: '#secret-check', admin_only: true },
                ],
              },
              { id: 'priv', label: 'Hidden', public: false, steps: [{ action: 'goto', target: '/hidden' }] },
            ],
          },
        },
      ],
    }); // stages
    mockNextResponse({ data: [] }); // languages

    const challenge = await BuildHavenService.getChallengeBySlug('redis');
    const stageSelect = calls.find((c) => c.table === 'build_stages' && c.method === 'select');
    const cols = String(stageSelect?.args[0]);
    expect(cols).not.toBe('*');
    expect(cols).not.toContain('test_command');
    expect(cols).not.toContain('docker_test_image');
    expect(cols).not.toContain('expected_exit_code');
    expect(cols).not.toContain('success_criteria');
    expect(cols).not.toContain('randomization_config');

    expect(challenge?.stages[0].acceptance_contract.journeys).toHaveLength(1);
    expect(challenge?.stages[0].acceptance_contract.journeys?.[0].steps).toHaveLength(1);
  });

  it('getWorkspace strips webhook_secret and omits inline screenshots from older attempts', async () => {
    mockNextResponse({ data: { id: PROGRAM_ID, slug: 'redis', title: 'Redis' } });
    mockNextResponse({ data: [] }); // stages
    mockNextResponse({ data: [] }); // languages
    mockNextResponse({
      data: [{ id: ENROLLMENT_ID, user_id: USER_ID, program_id: PROGRAM_ID, webhook_secret: 'shh' }],
    });
    mockNextResponse({
      data: [
        {
          id: 'att-latest',
          structured_feedback: { gate_results: [{ screenshot_url: 'data:image/jpeg;base64,NEW' }] },
        },
        {
          id: 'att-old',
          structured_feedback: { gate_results: [{ screenshot_url: 'data:image/jpeg;base64,OLD' }] },
        },
      ],
    });

    const workspace = await BuildHavenService.getWorkspace(USER_ID, 'redis');
    expect((workspace?.enrollment as any)?.webhook_secret).toBeUndefined();
    expect(workspace?.attempts[0].structured_feedback.gate_results[0].screenshot_url).toBe('data:image/jpeg;base64,NEW');
    expect(workspace?.attempts[1].structured_feedback.gate_results[0].screenshot_url).toBeNull();
  });

  it('getLeaderboard omits email select and falls back to Builder <shortId>', async () => {
    mockNextResponse({
      data: [
        { user_id: 'abcdef123456', language: 'python', completed_stages: [1], progress_percentage: 50, current_stage: 2, status: 'in_progress' },
      ],
    });
    mockNextResponse({ data: [{ id: 'abcdef123456', full_name: null }] });
    mockNextResponse({ data: [] });

    const rows = await BuildHavenService.getLeaderboard(PROGRAM_ID);
    const userSelect = calls.find((c) => c.table === 'users' && c.method === 'select');
    expect(String(userSelect?.args[0])).not.toContain('email');
    expect(rows[0].display_name).toBe('Builder abcdef');
  });

  it('generateProgressBadgeSvg escapes XML, uses completed_stages.length, and falls back to github username', async () => {
    mockNextResponse({ data: null }); // learner_portfolios miss
    mockNextResponse({ data: { user_id: USER_ID } }); // apprenticeship_github_connections hit
    mockNextResponse({ data: { id: PROGRAM_ID, title: 'A <B> & "C"', total_projects: 4 } });
    mockNextResponse({ data: { completed_stages: [1, 2], status: 'in_progress' } });

    const svg = await BuildHavenService.generateProgressBadgeSvg('octo_cat', 'build-redis', 'python');
    expect(svg).toContain('A &lt;B&gt; &amp; &quot;C&quot;');
    expect(svg).toContain('2/4 stages');
    expect(svg).toContain('@octo_cat');
    expect(await BuildHavenService.generateProgressBadgeSvg('<script>', 'build-redis')).toBeNull();
  });

  it('getAnalytics excludes pending_review from pass_rate denominator', async () => {
    mockNextResponse({
      data: [{ id: ENROLLMENT_ID, progress_percentage: 50, status: 'in_progress', last_push_at: null }],
    });
    mockNextResponse({
      data: [
        { id: 'r1', enrollment_id: ENROLLMENT_ID, stage_id: STAGE_ID, status: 'passed', execution_time_ms: 100, build_stages: { stage_number: 1, title: 'S1' } },
        { id: 'r2', enrollment_id: ENROLLMENT_ID, stage_id: STAGE_ID, status: 'pending_review', execution_time_ms: 50, build_stages: { stage_number: 1, title: 'S1' } },
      ],
    });

    const analytics = await BuildHavenService.getAnalytics(PROGRAM_ID);
    expect(analytics.stageStats[0]).toMatchObject({ attempts: 1, passed: 1, pending_review: 1, pass_rate: 100 });
  });

  it('startChallenge skips entitlement check for free challenges and enforces 403 for new paid enrollment', async () => {
    // Free challenge
    mockNextResponse({ data: { id: PROGRAM_ID, slug: 'free-ch', is_free: true, available_modes: ['vibe'] } });
    mockNextResponse({ data: [{ id: 's1' }] });
    mockNextResponse({ data: [{ language: 'python', starter_repo_url: 'https://github.com/org/repo' }] });
    mockNextResponse({ data: null }); // existing enrollment
    mockPoolQuery.mockResolvedValueOnce({ rows: [{ id: ENROLLMENT_ID, build_mode: 'vibe', webhook_secret: 'nope' }] });

    const freeStart = await BuildHavenService.startChallenge(USER_ID, 'free-ch', 'python', 'vibe');
    expect(mockCheckEntitlement).not.toHaveBeenCalled();
    expect((freeStart.enrollment as any).webhook_secret).toBeUndefined();

    // Paid challenge denied
    mockNextResponse({ data: { id: PROGRAM_ID, slug: 'paid-ch', is_free: false, available_modes: ['vibe'] } });
    mockNextResponse({ data: [{ id: 's1' }] });
    mockNextResponse({ data: [{ language: 'python', starter_repo_url: 'https://github.com/org/repo' }] });
    mockNextResponse({ data: null }); // existing enrollment
    mockNextResponse({ count: 0 }); // active enrollment count for challenge
    mockCheckEntitlement.mockResolvedValueOnce({
      allowed: false,
      reason: 'Plan limit of 1 reached for Challenges',
      limit: 1,
      used: 1,
      remaining: 0,
      upgradeRequiredPlan: 'pro',
    });

    await expect(BuildHavenService.startChallenge(USER_ID, 'paid-ch', 'python', 'vibe')).rejects.toMatchObject({
      statusCode: 403,
      code: 'ENTITLEMENT_DENIED',
    });
  });

  it('startChallenge updates stale build_mode when switching modes on an existing enrollment', async () => {
    mockNextResponse({ data: { id: PROGRAM_ID, slug: 'ch', is_free: true, available_modes: ['traditional', 'vibe'] } });
    mockNextResponse({ data: [{ id: 's1' }] });
    mockNextResponse({ data: [{ language: 'python', starter_repo_url: 'https://github.com/org/repo' }] });
    mockNextResponse({
      data: { id: ENROLLMENT_ID, build_mode: 'traditional', repo_url: 'https://github.com/u/r', webhook_secret: 'sec' },
    });
    mockPoolQuery.mockResolvedValueOnce({
      rows: [{ id: ENROLLMENT_ID, build_mode: 'vibe', repo_url: 'https://github.com/u/r', webhook_secret: 'sec' }],
    });

    const res = await BuildHavenService.startChallenge(USER_ID, 'ch', 'python', 'vibe');
    expect(mockPoolQuery).toHaveBeenCalledWith(
      expect.stringContaining("SET build_mode = 'vibe'"),
      [ENROLLMENT_ID]
    );
    expect(res.enrollment.build_mode).toBe('vibe');
    expect((res.enrollment as any).webhook_secret).toBeUndefined();
  });

  it('celebrateStage rejects ambiguous multi-language enrollments and updates atomically when unambiguous', async () => {
    mockNextResponse({ data: { id: PROGRAM_ID, slug: 'ch' } });
    mockNextResponse({ data: [] });
    mockNextResponse({ data: [] });
    mockNextResponse({ data: [{ id: 'e1', language: 'python' }, { id: 'e2', language: 'go' }] });

    await expect(BuildHavenService.celebrateStage(USER_ID, 'ch', 1)).rejects.toMatchObject({ statusCode: 400 });

    mockNextResponse({ data: { id: PROGRAM_ID, slug: 'ch' } });
    mockNextResponse({ data: [] });
    mockNextResponse({ data: [] });
    mockNextResponse({ data: [{ id: 'e1', language: 'python' }] });
    mockPoolQuery.mockResolvedValueOnce({ rows: [{ id: 'e1', celebrated_stages: [1], webhook_secret: 'sec' }] });

    const updated = await BuildHavenService.celebrateStage(USER_ID, 'ch', 1, { language: 'python' });
    expect(updated.celebrated_stages).toEqual([1]);
    expect((updated as any).webhook_secret).toBeUndefined();
  });
});
