import { supabase, pool } from '../../../config/database';
import { CacheService } from '../../core/services/cache.service';
import { UsersService } from '../../auth/services/users.service';
import logger from '../../../config/logger';
import type { ProblemInput } from '../schemas/content.schemas';


export class AdminService {
    /**
     * Dashboard overview stats
     */
    static async getDashboardStats() {
        try {
            const cached = await CacheService.get<any>('admin:dashboard');
            if (cached) return cached;

            // Run all counts in parallel
            const [usersRes, subsRes, paymentsRes, problemsRes, submissionsRes, referralsRes] = await Promise.all([
                supabase.from('users').select('id', { count: 'exact', head: true }),
                supabase.from('subscriptions').select('id', { count: 'exact', head: true }).eq('status', 'active'),
                supabase.from('payments').select('amount').eq('status', 'captured'),
                supabase.from('problems').select('id', { count: 'exact', head: true }),
                supabase.from('submissions').select('id', { count: 'exact', head: true }),
                supabase.from('referrals').select('id', { count: 'exact', head: true }).in('status', ['active', 'paid']),
            ]);

            // Calculate total revenue
            const totalRevenue = paymentsRes.data?.reduce((sum: number, p: any) => sum + (p.amount || 0), 0) || 0;

            // Recent signups (last 7 days)
            const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
            const { count: recentSignups } = await supabase
                .from('users')
                .select('id', { count: 'exact', head: true })
                .gte('created_at', weekAgo);

            // Today's signups
            const todayStart = new Date();
            todayStart.setHours(0, 0, 0, 0);
            const { count: todaySignups } = await supabase
                .from('users')
                .select('id', { count: 'exact', head: true })
                .gte('created_at', todayStart.toISOString());

            // For MoM user growth
            const { pool } = await import('../../../config/database');
            const userGrowthRes = await pool.query(`
                WITH current_month AS (
                    SELECT COUNT(*) AS count FROM public.users WHERE created_at >= date_trunc('month', CURRENT_DATE)
                ),
                last_month AS (
                    SELECT COUNT(*) AS count FROM public.users WHERE created_at >= date_trunc('month', CURRENT_DATE - INTERVAL '1 month') AND created_at < date_trunc('month', CURRENT_DATE)
                )
                SELECT current_month.count AS curr, last_month.count AS prev FROM current_month, last_month
            `);
            const currUserMonth = parseInt(userGrowthRes.rows[0]?.curr || '0', 10);
            const prevUserMonth = parseInt(userGrowthRes.rows[0]?.prev || '0', 10);
            const user_growth_pct = prevUserMonth === 0 ? (currUserMonth > 0 ? 100 : 0) : ((currUserMonth - prevUserMonth) / prevUserMonth) * 100;

            const revGrowthRes = await pool.query(`
                WITH current_month AS (
                    SELECT COALESCE(SUM(amount), 0) AS sum FROM public.payments WHERE status = 'captured' AND created_at >= date_trunc('month', CURRENT_DATE)
                ),
                last_month AS (
                    SELECT COALESCE(SUM(amount), 0) AS sum FROM public.payments WHERE status = 'captured' AND created_at >= date_trunc('month', CURRENT_DATE - INTERVAL '1 month') AND created_at < date_trunc('month', CURRENT_DATE)
                )
                SELECT current_month.sum AS curr, last_month.sum AS prev FROM current_month, last_month
            `);
            const currRevMonth = parseFloat(revGrowthRes.rows[0]?.curr || '0');
            const prevRevMonth = parseFloat(revGrowthRes.rows[0]?.prev || '0');
            const revenue_growth_pct = prevRevMonth === 0 ? (currRevMonth > 0 ? 100 : 0) : ((currRevMonth - prevRevMonth) / prevRevMonth) * 100;

            const stats = {
                user_growth_pct,
                revenue_growth_pct,
                new_users_today: todaySignups || 0,
                users: {
                    total: usersRes.count || 0,
                    recent_7d: recentSignups || 0,
                    today: todaySignups || 0,
                },
                subscriptions: {
                    active: subsRes.count || 0,
                },
                revenue: {
                    total: totalRevenue,
                    total_display: `₹${(totalRevenue / 100).toLocaleString('en-IN')}`,
                },
                problems: {
                    total: problemsRes.count || 0,
                },
                submissions: {
                    total: submissionsRes.count || 0,
                },
                referrals: {
                    activated: referralsRes.count || 0,
                },
            };

            await CacheService.set('admin:dashboard', stats, 120); // 2 min cache
            return stats;
        } catch (error) {
            logger.error('Dashboard stats error:', error);
            throw new Error('Failed to fetch dashboard stats');
        }
    }

