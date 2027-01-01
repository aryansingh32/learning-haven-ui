import { isMasked, isSecretKey, keyStatus, maskSettings } from '../services/secrets';
import { SYSTEM_PROMPT } from '../../../config/openai';
import { Request, Response } from 'express';
import { AuthRequest } from '../../../middleware/auth';
import { AdminService } from '../services/admin.service';
import { CategoriesService } from '../../learning/services/categories.service';
import { CoursesService } from '../../learning/services/courses.service';
import { TasksService } from '../../apprenticeship/services/tasks.service';
import { FeedbackService } from '../../learning/services/feedback.service';
import { JobsService } from '../../apprenticeship/services/jobs.service';
import { AdminChaptersService } from '../services/admin-chapters.service';
import { RoutesService } from '../../learning/services/routes.service';
import { CacheService } from '../../core/services/cache.service';
import { supabase } from '../../../config/database';
import { AdminHealthService } from '../services/admin-health.service';
import logger from '../../../config/logger';
import { env } from '../../../config/env';

export class AdminController {
    // ══════════════════════════════════════════════════════════
    // DASHBOARD
    // ══════════════════════════════════════════════════════════

    static async getDashboard(req: Request, res: Response) {
        try {
            const stats = await AdminService.getDashboardStats();
            res.json(stats);
        } catch (error) {
            logger.error('Admin dashboard error:', error);
            res.status(500).json({ error: 'Failed to fetch dashboard' });
        }
    }

    // ══════════════════════════════════════════════════════════
    // USER MANAGEMENT
    // ══════════════════════════════════════════════════════════

    static async listUsers(req: Request, res: Response) {
        try {
            const page = parseInt(req.query.page as string) || 1;
            const limit = parseInt(req.query.limit as string) || 20;
            const search = req.query.search as string | undefined;
            const plan = req.query.plan as string | undefined;
            const result = await AdminService.listUsers(page, limit, search, plan);
            res.json(result);
        } catch (error) {
            logger.error('Admin list users error:', error);
            res.status(500).json({ error: 'Failed to list users' });
        }
    }

    static async getUserDetail(req: Request, res: Response) {
        try {
            const userId = req.params.id as string;
            const detail = await AdminService.getUserDetail(userId);
            res.json(detail);
        } catch (error) {
            logger.error('Admin user detail error:', error);
            res.status(500).json({ error: 'Failed to fetch user details' });
        }
    }

    static async updateUserRole(req: Request, res: Response) {
        try {
            const adminId = (req as AuthRequest).user!.id;
            const targetId = req.params.id as string;
            const { role } = req.body;
            const result = await AdminService.updateUserRole(adminId, targetId, role);
            res.json(result);
        } catch (error: any) {
            logger.error('Update role error:', error);
            if (error.message === 'Invalid role') return res.status(400).json({ error: error.message });
            res.status(500).json({ error: 'Failed to update user role' });
        }
    }

    static async toggleUserBan(req: Request, res: Response) {
        try {
            const adminId = (req as AuthRequest).user!.id;
            const targetId = req.params.id as string;
            const { banned } = req.body;
            const result = await AdminService.toggleUserBan(adminId, targetId, banned);
            res.json(result);
        } catch (error) {
            logger.error('Toggle ban error:', error);
            res.status(500).json({ error: 'Failed to update user ban' });
        }
    }

    // ══════════════════════════════════════════════════════════
    // PROBLEM MANAGEMENT
    // ══════════════════════════════════════════════════════════

    static async createProblem(req: Request, res: Response) {
        try {
            const adminId = (req as AuthRequest).user!.id;
            const result = await AdminService.upsertProblem(adminId, req.body);
            res.status(201).json(result);
        } catch (error) {
            logger.error('Create problem error:', error);
            res.status(500).json({ error: 'Failed to create problem' });
        }
    }

    static async updateProblem(req: Request, res: Response) {
        try {
            const adminId = (req as AuthRequest).user!.id;
            const problemId = req.params.id as string;
            const result = await AdminService.upsertProblem(adminId, { ...req.body, id: problemId });
            res.json(result);
        } catch (error) {
            logger.error('Update problem error:', error);
            res.status(500).json({ error: 'Failed to update problem' });
        }
    }

    static async deleteProblem(req: Request, res: Response) {
        try {
            const adminId = (req as AuthRequest).user!.id;
            const problemId = req.params.id as string;
            const result = await AdminService.deleteProblem(adminId, problemId);
            res.json(result);
        } catch (error: any) {
            if (error?.statusCode === 409) {
                return res.status(409).json({ error: error.message });
            }
            logger.error('Delete problem error:', error);
            res.status(500).json({ error: 'Failed to delete problem' });
        }
    }

