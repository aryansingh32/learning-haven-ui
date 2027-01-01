/**
 * Unit tests for Forge V1 Backend Route, Guest Chapter Challenge Gate,
 * Server Completion Invariants, Build Haven Break-Round Security, and Sandbox Guards.
 */
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { createSupabaseChainMock } from './helpers/supabaseChainMock';

const { supabase: supabaseMock, mockNextResponse, calls } = createSupabaseChainMock();

const originalFrom = supabaseMock.from.bind(supabaseMock);
supabaseMock.from = (table: string) => {
  const builder = originalFrom(table);
  builder.is = (...args: unknown[]) => {
    calls.push({ table, method: 'is', args });
    return builder;
  };
  builder.upsert = (...args: unknown[]) => {
    calls.push({ table, method: 'upsert', args });
    return builder;
  };
  return builder;
};

const mockPoolQuery = jest.fn();
jest.mock('../config/database', () => ({
  supabase: supabaseMock,
  pool: { query: (...args: unknown[]) => mockPoolQuery(...args), connect: jest.fn(), on: jest.fn() },
}));

const mockHasPaidPlan = jest.fn();
jest.mock('../modules/learning/services/courseAccess.service', () => ({
  CourseAccessService: {
    hasPaidPlan: (...args: unknown[]) => mockHasPaidPlan(...args),
    checkCourseAccess: jest.fn().mockResolvedValue({ allowed: true, reason: 'ok' }),
  },
}));

const mockCheckEntitlement = jest.fn();
jest.mock('../modules/entitlements/entitlements.service', () => ({
  EntitlementsService: {
    checkEntitlement: (...args: unknown[]) => mockCheckEntitlement(...args),
  },
}));

const mockRunChapterChallengeSandbox = jest.fn();
jest.mock('../modules/build-haven/sandboxRunner', () => {
  const actual = jest.requireActual('../modules/build-haven/sandboxRunner');
  return {
    ...actual,
    runChapterChallengeSandbox: (...args: unknown[]) => mockRunChapterChallengeSandbox(...args),
  };
});

jest.mock('../middleware/auth', () => ({
  optionalAuth: jest.fn((_req: unknown, _res: unknown, next: () => void) => next()),
  authenticateToken: jest.fn((_req: unknown, _res: unknown, next: () => void) => next()),
}));

import { RoutesService } from '../modules/learning/services/routes.service';
import { ChaptersService } from '../modules/learning/services/chapters.service';
import { BuildHavenService } from '../modules/build-haven/service';
import {
  materializeSnapshotFiles,
  runDeclarativeChallengeSandbox,
} from '../modules/build-haven/sandboxRunner';
import { stepsWithoutAnswers } from '../modules/learning/services/chapterQuiz';
import { requireFolioAccess } from '../modules/learning/routes/spellbook';

const USER_ID = '00000000-0000-0000-0000-000000000001';
const CH_1 = '11111111-1111-4111-8111-111111111111';
const CH_2 = '22222222-2222-4222-8222-222222222222';
const ENROLL_ID = '33333333-3333-4333-8333-333333333333';
const STAGE_ID = '44444444-4444-4444-8444-444444444444';

beforeEach(async () => {
  jest.clearAllMocks();
  // Drain any unconsumed responses from a prior short-circuiting test.
  for (let i = 0; i < 20; i += 1) {
    await supabaseMock.from('_drain').single();
  }
  calls.length = 0;
  mockPoolQuery.mockReset();
  mockPoolQuery.mockResolvedValue({ rows: [] });
  mockHasPaidPlan.mockResolvedValue(false);
  mockCheckEntitlement.mockResolvedValue({ allowed: true });
});