    /**
     * List users with filtering and pagination
     */
    static async listUsers(page: number = 1, limit: number = 20, search?: string, plan?: string) {
        try {
            const offset = (page - 1) * limit;

            let query = supabase
                .from('users')
                .select('id, email, full_name, current_plan, role, xp, streak, created_at, last_active_date', { count: 'exact' });

            if (search) {
                query = query.or(`email.ilike.%${search}%,full_name.ilike.%${search}%`);
            }

            if (plan && plan !== 'all') {
                query = query.eq('current_plan', plan);
            }

            const { data, count, error } = await query
                .order('created_at', { ascending: false })
                .range(offset, offset + limit - 1);

            if (error) throw error;

            return {
                users: data || [],
                total: count || 0,
                page,
                total_pages: Math.ceil((count || 0) / limit),
            };
        } catch (error) {
            logger.error('List users error:', error);
            throw new Error('Failed to list users');
        }
    }

    /**
     * Get detailed user info (admin view)
     */
    static async getUserDetail(userId: string) {
        try {
            const [userRes, subsRes, paymentsRes, submissionsRes, referralsRes, activityRes, radarRes, weeklyRes] = await Promise.all([
                supabase.from('users').select('*').eq('id', userId).single(),
                supabase.from('subscriptions').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
                supabase.from('payments').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
                supabase.from('submissions').select('id, problem_id, solved, language, created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(20),
                supabase.from('referrals').select('*').eq('referrer_id', userId),
                UsersService.getActivityHeatmap(userId),
                UsersService.getSkillRadar(userId),
                UsersService.getWeeklyProgress(userId),
            ]);

            if (userRes.error) throw userRes.error;

            return {
                user: userRes.data,
                subscriptions: subsRes.data || [],
                payments: paymentsRes.data || [],
                recent_submissions: submissionsRes.data || [],
                referrals: referralsRes.data || [],
                analytics: {
                    activity: activityRes,
                    radar: radarRes,
                    weekly: weeklyRes,
                },
            };

        } catch (error) {
            logger.error('Get user detail error:', { userId, error });
            throw new Error('Failed to fetch user details');
        }
    }

    /**
     * Update user role
     */
    static async updateUserRole(adminId: string, targetUserId: string, newRole: string) {
        try {
            if (!['user', 'admin', 'super_admin'].includes(newRole)) {
                throw new Error('Invalid role');
            }

            const { error } = await supabase
                .from('users')
                .update({ role: newRole })
                .eq('id', targetUserId);

            if (error) throw error;

            // Log the action
            await this.createAuditLog(adminId, 'update_role', {
                resource_type: 'user',
                resource_id: targetUserId,
                new_value: { role: newRole },
            });

            await CacheService.delPattern(`user:${targetUserId}:*`);

            return { message: `User role updated to ${newRole}` };
        } catch (error: any) {
            logger.error('Update role error:', { adminId, targetUserId, error: error.message });
            throw error;
        }
    }

    /**
     * Ban/unban user
     */
    static async toggleUserBan(adminId: string, targetUserId: string, banned: boolean) {
        try {
            const { error } = await supabase
                .from('users')
                .update({ is_banned: banned, banned_at: banned ? new Date().toISOString() : null })
                .eq('id', targetUserId);

            if (error) throw error;

            await this.createAuditLog(adminId, banned ? 'ban_user' : 'unban_user', {
                resource_type: 'user',
                resource_id: targetUserId,
            });

            await CacheService.delPattern(`user:${targetUserId}:*`);

            return { message: `User ${banned ? 'banned' : 'unbanned'} successfully` };
        } catch (error) {
            logger.error('Toggle ban error:', { adminId, targetUserId, error });
            throw new Error('Failed to update user ban status');
        }
    }

    // ── Content Management ──────────────────────────────────

    /** Everything the editor needs, by id (the public route is by slug and hides tests). */
    static async getProblem(problemId: string) {
        const { rows: [problem] } = await pool.query(
            `SELECT id, slug, title, description, difficulty, category_id, topic, is_premium, starter_code
               FROM public.problems WHERE id = $1`,
            [problemId],
        );
        if (!problem) return null;
        const { rows } = await pool.query(
            `SELECT input, expected_output, is_sample, explanation
               FROM public.problem_test_cases WHERE problem_id = $1 ORDER BY sort_order, created_at`,
            [problemId],
        );
        return { ...problem, test_cases: rows };
    }

    /**
     * Create (no id) or update a problem and its test cases in one transaction.
     * `input` must already be validated: its keys become column names.
     */
    static async upsertProblem(adminId: string, input: ProblemInput, problemId?: string) {
        const { test_cases, ...fields } = input;
        const columns: Record<string, unknown> = { ...fields };
        if (fields.starter_code) columns.starter_code = JSON.stringify(fields.starter_code);

        const client = await pool.connect();
        let saved: any;
        let oldSlug: string | undefined;
        try {
            await client.query('BEGIN');
            if (!columns.topic && columns.category_id) {
                const { rows: [category] } = await client.query('SELECT name FROM public.categories WHERE id = $1', [columns.category_id]);
                if (category) columns.topic = category.name;
            }
            if (problemId) {
                const { rows: [old] } = await client.query('SELECT slug FROM public.problems WHERE id = $1 FOR UPDATE', [problemId]);
                if (!old) throw Object.assign(new Error('Problem not found'), { statusCode: 404 });
                oldSlug = old.slug;
                const keys = Object.keys(columns);
                const sets = keys.map((k, i) => `${k} = $${i + 2}`).concat('updated_at = NOW()');
                ({ rows: [saved] } = await client.query(
                    `UPDATE public.problems SET ${sets.join(', ')} WHERE id = $1 RETURNING id, slug, title`,
                    [problemId, ...keys.map((k) => columns[k])],
                ));
            } else {
                columns.topic ??= 'General';
                columns.slug ??= String(columns.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
                const keys = Object.keys(columns);
                ({ rows: [saved] } = await client.query(
                    `INSERT INTO public.problems (${keys.join(', ')}, order_index)
                     VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')}, (SELECT COALESCE(MAX(order_index), 0) + 1 FROM public.problems))
                     RETURNING id, slug, title`,
                    keys.map((k) => columns[k]),
                ));
            }
            if (test_cases) {
                await client.query('DELETE FROM public.problem_test_cases WHERE problem_id = $1', [saved.id]);
                for (const [i, t] of test_cases.entries()) {
                    await client.query(
                        `INSERT INTO public.problem_test_cases (problem_id, input, expected_output, is_sample, explanation, sort_order)
                         VALUES ($1, $2, $3, $4, $5, $6)`,
                        [saved.id, t.input, t.expected_output, t.is_sample ?? false, t.explanation ?? null, i],
                    );
                }
            }
            await client.query('COMMIT');
        } catch (error) {
            await client.query('ROLLBACK');
            logger.error('Upsert problem error:', { adminId, error });
            throw error;
        } finally {
            client.release();
        }

        await this.createAuditLog(adminId, problemId ? 'update_problem' : 'create_problem', {
            resource_type: 'problem',
            resource_id: saved.id,
            new_value: { title: saved.title, fields: Object.keys(input) },
        });
        await CacheService.delPattern('problems:*');
        for (const slug of new Set([oldSlug, saved.slug].filter(Boolean))) await CacheService.delPattern(`problem:${slug}:*`);
        return saved;
    }

    /**
     * Delete a problem (blocked with 409 when submissions or run history exist so history isn't destroyed)
     */
    static async deleteProblem(adminId: string, problemId: string) {
        try {
            const historyTables = ['submissions', 'problem_submissions', 'problem_runs'] as const;
            for (const table of historyTables) {
                const { count, error: countErr } = await supabase
                    .from(table)
                    .select('id', { count: 'exact', head: true })
                    .eq('problem_id', problemId);
                if (countErr) {
                    if (countErr.code === '42P01' || countErr.code === 'PGRST205') continue;
                    throw countErr;
                }
                if ((count ?? 0) > 0) {
                    const err: any = new Error('Cannot delete a problem that already has submissions or run history');
                    err.statusCode = 409;
                    err.code = 'CONFLICT';
                    throw err;
                }
            }

            const { error } = await supabase
                .from('problems')
                .delete()
                .eq('id', problemId);

            if (error) throw error;

            await this.createAuditLog(adminId, 'delete_problem', { resource_type: 'problem', resource_id: problemId });
            await CacheService.delPattern('problems:*');

            return { message: 'Problem deleted' };
        } catch (error: any) {
            if (error?.statusCode === 409) throw error;
            logger.error('Delete problem error:', { adminId, problemId, error });
            throw new Error('Failed to delete problem');
        }
    }

    // ── Audit Logs ──────────────────────────────────────────

    /**
     * Create an audit log entry
     */
    static async createAuditLog(adminId: string, action: string, details: Record<string, any>) {
        try {
            const { error } = await supabase.from('admin_logs').insert({
                admin_id: adminId,
                action,
                resource_type: details.resource_type || null,
                resource_id: details.resource_id || null,
                old_value: details.old_value || null,
                new_value: details.new_value || null,
                ip_address: null,
                created_at: new Date().toISOString(),
            });
            if (error) logger.error('Audit log creation error:', { adminId, action, error });
        } catch (error) {
            logger.error('Audit log creation error:', { adminId, action, error });
            // Don't throw — audit log failure shouldn't block the operation
        }
    }

    /**
     * Get audit logs with filtering
     */
    static async getAuditLogs(page: number = 1, limit: number = 50, filters: any = {}) {
        try {
            const offset = (page - 1) * limit;

            let query = supabase
                .from('admin_logs')
                .select('*, admin:users!admin_id(full_name, email)', { count: 'exact' });

            if (filters.action) {
                query = query.eq('action', filters.action);
            }
            if (filters.admin_id) {
                query = query.eq('admin_id', filters.admin_id);
            }
            if (filters.target_id) {
                // assume resource_id acts as target_id
                query = query.eq('resource_id', filters.target_id);
            }
            if (filters.from_date) {
                query = query.gte('created_at', filters.from_date);
            }
            if (filters.to_date) {
                query = query.lte('created_at', filters.to_date);
            }

            const { data, count, error } = await query
                .order('created_at', { ascending: false })
                .range(offset, offset + limit - 1);

            if (error) throw error;

            return {
                logs: data || [],
                total: count || 0,
                page,
                total_pages: Math.ceil((count || 0) / limit),
            };
        } catch (error) {
            logger.error('Get audit logs error:', error);
            throw new Error('Failed to fetch audit logs');
        }
    }

    // ── Withdrawal Management ───────────────────────────────

    /**
     * Get pending withdrawals
     */
    static async getWithdrawals(status: string = 'pending', page: number = 1, limit: number = 20) {
        try {
            const { pool } = await import('../../../config/database');
            const offset = (page - 1) * limit;

            let data = [];
            let count = 0;

            try {
                const countRes = await pool.query(`SELECT COUNT(*) FROM public.withdrawals WHERE status = $1`, [status]);
                count = parseInt(countRes.rows[0].count, 10);

                const dataRes = await pool.query(`
                    SELECT w.*, w.created_at AS requested_at, u.full_name, u.email, u.phone,
                           rw.upi_id AS rw_upi, rw.bank_account, rw.ifsc_code, rw.account_holder_name
                    FROM public.withdrawals w
                    LEFT JOIN public.users u ON u.id = w.user_id
                    LEFT JOIN public.referral_withdrawals rw ON rw.id = w.id
                    WHERE w.status = $1
                    ORDER BY w.created_at DESC
                    LIMIT $2 OFFSET $3
                `, [status, limit, offset]);

                data = dataRes.rows.map(r => ({
                    ...r,
                    upi_id: r.rw_upi || r.upi_id,
                    bank_account: r.bank_account || r.bank_account,
                    user: { full_name: r.full_name, email: r.email, phone: r.phone }
                }));
            } catch (err: any) {
                try {
                    const countRes = await pool.query(`SELECT COUNT(*) FROM public.withdrawals WHERE status = $1`, [status]);
                    count = parseInt(countRes.rows[0].count, 10);

                    const dataRes = await pool.query(`
                        SELECT w.*, w.created_at AS requested_at, u.full_name, u.email, u.phone,
                               w.upi_id, w.bank_account, w.ifsc_code, w.account_holder_name
                        FROM public.withdrawals w
                        LEFT JOIN public.users u ON u.id = w.user_id
                        WHERE w.status = $1
                        ORDER BY w.created_at DESC
                        LIMIT $2 OFFSET $3
                    `, [status, limit, offset]);

                    data = dataRes.rows.map(r => ({
                        ...r,
                        user: { full_name: r.full_name, email: r.email, phone: r.phone }
                    }));
                } catch (e2: any) {
                    const dataRes = await pool.query(`
                        SELECT w.*, w.created_at AS requested_at, u.full_name, u.email, u.phone
                        FROM public.withdrawals w
                        LEFT JOIN public.users u ON u.id = w.user_id
                        WHERE w.status = $1
                        ORDER BY w.created_at DESC
                        LIMIT $2 OFFSET $3
                    `, [status, limit, offset]);
                    
                    data = dataRes.rows.map(r => ({
                        ...r,
                        user: { full_name: r.full_name, email: r.email, phone: r.phone }
                    }));
                }
            }

            return {
                withdrawals: data,
                total: count,
                page,
                total_pages: Math.ceil(count / limit),
            };
        } catch (error) {
            logger.error('Get withdrawals error:', error);
            throw new Error('Failed to fetch withdrawals');
        }
    }

    /**
     * Process withdrawal (approve/reject). One transaction with the row locked,
     * so a request is paid or refunded exactly once. Approve records a payment
     * already made by hand (UPI), so it needs the transaction reference.
     */
    static async processWithdrawal(
        adminId: string,
        withdrawalId: string,
        action: 'approve' | 'reject',
        details: { transactionId?: string; note?: string } = {},
    ) {
        const fail = (message: string, statusCode: number) => Object.assign(new Error(message), { statusCode });
        if (action === 'approve' && !details.transactionId) throw fail('Enter the UPI transaction id of the payment', 400);

        const client = await pool.connect();
        let userId: string;
        try {
            await client.query('BEGIN');
            const { rows: [row] } = await client.query(
                'SELECT user_id, amount, status FROM public.withdrawals WHERE id = $1 FOR UPDATE',
                [withdrawalId],
            );
            if (!row) throw fail('Withdrawal not found', 404);
            if (!['pending', 'processing'].includes(row.status)) throw fail('Withdrawal already processed', 409);
            userId = row.user_id;

            if (action === 'reject') {
                // Approvals used to fail silently, leaving paid requests "pending".
                // The request log still shows them: never refund one of those.
                const { rows: approved } = await client.query(
                    `SELECT 1 FROM public.admin_logs
                      WHERE action LIKE 'POST %/withdrawals/' || $1 || '/process%' AND new_value->>'action' = 'approve'
                      LIMIT 1`,
                    [withdrawalId],
                );
                if (approved.length) {
                    throw fail('This request was approved earlier and may already be paid. Approve it with the transaction id instead of refunding it.', 409);
                }
                await client.query('UPDATE public.users SET wallet_balance = COALESCE(wallet_balance, 0) + $1 WHERE id = $2', [row.amount, row.user_id]);
            }

            await client.query(
                `UPDATE public.withdrawals
                    SET status = $2, transaction_id = $3, admin_note = $4, processed_by = $5, processed_at = NOW(), updated_at = NOW()
                  WHERE id = $1`,
                [withdrawalId, action === 'approve' ? 'completed' : 'rejected', details.transactionId ?? null, details.note ?? null, adminId],
            );
            await client.query('COMMIT');
        } catch (error: any) {
            await client.query('ROLLBACK');
            logger.error('Process withdrawal error:', { adminId, withdrawalId, error: error.message });
            throw error;
        } finally {
            client.release();
        }

        await CacheService.delPattern(`user:${userId}:*`);
        await this.createAuditLog(adminId, `withdrawal_${action}`, {
            resource_type: 'withdrawal',
            resource_id: withdrawalId,
            new_value: { user_id: userId, transaction_id: details.transactionId, note: details.note },
        });

        return { message: `Withdrawal ${action === 'approve' ? 'approved' : 'rejected'}` };
    }

    // ── Flagged Referrals ───────────────────────────────────

    /**
     * Get suspicious referrals for review
     */
    static async getFlaggedReferrals(page: number = 1, limit: number = 20) {
        try {
            const offset = (page - 1) * limit;

            const { data, count, error } = await supabase
                .from('referrals')
                .select('*, referrer:users!referrer_id(full_name, email), referred:users!referred_user_id(full_name, email)', { count: 'exact' })
                .eq('is_suspicious', true)
                .order('created_at', { ascending: false })
                .range(offset, offset + limit - 1);

            if (error) throw error;

            return {
                referrals: data || [],
                total: count || 0,
                page,
                total_pages: Math.ceil((count || 0) / limit),
            };
        } catch (error) {
            logger.error('Get flagged referrals error:', error);
            throw new Error('Failed to fetch flagged referrals');
        }
    }
}