    /**
     * POST /api/admin/problems/import — Bulk import from Google Sheets/CSV
     */
    static async importProblems(req: Request, res: Response) {
        try {
            const adminId = (req as AuthRequest).user!.id;
            let problems = req.body.problems;
            const sheetUrl = req.body.sheet_url;

            if (sheetUrl) {
                const { GoogleSheetsService } = await import('../../core/services/googleSheets.service');
                problems = await GoogleSheetsService.fetchCsvData(sheetUrl);
            }

            if (!Array.isArray(problems) || problems.length === 0) {
                return res.status(400).json({ error: 'problems array or valid sheet_url is required' });
            }
            const result = await CategoriesService.importProblems(adminId, problems);
            res.json(result);
        } catch (error: any) {
            logger.error('Import problems error:', error);
            res.status(500).json({ error: error.message || 'Failed to import problems' });
        }
    }

    // ══════════════════════════════════════════════════════════
    // CATEGORY MANAGEMENT
    // ══════════════════════════════════════════════════════════

    static async createCategory(req: Request, res: Response) {
        try {
            const result = await CategoriesService.createCategory(req.body);
            res.status(201).json(result);
        } catch (error) {
            logger.error('Create category error:', error);
            res.status(500).json({ error: 'Failed to create category' });
        }
    }

    static async updateCategory(req: Request, res: Response) {
        try {
            const result = await CategoriesService.updateCategory(req.params.id as string, req.body);
            res.json(result);
        } catch (error) {
            logger.error('Update category error:', error);
            res.status(500).json({ error: 'Failed to update category' });
        }
    }

    static async deleteCategory(req: Request, res: Response) {
        try {
            const result = await CategoriesService.deleteCategory(req.params.id as string);
            res.json(result);
        } catch (error) {
            logger.error('Delete category error:', error);
            res.status(500).json({ error: 'Failed to delete category' });
        }
    }

    // ══════════════════════════════════════════════════════════
    // PATTERN MANAGEMENT
    // ══════════════════════════════════════════════════════════

    static async createPattern(req: Request, res: Response) {
        try {
            const result = await CategoriesService.createPattern(req.body);
            res.status(201).json(result);
        } catch (error) {
            logger.error('Create pattern error:', error);
            res.status(500).json({ error: 'Failed to create pattern' });
        }
    }

    static async updatePattern(req: Request, res: Response) {
        try {
            const result = await CategoriesService.updatePattern(req.params.id as string, req.body);
            res.json(result);
        } catch (error) {
            logger.error('Update pattern error:', error);
            res.status(500).json({ error: 'Failed to update pattern' });
        }
    }

    static async deletePattern(req: Request, res: Response) {
        try {
            const result = await CategoriesService.deletePattern(req.params.id as string);
            res.json(result);
        } catch (error) {
            logger.error('Delete pattern error:', error);
            res.status(500).json({ error: 'Failed to delete pattern' });
        }
    }

    static async linkProblemPattern(req: Request, res: Response) {
        try {
            const { problem_id, pattern_id, is_primary } = req.body;
            const result = await CategoriesService.linkProblemToPattern(problem_id, pattern_id, is_primary);
            res.json(result);
        } catch (error) {
            logger.error('Link problem-pattern error:', error);
            res.status(500).json({ error: 'Failed to link problem to pattern' });
        }
    }

    static async unlinkProblemPattern(req: Request, res: Response) {
        try {
            const { problem_id, pattern_id } = req.body;
            const result = await CategoriesService.unlinkProblemFromPattern(problem_id, pattern_id);
            res.json(result);
        } catch (error) {
            logger.error('Unlink problem-pattern error:', error);
            res.status(500).json({ error: 'Failed to unlink problem from pattern' });
        }
    }

    // ══════════════════════════════════════════════════════════
    // COURSE MANAGEMENT
    // ══════════════════════════════════════════════════════════

    static async listCourses(req: Request, res: Response) {
        try {
            const courses = await CoursesService.listCourses(true); // include unpublished
            res.json(courses);
        } catch (error) {
            logger.error('Admin list courses error:', error);
            res.status(500).json({ error: 'Failed to list courses' });
        }
    }

    static async createCourse(req: Request, res: Response) {
        try {
            const adminId = (req as AuthRequest).user!.id;
            const result = await CoursesService.createCourse(adminId, req.body);
            res.status(201).json(result);
        } catch (error) {
            logger.error('Create course error:', error);
            res.status(500).json({ error: 'Failed to create course' });
        }
    }

    static async updateCourse(req: Request, res: Response) {
        try {
            const result = await CoursesService.updateCourse(req.params.id as string, req.body);
            res.json(result);
        } catch (error) {
            logger.error('Update course error:', error);
            res.status(500).json({ error: 'Failed to update course' });
        }
    }

    static async reorderCourses(req: Request, res: Response) {
        try {
            const { courses } = req.body;
            if (!Array.isArray(courses)) {
                return res.status(400).json({ error: 'courses array is required' });
            }
            const result = await CoursesService.reorderCourses(courses);
            res.json({ message: 'Courses reordered', success: result });
        } catch (error) {
            logger.error('Reorder courses error:', error);
            res.status(500).json({ error: 'Failed to reorder courses' });
        }
    }

    static async deleteCourse(req: Request, res: Response) {
        try {
            const result = await CoursesService.deleteCourse(req.params.id as string);
            res.json(result);
        } catch (error) {
            logger.error('Delete course error:', error);
            res.status(500).json({ error: 'Failed to delete course' });
        }
    }