describe('RoutesService & Spellbook security boundaries', () => {
  it('lists active and coming_soon routes in order', async () => {
    mockPoolQuery.mockResolvedValueOnce({
      rows: [
        { slug: 'backend', title: 'Backend Engineering', status: 'active' },
        { slug: 'devops', title: 'DevOps', status: 'coming_soon' },
      ],
    });

    const routes = await RoutesService.listRoutes();
    expect(routes).toHaveLength(2);
    expect(routes[0].status).toBe('active');
    expect(routes[1].status).toBe('coming_soon');
  });

  it('strips solution_files and explainQuestions answer keys from getRouteBySlug', async () => {
    mockPoolQuery
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'r1',
            slug: 'backend',
            title: 'Backend Engineering',
            status: 'active',
            default_project_id: 'proj-1',
            project_slug: 'simulated-payments',
            project_title: 'Simulated Payments Backend',
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] }) // learning_route_projects fallback to project_program_id
      .mockResolvedValueOnce({
        rows: [{ id: 'c1', title: 'Payments Core', is_premium: true, track_order: 1 }],
      })
      .mockResolvedValueOnce({
        rows: [
          { id: CH_1, course_id: 'c1', chapter_number: 1, title: 'Talking HTTP' },
          { id: CH_2, course_id: 'c1', chapter_number: 2, title: 'Keeping Data' },
        ],
      })
      .mockResolvedValueOnce({
        rows: [{ id: 'step-1', chapter_id: CH_1, step_number: 1, type: 'story', title: 'Story', step_version: 1 }],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            id: STAGE_ID,
            stage_number: 4,
            short_id: 'br-1',
            title: 'Break 1',
            stage_kind: 'break_round',
            access_tier: 'paid',
            stage_version: 1,
            break_config: {
              incident: 'Double charge occurred',
              explainQuestions: [
                {
                  id: 'q1',
                  question: 'Why did duplicates appear?',
                  options: ['Read-then-insert race', 'TCP timeout'],
                  correctIndex: 0,
                  correct_index: 0,
                  explanation: 'Two concurrent reads saw zero rows.',
                },
              ],
            },
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] }) // user_chapter_progress
      .mockResolvedValueOnce({ rows: [] }); // build_enrollments

    const detail = await RoutesService.getRouteBySlug('backend', USER_ID);
    expect(detail).not.toBeNull();
    expect(detail!.courses[0].chapters[0].locked_by_plan).toBe(false);
    expect(detail!.courses[0].chapters[1].locked_by_plan).toBe(true);
    expect(detail!.projects).toHaveLength(1);
    expect(detail!.project!.stages[0].locked_by_plan).toBe(true);

    const leaked = JSON.stringify(detail);
    expect(leaked).not.toContain('correctIndex');
    expect(leaked).not.toContain('correct_index');
    expect(leaked).not.toContain('Two concurrent reads saw zero rows.');
    expect(detail!.project!.stages[0].break_config.explainQuestions[0].options).toHaveLength(2);
  });

  it('returns multi-project ordered list and ui_config from getRouteBySlug without hardcoding', async () => {
    mockPoolQuery
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'r1',
            slug: 'backend',
            title: 'Backend Engineering',
            status: 'active',
            badge_label: 'Custom Badge',
            overview_heading: 'Custom Curriculum Heading',
            safety_disclaimer: 'Custom Lab Notice',
            ui_config: { auto_expand_challenge: false, default_route_tab: 'curriculum' },
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          { id: 'proj-1', slug: 'payments-api', title: 'Payments API', order_index: 1, is_primary: true },
          { id: 'proj-2', slug: 'rate-limiter', title: 'Distributed Rate Limiter', order_index: 2, is_primary: false },
        ],
      })
      .mockResolvedValueOnce({ rows: [] }) // courses
      .mockResolvedValueOnce({
        rows: [
          { id: 's1', program_id: 'proj-1', stage_number: 1, title: 'HTTP Health', stage_kind: 'project_stage', access_tier: 'free', break_config: {} },
          { id: 's2', program_id: 'proj-2', stage_number: 1, title: 'Token Bucket', stage_kind: 'project_stage', access_tier: 'free', break_config: {} },
        ],
      });

    const res = await RoutesService.getRouteBySlug('backend', null);
    expect(res).not.toBeNull();
    expect(res!.route.badge_label).toBe('Custom Badge');
    expect(res!.route.ui_config).toEqual({ auto_expand_challenge: false, default_route_tab: 'curriculum' });
    expect(res!.projects).toHaveLength(2);
    expect(res!.projects[0].slug).toBe('payments-api');
    expect(res!.projects[1].slug).toBe('rate-limiter');
    expect(res!.projects[1].stages[0].title).toBe('Token Bucket');
  });

  it('merges route banners, interactive stepping nodes, and user progress safely in getRouteBySlug', async () => {
    mockPoolQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM public.learning_routes r')) {
        return { rows: [{ id: 'r1', slug: 'backend', title: 'Backend', status: 'active' }] };
      }
      if (sql.includes('FROM public.learning_route_banners')) {
        return {
          rows: [
            {
              id: 'b1',
              route_id: 'r1',
              title: 'Kickoff Banner',
              tone: 'info',
              placement: 'top',
              cta_action_type: 'tab_projects',
              is_active: true,
            },
          ],
        };
      }
      if (sql.includes('FROM public.learning_route_nodes')) {
        return {
          rows: [
            {
              id: 'n1',
              route_id: 'r1',
              node_kind: 'chapter',
              title: 'Talking HTTP',
              linked_chapter_id: CH_1,
              resources_json: [{ label: 'MDN', url: 'https://mdn.dev' }],
            },
          ],
        };
      }
      if (sql.includes('FROM public.user_chapter_progress')) {
        return { rows: [{ chapter_id: CH_1, status: 'COMPLETED' }] };
      }
      if (sql.includes('FROM public.user_route_node_progress')) {
        return { rows: [] };
      }
      return { rows: [] };
    });

    const routeData = await RoutesService.getRouteBySlug('backend', USER_ID);
    expect(routeData!.banners).toHaveLength(1);
    expect(routeData!.banners[0].title).toBe('Kickoff Banner');
    expect(routeData!.nodes).toHaveLength(1);
    expect(routeData!.nodes[0].title).toBe('Talking HTTP');
  });

  it('redacts locked Spellbook card summaries and snippets while exposing unlocked cards', async () => {
    mockPoolQuery
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'http-status',
            slug: 'http-status',
            title: 'HTTP Status Codes',
            category: 'HTTP APIs',
            topic_tag: 'http',
            route_slug: 'backend',
            summary_md: 'Use 201 for created payments.',
            code_snippet: 'res.writeHead(201);',
          },
          {
            id: 'pg-unique',
            slug: 'pg-unique',
            title: 'Unique Constraints',
            category: 'PostgreSQL',
            topic_tag: 'postgres',
            route_slug: 'backend',
            summary_md: 'Secret pattern notes.',
            code_snippet: 'UNIQUE (idempotency_key)',
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [{ card_slug: 'http-status' }],
      });

    const cards = await RoutesService.listSpellbook(USER_ID, 'http');
    expect(cards).toHaveLength(2);
    expect(cards[0].unlocked).toBe(true);
    expect(cards[0].code_snippet).toBe('res.writeHead(201);');
    expect(cards[1].unlocked).toBe(false);
    expect(cards[1].code_snippet).toBeNull();
    expect(cards[1].summary_md).not.toContain('Secret pattern notes');
  });
});

