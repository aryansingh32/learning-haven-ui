import { supabase, pool } from '../../../config/database';
import logger from '../../../config/logger';
import { CacheService } from '../../core/services/cache.service';

export class AdminChaptersService {
    static async listByCourse(courseId: string) {
        const chaptersResult = await pool.query(
            `SELECT c.*,
              (SELECT COUNT(*)::int FROM public.steps s WHERE s.chapter_id = c.id) AS step_count
             FROM public.chapters c
             WHERE c.course_id = $1
             ORDER BY c.chapter_number ASC`,
            [courseId]
        );
        return chaptersResult.rows;
    }

    static async getById(chapterId: string) {
        const chapterResult = await pool.query(
            'SELECT * FROM public.chapters WHERE id = $1',
            [chapterId]
        );
        const chapter = chapterResult.rows[0];
        if (!chapter) throw new Error('Chapter not found');

        const contentResult = await pool.query(
            'SELECT * FROM public.chapter_content WHERE chapter_id = $1',
            [chapterId]
        );
        const stepsResult = await pool.query(
            'SELECT * FROM public.steps WHERE chapter_id = $1 ORDER BY step_number ASC',
            [chapterId]
        );

        return {
            chapter,
            content: contentResult.rows[0] || null,
            steps: stepsResult.rows,
        };
    }

    static async create(data: {
        course_id: string;
        chapter_number: number;
        title: string;
        topic_tag?: string;
        difficulty?: string;
        est_minutes?: number;
        story_hook?: string;
        whatsapp_msg?: string;
        project_stage_id?: string | null;
        content_version?: number;
    }) {
        const payload = {
            ...data,
            project_stage_id: data.project_stage_id || null,
            content_version: Number(data.content_version || 1),
        };
        const { data: inserted, error } = await supabase
            .from('chapters')
            .insert(payload)
            .select('*')
            .single();

        if (error) throw error;
        await CacheService.del(`courses:list:true`);
        await CacheService.del(`courses:list:false`);
        return inserted;
    }

    static async update(chapterId: string, data: Record<string, unknown>) {
        const allowed = [
            'chapter_number', 'title', 'topic_tag', 'difficulty',
            'est_minutes', 'story_hook', 'whatsapp_msg', 'is_active',
            'project_stage_id', 'content_version',
        ];
        const payload: Record<string, unknown> = {};
        for (const key of allowed) {
            if (key in data) {
                payload[key] = key === 'project_stage_id' && !data[key] ? null : data[key];
            }
        }

        if (payload.difficulty && typeof payload.difficulty === 'string') {
            payload.difficulty = payload.difficulty.toUpperCase();
        }
        if (payload.content_version === undefined) {
            const { data: cur } = await supabase
                .from('chapters')
                .select('content_version')
                .eq('id', chapterId)
                .maybeSingle();
            payload.content_version = Number(cur?.content_version || 1) + 1;
        }

        const { data: updated, error } = await supabase
            .from('chapters')
            .update(payload)
            .eq('id', chapterId)
            .select('*')
            .single();

        if (error) throw error;
        await CacheService.del('courses:list:true');
        await CacheService.del('courses:list:false');
        return updated;
    }

    /** Runs `work` in one transaction, so a failure leaves the chapter as it was. */
    private static async inTransaction<T>(work: (client: { query: typeof pool.query }) => Promise<T>): Promise<T> {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            const result = await work(client as any);
            await client.query('COMMIT');
            return result;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    static async delete(chapterId: string) {
        await this.inTransaction(async (client) => {
            await client.query('DELETE FROM public.steps WHERE chapter_id = $1', [chapterId]);
            await client.query('DELETE FROM public.chapter_content WHERE chapter_id = $1', [chapterId]);
            await client.query('DELETE FROM public.chapters WHERE id = $1', [chapterId]);
        });
        await CacheService.del('courses:list:true');
        await CacheService.del('courses:list:false');
        return { success: true };
    }

    static async upsertContent(chapterId: string, content: Record<string, unknown>) {
        const allowed = [
            'video_youtube_id', 'video_channel', 'video_title', 'video_duration', 'video_timestamps',
            'article_url', 'article_source', 'article_title', 'problems', 'quiz', 'tasks', 'content_version',
        ];
        const payload = Object.fromEntries(Object.entries(content).filter(([key]) => allowed.includes(key)));
        const { data, error } = await supabase
            .from('chapter_content')
            .upsert({ ...payload, chapter_id: chapterId }, { onConflict: 'chapter_id' })
            .select('*')
            .single();
        if (error) throw error;
        await CacheService.del('courses:list:true');
        await CacheService.del('courses:list:false');
        return data;
    }

    static async replaceSteps(chapterId: string, steps: Array<{
        step_number: number;
        type: string;
        title: string;
        content: Record<string, unknown>;
        step_version?: number;
    }>) {
        return this.inTransaction(async (client) => {
            await client.query('SELECT 1 FROM public.chapters WHERE id = $1 FOR UPDATE', [chapterId]);
            const { rows: curVerRows } = await client.query(
                `SELECT COALESCE(MAX(step_version), 0)::int AS max_ver FROM public.steps WHERE chapter_id = $1`,
                [chapterId]
            );
            const nextVersion = Number(curVerRows[0]?.max_ver || 0) + 1;
            await client.query('DELETE FROM public.steps WHERE chapter_id = $1', [chapterId]);

            const saved: any[] = [];
            for (const s of steps) {
                const { rows } = await client.query(
                    `INSERT INTO public.steps (chapter_id, step_number, type, title, content, step_version)
                     VALUES ($1, $2, $3, $4, $5::jsonb, $6) RETURNING *`,
                    [chapterId, s.step_number, s.type, s.title, JSON.stringify(s.content ?? {}), Number(s.step_version || nextVersion)]
                );
                saved.push(rows[0]);
            }
            await client.query(
                `UPDATE public.chapters SET content_version = COALESCE(content_version, 1) + 1 WHERE id = $1`,
                [chapterId]
            );
            return saved;
        });
    }

    static async adminUnlockForUser(userId: string, chapterId: string, status: 'LOCKED' | 'UNLOCKED' | 'IN_PROGRESS' | 'COMPLETED') {
        const now = new Date().toISOString();
        const payload: Record<string, unknown> = {
            user_id: userId,
            chapter_id: chapterId,
            status,
            updated_at: now,
        };
        if (status === 'UNLOCKED') payload.unlocked_at = now;
        if (status === 'COMPLETED') payload.completed_at = now;

        const { data, error } = await supabase
            .from('user_chapter_progress')
            .upsert(payload, { onConflict: 'user_id,chapter_id' })
            .select('*')
            .single();

        if (error) throw error;
        return data;
    }
}