    static async bulkDeleteCourses(req: Request, res: Response) {
        try {
            const { ids } = req.body;
            if (!Array.isArray(ids) || ids.length === 0) {
                return res.status(400).json({ error: 'ids array is required' });
            }
            const result = await CoursesService.bulkDeleteCourses(ids);
            res.json(result);
        } catch (error) {
            logger.error('Bulk delete courses error:', error);
            res.status(500).json({ error: 'Failed to bulk delete courses' });
        }
    }

    static async addCourseItem(req: Request, res: Response) {
        try {
            const result = await CoursesService.addCourseItem(req.params.id as string, req.body);
            res.status(201).json(result);
        } catch (error) {
            logger.error('Add course item error:', error);
            res.status(500).json({ error: 'Failed to add course item' });
        }
    }

    static async removeCourseItem(req: Request, res: Response) {
        try {
            const result = await CoursesService.removeCourseItem(req.params.id as string, req.params.itemId as string);
            res.json(result);
        } catch (error) {
            logger.error('Remove course item error:', error);
            res.status(500).json({ error: 'Failed to remove course item' });
        }
    }

    static async reorderCourseItems(req: Request, res: Response) {
        try {
            const { items } = req.body;
            const result = await CoursesService.reorderItems(req.params.id as string, items);
            res.json(result);
        } catch (error) {
            logger.error('Reorder course items error:', error);
            res.status(500).json({ error: 'Failed to reorder items' });
        }
    }

    // ══════════════════════════════════════════════════════════
    // CHAPTER MANAGEMENT (Learn path)
    // ══════════════════════════════════════════════════════════

    static async listChapters(req: Request, res: Response) {
        try {
            const courseId = req.query.course_id as string;
            if (!courseId) {
                return res.status(400).json({ error: 'course_id query required' });
            }
            const chapters = await AdminChaptersService.listByCourse(courseId);
            res.json({ chapters });
        } catch (error) {
            logger.error('Admin list chapters error:', error);
            res.status(500).json({ error: 'Failed to list chapters' });
        }
    }

    static async getChapter(req: Request, res: Response) {
        try {
            const data = await AdminChaptersService.getById(req.params.id as string);
            res.json(data);
        } catch (error: any) {
      logger.error('Error:', error);
            if (error.message === 'Chapter not found') {
                return res.status(404).json({ error: error.message });
            }
            logger.error('Admin get chapter error:', error);
            res.status(500).json({ error: 'Failed to get chapter' });
        }
    }

    static async createChapter(req: Request, res: Response) {
        try {
            const chapter = await AdminChaptersService.create(req.body);
            res.status(201).json({ chapter });
        } catch (error) {
            logger.error('Admin create chapter error:', error);
            res.status(500).json({ error: 'Failed to create chapter' });
        }
    }

    static async updateChapter(req: Request, res: Response) {
        try {
            const chapter = await AdminChaptersService.update(req.params.id as string, req.body);
            res.json({ chapter });
        } catch (error) {
            logger.error('Admin update chapter error:', error);
            res.status(500).json({ error: 'Failed to update chapter' });
        }
    }

    static async deleteChapter(req: Request, res: Response) {
        try {
            const result = await AdminChaptersService.delete(req.params.id as string);
            res.json(result);
        } catch (error) {
            logger.error('Admin delete chapter error:', error);
            res.status(500).json({ error: 'Failed to delete chapter' });
        }
    }

    static async upsertChapterContent(req: Request, res: Response) {
        try {
            const content = await AdminChaptersService.upsertContent(req.params.id as string, req.body);
            res.json({ content });
        } catch (error) {
            logger.error('Admin upsert chapter content error:', error);
            res.status(500).json({ error: 'Failed to save chapter content' });
        }
    }

    static async replaceChapterSteps(req: Request, res: Response) {
        try {
            const { steps } = req.body;
            const saved = await AdminChaptersService.replaceSteps(req.params.id as string, steps || []);
            res.json({ steps: saved });
        } catch (error) {
            logger.error('Admin replace chapter steps error:', error);
            res.status(500).json({ error: 'Failed to save steps' });
        }
    }

    static async setUserChapterProgress(req: Request, res: Response) {
        try {
            const { user_id, status } = req.body;
            if (!user_id || !status) {
                return res.status(400).json({ error: 'user_id and status required' });
            }
            const progress = await AdminChaptersService.adminUnlockForUser(
                user_id,
                req.params.id as string,
                status
            );
            res.json({ progress });
        } catch (error) {
            logger.error('Admin set chapter progress error:', error);
            res.status(500).json({ error: 'Failed to update progress' });
        }
    }

    // ══════════════════════════════════════════════════════════
    // PLANS MANAGEMENT (Dynamic)
    // ══════════════════════════════════════════════════════════

    static async listPlans(req: Request, res: Response) {
        try {
            const { data, error } = await supabase
                .from('plans_config')
                .select('*')
                .order('order_index', { ascending: true });

            if (error) throw error;
            res.json(data || []);
        } catch (error) {
            logger.error('List plans error:', error);
            res.status(500).json({ error: 'Failed to list plans' });
        }
    }