describe('ChaptersService guest gate, challenge runner & server completion invariants', () => {
  it('blocks unauthenticated guests from Chapter 2+ with 401 while allowing Chapter 1 without quiz answers', async () => {
    mockPoolQuery.mockResolvedValueOnce({
      rows: [
        {
          id: CH_2,
          chapter_number: 2,
          course_id: 'c1',
          course_title: 'Backend Foundations',
          course_slug: 'backend-foundations',
          is_published: true,
          deleted_at: null,
          visibility: 'public',
          title: 'Keeping Data',
        },
      ],
    });
    await expect(ChaptersService.getGuestChapter(CH_2)).rejects.toMatchObject({ statusCode: 401 });

    mockPoolQuery
      .mockResolvedValueOnce({
        rows: [
          {
            id: CH_1,
            chapter_number: 1,
            course_id: 'c1',
            course_title: 'Backend Foundations',
            course_slug: 'backend-foundations',
            is_published: true,
            deleted_at: null,
            visibility: 'public',
            title: 'Talking HTTP',
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            chapter_id: CH_1,
            quiz_questions: [
              { question: 'Status on create?', options: ['200', '201'], correctIndex: 1, explanation: 'Created' },
            ],
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            id: 's-quiz',
            step_number: 4,
            type: 'quiz',
            content: {
              quiz_questions: [
                { question: 'Status on create?', options: ['200', '201'], correctIndex: 1, explanation: 'Created' },
              ],
            },
          },
        ],
      });

    const ch1 = await ChaptersService.getGuestChapter(CH_1);
    expect(ch1.chapter.chapter_number).toBe(1);
    expect(ch1.is_guest).toBe(true);
    expect(JSON.stringify(ch1)).not.toContain('correctIndex');
  });

  it('saves challenge drafts, runs isolated challenge sandbox, and awards XP + Spellbook on submit pass', async () => {
    mockPoolQuery
      .mockResolvedValueOnce({ rows: [{ id: 'step-ch-1', content: { challenge_id: 'talking-http' } }] }) // step lookup
      .mockResolvedValueOnce({ rows: [{ id: 'prog-row-1', challenge_draft: {} }] }) // saveChallengeDraft
      .mockResolvedValueOnce({ rows: [] }) // submit progress upsert
      .mockResolvedValueOnce({ rows: [] }) // unlockSpellbookCardsForChapter
      .mockResolvedValueOnce({ rows: [] }); // increment_xp

    mockRunChapterChallengeSandbox.mockResolvedValueOnce({
      passed: true,
      category: 'passed',
      summary: 'All 4 checks passed',
      checks: [{ name: 'GET /health', passed: true, sent: 'GET /health', expected: '200', actual: '200' }],
      metrics: {},
      logs: '',
      exitCode: 0,
      executionTimeMs: 412,
    });

    const result = await ChaptersService.runOrSubmitChallenge(
      USER_ID,
      CH_1,
      { 'src/app.ts': 'export const ok = true;' },
      'submit'
    );

    expect(mockRunChapterChallengeSandbox).toHaveBeenCalledWith(
      expect.objectContaining({ challengeId: 'talking-http' })
    );
    expect(result.passed).toBe(true);
    expect(result.challenge_passed).toBe(true);
    expect(result.xp_awarded).toBe(25);
  });

  it('requires challenge_passed and completed project_stage steps before unlockChapter passes', async () => {
    mockNextResponse({
      data: {
        id: 'prog-1',
        quiz_score: 100,
        tasks_completed: 0,
        challenge_passed: false,
        steps_completed: [],
      },
    });
    mockPoolQuery.mockResolvedValueOnce({
      rows: [
        { id: 'step-challenge', type: 'challenge', content: {} },
        { id: 'step-project', type: 'project_stage', content: {} },
      ],
    });

    const res = await ChaptersService.unlockChapter(USER_ID, CH_1);
    expect(res).toMatchObject({
      error: 'Conditions not met',
      quiz_ok: true,
      challenge_ok: false,
      project_ok: false,
      statusCode: 400,
    });
  });

  it('enforces atomic consume_skip_token RPC for skipUnlockChapter', async () => {
    mockPoolQuery.mockResolvedValueOnce({ rows: [{ remaining: -1 }] });
    const res = await ChaptersService.skipUnlockChapter(USER_ID, CH_2);
    expect(res).toEqual({
      error: 'No skip tokens remaining',
      statusCode: 400,
    });
  });
});

