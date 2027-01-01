/**
 * Admin panel money, content and settings fixes. The route and settings checks
 * always run; the database ones need a disposable Postgres prepared with
 * `scripts/test-db.sh --prepare-only` and ADMIN_TEST_DB_URL pointing at it.
 */
jest.mock('dotenv', () => ({ __esModule: true, default: { config: jest.fn() }, config: jest.fn() }));

const mockUpsert = jest.fn(async (_row: any) => ({ error: null }));
const mockInsert = jest.fn(async (_row: any) => ({ error: null }));

jest.mock('../../../config/database', () => {
    const url = process.env.ADMIN_TEST_DB_URL;
    if (url && !['127.0.0.1', 'localhost'].includes(new URL(url).hostname)) throw new Error('ADMIN_TEST_DB_URL must be local');
    const { Pool } = jest.requireActual('pg');
    const client = { from: () => ({ upsert: mockUpsert, insert: mockInsert }) };
    return { __esModule: true, pool: url ? new Pool({ connectionString: url }) : { query: jest.fn(), connect: jest.fn() }, supabase: client, supabaseAdmin: client };
});

import { pool } from '../../../config/database';
import { requireSuperAdmin } from '../../../middleware/requireAdmin';
import adminRoutes from '../routes/admin';
import commerceRoutes from '../routes/admin-commerce.v2';
import controlRoutes from '../routes/control';
import { AdminController } from '../controllers/admin.controller';
import { AdminService } from '../services/admin.service';
import { AdminChaptersService } from '../services/admin-chapters.service';
import { newProblemSchema, feedbackSchema } from '../schemas/content.schemas';

const handlers = (router: any, method: string, path: string): unknown[] => {
    const layer = router.stack.find((l: any) => l.route?.path === path && l.route.methods[method]);
    return layer ? layer.route.stack.map((s: any) => s.handle) : [];
};

const response = () => {
    const res: any = { statusCode: 200 };
    res.status = (code: number) => { res.statusCode = code; return res; };
    res.json = (body: any) => { res.body = body; return res; };
    return res;
};

describe('who may touch money and kill switches', () => {
    it.each([
        [adminRoutes, 'put', '/referrals/config'], [adminRoutes, 'put', '/referrals/:id/verify'],
        [adminRoutes, 'put', '/referrals/:id/reject'], [adminRoutes, 'post', '/referrals/custom'],
        [adminRoutes, 'put', '/referrals/custom/:id'], [adminRoutes, 'post', '/withdrawals/:id/process'],
        [adminRoutes, 'post', '/bundles'], [adminRoutes, 'put', '/bundles/:id'], [adminRoutes, 'delete', '/bundles/:id'],
        [commerceRoutes, 'post', '/coupons'], [commerceRoutes, 'patch', '/coupons/:id/toggle'],
        [commerceRoutes, 'post', '/referrals/:id/review'], [commerceRoutes, 'post', '/referrals/influencer'],
        [controlRoutes, 'post', '/flags'], [controlRoutes, 'put', '/flags/:key'], [controlRoutes, 'delete', '/flags/:key'],
    ])('%#: %s %s needs a super admin', (router, method, path) => {
        expect(handlers(router, method as string, path as string)).toContain(requireSuperAdmin);
    });

    it('has one withdrawal processing route', () => {
        expect(handlers(commerceRoutes, 'post', '/withdrawals/:id/process')).toEqual([]);
    });
});

describe('admin writes', () => {
    it('stores settings as JSON values, not as encoded strings', async () => {
        const res = response();
        await AdminController.updateSettings({ user: { id: 'a' }, body: { catalog_layout: { rows: [1] }, hero_title: 'Hi' } } as any, res);
        expect(res.statusCode).toBe(200);
        expect(mockUpsert.mock.calls.map(([row]) => row.value)).toEqual([{ rows: [1] }, 'Hi']);
    });

    it('validates problems and feedback', () => {
        expect(newProblemSchema.parse({ title: 'Two Sum', description: 'd', difficulty: 'Easy' }).difficulty).toBe('easy');
        expect(newProblemSchema.safeParse({ title: 'Two Sum', description: 'd', difficulty: 'easy', code_templates: [] }).success).toBe(false);
        expect(feedbackSchema.safeParse({ status: 'reviewed' }).success).toBe(false);
    });
});

const describeDb = process.env.ADMIN_TEST_DB_URL ? describe : describe.skip;