    static async createPlan(req: Request, res: Response) {
        try {
            const { data, error } = await supabase
                .from('plans_config')
                .insert(req.body)
                .select()
                .single();

            if (error) throw error;
            res.status(201).json(data);
        } catch (error) {
            logger.error('Create plan error:', error);
            res.status(500).json({ error: 'Failed to create plan' });
        }
    }

    static async updatePlan(req: Request, res: Response) {
        try {
            const { data, error } = await supabase
                .from('plans_config')
                .update(req.body)
                .eq('id', req.params.id)
                .select()
                .single();

            if (error) throw error;
            res.json(data);
        } catch (error) {
            logger.error('Update plan error:', error);
            res.status(500).json({ error: 'Failed to update plan' });
        }
    }

    static async deletePlan(req: Request, res: Response) {
        try {
            const { error } = await supabase.from('plans_config').delete().eq('id', req.params.id);
            if (error) throw error;
            res.json({ message: 'Plan deleted' });
        } catch (error) {
            logger.error('Delete plan error:', error);
            res.status(500).json({ error: 'Failed to delete plan' });
        }
    }

    // ══════════════════════════════════════════════════════════
    // SYSTEM SETTINGS
    // ══════════════════════════════════════════════════════════

    static async getSettings(req: Request, res: Response) {
        try {
            const category = req.query.category as string | undefined;
            let query = supabase.from('system_settings').select('*');
            if (category) query = query.eq('category', category);

            const { data, error } = await query;
            if (error) throw error;

            // Transform to key-value map
            const settings: Record<string, any> = {};
            (data || []).forEach((s: any) => {
                try {
                    settings[s.key] = JSON.parse(s.value);
                } catch {
                    settings[s.key] = s.value;
                }
            });
            res.json(maskSettings(settings));
        } catch (error) {
            logger.error('Get settings error:', error);
            res.status(500).json({ error: 'Failed to get settings' });
        }
    }

    static async updateSettings(req: Request, res: Response) {
        try {
            const adminId = (req as AuthRequest).user!.id;
            const updates = req.body; // { key: value, key: value }

            for (const [key, value] of Object.entries(updates)) {
                if (isSecretKey(key) && isMasked(value)) continue; // unchanged key sent back masked
                const { error } = await supabase
                    .from('system_settings')
                    .upsert({
                        key,
                        value: JSON.stringify(value),
                        updated_by: adminId,
                        updated_at: new Date().toISOString(),
                    }, { onConflict: 'key' });
                    
                if (error) {
                    logger.error(`Upsert failed for key: ${key}`, error);
                    throw error;
                }
            }

            await CacheService.del('settings:public').catch(() => {});
            res.json({ message: 'Settings updated', updated: Object.keys(updates).length });
        } catch (error) {
            logger.error('Update settings error:', error);
            res.status(500).json({ error: 'Failed to update settings' });
        }
    }

    static async updateReferralConfig(req: Request, res: Response) {
        try {
            const adminId = (req as AuthRequest).user!.id;
            const updates: Record<string, number> = {};

            if (req.body?.referral_reward_amount !== undefined) {
                const reward = Number(req.body.referral_reward_amount);
                if (!Number.isFinite(reward) || reward < 0 || reward > 100000) {
                    return res.status(400).json({ error: 'referral_reward_amount must be between 0 and 100000 INR' });
                }
                updates.referral_reward_amount = Math.round(reward);
            }

            if (req.body?.referral_min_withdrawal !== undefined) {
                const minW = Number(req.body.referral_min_withdrawal);
                if (!Number.isFinite(minW) || minW < 100 || minW > 100000) {
                    return res.status(400).json({ error: 'referral_min_withdrawal must be between 100 and 100000 INR' });
                }
                updates.referral_min_withdrawal = Math.round(minW);
            }

            if (Object.keys(updates).length === 0) {
                return res.status(400).json({ error: 'No referral config values provided' });
            }

            for (const [key, value] of Object.entries(updates)) {
                const { error } = await supabase
                    .from('system_settings')
                    .upsert(
                        {
                            key,
                            value: JSON.stringify(value),
                            updated_by: adminId,
                            updated_at: new Date().toISOString(),
                        },
                        { onConflict: 'key' }
                    );
                if (error) throw error;
            }

            await CacheService.del('settings:public').catch(() => {});
            res.json({ message: 'Referral config updated', updates });
        } catch (error) {
            logger.error('Update referral config error:', error);
            res.status(500).json({ error: 'Failed to update referral config' });
        }
    }

    // ══════════════════════════════════════════════════════════
    // REFERRAL MANAGEMENT (Enhanced)
    // ══════════════════════════════════════════════════════════

    static async getReferralStats(req: Request, res: Response) {
        try {
            const { data: referrals, error } = await supabase
                .from('referrals')
                .select('status, earned_amount, paid_amount');

            if (error) throw error;

            const stats = {
                total: referrals?.length || 0,
                pending: referrals?.filter(r => r.status === 'pending').length || 0,
                active: referrals?.filter(r => r.status === 'active').length || 0,
                paid: referrals?.filter(r => r.status === 'paid').length || 0,
                rejected: referrals?.filter(r => r.status === 'rejected').length || 0,
                total_earned: referrals?.reduce((sum, r) => sum + (r.earned_amount || 0), 0) || 0,
                total_paid: referrals?.reduce((sum, r) => sum + (r.paid_amount || 0), 0) || 0,
            };
            res.json(stats);
        } catch (error) {
            logger.error('Referral stats error:', error);
            res.status(500).json({ error: 'Failed to get referral stats' });
        }
    }