describe('BuildHavenService security & break-round workflow', () => {
  it('blocks solution unlock before 3 failed submissions and sets solution_viewed once >= 3 fails exist', async () => {
    const mockStage = {
      id: STAGE_ID,
      program_id: 'prog-1',
      stage_number: 4,
      stage_version: 1,
      solution_files: { 'src/server.ts': 'export const fixed = true;' },
      break_config: {},
    };

    // 1) Under 3 failed Submit attempts -> 403 SOLUTION_LOCKED
    mockNextResponse({ data: mockStage }); // resolveStageForExecution
    mockNextResponse({ data: { id: ENROLL_ID, program_id: 'prog-1', completed_stages: [] } }); // enrollment
    mockNextResponse({ count: 2 }); // failedCount

    await expect(BuildHavenService.unlockStageSolution(ENROLL_ID, STAGE_ID, USER_ID)).rejects.toMatchObject({
      statusCode: 403,
      code: 'SOLUTION_LOCKED',
    });

    // 2) 3+ failed attempts -> unlocks solution_files & sets solution_viewed = true
    mockNextResponse({ data: mockStage }); // resolveStageForExecution
    mockNextResponse({ data: { id: ENROLL_ID, program_id: 'prog-1', completed_stages: [] } }); // enrollment
    mockNextResponse({ count: 3 }); // failedCount
    mockNextResponse({ data: { id: 'attempt-latest' } }); // latest attempt
    mockNextResponse({ data: {} }); // update solution_viewed

    const res = await BuildHavenService.unlockStageSolution(ENROLL_ID, STAGE_ID, USER_ID);
    expect(res.solution_viewed).toBe(true);
    expect(res.solution_files['src/server.ts']).toContain('fixed = true');
  });

  it('grades Break Round Explain answers on the server and transitions enrollment to fixed', async () => {
    const breakStage = {
      id: STAGE_ID,
      program_id: 'prog-1',
      stage_number: 4,
      solution_files: { 'src/db.ts': 'CREATE UNIQUE INDEX ...' },
      break_config: {
        explainQuestions: [
          {
            id: 'q1',
            question: 'Cause of duplicates?',
            options: ['Read-then-insert race', 'JSON parse error'],
            correctIndex: 0,
            explanation: 'Non-atomic check-then-insert loses races under concurrency.',
          },
          {
            id: 'q2',
            question: 'Cost of unique constraint?',
            options: ['Index write overhead on insert', 'Drops SQL table'],
            correctIndex: 0,
            explanation: 'B-tree index adds O(log n) work per write.',
          },
        ],
      },
    };

    mockNextResponse({ data: breakStage });
    mockNextResponse({ data: { id: ENROLL_ID, completed_stages: [1, 2, 3, 4], program_id: 'prog-1' } });
    mockNextResponse({ data: { id: 'res-latest' } });
    mockNextResponse({ data: {} }); // update explain_answers
    mockPoolQuery.mockResolvedValue({ rows: [] });

    const out = await BuildHavenService.submitBreakExplain(ENROLL_ID, STAGE_ID, USER_ID, [0, 0]);
    expect(out.passed).toBe(true);
    expect(out.solution_files).toEqual({ 'src/db.ts': 'CREATE UNIQUE INDEX ...' });
    expect(mockPoolQuery).toHaveBeenCalledWith(
      expect.stringContaining("project_state = 'fixed'"),
      [ENROLL_ID]
    );
  });

  it('never leaks solution_files in getWorkspace PUBLIC_STAGE_COLUMNS select', async () => {
    mockNextResponse({ data: { id: 'prog-1', slug: 'simulated-payments', title: 'SimPay', total_projects: 6 } }); // program
    mockNextResponse({ data: [] }); // build_stages
    mockNextResponse({ data: [] }); // build_challenge_languages
    mockNextResponse({ data: [{ id: ENROLL_ID, user_id: USER_ID, program_id: 'prog-1', build_mode: 'editor', completed_stages: [] }] }); // enrollmentRows
    mockNextResponse({ data: [] }); // attemptRows
    mockNextResponse({ data: [] }); // solution lookup if any

    await BuildHavenService.getWorkspace(USER_ID, 'simulated-payments');
    const stageSelects = calls.filter((c) => c.table === 'build_stages' && c.method === 'select');
    expect(stageSelects.length).toBeGreaterThan(0);
    expect(String(stageSelects[0].args[0])).not.toContain('solution_files');
  });
});

