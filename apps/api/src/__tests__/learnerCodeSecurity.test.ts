/** Regressions: code isolation, solution access, step self-completion, verifier SSRF. */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createSupabaseChainMock } from './helpers/supabaseChainMock';

const { supabase: supabaseMock, mockNextResponse } = createSupabaseChainMock();
const originalFrom = supabaseMock.from.bind(supabaseMock);
supabaseMock.from = (table: string) => {
  const builder = originalFrom(table);
  builder.is = () => builder;
  return builder;
};

const mockPoolQuery = jest.fn();
jest.mock('../config/database', () => ({
  supabase: supabaseMock,
  pool: { query: (...args: unknown[]) => mockPoolQuery(...args), connect: jest.fn(), on: jest.fn() },
}));

const mockRunOnJudge0 = jest.fn();
let mockJudge0 = false;
jest.mock('../modules/execution/services/judge0.service', () => ({
  ...jest.requireActual('../modules/execution/services/judge0.service'),
  isJudge0Configured: () => mockJudge0,
  runOnJudge0: (...args: unknown[]) => mockRunOnJudge0(...args),
}));

const mockHasPaidPlan = jest.fn();
jest.mock('../modules/learning/services/courseAccess.service', () => ({
  CourseAccessService: { hasPaidPlan: (...args: unknown[]) => mockHasPaidPlan(...args) },
  FREE_PREVIEW_CHAPTERS: 4,
}));

import { runDeclarativeChallengeSandbox } from '../modules/build-haven/sandboxRunner';
import { BuildHavenService } from '../modules/build-haven/service';
import { installNetworkGuard } from '../modules/build-haven/vibeVerifier';
import { ChaptersService } from '../modules/learning/services/chapters.service';
import chaptersRouter from '../modules/learning/routes/chapters';
import { submissionRateLimit } from '../middleware/rateLimit';

const python = (code: string) => ({
  evaluation: {
    mode: 'function_tests' as const,
    language: 'python' as const,
    entry_file: 'main.py',
    fn_name: 'f',
    run_cases: [{ name: 'a', sent: 'f(1)', expected: 'SECRET-EXPECTED', args: [1] }],
  },
  files: { 'main.py': code },
  mode: 'run' as const,
});

const nodeEnv = process.env.NODE_ENV;
beforeEach(() => {
  mockPoolQuery.mockReset().mockResolvedValue({ rows: [] });
  mockRunOnJudge0.mockReset();
  mockHasPaidPlan.mockReset().mockResolvedValue(false);
  mockJudge0 = false;
  process.env.NODE_ENV = nodeEnv;
  delete process.env.FORGE_ALLOW_LOCAL_CODE_EXEC;
});

describe('learner code never runs on the API host unasked', () => {
  it('fails closed without Judge0 unless the dev flag is set, and always in production', async () => {
    const marker = path.join(os.tmpdir(), `forge-host-exec-${process.pid}`);
    const job = python(`open(${JSON.stringify(marker)}, "w").write("x")\ndef f(n): return n\n`);
    await expect(runDeclarativeChallengeSandbox(job)).rejects.toMatchObject({ statusCode: 503 });

    process.env.FORGE_ALLOW_LOCAL_CODE_EXEC = 'true';
    process.env.NODE_ENV = 'production';
    await expect(runDeclarativeChallengeSandbox(job)).rejects.toMatchObject({ statusCode: 503 });
    await expect(fs.access(marker)).rejects.toThrow();
  });

  it('uses Judge0 when configured and sends it no expected values', async () => {
    mockJudge0 = true;
    process.env.NODE_ENV = 'production';
    mockRunOnJudge0.mockResolvedValue({
      stdout: 'FORGE_EVAL_JSON={"outputs":[{"ok":true,"value":"SECRET-EXPECTED"}]}',
      stderr: '', compileOutput: '', outcome: 'ok', timeMs: 1,
    });
    await expect(runDeclarativeChallengeSandbox(python('def f(n): return n\n'))).resolves.toMatchObject({ passed: true });
    const [, source, stdin] = mockRunOnJudge0.mock.calls[0];
    expect(source + stdin).not.toContain('SECRET-EXPECTED');
  });

  it('does not let the TypeScript type check read host files', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'forge-canary-'));
    const canary = path.join(dir, 'canary.ts');
    await fs.writeFile(canary, 'const x: number = "CANARY_VALUE";\nexport {};\n');
    process.env.FORGE_ALLOW_LOCAL_CODE_EXEC = 'true';
    const out = await runDeclarativeChallengeSandbox({
      evaluation: { mode: 'stdout', language: 'typescript', entry_file: 'index.ts', expected_stdout: 'hi' },
      files: { 'index.ts': `/// <reference path="${canary}" />\nconsole.log('hi');\n` },
      mode: 'run',
    });
    await fs.rm(dir, { recursive: true, force: true });
    expect(out.logs).not.toContain('CANARY_VALUE');
    expect(out.logs).not.toContain('is not assignable');
  });
});