    static async listAllReferrals(req: Request, res: Response) {
        try {
            const page = parseInt(req.query.page as string) || 1;
            const limit = parseInt(req.query.limit as string) || 20;
            const status = req.query.status as string | undefined;
            const offset = (page - 1) * limit;

            let query = supabase
                .from('referrals')
                .select('*, referrer:referrer_id(email, full_name), referred:referred_user_id(email, full_name)', { count: 'exact' });

            if (status) query = query.eq('status', status);
            query = query.order('created_at', { ascending: false }).range(offset, offset + limit - 1);

            const { data, error, count } = await query;
            if (error) throw error;

            res.json({
                referrals: data || [],
                pagination: { page, limit, total: count || 0, total_pages: Math.ceil((count || 0) / limit) },
            });
        } catch (error) {
            logger.error('List all referrals error:', error);
            res.status(500).json({ error: 'Failed to list referrals' });
        }
    }

    static async verifyReferral(req: Request, res: Response) {
        try {
            const { data, error } = await supabase
                .from('referrals')
                .update({ status: 'active', is_suspicious: false })
                .eq('id', req.params.id)
                .select()
                .single();

            if (error) throw error;
            res.json(data);
        } catch (error) {
            logger.error('Verify referral error:', error);
            res.status(500).json({ error: 'Failed to verify referral' });
        }
    }

    static async rejectReferral(req: Request, res: Response) {
        try {
            const { data, error } = await supabase
                .from('referrals')
                .update({ status: 'rejected' })
                .eq('id', req.params.id)
                .select()
                .single();

            if (error) throw error;
            res.json(data);
        } catch (error) {
            logger.error('Reject referral error:', error);
            res.status(500).json({ error: 'Failed to reject referral' });
        }
    }

    // ══════════════════════════════════════════════════════════
    // ANALYTICS REPORTS
    // ══════════════════════════════════════════════════════════

    static async getAnalyticsReport(req: Request, res: Response) {
        try {
            const now = new Date();
            const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
            const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
            const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();

            // Active users
            const { count: dauCount } = await supabase
                .from('submissions')
                .select('user_id', { count: 'exact', head: true })
                .gte('submitted_at', todayStart);

            const { count: mauCount } = await supabase
                .from('submissions')
                .select('user_id', { count: 'exact', head: true })
                .gte('submitted_at', thirtyDaysAgo);

            // Revenue
            const { data: recentPayments } = await supabase
                .from('payments')
                .select('amount, created_at')
                .eq('status', 'captured')
                .gte('created_at', thirtyDaysAgo);

            const revenue30d = recentPayments?.reduce((sum, p) => sum + p.amount, 0) || 0;

            // Growth
            const { count: newUsers7d } = await supabase
                .from('users')
                .select('id', { count: 'exact', head: true })
                .gte('created_at', sevenDaysAgo);

            const { count: totalUsers } = await supabase
                .from('users')
                .select('id', { count: 'exact', head: true });

            // Submissions
            const { count: submissions7d } = await supabase
                .from('submissions')
                .select('id', { count: 'exact', head: true })
                .gte('submitted_at', sevenDaysAgo);

            res.json({
                active_users: { dau: dauCount || 0, mau: mauCount || 0 },
                revenue: { last_30_days: revenue30d, currency: 'INR' },
                growth: { new_users_7d: newUsers7d || 0, total_users: totalUsers || 0 },
                engagement: { submissions_7d: submissions7d || 0 },
            });
        } catch (error) {
            logger.error('Analytics report error:', error);
            res.status(500).json({ error: 'Failed to get analytics report' });
        }
    }

    // ══════════════════════════════════════════════════════════
    // FEEDBACK MANAGEMENT
    // ══════════════════════════════════════════════════════════

    static async listFeedback(req: Request, res: Response) {
        try {
            const result = await FeedbackService.listAllFeedback({
                status: req.query.status as string | undefined,
                type: req.query.type as string | undefined,
                page: parseInt(req.query.page as string) || 1,
                limit: parseInt(req.query.limit as string) || 20,
            });
            res.json(result);
        } catch (error) {
            logger.error('List feedback error:', error);
            res.status(500).json({ error: 'Failed to list feedback' });
        }
    }

    static async updateFeedbackStatus(req: Request, res: Response) {
        try {
            const result = await FeedbackService.updateFeedback(req.params.id as string, req.body);
            res.json(result);
        } catch (error) {
            logger.error('Update feedback error:', error);
            res.status(500).json({ error: 'Failed to update feedback' });
        }
    }

    // ══════════════════════════════════════════════════════════
    // TASK ASSIGNMENT
    // ══════════════════════════════════════════════════════════

