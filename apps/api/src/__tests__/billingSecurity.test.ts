/**
 * Regressions for the P0/P1 money findings: free unlock through a plan order, enrollment
 * with a payment for something else, referral over-withdrawal and analytics SQL injection.
 */
jest.mock('../config/database', () => ({ pool: { query: jest.fn(), connect: jest.fn() }, supabase: { auth: { getUser: jest.fn() }, from: jest.fn() } }));

import express from 'express';
import request from 'supertest';
import { pool, supabase } from '../config/database';
import razorpay from '../config/razorpay';
import paymentsRouter from '../modules/billing/routes/payments.v2';
import { PaymentsV2Service } from '../modules/billing/services/payments.v2.service';
import { ReferralsService } from '../modules/billing/services/referrals.service';
import { EnrollmentController } from '../modules/apprenticeship/enrollment.controller';
import { ApprenticeshipController } from '../modules/apprenticeship/programs.controller';
import { ApprenticeshipAdminService } from '../modules/apprenticeship/admin.service';
import { TEST_USER } from './setup';

const poolQuery = pool.query as jest.Mock;
const clientQuery = jest.fn();
const from = supabase.from as jest.Mock;
const PROGRAM = 'a1000000-0000-4000-a000-000000000001';
const OTHER = 'a1000000-0000-4000-a000-000000000002';
const COURSE = 'c0000000-0000-4000-a000-000000000001';

// Any supabase query chain resolves to the given row.
const chain = (data: unknown) => {
    const q: any = {};
    for (const m of ['select', 'eq', 'in', 'order', 'limit', 'insert', 'update']) q[m] = jest.fn(() => q);
    q.single = q.maybeSingle = jest.fn().mockResolvedValue({ data, error: null });
    q.then = (resolve: any) => resolve({ data, error: null });
    return q;
};
const res = () => {
    const r: any = {};
    r.status = jest.fn(() => r);
    r.json = jest.fn(() => r);
    return r;
};
const ran = (m: jest.Mock, re: RegExp) => m.mock.calls.filter((c) => re.test(String(c[0])));

beforeEach(() => {
    jest.clearAllMocks();
    (pool.connect as jest.Mock).mockResolvedValue({ query: clientQuery, release: jest.fn() });
});

describe('plan orders cannot unlock a resource', () => {
    const layers = (paymentsRouter as any).stack.find((l: any) => l.route?.path === '/create-order').route.stack;
    // The zod validation layer is the one right before the controller.
    const app = express().use(express.json()).post('/o', layers.at(-2).handle, (_req: any, r: any) => { r.json({ ok: true }); });
    const body = { plan_id: COURSE, billing_cycle: 'monthly' };

    it('the route refuses resource fields', async () => {
        await request(app).post('/o').send(body).expect(200);
        for (const extra of [{ resource_type: 'course', resource_id: COURSE }, { resource_id: COURSE }, { course_id: COURSE }]) {
            await request(app).post('/o').send({ ...body, ...extra }).expect(422);
        }
    });

    it('a pending free order that names a course grants the plan only', async () => {
        const payment = { id: 'pay-old', user_id: TEST_USER.id, plan_id: 'free-plan', status: 'created', final_amount: 0, billing_cycle: 'monthly',
            metadata: { purchase_kind: 'resource', resource_type: 'course', resource_id: COURSE } };
        clientQuery.mockImplementation((sql: string) => {
            if (/for update/i.test(sql)) return Promise.resolve({ rows: [payment] });
            if (/from public\.plans/i.test(sql)) return Promise.resolve({ rows: [{ slug: 'free', name: 'Free' }] });
            return Promise.resolve({ rows: [{ id: 'sub-1' }] });
        });
        const out = await PaymentsV2Service.verifyAndActivate(TEST_USER.id, 'free_order_1', 'x', 'x');
        expect(out.courseIds).toEqual([]);
        expect(ran(clientQuery, /user_entitlements/i)).toHaveLength(0);
    });
});