describe('reference solutions and step completion', () => {
  const stage = { id: 's', program_id: 'paid-prog', stage_number: 1, solution_files: { 'a.ts': 'x' } };

  it('refuses another challenge\'s solution', async () => {
    for (const call of [
      () => BuildHavenService.unlockStageSolution('e', 's', 'u'),
      () => BuildHavenService.submitBreakExplain('e', 's', 'u', []),
    ]) {
      mockNextResponse({ data: stage });
      mockNextResponse({ data: { id: 'e', program_id: 'free-prog', completed_stages: [1] } });
      await expect(call()).rejects.toMatchObject({ statusCode: 404 });
    }
  });

  it('refuses a paid stage solution without a paid plan', async () => {
    mockNextResponse({ data: { ...stage, access_tier: 'paid' } });
    mockNextResponse({ data: { id: 'e', program_id: 'paid-prog', completed_stages: [1] } });
    await expect(BuildHavenService.unlockStageSolution('e', 's', 'u')).rejects.toMatchObject({ statusCode: 403 });
  });

  it('honours allow_solution_reveal: false for chapter challenges', async () => {
    mockPoolQuery.mockResolvedValueOnce({
      rows: [{ id: 's', content: { workspace_config: { allow_solution_reveal: false }, solution_files: { a: 'x' } } }],
    });
    await expect(ChaptersService.revealChallengeSolution('u', 'c')).rejects.toMatchObject({ statusCode: 403 });
  });

  it('rejects foreign, unpassed project and unpassed challenge steps', async () => {
    await expect(ChaptersService.updateStepProgress('u', 'c', 'other')).rejects.toMatchObject({ statusCode: 404 });
    for (const type of ['project_stage', 'challenge']) {
      mockPoolQuery.mockResolvedValueOnce({ rows: [{ type, content: {} }] }).mockResolvedValueOnce({ rows: [] });
      await expect(ChaptersService.updateStepProgress('u', 'c', 's')).rejects.toMatchObject({ statusCode: 403 });
    }
  });

  it('rate limits challenge run and submit', () => {
    for (const p of ['/:chapterId/challenge/run', '/:chapterId/challenge/submit']) {
      const layer = (chaptersRouter as any).stack.find((l: any) => l.route?.path === p);
      expect(layer.route.stack.map((s: any) => s.handle)).toContain(submissionRateLimit);
    }
  });
});

describe('vibe verifier network guard', () => {
  async function guard() {
    let http: any;
    let ws: any;
    await installNetworkGuard(
      {
        route: async (_: unknown, h: unknown) => { http = h; },
        routeWebSocket: async (_: unknown, h: unknown) => { ws = h; },
      } as any,
      new URL('https://app.example.com'),
      { enforcePublicNetwork: true, lookupFn: async () => [{ address: '93.184.216.34', family: 4 }] }
    );
    return { http, ws };
  }

  it('aborts a redirect to an internal address and closes internal websockets', async () => {
    const { http, ws } = await guard();
    const route = {
      request: () => ({ url: () => 'https://app.example.com/', isNavigationRequest: () => true, method: () => 'GET' }),
      fetch: jest.fn().mockResolvedValue({ status: () => 302, headers: () => ({ location: 'http://169.254.169.254/latest' }) }),
      fulfill: jest.fn(),
      continue: jest.fn(),
      abort: jest.fn(),
    };
    await http(route);
    expect(route.abort).toHaveBeenCalled();
    expect(route.fulfill).not.toHaveBeenCalled();
    expect(route.continue).not.toHaveBeenCalled();

    const socket = { url: () => 'ws://127.0.0.1:6379/', connectToServer: jest.fn(), close: jest.fn() };
    await ws(socket);
    expect(socket.close).toHaveBeenCalled();
    expect(socket.connectToServer).not.toHaveBeenCalled();
  });
});