    static async assignTaskToUser(req: Request, res: Response) {
        try {
            const adminId = (req as AuthRequest).user!.id;
            const targetUserId = req.params.userId as string;
            const task = await TasksService.assignTask(adminId, targetUserId, req.body);
            res.status(201).json(task);
        } catch (error) {
            logger.error('Assign task error:', error);
            res.status(500).json({ error: 'Failed to assign task' });
        }
    }

    static async assignTaskToAll(req: Request, res: Response) {
        try {
            const adminId = (req as AuthRequest).user!.id;
            const result = await TasksService.assignTaskToAll(adminId, req.body);
            res.json(result);
        } catch (error) {
            logger.error('Assign task to all error:', error);
            res.status(500).json({ error: 'Failed to assign tasks' });
        }
    }

    // ══════════════════════════════════════════════════════════
    // LEADERBOARD MANAGEMENT
    // ══════════════════════════════════════════════════════════

    static async getLeaderboardConfig(req: Request, res: Response) {
        try {
            const { data } = await supabase
                .from('system_settings')
                .select('value')
                .eq('key', 'leaderboard_visible_count')
                .single();

            res.json({ visible_count: data?.value || 100 });
        } catch (error) {
            logger.error('Leaderboard config error:', error);
            res.status(500).json({ error: 'Failed to get leaderboard config' });
        }
    }

    static async updateLeaderboardConfig(req: Request, res: Response) {
        try {
            const adminId = (req as AuthRequest).user!.id;
            const { visible_count } = req.body;

            const { error } = await supabase
                .from('system_settings')
                .upsert({
                    key: 'leaderboard_visible_count',
                    value: JSON.stringify(visible_count),
                    updated_by: adminId,
                    updated_at: new Date().toISOString(),
                }, { onConflict: 'key' });

            if (error) {
                logger.error('Leaderboard config upsert error:', error);
                throw error;
            }

            res.json({ message: 'Leaderboard config updated' });
        } catch (error) {
            logger.error('Update leaderboard config error:', error);
            res.status(500).json({ error: 'Failed to update leaderboard config' });
        }
    }

    // ══════════════════════════════════════════════════════════
    // AI CONFIGURATION
    // ══════════════════════════════════════════════════════════

    static async getAIConfig(req: Request, res: Response) {
        try {
            const { data } = await supabase
                .from('system_settings')
                .select('key, value, description')
                .eq('category', 'ai');

            const config: Record<string, any> = {
                ai_active_provider: 'openrouter',
                ai_model: 'openrouter/owl-alpha',
                ai_free_tier_limit: 50,
                ai_openrouter_key: '',
                ai_openai_key: '',
                ai_anthropic_key: '',
                ai_grok_key: '',
                ai_system_prompt: SYSTEM_PROMPT,
            };
            
            (data || []).forEach((s: any) => { 
                try {
                    config[s.key] = JSON.parse(s.value);
                } catch {
                    config[s.key] = s.value;
                }
            });
            // Keys never leave the server: a mask, plus where each one comes from.
            const keys = {
                openrouter: keyStatus(config.ai_openrouter_key, env.OPENROUTER_API_KEY),
                openai: keyStatus(config.ai_openai_key, env.OPENAI_API_KEY),
                anthropic: keyStatus(config.ai_anthropic_key, undefined),
                grok: keyStatus(config.ai_grok_key, undefined),
            };
            res.json({ ...maskSettings(config), _keys: keys, _default_system_prompt: SYSTEM_PROMPT });
        } catch (error) {
            logger.error('Get AI config error:', error);
            res.status(500).json({ error: 'Failed to get AI config' });
        }
    }

    static async updateAIConfig(req: Request, res: Response) {
        try {
            const adminId = (req as AuthRequest).user!.id;
            const updates = req.body; // { ai_model: "gpt-4", ai_temperature: 0.5, ... }
            const isSuper = (req as any).adminRole === 'super_admin';

            // Check everything first, so a refused field doesn't leave half the changes saved.
            const writes = Object.entries(updates ?? {}).filter(([key, value]) =>
                !key.startsWith('_') // read-only extras (_keys, _default_system_prompt)
                && !(isSecretKey(key) && isMasked(value))); // a key sent back masked is unchanged
            if (!isSuper && writes.some(([key]) => isSecretKey(key))) {
                return res.status(403).json({ error: 'Only a super admin can change API keys' });
            }
            const prompt = writes.find(([key]) => key === 'ai_system_prompt')?.[1];
            if (prompt !== undefined && (typeof prompt !== 'string' || prompt.length > 8000)) {
                return res.status(400).json({ error: 'The system prompt must be text of at most 8,000 characters' });
            }

            for (const [key, value] of writes) {
                const { error } = await supabase
                    .from('system_settings')
                    .upsert({
                        key,
                        value: JSON.stringify(value),
                        category: 'ai',
                        updated_by: adminId,
                        updated_at: new Date().toISOString(),
                    }, { onConflict: 'key' });
                    
                if (error) {
                    logger.error(`Upsert failed for AI config key: ${key}`, error);
                    throw error;
                }
            }

            res.json({ message: 'AI config updated' });
        } catch (error) {
            logger.error('Update AI config error:', error);
            res.status(500).json({ error: 'Failed to update AI config' });
        }
    }

