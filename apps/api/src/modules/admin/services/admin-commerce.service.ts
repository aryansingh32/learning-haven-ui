import { z } from 'zod';
import { supabase, pool } from '../../../config/database';
import logger from '../../../config/logger';

const couponBaseSchema = z.object({
    code: z.string().trim().min(2).max(64).transform((s) => s.toUpperCase()),
    name: z.string().trim().max(120).optional().nullable(),
    type: z.enum(['percentage', 'fixed_amount']),
    value: z.number().int().positive(),
    max_discount: z.number().int().nonnegative().optional().nullable(),
    max_uses: z.number().int().positive().optional().nullable(),
    min_order_amount: z.number().int().nonnegative().optional().nullable(),
    applicable_plan_slugs: z.array(z.string().trim().min(1)).optional().nullable(),
    applicable_billing_cycles: z.array(z.string().trim().min(1)).optional().nullable(),
    one_use_per_user: z.boolean().optional(),
    valid_from: z.string().optional().nullable(),
    expires_at: z.string().optional().nullable(),
    is_active: z.boolean().optional(),
    is_public: z.boolean().optional(),
    description: z.string().max(500).optional().nullable(),
}).superRefine((val, ctx) => {
    if (val.type === 'percentage' && val.value > 100) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Percentage discount cannot exceed 100', path: ['value'] });
    }
});

const couponUpdateSchema = z.object({
    code: z.string().trim().min(2).max(64).transform((s) => s.toUpperCase()).optional(),
    name: z.string().trim().max(120).optional().nullable(),
    type: z.enum(['percentage', 'fixed_amount']).optional(),
    value: z.number().int().positive().optional(),
    max_discount: z.number().int().nonnegative().optional().nullable(),
    max_uses: z.number().int().positive().optional().nullable(),
    min_order_amount: z.number().int().nonnegative().optional().nullable(),
    applicable_plan_slugs: z.array(z.string().trim().min(1)).optional().nullable(),
    applicable_billing_cycles: z.array(z.string().trim().min(1)).optional().nullable(),
    one_use_per_user: z.boolean().optional(),
    valid_from: z.string().optional().nullable(),
    expires_at: z.string().optional().nullable(),
    is_active: z.boolean().optional(),
    is_public: z.boolean().optional(),
    description: z.string().max(500).optional().nullable(),
}).superRefine((val, ctx) => {
    if (val.type === 'percentage' && val.value !== undefined && val.value > 100) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Percentage discount cannot exceed 100', path: ['value'] });
    }
});

export class AdminCommerceService {
    // ── Plans ─────────────────────────────────────────────────────────────
    static async listPlans() {
        const { data, error } = await supabase
            .from('plans_config')
            .select('*')
            .order('order_index', { ascending: true });
        if (error) throw error;
        return data;
    }

    static async createPlan(data: any) {
        const { data: created, error } = await supabase
            .from('plans_config')
            .insert([data])
            .select()
            .single();
        if (error) throw error;
        
        // Invalidate cache (could trigger an API route or let utils/plans handle it over time,
        // but we'll manually clear if needed, or let 5 min TTL expire)
        return created;
    }

    static async updatePlan(id: string, data: any) {
        const { data: updated, error } = await supabase
            .from('plans_config')
            .update({ ...data, updated_at: new Date().toISOString() })
            .eq('id', id)
            .select()
            .single();
        if (error) throw error;
        return updated;
    }

    static async deletePlan(id: string) {
        const { error } = await supabase
            .from('plans_config')
            .delete()
            .eq('id', id);
        if (error) throw error;
        return { success: true };
    }
    // ── Coupons ───────────────────────────────────────────────────────────
    static async listCoupons() {
        const { data, error } = await supabase
            .from('coupons')
            .select('*')
            .order('created_at', { ascending: false });

        if (error) throw error;
        return data;
    }

