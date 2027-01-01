/** Learner code must not run as a host process unless explicitly allowed, and never in production. */
import { canJudge, runProgram } from '..';

const saved = { ...process.env };
afterEach(() => { process.env = { ...saved }; });

const run = (environment: 'production' | 'development') =>
  runProgram({ environment }, 'javascript', 'process.stdout.write(String(process.env.FORGE_CANARY))', '');

describe('local runner gate', () => {
  it('fails closed without the flag, and in production even with it', async () => {
    delete process.env.FORGE_ALLOW_LOCAL_CODE_EXEC;
    process.env.NODE_ENV = 'development';
    expect(canJudge({ environment: 'development' })).toBe(false);
    await expect(run('development')).rejects.toThrow('not available');

    process.env.FORGE_ALLOW_LOCAL_CODE_EXEC = 'true';
    await expect(run('production')).rejects.toThrow('not available');
    process.env.NODE_ENV = 'production';
    await expect(run('development')).rejects.toThrow('not available');
  });

  it('does not hand server env vars to learner processes', async () => {
    process.env.FORGE_ALLOW_LOCAL_CODE_EXEC = 'true';
    process.env.NODE_ENV = 'development';
    process.env.FORGE_CANARY = 'server-secret';
    expect((await run('development')).stdout).toBe('undefined');
  });
});