    // ══════════════════════════════════════════════════════════
    // AUDIT LOGS (existing)
    // ══════════════════════════════════════════════════════════

    static async getAuditLogs(req: Request, res: Response) {
        try {
            const page = parseInt(req.query.page as string) || 1;
            const limit = parseInt(req.query.limit as string) || 50;
            const filters = {
                action: req.query.action as string | undefined,
                admin_id: req.query.admin_id as string | undefined,
                target_id: req.query.target_id as string | undefined,
                from_date: req.query.from_date as string | undefined,
                to_date: req.query.to_date as string | undefined,
            };
            const result = await AdminService.getAuditLogs(page, limit, filters);
            res.json(result);
        } catch (error) {
            logger.error('Audit logs error:', error);
            res.status(500).json({ error: 'Failed to fetch audit logs' });
        }
    }

    // ══════════════════════════════════════════════════════════
    // WITHDRAWALS (existing)
    // ══════════════════════════════════════════════════════════

    static async getWithdrawals(req: Request, res: Response) {
        try {
            const status = (req.query.status as string) || 'pending';
            const page = parseInt(req.query.page as string) || 1;
            const limit = parseInt(req.query.limit as string) || 20;
            const result = await AdminService.getWithdrawals(status, page, limit);
            res.json(result);
        } catch (error) {
            logger.error('Admin withdrawals error:', error);
            res.status(500).json({ error: 'Failed to fetch withdrawals' });
        }
    }

    static async processWithdrawal(req: Request, res: Response) {
        try {
            const adminId = (req as AuthRequest).user!.id;
            const withdrawalId = req.params.id as string;
            const { action } = req.body;
            if (!['approve', 'reject'].includes(action)) {
                return res.status(400).json({ error: 'Action must be approve or reject' });
            }
            const result = await AdminService.processWithdrawal(adminId, withdrawalId, action);
            res.json(result);
        } catch (error: any) {
            logger.error('Process withdrawal error:', error);
            const known = ['Withdrawal not found', 'Withdrawal already processed'];
            if (known.includes(error.message)) return res.status(400).json({ error: error.message });
            res.status(500).json({ error: 'Failed to process withdrawal' });
        }
    }

    // ══════════════════════════════════════════════════════════
    // FLAGGED REFERRALS (existing)
    // ══════════════════════════════════════════════════════════

    static async getFlaggedReferrals(req: Request, res: Response) {
        try {
            const page = parseInt(req.query.page as string) || 1;
            const limit = parseInt(req.query.limit as string) || 20;
            const result = await AdminService.getFlaggedReferrals(page, limit);
            res.json(result);
        } catch (error) {
            logger.error('Flagged referrals error:', error);
            res.status(500).json({ error: 'Failed to fetch flagged referrals' });
        }
    }

    // ══════════════════════════════════════════════════════════
    // JOBS MANAGEMENT
    // ══════════════════════════════════════════════════════════

    static async createJob(req: Request, res: Response) {
        try {
            const result = await JobsService.createJob(req.body);
            res.status(201).json(result);
        } catch (error: any) {
            logger.error('Admin create job error:', error);
            res.status(400).json({ error: error.message || 'Failed to create job' });
        }
    }

    static async updateJob(req: Request, res: Response) {
        try {
            const jobId = req.params.id as string;
            const result = await JobsService.updateJob(jobId, req.body);
            res.json(result);
        } catch (error: any) {
            logger.error('Admin update job error:', error);
            res.status(400).json({ error: error.message || 'Failed to update job' });
        }
    }

    /**
     * GET /api/admin/health
     */
    static async getSystemHealth(req: Request, res: Response) {
        try {
            const health = await AdminHealthService.getSystemHealth();
            res.json(health);
        } catch (error) {
            logger.error('Get system health error:', error);
            res.status(500).json({ error: 'Failed to fetch system health' });
        }
    }

    // ══════════════════════════════════════════════════════════
    // LEARNING ROUTES & SPELLBOOK MANAGEMENT
    // ══════════════════════════════════════════════════════════

    static async listRoutes(req: Request, res: Response) {
        try {
            const routes = await RoutesService.adminListRoutes();
            res.json({ routes });
        } catch (error) {
            logger.error('Admin list routes error:', error);
            res.status(500).json({ error: 'Failed to list routes' });
        }
    }

    static async createRoute(req: Request, res: Response) {
        try {
            const route = await RoutesService.adminCreateRoute(req.body);
            res.status(201).json({ route });
        } catch (error: any) {
            logger.error('Admin create route error:', error);
            res.status(400).json({ error: error.message || 'Failed to create route' });
        }
    }

    static async updateRoute(req: Request, res: Response) {
        try {
            const route = await RoutesService.adminUpdateRoute(req.params.id as string, req.body);
            if (!route) return res.status(404).json({ error: 'Route not found' });
            res.json({ route });
        } catch (error: any) {
            logger.error('Admin update route error:', error);
            res.status(400).json({ error: error.message || 'Failed to update route' });
        }
    }