describe('apprenticeship enrollment is bound to its payment', () => {
    const paid = { id: 'pay-1', plan_id: null, status: 'created', metadata: { type: 'apprenticeship', program_id: PROGRAM } };
    const db = (payment: unknown, used: unknown[] = []) => clientQuery.mockImplementation((sql: string) => {
        if (/from public\.payments/i.test(sql)) return Promise.resolve({ rows: payment ? [payment] : [] });
        if (/where payment_id = \$1/i.test(sql)) return Promise.resolve({ rows: used });
        if (/from public\.apprenticeship_programs/i.test(sql)) return Promise.resolve({ rows: [{ id: PROGRAM, title: 'P', duration_days: 30 }] });
        if (/from public\.apprenticeship_projects/i.test(sql)) return Promise.resolve({ rows: [{ id: 'proj-1' }] });
        if (/insert into public\.apprenticeship_enrollments/i.test(sql)) return Promise.resolve({ rows: [{ id: 'enr-1' }] });
        return Promise.resolve({ rows: [] });
    });
    const enroll = async (programId: string) => {
        const r = res();
        await EnrollmentController.enroll({ user: TEST_USER, body: { programId, paymentId: 'p', orderId: 'order_1', signature: 's' } } as any, r);
        return r;
    };
    beforeEach(() => from.mockImplementation(() => chain(null)));

    it.each([
        ['no order of the caller', null, PROGRAM],
        ['an order for another program', paid, OTHER],
        ['a plan order', { ...paid, plan_id: 'plan-1' }, PROGRAM],
        ['a course order', { ...paid, metadata: { resource_type: 'course' } }, PROGRAM],
        ['a refunded order', { ...paid, status: 'refunded' }, PROGRAM],
    ])('refuses %s', async (_name, payment, programId) => {
        db(payment);
        const r = await enroll(programId);
        expect(r.status).toHaveBeenCalledWith(400);
        expect(ran(clientQuery, /insert into|update public/i)).toHaveLength(0);
    });

    it('refuses a payment already spent', async () => {
        db(paid, [{}]);
        expect((await enroll(PROGRAM)).status).toHaveBeenCalledWith(409);
        expect(ran(clientQuery, /insert into/i)).toHaveLength(0);
    });

    it('looks the order up by owner and enrolls in one transaction', async () => {
        db(paid);
        expect((await enroll(PROGRAM)).status).toHaveBeenCalledWith(201);
        expect(ran(clientQuery, /for update/i)[0][1]).toEqual(['order_1', TEST_USER.id]);
        expect(clientQuery.mock.calls.slice(-1)[0][0]).toBe('COMMIT');
    });

    it('records the order with the columns the payments table requires, and fails if it cannot', async () => {
        from.mockImplementation((t: string) => chain(t === 'apprenticeship_programs' ? { id: PROGRAM, title: 'P', price_inr: 500000 } : null));
        poolQuery.mockResolvedValue({ rows: [] });
        const order = async () => {
            const r = res();
            await EnrollmentController.createOrder({ user: TEST_USER, body: { programId: PROGRAM } } as any, r);
            return r;
        };
        await order();
        expect(razorpay.orders.create).toHaveBeenCalled();
        const [sql, params] = poolQuery.mock.calls[0];
        expect(sql).toMatch(/final_amount[\s\S]*billing_cycle/);
        expect(params[8]).toMatchObject({ type: 'apprenticeship', program_id: PROGRAM, resource_type: 'apprenticeship_program', resource_id: PROGRAM });
        poolQuery.mockRejectedValueOnce(new Error('insert failed'));
        expect((await order()).status).toHaveBeenCalledWith(500);
    });
});

describe('legacy referral withdrawal', () => {
    beforeEach(() => from.mockImplementation((t: string) => chain(t === 'users' ? { id: TEST_USER.id } : [])));

    it('debits under a row lock, in one transaction', async () => {
        clientQuery.mockImplementation((sql: string) => Promise.resolve({ rows: /select wallet_balance/i.test(sql) ? [{ wallet_balance: 20000 }] : [{ id: 'w-1' }] }));
        await expect(ReferralsService.requestWithdrawal(TEST_USER.id, 20000, 'a@upi')).resolves.toEqual({ id: 'w-1' });
        expect(ran(clientQuery, /for update/i)).toHaveLength(1);
        expect(clientQuery.mock.calls[0][0]).toBe('BEGIN');
        expect(clientQuery.mock.calls.slice(-1)[0][0]).toBe('COMMIT');
    });

    it('records nothing when the locked balance is too low', async () => {
        clientQuery.mockImplementation(() => Promise.resolve({ rows: [{ wallet_balance: 0 }] }));
        await expect(ReferralsService.requestWithdrawal(TEST_USER.id, 20000, 'a@upi')).rejects.toThrow('Insufficient wallet balance');
        expect(ran(clientQuery, /insert into|update/i).filter((c) => !/for update/i.test(c[0]))).toHaveLength(0);
    });
});

describe('apprenticeship analytics', () => {
    const attack = "x'; drop table users; --";

    it('binds programId instead of splicing it into SQL', async () => {
        poolQuery.mockResolvedValue({ rows: [] });
        from.mockImplementation(() => chain([]));
        await ApprenticeshipAdminService.getAnalytics(attack);
        expect(poolQuery).toHaveBeenCalledTimes(3);
        for (const [sql, params] of poolQuery.mock.calls) {
            expect(sql).not.toContain(attack);
            expect(params).toEqual([attack]);
        }
    });

    it('rejects a programId that is not a UUID', async () => {
        const r = res();
        await ApprenticeshipController.adminAnalytics({ query: { programId: attack } } as any, r);
        expect(r.status).toHaveBeenCalledWith(400);
        expect(poolQuery).not.toHaveBeenCalled();
    });
});