describe('Sandbox snapshot materializer hardening', () => {
  it('rejects path traversal and unsafe directories before Docker invocation', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bh-test-safe-'));
    try {
      await expect(
        materializeSnapshotFiles(tmpDir, { '../escape.ts': 'console.log(1)' })
      ).rejects.toThrow(/Unsafe file path/);

      await expect(
        materializeSnapshotFiles(tmpDir, { 'node_modules/evil/index.js': 'console.log(1)' })
      ).rejects.toThrow(/Unsafe file path/);

      await materializeSnapshotFiles(tmpDir, { 'src/app.ts': 'export const x = 1;\n' });
      const written = await fs.readFile(path.join(tmpDir, 'src/app.ts'), 'utf8');
      expect(written).toBe('export const x = 1;\n');
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('returns platform_error category for unsupported challenge IDs without spawning containers', async () => {
    const actualRunner = jest.requireActual('../modules/build-haven/sandboxRunner');
    const out = await actualRunner.runChapterChallengeSandbox({
      challengeId: 'unknown-challenge-xyz',
      files: { 'src/index.ts': 'export {};' },
    });
    expect(out.passed).toBe(false);
    expect(out.category).toBe('platform_error');
  });
});

describe('Forge Folio access & unified payload boundaries', () => {
  it('defaults getFolioAccessMode to free when unconfigured and respects admin premium toggle', async () => {
    mockPoolQuery.mockResolvedValueOnce({ rows: [] });
    await expect(RoutesService.getFolioAccessMode()).resolves.toBe('free');

    mockPoolQuery.mockResolvedValueOnce({ rows: [{ value: '"premium"' }] });
    await expect(RoutesService.getFolioAccessMode()).resolves.toBe('premium');
  });

  it('checkFolioAccess allows guests/free users in free mode and gates only non-paid non-admins in premium mode', async () => {
    mockPoolQuery.mockResolvedValueOnce({ rows: [] }); // system_settings -> free
    await expect(RoutesService.checkFolioAccess(null)).resolves.toMatchObject({
      mode: 'free',
      allowed: true,
      upgrade_required: false,
    });

    // Free signed-in learner stays allowed under free mode
    mockPoolQuery.mockResolvedValueOnce({ rows: [] });
    mockHasPaidPlan.mockResolvedValueOnce(false);
    await expect(RoutesService.checkFolioAccess(USER_ID)).resolves.toMatchObject({
      mode: 'free',
      allowed: true,
      upgrade_required: false,
    });

    // Premium mode blocks free user
    mockPoolQuery
      .mockResolvedValueOnce({ rows: [{ value: 'premium' }] })
      .mockResolvedValueOnce({ rows: [{ role: 'user' }] });
    mockHasPaidPlan.mockResolvedValueOnce(false);
    await expect(RoutesService.checkFolioAccess(USER_ID)).resolves.toMatchObject({
      mode: 'premium',
      allowed: false,
      upgrade_required: true,
    });

    // Premium mode allows paid subscriber
    mockPoolQuery
      .mockResolvedValueOnce({ rows: [{ value: 'premium' }] })
      .mockResolvedValueOnce({ rows: [{ role: 'user' }] });
    mockHasPaidPlan.mockResolvedValueOnce(true);
    await expect(RoutesService.checkFolioAccess(USER_ID)).resolves.toMatchObject({
      mode: 'premium',
      allowed: true,
      upgrade_required: false,
      has_paid_plan: true,
    });

    // Premium mode allows platform admin
    mockPoolQuery
      .mockResolvedValueOnce({ rows: [{ value: 'premium' }] })
      .mockResolvedValueOnce({ rows: [{ role: 'admin' }] });
    mockHasPaidPlan.mockResolvedValueOnce(false);
    await expect(RoutesService.checkFolioAccess(USER_ID)).resolves.toMatchObject({
      mode: 'premium',
      allowed: true,
      upgrade_required: false,
    });
  });

  it('redacts Folio snippets and course fieldbooks in getFolioPayload when admin enforces premium', async () => {
    mockHasPaidPlan.mockResolvedValue(false);
    mockPoolQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('system_settings')) return { rows: [{ value: 'premium' }] };
      if (sql.includes('FROM public.users')) return { rows: [{ role: 'student' }] };
      if (sql.includes('FROM public.spellbook_cards')) {
        return {
          rows: [
            {
              id: 'http-status',
              slug: 'http-status',
              title: 'HTTP Status Codes',
              category: 'http',
              route_slug: 'backend',
              summary_md: 'Return 201 for newly created records.',
              code_snippet: 'res.writeHead(201);',
            },
          ],
        };
      }
      if (sql.includes('user_spellbook_unlocks')) {
        return { rows: [{ card_slug: 'http-status' }] };
      }
      return { rows: [] };
    });

    const payload = await RoutesService.getFolioPayload(USER_ID);
    expect(payload.access.mode).toBe('premium');
    expect(payload.access.allowed).toBe(false);
    expect(payload.courses).toEqual([]);
    expect(payload.cards[0].unlocked).toBe(false);
    expect(payload.cards[0].locked_by_plan).toBe(true);
    expect(payload.cards[0].code_snippet).toBeNull();
  });

  it('requireFolioAccess middleware calls next() when free and returns 403 ENTITLEMENT_DENIED when premium-blocked', async () => {
    const nextFree = jest.fn();
    const resFree: any = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    mockPoolQuery.mockResolvedValueOnce({ rows: [] });
    await requireFolioAccess({ user: null } as any, resFree, nextFree);
    expect(nextFree).toHaveBeenCalledTimes(1);
    expect(resFree.status).not.toHaveBeenCalled();

    const nextBlocked = jest.fn();
    const resBlocked: any = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    mockPoolQuery
      .mockResolvedValueOnce({ rows: [{ value: 'premium' }] })
      .mockResolvedValueOnce({ rows: [{ role: 'student' }] });
    mockHasPaidPlan.mockResolvedValueOnce(false);
    await requireFolioAccess({ user: { id: USER_ID } } as any, resBlocked, nextBlocked);
    expect(nextBlocked).not.toHaveBeenCalled();
    expect(resBlocked.status).toHaveBeenCalledWith(403);
    expect(resBlocked.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        upgradeRequired: true,
        error: expect.objectContaining({ code: 'ENTITLEMENT_DENIED' }),
      })
    );
  });

  it('stepsWithoutAnswers strips evaluation and solution_files on challenge steps and nested lessons while flagging has_solution', () => {
    const sanitized = stepsWithoutAnswers([
      {
        id: 'step-multi',
        type: 'challenge',
        title: 'Multi-lesson Challenge',
        content: {
          doc_md: 'Read me',
          evaluation: { mode: 'stdout', language: 'python', expected_stdout: 'secret' },
          solution_files: { 'main.py': 'print("secret")' },
          lessons: [
            {
              id: 'l1',
              title: 'Lesson 1',
              starter_files: { 'main.py': 'print("")' },
              solution_files: { 'main.py': 'print("hi")' },
              evaluation: { mode: 'stdout', language: 'python', expected_stdout: 'hi' },
            },
          ],
        },
      },
    ]);

    const c = sanitized[0].content as Record<string, any>;
    expect(c.evaluation).toBeUndefined();
    expect(c.solution_files).toBeUndefined();
    expect(c.has_solution).toBe(true);
    expect(c.lessons[0].evaluation).toBeUndefined();
    expect(c.lessons[0].solution_files).toBeUndefined();
    expect(c.lessons[0].has_solution).toBe(true);
  });

  it('ChaptersService tracks multi-lesson challenge drafts, passes, and reveals solutions per lesson', async () => {
    process.env.FORGE_ALLOW_LOCAL_CODE_EXEC = 'true'; // local runner: explicit dev opt-in
    mockPoolQuery
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'step-multi-ch',
            content: {
              lessons: [
                {
                  id: 'l1',
                  title: 'First Print',
                  starter_files: { 'main.py': 'print("")' },
                  solution_files: { 'main.py': 'print("hello")' },
                  evaluation: {
                    mode: 'stdout',
                    language: 'python',
                    entry_file: 'main.py',
                    expected_stdout: 'hello',
                  },
                },
                {
                  id: 'l2',
                  title: 'Second Sum',
                  starter_files: { 'main.py': 'def add(a, b):\n  return 0\n' },
                  solution_files: { 'main.py': 'def add(a, b):\n  return a + b\n' },
                  evaluation: {
                    mode: 'function_tests',
                    language: 'python',
                    entry_file: 'main.py',
                    fn_name: 'add',
                    run_cases: [{ name: 'add_small', sent: 'add(2, 3)', expected: '5', args: [2, 3] }],
                    submit_cases: [{ name: 'add_big', sent: 'add(10, 20)', expected: '30', args: [10, 20] }],
                  },
                },
              ],
            },
          },
        ],
      }) // step lookup
      .mockResolvedValueOnce({ rows: [{ challenge_draft: null }] }) // existing draft lookup inside saveChallengeDraft
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'prog-ml-1',
            challenge_draft: { __lessons: { l1: { 'main.py': 'print("hello")' } } },
          },
        ],
      }) // upsert draft
      .mockResolvedValueOnce({ rows: [] }) // submit upsert progress
      .mockResolvedValueOnce({ rows: [] }); // increment_xp

    const l1Res = await ChaptersService.runOrSubmitChallenge(
      USER_ID,
      CH_1,
      { 'main.py': 'print("hello")' },
      'submit',
      'l1'
    );
    expect(l1Res.passed).toBe(true);
    expect(l1Res.lesson_id).toBe('l1');
    expect(l1Res.passed_lessons).toEqual(['l1']);
    expect(l1Res.all_lessons_passed).toBe(false);
    expect(l1Res.challenge_passed).toBe(false);

    mockPoolQuery.mockResolvedValueOnce({
      rows: [
        {
          id: 'step-multi-ch',
          content: {
            lessons: [
              { id: 'l2', solution_files: { 'main.py': 'def add(a, b):\n  return a + b\n' } },
            ],
          },
        },
      ],
    });
    const sol = await ChaptersService.revealChallengeSolution(USER_ID, CH_1, 'l2');
    expect(sol.lesson_id).toBe('l2');
    expect(sol.solution_files['main.py']).toContain('a + b');
  });

  it('runDeclarativeChallengeSandbox executes real Python, JS, TypeScript, Java, and Go challenges and hides submit edge inputs on run', async () => {
    process.env.FORGE_ALLOW_LOCAL_CODE_EXEC = 'true'; // local runner: explicit dev opt-in
    const pyRun = await runDeclarativeChallengeSandbox({
      evaluation: {
        mode: 'function_tests',
        language: 'python',
        entry_file: 'main.py',
        fn_name: 'double_coins',
        run_cases: [{ name: 'sample', sent: 'double_coins(5)', expected: '10', args: [5] }],
        submit_cases: [{ name: 'hidden_zero', sent: 'double_coins(0)', expected: '0', args: [0] }],
      },
      files: { 'main.py': 'def double_coins(n):\n    return n * 2\n' },
      mode: 'run',
    });
    expect(pyRun.passed).toBe(true);
    expect(pyRun.checks).toHaveLength(1);

    const jsFail = await runDeclarativeChallengeSandbox({
      evaluation: {
        mode: 'function_tests',
        language: 'javascript',
        entry_file: 'index.js',
        fn_name: 'doubleCoins',
        run_cases: [{ name: 'sample', sent: 'doubleCoins(5)', expected: '10', args: [5] }],
        submit_cases: [{ name: 'hidden', sent: 'doubleCoins(9)', expected: '18', args: [9] }],
      },
      files: { 'index.js': 'function doubleCoins(n) { return n === 5 ? 10 : 0; }\n' },
      mode: 'submit',
    });
    expect(jsFail.passed).toBe(false);
    expect(jsFail.checks[1].sent).toBe('Hidden edge test');

    const tsCompileErr = await runDeclarativeChallengeSandbox({
      evaluation: {
        mode: 'stdout',
        language: 'typescript',
        entry_file: 'index.ts',
        expected_stdout: 'hi',
      },
      files: { 'index.ts': 'const age: number = "ten"; console.log(age);\n' },
      mode: 'submit',
    });
    expect(tsCompileErr.passed).toBe(false);
    expect(tsCompileErr.category).toBe('compile_error');

    const tsPass = await runDeclarativeChallengeSandbox({
      evaluation: {
        mode: 'stdout',
        language: 'typescript',
        entry_file: 'index.ts',
        expected_stdout: 'Coins: 15',
      },
      files: { 'index.ts': 'const coins: number = 15;\nconsole.log(`Coins: ${coins}`);\n' },
      mode: 'submit',
    });
    expect(tsPass.passed).toBe(true);

    const javaPass = await runDeclarativeChallengeSandbox({
      evaluation: {
        mode: 'function_tests',
        language: 'java',
        entry_file: 'Solution.java',
        fn_name: 'doubleCoins',
        run_cases: [{ name: 'sample', sent: 'doubleCoins(4)', expected: '8', args: [4] }],
      },
      files: { 'Solution.java': 'public class Solution { public static int doubleCoins(int n) { return n * 2; } }\n' },
      mode: 'submit',
    });
    expect(javaPass.passed).toBe(true);

    const goPass = await runDeclarativeChallengeSandbox({
      evaluation: {
        mode: 'function_tests',
        language: 'go',
        entry_file: 'main.go',
        fn_name: 'DoubleCoins',
        run_cases: [{ name: 'sample', sent: 'DoubleCoins(6)', expected: '12', args: [6] }],
      },
      files: { 'main.go': 'package main\nfunc DoubleCoins(n int) int { return n * 2 }\n' },
      mode: 'submit',
    });
    expect(goPass.passed).toBe(true);

    // Go empty slice inference: JS [] maps to []string{} when sibling test cases pass []string
    const goEmptyStringSlice = await runDeclarativeChallengeSandbox({
      evaluation: {
        mode: 'function_tests',
        language: 'go',
        entry_file: 'main.go',
        fn_name: 'CountNames',
        run_cases: [{ name: 'non_empty', sent: 'CountNames(["Pip", "Ada"])', expected: '2', args: [['Pip', 'Ada']] }],
        submit_cases: [{ name: 'empty', sent: 'CountNames([])', expected: '0', args: [[]] }],
      },
      files: { 'main.go': 'package main\nfunc CountNames(names []string) int { return len(names) }\n' },
      mode: 'submit',
    });
    expect(goEmptyStringSlice.passed).toBe(true);
  }, 45000);

  it('strips evaluation and solution_files from task steps containing modular lessons', () => {
    const cleaned = stepsWithoutAnswers([
      {
        type: 'task',
        content: {
          step_type: 'task',
          workspace_config: { unit_label: 'Chapter' },
          lessons: [
            {
              id: 't-ch1',
              lesson_number: 1,
              title: 'Stage Subchapter 1',
              language: 'python',
              doc_md: 'Read',
              starter_files: { 'main.py': 'x = 1\n' },
              solution_files: { 'main.py': 'x = 42\n' },
              evaluation: { mode: 'stdout', language: 'python', expected_stdout: '42' },
            },
          ],
        },
      },
    ]);
    const les = (cleaned[0].content as any).lessons[0];
    expect(les.solution_files).toBeUndefined();
    expect(les.evaluation).toBeUndefined();
    expect(les.has_solution).toBe(true);
  });

  it('BuildHavenService.getChallengeBySlug sanitizes public lesson secrets in stage acceptance_contract', async () => {
    mockNextResponse({
      data: {
        id: 'prog-mod-1',
        slug: 'modular-stage-demo',
        title: 'Modular Stage Demo',
        status: 'active',
        program_type: 'build_challenge',
      },
    });
    mockNextResponse({
      data: [
        {
          id: 'st-mod-1',
          program_id: 'prog-mod-1',
          stage_number: 1,
          title: 'Stage 1',
          acceptance_contract: {
            workspace_config: { unit_label: 'Chapter', show_notes_tab: false },
            lessons: [
              {
                id: 'sub-1',
                lesson_number: 1,
                title: 'Subchapter 1',
                language: 'python',
                doc_md: 'Brief',
                starter_files: { 'main.py': 'print(0)\n' },
                solution_files: { 'main.py': 'print(9)\n' },
                evaluation: {
                  mode: 'stdout',
                  language: 'python',
                  expected_stdout: '9',
                  submit_cases: [{ name: 'hidden', sent: 'x', expected: '9' }],
                },
              },
            ],
          },
        },
      ],
    });
    mockNextResponse({ data: [] });

    const challenge = await BuildHavenService.getChallengeBySlug('modular-stage-demo');
    expect(challenge).toBeTruthy();
    const st = challenge!.stages[0];
    expect(st.workspace_config?.unit_label).toBe('Chapter');
    expect(st.lessons).toHaveLength(1);
    expect(st.lessons[0].solution_files).toBeUndefined();
    expect(st.lessons[0].has_solution).toBe(true);
    expect(st.lessons[0].evaluation.submit_cases).toBeUndefined();
  });
});