    static async listRouteProjects(req: Request, res: Response) {
        try {
            const projects = await RoutesService.adminListRouteProjects(req.params.id as string);
            res.json({ projects });
        } catch (error) {
            logger.error('Admin list route projects error:', error);
            res.status(500).json({ error: 'Failed to list route projects' });
        }
    }

    static async setRouteProjects(req: Request, res: Response) {
        try {
            const projects = Array.isArray(req.body?.projects) ? req.body.projects : [];
            const saved = await RoutesService.adminSetRouteProjects(req.params.id as string, projects);
            res.json({ projects: saved });
        } catch (error: any) {
            logger.error('Admin set route projects error:', error);
            res.status(400).json({ error: error.message || 'Failed to update route projects' });
        }
    }

    static async listRouteNodes(req: Request, res: Response) {
        try {
            const nodes = await RoutesService.adminListRouteNodes(req.params.id as string);
            res.json({ nodes });
        } catch (error) {
            logger.error('Admin list route nodes error:', error);
            res.status(500).json({ error: 'Failed to list route nodes' });
        }
    }

    static async upsertRouteNode(req: Request, res: Response) {
        try {
            const payload = {
                ...(req.body || {}),
                ...(req.params.nodeId ? { id: String(req.params.nodeId) } : {}),
            };
            const node = await RoutesService.adminUpsertRouteNode(req.params.id as string, payload);
            res.json({ node });
        } catch (error: any) {
            logger.error('Admin upsert route node error:', error);
            res.status(400).json({ error: error.message || 'Failed to save route node' });
        }
    }

    static async deleteRouteNode(req: Request, res: Response) {
        try {
            const result = await RoutesService.adminDeleteRouteNode(req.params.nodeId as string);
            res.json(result);
        } catch (error) {
            logger.error('Admin delete route node error:', error);
            res.status(500).json({ error: 'Failed to delete route node' });
        }
    }

    static async listRouteBanners(req: Request, res: Response) {
        try {
            const banners = await RoutesService.adminListRouteBanners(req.params.id as string);
            res.json({ banners });
        } catch (error) {
            logger.error('Admin list route banners error:', error);
            res.status(500).json({ error: 'Failed to list route banners' });
        }
    }

    static async upsertRouteBanner(req: Request, res: Response) {
        try {
            const payload = {
                ...(req.body || {}),
                ...(req.params.bannerId ? { id: String(req.params.bannerId) } : {}),
            };
            const banner = await RoutesService.adminUpsertRouteBanner(req.params.id as string, payload);
            res.json({ banner });
        } catch (error: any) {
            logger.error('Admin upsert route banner error:', error);
            res.status(400).json({ error: error.message || 'Failed to save route banner' });
        }
    }

    static async deleteRouteBanner(req: Request, res: Response) {
        try {
            const result = await RoutesService.adminDeleteRouteBanner(req.params.bannerId as string);
            res.json(result);
        } catch (error) {
            logger.error('Admin delete route banner error:', error);
            res.status(500).json({ error: 'Failed to delete route banner' });
        }
    }

    static async listSpellbook(req: Request, res: Response) {
        try {
            const cards = await RoutesService.adminListSpellbook();
            res.json({ cards });
        } catch (error) {
            logger.error('Admin list spellbook error:', error);
            res.status(500).json({ error: 'Failed to list spellbook' });
        }
    }

    static async upsertSpellbookCard(req: Request, res: Response) {
        try {
            const payload = {
                ...(req.body || {}),
                ...(req.params.slug ? { slug: String(req.params.slug) } : {}),
            };
            const card = await RoutesService.adminUpsertSpellbookCard(payload);
            res.json({ card });
        } catch (error: any) {
            logger.error('Admin upsert spellbook card error:', error);
            res.status(400).json({ error: error.message || 'Failed to save spellbook card' });
        }
    }

    static async deleteSpellbookCard(req: Request, res: Response) {
        try {
            const result = await RoutesService.adminDeleteSpellbookCard(req.params.slug as string);
            res.json(result);
        } catch (error) {
            logger.error('Admin delete spellbook card error:', error);
            res.status(500).json({ error: 'Failed to delete spellbook card' });
        }
    }

    static async getFolioAccess(req: Request, res: Response) {
        try {
            const mode = await RoutesService.getFolioAccessMode();
            res.json({ mode });
        } catch (error) {
            logger.error('Admin get folio access error:', error);
            res.status(500).json({ error: 'Failed to get Folio access policy' });
        }
    }

    static async updateFolioAccess(req: Request, res: Response) {
        try {
            const adminId = (req as AuthRequest).user!.id;
            const rawMode = String(req.body?.mode || '').trim().toLowerCase();
            if (rawMode !== 'free' && rawMode !== 'premium') {
                return res.status(400).json({ error: "mode must be 'free' or 'premium'" });
            }
            const result = await RoutesService.setFolioAccessMode(rawMode as 'free' | 'premium', adminId);
            await CacheService.del('settings:public').catch(() => {});
            res.json(result);
        } catch (error: any) {
            logger.error('Admin update folio access error:', error);
            res.status(400).json({ error: error.message || 'Failed to update Folio access policy' });
        }
    }
}