    static async createCoupon(rawData: any) {
        const parsed = couponBaseSchema.safeParse(rawData);
        if (!parsed.success) {
            const err = new Error(parsed.error.issues.map((i) => i.message).join('; ')) as Error & { statusCode?: number };
            err.statusCode = 400;
            throw err;
        }
        const data = parsed.data;
        const { data: created, error } = await supabase
            .from('coupons')
            .insert([{
                code: data.code,
                name: data.name ?? data.code,
                type: data.type,
                value: data.value,
                max_discount: data.max_discount ?? null,
                max_uses: data.max_uses ?? null,
                min_order_amount: data.min_order_amount ?? 0,
                applicable_plan_slugs: data.applicable_plan_slugs ?? null,
                applicable_billing_cycles: data.applicable_billing_cycles ?? null,
                one_use_per_user: data.one_use_per_user ?? true,
                valid_from: data.valid_from || null,
                expires_at: data.expires_at || null,
                is_active: data.is_active ?? true,
                is_public: data.is_public ?? false,
                description: data.description ?? null,
            }])
            .select()
            .single();

        if (error) throw error;
        return created;
    }

    static async updateCoupon(id: string, rawData: any) {
        const parsed = couponUpdateSchema.safeParse(rawData);
        if (!parsed.success) {
            const err = new Error(parsed.error.issues.map((i) => i.message).join('; ')) as Error & { statusCode?: number };
            err.statusCode = 400;
            throw err;
        }
        const data = parsed.data;
        const updatePayload: Record<string, unknown> = { updated_at: new Date().toISOString() };
        for (const [k, v] of Object.entries(data)) {
            if (v !== undefined) updatePayload[k] = v;
        }

        const { data: updated, error } = await supabase
            .from('coupons')
            .update(updatePayload)
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;
        return updated;
    }

    static async deleteCoupon(id: string) {
        const { error } = await supabase
            .from('coupons')
            .delete()
            .eq('id', id);

        if (error) throw error;
        return { success: true };
    }

    // ── Revenue Analytics ─────────────────────────────────────────────────
    static async getRevenueStats() {
        try {
            // Get total revenue from payments (stored in paise; convert to rupees for admin UI).
            const paymentsResult = await pool.query(`
                SELECT 
                    SUM(COALESCE(final_amount, amount)) / 100.0 as total_revenue,
                    SUM(CASE WHEN created_at >= CURRENT_DATE THEN COALESCE(final_amount, amount) ELSE 0 END) / 100.0 as revenue_today,
                    SUM(CASE WHEN created_at >= date_trunc('month', CURRENT_DATE) THEN COALESCE(final_amount, amount) ELSE 0 END) / 100.0 as revenue_this_month,
                    SUM(CASE WHEN created_at >= date_trunc('month', CURRENT_DATE - INTERVAL '1 month') 
                             AND created_at < date_trunc('month', CURRENT_DATE) THEN COALESCE(final_amount, amount) ELSE 0 END) / 100.0 as revenue_last_month,
                    COUNT(*) as total_orders
                FROM public.payments
                WHERE status = 'captured'
            `);
            
            const stats = paymentsResult.rows[0];

            // Get subscriptions count
            const subsResult = await pool.query(`
                SELECT COUNT(*) as active_subscriptions
                FROM public.subscriptions
                WHERE status = 'active'
            `);

            // Compute daily revenue for chart (rupees)
            const dailyResult = await pool.query(`
                SELECT date_trunc('day', created_at) as date, SUM(COALESCE(final_amount, amount)) / 100.0 as amount
                FROM public.payments
                WHERE status = 'captured'
                  AND created_at >= CURRENT_DATE - INTERVAL '30 days'
                GROUP BY date_trunc('day', created_at)
                ORDER BY date ASC
            `);

            return {
                total_revenue: parseFloat(stats.total_revenue || '0'),
                revenue_today: parseFloat(stats.revenue_today || '0'),
                revenue_this_month: parseFloat(stats.revenue_this_month || '0'),
                revenue_last_month: parseFloat(stats.revenue_last_month || '0'),
                total_orders: parseInt(stats.total_orders || '0', 10),
                active_subscriptions: parseInt(subsResult.rows[0].active_subscriptions || '0', 10),
                daily_revenue: dailyResult.rows.map(row => ({
                    date: row.date.toISOString().split('T')[0],
                    amount: parseFloat(row.amount)
                })),
                // Placeholders for advanced metrics
                mrr: 0,
                arr: 0,
                new_subscriptions_today: 0,
                churn_rate: 0,
                avg_revenue_per_user: 0,
                ltv: 0,
                failed_orders: 0,
                refunded_orders: 0,
                pending_withdrawals: 0,
                total_referral_payouts: 0,
                conversion_rate: 0,
                plan_distribution: []
            };
        } catch (error) {
            logger.error('Admin getRevenueStats error:', error);
            throw new Error('Failed to get revenue stats');
        }
    }
}