describeDb('against Postgres', () => {
    const admin = 'aaaaaaaa-0000-4000-8000-000000000001';
    const learner = 'aaaaaaaa-0000-4000-8000-000000000002';
    const q = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows;
    const balance = async () => (await q('select wallet_balance from public.users where id = $1', [learner]))[0].wallet_balance;
    const withdrawal = async () => (await q(`insert into public.withdrawals (user_id, amount, upi_id) values ($1, 10000, 'a@upi') returning id`, [learner]))[0].id;
    const statusOf = async (id: string) => (await q('select status from public.withdrawals where id = $1', [id]))[0].status;

    const cleanup = async () => {
        await q(`delete from public.admin_logs where admin_id = $1`, [admin]);
        await q(`delete from public.withdrawals where user_id = $1`, [learner]);
        await q(`delete from public.problems where slug like 'adm-test-%'`);
        await q(`delete from public.chapters where title = 'adm-test'`);
        for (const id of [admin, learner]) {
            await q('delete from public.users where id = $1', [id]);
            await q('delete from auth.users where id = $1', [id]);
        }
    };

    beforeAll(async () => {
        await cleanup();
        for (const [id, role] of [[admin, 'super_admin'], [learner, 'user']]) {
            await q('insert into auth.users (id, email) values ($1, $2)', [id, `${role}@adm.test`]);
            await q(
                `insert into public.users (id, email, full_name, role) values ($1, $2, 'T', $3)
                 on conflict (id) do update set role = excluded.role`,
                [id, `${role}@adm.test`, role]);
        }
    });
    afterAll(async () => { await cleanup(); await pool.end(); });

    it('approves once, as completed, and cannot then be refunded', async () => {
        const id = await withdrawal();
        const before = await balance();
        await expect(AdminService.processWithdrawal(admin, id, 'approve')).rejects.toThrow(/transaction id/);
        await AdminService.processWithdrawal(admin, id, 'approve', { transactionId: 'UPI123' });
        expect(await statusOf(id)).toBe('completed');
        await expect(AdminService.processWithdrawal(admin, id, 'reject')).rejects.toThrow(/already processed/);
        expect(await balance()).toBe(before);
    });

    it('refunds once under concurrent rejects', async () => {
        const id = await withdrawal();
        const before = await balance();
        const results = await Promise.allSettled([1, 2, 3].map(() => AdminService.processWithdrawal(admin, id, 'reject')));
        expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
        expect(await balance()).toBe(before + 10000);
    });

    it('never refunds a request the old code reported as approved', async () => {
        const id = await withdrawal();
        const before = await balance();
        await q(`insert into public.admin_logs (admin_id, action, new_value) values ($1, $2, '{"action":"approve"}')`,
            [admin, `POST /api/admin/withdrawals/${id}/process`]);
        await expect(AdminService.processWithdrawal(admin, id, 'reject')).rejects.toThrow(/may already be paid/);
        expect(await statusOf(id)).toBe('pending');
        expect(await balance()).toBe(before);
    });

    it('creates, loads and updates a problem with its test cases', async () => {
        const saved = await AdminService.upsertProblem(admin, newProblemSchema.parse({
            title: 'Adm test one', slug: 'adm-test-one', description: 'd', difficulty: 'Hard',
            starter_code: { python: 'pass' }, test_cases: [{ input: '1', expected_output: '2', is_sample: true }],
        }));
        await AdminService.upsertProblem(admin, { title: 'Renamed' }, saved.id);
        const loaded = await AdminService.getProblem(saved.id);
        expect(loaded).toMatchObject({ title: 'Renamed', difficulty: 'hard', starter_code: { python: 'pass' } });
        expect(loaded!.test_cases).toHaveLength(1);
    });

    it('keeps the old steps when a new one cannot be saved', async () => {
        const [chapter] = await q(`insert into public.chapters (chapter_number, title) values (1, 'adm-test') returning id`);
        const step = { step_number: 1, type: 'video', title: 'Keep me', content: {} };
        await AdminChaptersService.replaceSteps(chapter.id, [step]);
        await expect(AdminChaptersService.replaceSteps(chapter.id, [{ ...step, title: 'New' }, { ...step, title: null as any }])).rejects.toThrow();
        expect((await q('select title from public.steps where chapter_id = $1', [chapter.id])).map((r) => r.title)).toEqual(['Keep me']);
    });

    it.each(['getAnalyticsReport', 'getReferralStats'] as const)('%s queries columns that exist', async (name) => {
        const res = response();
        await AdminController[name]({ query: {} } as any, res);
        expect(res.statusCode).toBe(200);
    });
});
