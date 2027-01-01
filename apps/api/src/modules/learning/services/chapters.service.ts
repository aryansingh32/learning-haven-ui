import { CourseAccessService, FREE_PREVIEW_CHAPTERS } from './courseAccess.service';
import { supabase, pool } from '../../../config/database';
import logger from '../../../config/logger';
import { updateStreak } from '../../../utils/streak';
import { checkBadges } from '../../../utils/badges';
import { CoursesService } from './courses.service';
import { LearningGateService, dripUnlockAt } from './learningGate.service';
import { stepsWithoutAnswers } from './chapterQuiz';
import { runChapterChallengeSandbox, runDeclarativeChallengeSandbox } from '../../build-haven/sandboxRunner';
import { RoutesService } from './routes.service';

/**
 * BUG-014 fix: Remove correct answer fields from quiz questions before sending to client.
 * This prevents trivial cheating via browser DevTools / API inspection.
 * Server-side answer checking is done in POST /chapters/:id/quiz/check.
 */
function sanitizeQuizQuestions(questions: any[]): any[] {
    if (!Array.isArray(questions)) return questions;
    return questions.map(q => {
        const sanitized = { ...q };
        // Strip all answer-revealing fields
        delete sanitized.answer;
        delete sanitized.correctAnswer;
        delete sanitized.correct_answer;
        delete sanitized.correct_index;
        delete sanitized.correctIndex;
        return sanitized;
    });
}

type StepRow = { type?: string; content?: Record<string, unknown> };

export class ChaptersService {
    static computeXpReward(estMinutes?: number | null): number {
        const minutes = Number(estMinutes) || 30;
        return Math.max(50, Math.min(350, Math.round(minutes * 1.5)));
    }

    static buildCelebrationMeta(chapter: { title?: string; topic_tag?: string; est_minutes?: number }, steps: StepRow[] = []) {
        const revisionStep = steps.find((s) => s.type === 'micro_revision' || s.type === 'complete');
        const content = (revisionStep?.content || {}) as Record<string, unknown>;
        const celebration = (content.completion_celebration || {}) as {
            message?: string;
            linkedin_card_text?: string;
        };
        const rewardChest = (content.reward_chest || {}) as { rewards?: string[] };
        const skills = [chapter.topic_tag, chapter.title].filter(Boolean) as string[];

        return {
            xp: ChaptersService.computeXpReward(chapter.est_minutes),
            badge_name: celebration.message || `${chapter.title || 'Chapter'} Master`,
            skills,
            linkedin_text:
                celebration.linkedin_card_text ||
                `Just completed "${chapter.title}" on Learning Haven! 🚀`,
            reward_options: rewardChest.rewards || [],
            identity_affirmation: (content.identity_affirmation as string) || null,
        };
    }

    static async getCelebrationSummary(userId: string, chapterId: string) {
        const chapterResult = await pool.query(
            'SELECT c.*, r.title AS course_title FROM public.chapters c LEFT JOIN public.courses r ON r.id = c.course_id WHERE c.id = $1',
            [chapterId]
        );
        const chapter = chapterResult.rows[0];
        if (!chapter) {
            throw new Error('Chapter not found');
        }

        const stepsResult = await pool.query(
            'SELECT type, content FROM public.steps WHERE chapter_id = $1 ORDER BY step_number ASC',
            [chapterId]
        );

        const { data: user } = await supabase
            .from('users')
            .select('full_name, streak_count, xp, skip_tokens_remaining')
            .eq('id', userId)
            .maybeSingle();

        const progressResult = await pool.query(
            'SELECT * FROM public.user_chapter_progress WHERE user_id = $1 AND chapter_id = $2',
            [userId, chapterId]
        );
        const progress = progressResult.rows[0];

        const nextNumber = (chapter.chapter_number || 0) + 1;
        const nextResult = await pool.query(
            'SELECT id, title, chapter_number FROM public.chapters WHERE course_id = $1 AND chapter_number = $2',
            [chapter.course_id, nextNumber]
        );

        const meta = ChaptersService.buildCelebrationMeta(chapter, stepsResult.rows);

        return {
            chapter: {
                id: chapter.id,
                title: chapter.title,
                chapter_number: chapter.chapter_number,
                course_title: chapter.course_title,
            },
            celebration: meta,
            progress: {
                quiz_score: progress?.quiz_score ?? 0,
                tasks_completed: progress?.tasks_completed ?? 0,
                status: progress?.status ?? 'UNLOCKED',
                can_unlock:
                    (progress?.quiz_score || 0) >= 66 && (progress?.tasks_completed || 0) >= 1,
            },
            user: {
                full_name: user?.full_name || 'Learner',
                streak_day: user?.streak_count || 1,
                skip_tokens_remaining: user?.skip_tokens_remaining ?? 0,
            },
            next_chapter: nextResult.rows[0] || null,
        };
    }

    static async getGuestChapter(chapterId: string) {
        const uuidRe =
            /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
        if (!uuidRe.test(chapterId)) {
            throw new Error('Chapter not found');
        }
        const chapterResult = await pool.query(
            `SELECT c.*, r.id AS course_id_ref, r.title AS course_title, r.slug AS course_slug,
                    r.is_published, r.deleted_at, r.visibility,
                    lr.slug AS route_slug, lr.title AS route_title,
                    lr.ui_config AS route_ui_config, lr.safety_disclaimer AS route_safety_disclaimer
             FROM public.chapters c
             JOIN public.courses r ON r.id = c.course_id
             LEFT JOIN public.learning_routes lr ON lr.id = r.route_id
             WHERE c.id = $1`,
            [chapterId]
        );
        const row = chapterResult.rows[0];
        if (!row || !row.is_published || row.deleted_at || (row.visibility ?? 'public') !== 'public') {
            throw new Error('Chapter not found');
        }
        if (Number(row.chapter_number) !== 1) {
            const err = new Error('Sign in required to access chapters beyond Chapter 1') as any;
            err.statusCode = 401;
            throw err;
        }
        const [contentRes, stepsRes] = await Promise.all([
            pool.query('SELECT * FROM public.chapter_content WHERE chapter_id = $1', [chapterId]),
            pool.query('SELECT * FROM public.steps WHERE chapter_id = $1 ORDER BY step_number ASC', [chapterId]),
        ]);
        const content = contentRes.rows[0];
        return {
            chapter: row,
            course: {
                id: row.course_id,
                title: row.course_title,
                slug: row.course_slug,
                route_slug: row.route_slug || null,
                route_title: row.route_title || null,
                route_ui_config: row.route_ui_config || {},
                route_safety_disclaimer: row.route_safety_disclaimer || null,
            },
            content: {
                ...(content || {}),
                quiz_questions: content?.quiz_questions
                    ? sanitizeQuizQuestions(
                          Array.isArray(content.quiz_questions)
                              ? content.quiz_questions
                              : JSON.parse(content.quiz_questions)
                      )
                    : [],
                steps: stepsWithoutAnswers(stepsRes.rows || []),
            },
            progress: {
                chapter_id: chapterId,
                status: 'UNLOCKED',
                steps_completed: [],
                quiz_score: 0,
                tasks_completed: 0,
                challenge_passed: false,
            },
            gate: null,
            celebration: ChaptersService.buildCelebrationMeta(row, stepsRes.rows || []),
            is_guest: true,
        };
    }

    static async saveChallengeDraft(
        userId: string,
        chapterId: string,
        files: Record<string, string>,
        lessonId?: string
    ) {
        const now = new Date().toISOString();
        if (lessonId) {
            const { rows: curRows } = await pool.query(
                `SELECT challenge_draft FROM public.user_chapter_progress WHERE user_id = $1 AND chapter_id = $2 LIMIT 1`,
                [userId, chapterId]
            );
            const cur = (curRows[0]?.challenge_draft && typeof curRows[0].challenge_draft === 'object')
                ? { ...(curRows[0].challenge_draft as Record<string, any>) }
                : {};
            const lessonsMap = (cur.__lessons && typeof cur.__lessons === 'object') ? { ...cur.__lessons } : {};
            lessonsMap[lessonId] = files;
            const mergedDraft = { ...cur, __lessons: lessonsMap };
            const { rows } = await pool.query(
                `INSERT INTO public.user_chapter_progress (user_id, chapter_id, status, challenge_draft, updated_at)
                 VALUES ($1, $2, 'IN_PROGRESS', $3::jsonb, $4)
                 ON CONFLICT (user_id, chapter_id) DO UPDATE SET
                   challenge_draft = $3::jsonb,
                   updated_at = $4
                 RETURNING id, challenge_draft`,
                [userId, chapterId, JSON.stringify(mergedDraft), now]
            );
            return { success: true, saved_at: now, draft: rows[0]?.challenge_draft || mergedDraft };
        }

        const { rows } = await pool.query(
            `INSERT INTO public.user_chapter_progress (user_id, chapter_id, status, challenge_draft, updated_at)
             VALUES ($1, $2, 'IN_PROGRESS', $3::jsonb, $4)
             ON CONFLICT (user_id, chapter_id) DO UPDATE SET
               challenge_draft = $3::jsonb,
               updated_at = $4
             RETURNING id, challenge_draft`,
            [userId, chapterId, JSON.stringify(files), now]
        );
        return { success: true, saved_at: now, draft: rows[0]?.challenge_draft || files };
    }

    static async revealChallengeSolution(
        userId: string,
        chapterId: string,
        lessonId?: string
    ): Promise<{ solution_files: Record<string, string>; lesson_id?: string }> {
        const { rows: steps } = await pool.query(
            `SELECT id, type, content FROM public.steps
             WHERE chapter_id = $1 AND type IN ('challenge', 'task')
             ORDER BY CASE WHEN type = 'challenge' THEN 0 ELSE 1 END, step_number ASC`,
            [chapterId]
        );
        const challengeStep =
            (lessonId
                ? steps.find(
                      (s) =>
                          Array.isArray(s.content?.lessons) &&
                          s.content.lessons.some((l: any) => String(l.id) === String(lessonId))
                  )
                : null) || steps[0];
        if (!challengeStep) {
            const err = new Error('This chapter has no interactive challenge step') as any;
            err.statusCode = 404;
            throw err;
        }
        const content = (challengeStep.content || {}) as Record<string, any>;
        const lessons: any[] = Array.isArray(content.lessons) ? content.lessons : [];
        const targetLesson = lessonId
            ? lessons.find((l) => String(l.id) === String(lessonId))
            : lessons[0];
        const solutionFiles =
            (targetLesson?.solution_files && typeof targetLesson.solution_files === 'object'
                ? targetLesson.solution_files
                : content.solution_files) || {};

        const workspaceConfig = targetLesson?.workspace_config || content.workspace_config;
        if (workspaceConfig?.allow_solution_reveal === false) {
            const err = new Error('The reference solution is not available for this challenge.') as any;
            err.statusCode = 403;
            throw err;
        }

        if (!Object.keys(solutionFiles).length) {
            const err = new Error('No reference solution available for this lesson yet.') as any;
            err.statusCode = 404;
            throw err;
        }

        void userId;
        return {
            solution_files: solutionFiles as Record<string, string>,
            ...(targetLesson?.id ? { lesson_id: String(targetLesson.id) } : {}),
        };
    }

    static async runOrSubmitChallenge(
        userId: string,
        chapterId: string,
        files: Record<string, string>,
        mode: 'run' | 'submit',
        lessonId?: string
    ) {
        const { rows: steps } = await pool.query(
            `SELECT id, type, content FROM public.steps
             WHERE chapter_id = $1 AND type IN ('challenge', 'task')
             ORDER BY CASE WHEN type = 'challenge' THEN 0 ELSE 1 END, step_number ASC`,
            [chapterId]
        );
        const challengeStep =
            (lessonId
                ? steps.find(
                      (s) =>
                          Array.isArray(s.content?.lessons) &&
                          s.content.lessons.some((l: any) => String(l.id) === String(lessonId))
                  )
                : null) || steps[0];
        if (!challengeStep) {
            const err = new Error('This chapter has no interactive challenge step') as any;
            err.statusCode = 404;
            throw err;
        }
        const content = (challengeStep.content || {}) as Record<string, any>;
        const lessons: any[] = Array.isArray(content.lessons) ? content.lessons : [];
        const isMultiLesson = lessons.length > 0;
        const targetLesson = isMultiLesson
            ? (lessonId ? lessons.find((l) => String(l.id) === String(lessonId)) : lessons[0])
            : null;

        if (isMultiLesson && !targetLesson) {
            const err = new Error(`Lesson "${lessonId}" not found in challenge step`) as any;
            err.statusCode = 404;
            throw err;
        }

        const effectiveLessonId = targetLesson ? String(targetLesson.id) : lessonId;
        const evaluationSpec = targetLesson?.evaluation || content.evaluation || null;
        const challengeId = String(content.challenge_id || '');

        if (!evaluationSpec && !challengeId) {
            const err = new Error('Challenge step is missing challenge_id configuration') as any;
            err.statusCode = 400;
            throw err;
        }

        // Persist draft immediately so refresh never loses student edits
        const saved = await ChaptersService.saveChallengeDraft(userId, chapterId, files, effectiveLessonId);

        const res = evaluationSpec
            ? await runDeclarativeChallengeSandbox({
                  evaluation: evaluationSpec,
                  files,
                  mode,
                  timeoutMs: 20000,
              })
            : await runChapterChallengeSandbox({
                  challengeId,
                  files,
                  timeoutMs: 25000,
              });

        const now = new Date().toISOString();

        // Multi-lesson progress calculation inside challenge_draft.__passed
        let passedLessons: string[] = [];
        let draftToPersist: Record<string, any> = files;
        let allPassed = mode === 'submit' && res.passed;

        if (isMultiLesson) {
            const curDraft = (saved?.draft && typeof saved.draft === 'object') ? { ...saved.draft } : {};
            const existingPassed = Array.isArray(curDraft.__passed)
                ? curDraft.__passed.map((x: unknown) => String(x))
                : [];
            const passedSet = new Set<string>(existingPassed);
            if (mode === 'submit' && res.passed && effectiveLessonId) {
                passedSet.add(effectiveLessonId);
            }
            passedLessons = Array.from(passedSet);
            allPassed = lessons.every((l) => passedSet.has(String(l.id)));
            draftToPersist = {
                ...curDraft,
                __lessons: { ...(curDraft.__lessons || {}), [String(effectiveLessonId)]: files },
                __passed: passedLessons,
            };
        }

        const passedSubmit = allPassed;

        if (mode === 'submit') {
            await pool.query(
                `INSERT INTO public.user_chapter_progress (
                   user_id, chapter_id, status, challenge_draft, challenge_passed,
                   challenge_attempts, last_run_category, steps_completed, updated_at
                 ) VALUES (
                   $1, $2, 'IN_PROGRESS', $3::jsonb, $4, 1, $5,
                   CASE WHEN $4 THEN ARRAY[$6::uuid] ELSE '{}'::uuid[] END,
                   $7
                 )
                 ON CONFLICT (user_id, chapter_id) DO UPDATE SET
                   challenge_draft = $3::jsonb,
                   challenge_passed = public.user_chapter_progress.challenge_passed OR $4,
                   challenge_attempts = COALESCE(public.user_chapter_progress.challenge_attempts, 0) + 1,
                   last_run_category = $5,
                   steps_completed = CASE
                     WHEN $4 THEN ARRAY(SELECT DISTINCT x FROM unnest(COALESCE(public.user_chapter_progress.steps_completed, '{}'::text[]) || ARRAY[$6::text]) AS x)
                     ELSE public.user_chapter_progress.steps_completed
                   END,
                   updated_at = $7`,
                [userId, chapterId, JSON.stringify(draftToPersist), passedSubmit, res.category, challengeStep.id, now]
            );
        } else {
            await pool.query(
                `UPDATE public.user_chapter_progress SET last_run_category = $3, updated_at = $4 WHERE user_id = $1 AND chapter_id = $2`,
                [userId, chapterId, res.category, now]
            );
        }

        let xpAwarded = 0;
        if (mode === 'submit' && res.passed) {
            if (!isMultiLesson) {
                xpAwarded = 25;
                await RoutesService.unlockSpellbookCardsForChapter(userId, chapterId);
                await pool.query(
                    `SELECT public.increment_xp($1, $2, 'chapter_challenge', $3)`,
                    [userId, 25, `chapter_challenge:${userId}:${chapterId}`]
                ).catch(() => {});
            } else {
                xpAwarded = 10;
                await pool.query(
                    `SELECT public.increment_xp($1, $2, 'chapter_challenge', $3)`,
                    [userId, 10, `chapter_challenge_lesson:${userId}:${chapterId}:${effectiveLessonId}`]
                ).catch(() => {});
                if (passedSubmit) {
                    await RoutesService.unlockSpellbookCardsForChapter(userId, chapterId);
                }
            }
        }

        return {
            mode,
            passed: res.passed,
            category: res.category,
            summary: res.summary,
            checks: res.checks,
            logs: res.logs,
            execution_time_ms: res.executionTimeMs,
            challenge_passed: passedSubmit,
            xp_awarded: xpAwarded,
            ...(isMultiLesson
                ? {
                      lesson_id: effectiveLessonId,
                      passed_lessons: passedLessons,
                      total_lessons: lessons.length,
                      all_lessons_passed: passedSubmit,
                  }
                : {}),
        };
    }

    static async getChapterWithProgress(userId: string, chapterId: string) {
        try {
            const uuidRe =
                /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
            if (!uuidRe.test(chapterId)) {
                throw new Error('Chapter not found');
            }

            const chapterResult = await pool.query(
                `SELECT c.*, r.id AS course_id_ref, r.title AS course_title, r.slug AS course_slug,
                        lr.slug AS route_slug, lr.title AS route_title,
                        lr.ui_config AS route_ui_config, lr.safety_disclaimer AS route_safety_disclaimer
                 FROM public.chapters c
                 LEFT JOIN public.courses r ON r.id = c.course_id
                 LEFT JOIN public.learning_routes lr ON lr.id = r.route_id
                 WHERE c.id = $1`,
                [chapterId]
            );
            const chapter = chapterResult.rows[0];

            if (!chapter) {
                throw new Error('Chapter not found');
            }

            const course = chapter.course_id ? await CourseAccessService.loadCourse(chapter.course_id) : null;
            // College courses and drafts: only for the people they're meant for.
            if (course && !(await CourseAccessService.canSeeCourse(userId, course))) {
                throw new Error('Chapter not found');
            }

            // Paywall: premium chapters need a paid plan, the course itself, or a college licence.
            // Without access, chapters past 4 don't exist for you and earlier ones show only their title.
            const premiumDenied = Boolean(course?.is_premium) && !(await CourseAccessService.hasPremiumAccess(userId, course!));
            if (premiumDenied && chapter.chapter_number > 4) {
                throw new Error('Chapter not found');
            }

            const userResult = await pool.query(
                'SELECT full_name, streak_count, skip_tokens_remaining FROM public.users WHERE id = $1',
                [userId]
            );
            const user = userResult.rows[0];
            const userView = {
                full_name: user?.full_name || 'Learner',
                streak_day: user?.streak_count || 1,
                skip_tokens_remaining: user?.skip_tokens_remaining ?? 0,
            };
            const courseView = chapter.course_title
                ? {
                      id: chapter.course_id,
                      title: chapter.course_title,
                      slug: chapter.course_slug,
                      route_slug: chapter.route_slug || null,
                      route_title: chapter.route_title || null,
                      route_ui_config: chapter.route_ui_config || {},
                      route_safety_disclaimer: chapter.route_safety_disclaimer || null,
                  }
                : null;

            // Course prerequisites and drip release (server-enforced). Gated chapters get no content
            // and no progress row (opening a gated chapter doesn't count as starting the course).
            const gate = await LearningGateService.chapterGate(userId, chapterId);
            if (gate.ok === false) {
                const existing = await pool.query(
                    'SELECT * FROM public.user_chapter_progress WHERE user_id = $1 AND chapter_id = $2',
                    [userId, chapterId]
                );
                const { ok: _ok, ...gateBody } = gate as Exclude<typeof gate, { ok: true }>;
                return {
                    chapter,
                    course: courseView,
                    content: { quiz_questions: [], steps: [] },
                    progress: {
                        ...(existing.rows[0] || { user_id: userId, chapter_id: chapterId, steps_completed: [] }),
                        status: gateBody.code === 'DRIP' ? 'LOCKED_DRIP' : 'LOCKED_PREREQ',
                    },
                    gate: gateBody,
                    celebration: ChaptersService.buildCelebrationMeta(chapter, []),
                    user: userView,
                };
            }

            const contentResult = await pool.query(
                'SELECT * FROM public.chapter_content WHERE chapter_id = $1',
                [chapterId]
            );
            let content = contentResult.rows[0];

            const stepsResult = await pool.query(
                'SELECT * FROM public.steps WHERE chapter_id = $1 ORDER BY step_number ASC',
                [chapterId]
            );
            let steps = stepsResult.rows;

            const progressResult = await pool.query(
                'SELECT * FROM public.user_chapter_progress WHERE user_id = $1 AND chapter_id = $2',
                [userId, chapterId]
            );
            let progress = progressResult.rows[0];

            if (!progress) {
                const defaultStatus = chapter.chapter_number === 1 ? 'UNLOCKED' : 'LOCKED';
                await pool.query(
                    `INSERT INTO public.user_chapter_progress (user_id, chapter_id, status, unlocked_at)
                     VALUES ($1, $2, $3, $4) ON CONFLICT (user_id, chapter_id) DO NOTHING`,
                    [userId, chapterId, defaultStatus, defaultStatus === 'UNLOCKED' ? new Date().toISOString() : null]
                );
                const inserted = await pool.query(
                    'SELECT * FROM public.user_chapter_progress WHERE user_id = $1 AND chapter_id = $2',
                    [userId, chapterId]
                );
                progress = inserted.rows[0];
            }

            let paywalled = false;
            if (premiumDenied && progress?.status !== 'COMPLETED' && chapter.chapter_number > FREE_PREVIEW_CHAPTERS) {
                progress = { ...progress, status: 'LOCKED_PAYWALL' };
                paywalled = true;
            }
            if (paywalled) {
                content = null;
                steps = [];
            }

            const celebration = ChaptersService.buildCelebrationMeta(chapter, steps);

            return {
                chapter,
                course: courseView,
                content: {
                    ...(content || {}),
                    // BUG-014 fix: Sanitize quiz questions — strip answer fields before sending to client
                    quiz_questions: content?.quiz_questions
                        ? sanitizeQuizQuestions(
                              Array.isArray(content.quiz_questions)
                                  ? content.quiz_questions
                                  : JSON.parse(content.quiz_questions)
                          )
                        : [],
                    // Quiz steps carry the answers; the browser never gets them.
                    steps: stepsWithoutAnswers(steps || []),
                },
                progress,
                gate: null,
                celebration,
                user: userView,
            };
        } catch (error) {
            logger.error('Get chapter with progress error:', { userId, chapterId, error });
            if (error instanceof Error && error.message === 'Chapter not found') {
                throw error;
            }
            throw new Error('Failed to fetch chapter');
        }
    }

    static async getCourseChaptersForUser(userId: string, courseIdOrSlug: string) {
        const course = await CourseAccessService.loadCourse(courseIdOrSlug);
        if (!course || !(await CourseAccessService.canSeeCourse(userId, course))) throw new Error('Course not found');
        const courseId = course.id;
        try {
            const chaptersResult = await pool.query(
                'SELECT * FROM public.chapters WHERE course_id = $1 ORDER BY chapter_number ASC',
                [courseId]
            );
            const chapters = chaptersResult.rows;

            if (!chapters || chapters.length === 0) {
                return [];
            }

            const chapterIds = chapters.map(c => c.id);

            const progressResult = await pool.query(
                'SELECT * FROM public.user_chapter_progress WHERE user_id = $1 AND chapter_id = ANY($2)',
                [userId, chapterIds]
            );
            const progressRows = progressResult.rows;

            const stepCountsResult = await pool.query(
                `SELECT chapter_id, COUNT(*)::int AS step_count
                 FROM public.steps
                 WHERE chapter_id = ANY($1)
                 GROUP BY chapter_id`,
                [chapterIds]
            );
            const stepCountByChapter = new Map<string, number>();
            stepCountsResult.rows.forEach((row: { chapter_id: string; step_count: number }) => {
                stepCountByChapter.set(row.chapter_id, row.step_count);
            });

            const progressByChapter = new Map<string, any>();
            (progressRows || []).forEach(row => {
                progressByChapter.set(row.chapter_id, row);
            });

            const isPremiumCourse = course?.is_premium === true;
            const isFreeUser = isPremiumCourse && !(await CourseAccessService.hasPremiumAccess(userId, course!));
            const drip = await LearningGateService.dripSettings(userId, courseId);
            const dripExempt = drip.intervalDays ? await LearningGateService.isAdmin(userId) : true;
            const now = new Date();

            return chapters.map(chapter => {
                const prog = progressByChapter.get(chapter.id);
                const totalSteps = stepCountByChapter.get(chapter.id) || 0;
                const completedSteps = Array.isArray(prog?.steps_completed)
                    ? prog.steps_completed.length
                    : 0;
                
                let status = prog?.status || (chapter.chapter_number === 1 ? 'UNLOCKED' : 'LOCKED');
                
                // Past the free preview, a paid course's chapters wait for the learner to unlock it.
                if (isPremiumCourse && isFreeUser && status !== 'COMPLETED' && chapter.chapter_number > FREE_PREVIEW_CHAPTERS) {
                    status = 'LOCKED_PAYWALL';
                }

                // Drip: when this chapter opens (null = no drip date). Completed chapters stay open.
                const unlockAt = dripExempt || status === 'COMPLETED'
                    ? null
                    : dripUnlockAt(drip.startedAt, chapter.chapter_number, drip.intervalDays, now);

                return {
                    ...chapter,
                    status,
                    available_at: drip.startedAt && unlockAt ? unlockAt.toISOString() : null,
                    available_after_days: unlockAt ? (chapter.chapter_number - 1) * (drip.intervalDays ?? 0) : null,
                    drip_locked: Boolean(unlockAt && unlockAt > now),
                    total_steps: totalSteps,
                    completed_steps: completedSteps,
                    quiz_score: prog?.quiz_score ?? null,
                    tasks_completed: prog?.tasks_completed ?? 0,
                };
            });
        } catch (error) {
            logger.error('Get course chapters error:', { userId, courseId, error });
            throw new Error('Failed to fetch course chapters');
        }
    }

    /**
     * Records a quiz graded on the server (see chapterQuiz.ts). The best score is
     * kept, so a worse retake never locks a chapter the learner had passed.
     */
    static async updateQuizProgress(userId: string, chapterId: string, percentScore: number, answers?: unknown) {
        try {
            const { data: existing, error: fetchError } = await supabase
                .from('user_chapter_progress')
                .select('id, quiz_attempts, quiz_score, tasks_completed')
                .eq('user_id', userId)
                .eq('chapter_id', chapterId)
                .maybeSingle();

            if (fetchError && fetchError.code !== 'PGRST116') {
                throw fetchError;
            }

            const attempts = (existing?.quiz_attempts || 0) + 1;
            const tasksCompleted = existing?.tasks_completed || 0;
            const best = Math.max(Number(existing?.quiz_score) || 0, percentScore);

            const payload: any = {
                quiz_score: best,
                quiz_attempts: attempts,
                updated_at: new Date().toISOString(),
            };

            if (Array.isArray(answers)) {
                payload.quiz_answers = answers;
            }

            if (!existing) {
                payload.user_id = userId;
                payload.chapter_id = chapterId;
            }

            const query = supabase.from('user_chapter_progress');

            if (existing) {
                const { error: updateError } = await query
                    .update(payload)
                    .eq('id', existing.id);
                if (updateError) throw updateError;
            } else {
                const { error: insertError } = await query.insert(payload);
                if (insertError) throw insertError;
            }

            return {
                success: true,
                quiz_score: best,
                attempt_score: percentScore,
                can_unlock: best >= 66 && tasksCompleted >= 1,
            };
        } catch (error) {
            logger.error('Update quiz progress error:', { userId, chapterId, error });
            throw new Error('Failed to update quiz progress');
        }
    }

    /**
     * BH-009: Updated to persist the learner's actual task response server-side.
     * Previously, notes were never read from req.body and this function discarded them.
     * Now the response is stored in task_response with a submission timestamp.
     */
    static async updateTaskProgress(userId: string, chapterId: string, notes?: string) {
        try {
            const now = new Date().toISOString();

            const { data: existing, error: fetchError } = await supabase
                .from('user_chapter_progress')
                .select('id, quiz_score')
                .eq('user_id', userId)
                .eq('chapter_id', chapterId)
                .maybeSingle();

            if (fetchError && fetchError.code !== 'PGRST116') {
                throw fetchError;
            }

            const payload: any = {
                tasks_completed: 1,
                updated_at: now,
            };

            // Persist the learner's written response if provided
            if (notes !== undefined && notes !== null) {
                payload.task_response = notes;
                payload.task_submitted_at = now;
                // Clear draft once submitted
                payload.task_draft = null;
                payload.task_draft_saved_at = null;
            }

            if (!existing) {
                payload.user_id = userId;
                payload.chapter_id = chapterId;
                payload.status = 'IN_PROGRESS';
            }

            const query = supabase.from('user_chapter_progress');

            if (existing) {
                const { error: updateError } = await query
                    .update(payload)
                    .eq('id', existing.id);
                if (updateError) throw updateError;
            } else {
                const { error: insertError } = await query.insert(payload);
                if (insertError) throw insertError;
            }

            const quizScore = existing?.quiz_score || 0;
            const canUnlock = quizScore >= 66;

            return {
                success: true,
                can_unlock: canUnlock,
            };
        } catch (error) {
            logger.error('Update task progress error:', { userId, chapterId, error });
            throw new Error('Failed to update task progress');
        }
    }

    /**
     * BH-009: Auto-save task draft without marking task as submitted.
     * Allows learners to resume their work across sessions.
     */
    static async saveTaskDraft(userId: string, chapterId: string, draft: string) {
        try {
            const now = new Date().toISOString();

            const { data: existing } = await supabase
                .from('user_chapter_progress')
                .select('id')
                .eq('user_id', userId)
                .eq('chapter_id', chapterId)
                .maybeSingle();

            const payload: any = {
                task_draft: draft,
                task_draft_saved_at: now,
                updated_at: now,
            };

            if (existing) {
                await supabase
                    .from('user_chapter_progress')
                    .update(payload)
                    .eq('id', existing.id);
            } else {
                await supabase
                    .from('user_chapter_progress')
                    .insert({ user_id: userId, chapter_id: chapterId, status: 'IN_PROGRESS', ...payload });
            }

            return { success: true };
        } catch (error) {
            logger.error('Save task draft error:', { userId, chapterId, error });
            throw new Error('Failed to save task draft');
        }
    }

    /** True once the server graded this project_stage step's Build stage as passed. */
    private static async projectStagePassed(
        userId: string,
        chapterId: string,
        content: Record<string, any> | null | undefined,
    ): Promise<boolean> {
        const { rows } = await pool.query(
            `SELECT 1
               FROM public.build_enrollments e
               JOIN public.build_stages s ON s.program_id = e.program_id
               JOIN public.apprenticeship_programs p ON p.id = e.program_id
               JOIN public.chapters c ON c.id = $2
              WHERE e.user_id = $1 AND e.deleted_at IS NULL
                AND s.stage_number = ANY(e.completed_stages)
                AND (s.id = c.project_stage_id
                     OR (p.slug = $3 AND s.stage_number = COALESCE($4::int, c.chapter_number)))
              LIMIT 1`,
            [userId, chapterId, content?.program_slug || null, Number(content?.stage_number) || null]
        );
        return rows.length > 0;
    }

    /** Only a step of this chapter, and never one the server's graders own. */
    private static async assertStepCompletable(userId: string, chapterId: string, stepId: string) {
        const { rows } = await pool.query(
            'SELECT type, content FROM public.steps WHERE id::text = $1 AND chapter_id = $2',
            [stepId, chapterId]
        );
        const step = rows[0];
        if (!step) throw Object.assign(new Error('Step not found in this chapter'), { statusCode: 404 });

        let passed = true;
        if (step.type === 'project_stage') {
            passed = await ChaptersService.projectStagePassed(userId, chapterId, step.content);
        } else if (step.type === 'challenge') {
            const progress = await pool.query(
                'SELECT challenge_passed FROM public.user_chapter_progress WHERE user_id = $1 AND chapter_id = $2',
                [userId, chapterId]
            );
            passed = progress.rows[0]?.challenge_passed === true;
        }
        if (!passed) {
            throw Object.assign(new Error('Pass this step on the server before marking it complete'), { statusCode: 403 });
        }
    }

    static async updateStepProgress(userId: string, chapterId: string, stepId: string) {
        await ChaptersService.assertStepCompletable(userId, chapterId, stepId);
        try {
            const { data: existing, error: fetchError } = await supabase
                .from('user_chapter_progress')
                .select('id, steps_completed')
                .eq('user_id', userId)
                .eq('chapter_id', chapterId)
                .maybeSingle();

            if (fetchError && fetchError.code !== 'PGRST116') {
                throw fetchError;
            }

            const completed = new Set<string>(existing?.steps_completed || []);
            completed.add(stepId);

            const payload: any = {
                steps_completed: Array.from(completed),
                updated_at: new Date().toISOString(),
            };

            if (!existing) {
                payload.user_id = userId;
                payload.chapter_id = chapterId;
                payload.status = 'IN_PROGRESS';
            }

            const query = supabase.from('user_chapter_progress');

            if (existing) {
                const { error: updateError } = await query
                    .update(payload)
                    .eq('id', existing.id);
                if (updateError) throw updateError;
            } else {
                const { error: insertError } = await query.insert(payload);
                if (insertError) throw insertError;
            }

            return {
                success: true,
                steps_completed: Array.from(completed),
            };
        } catch (error) {
            logger.error('Update step progress error:', { userId, chapterId, stepId, error });
            throw new Error('Failed to update step progress');
        }
    }

    static async unlockChapter(userId: string, chapterId: string) {
        try {
            const { data: progress, error: progressError } = await supabase
                .from('user_chapter_progress')
                .select('*')
                .eq('user_id', userId)
                .eq('chapter_id', chapterId)
                .single();

            if (progressError || !progress) {
                throw progressError || new Error('Progress not found');
            }

            const stepsResult = await pool.query(
                'SELECT id, type, content FROM public.steps WHERE chapter_id = $1 ORDER BY step_number ASC',
                [chapterId]
            );
            const stepsList = stepsResult.rows || [];

            const quizOk = (progress.quiz_score || 0) >= 66;
            const hasChallengeStep = stepsList.some((s: any) => s.type === 'challenge');
            const hasProjectStep = stepsList.some((s: any) => s.type === 'project_stage');
            const hasTaskStep = stepsList.some((s: any) => s.type === 'task');
            const completedStepSet = new Set<string>(Array.isArray(progress.steps_completed) ? progress.steps_completed : []);

            const challengeOk = !hasChallengeStep || progress.challenge_passed === true;
            let projectOk = true;
            for (const s of stepsList.filter((row: any) => row.type === 'project_stage')) {
                // Rows written before steps were server-checked can't be trusted on their own.
                projectOk = projectOk && completedStepSet.has(s.id)
                    && await ChaptersService.projectStagePassed(userId, chapterId, s.content);
            }
            const taskOk = hasProjectStep
                ? projectOk
                : (progress.tasks_completed || 0) >= 1 || (!hasTaskStep && !hasProjectStep);

            if (!quizOk || !taskOk || !challengeOk) {
                return {
                    error: 'Conditions not met',
                    quiz_ok: quizOk,
                    task_ok: taskOk,
                    challenge_ok: challengeOk,
                    project_ok: projectOk,
                    statusCode: 400,
                };
            }

            const now = new Date().toISOString();

            const chapterRow = await pool.query(
                'SELECT * FROM public.chapters WHERE id = $1',
                [chapterId]
            );
            const chapter = chapterRow.rows[0];

            if (!chapter) {
                throw new Error('Chapter not found');
            }

            const { error: completeError } = await supabase
                .from('user_chapter_progress')
                .update({
                    status: 'COMPLETED',
                    content_version: Number(chapter.content_version || 1),
                    completed_at: now,
                    updated_at: now,
                })
                .eq('id', progress.id);

            if (completeError) throw completeError;

            await RoutesService.unlockSpellbookCardsForChapter(userId, chapterId);

            const nextNumber = (chapter.chapter_number || 0) + 1;

            const { data: next, error: nextError } = await supabase
                .from('chapters')
                .select('id, title, chapter_number')
                .eq('course_id', chapter.course_id)
                .eq('chapter_number', nextNumber)
                .maybeSingle();

            let nextChapter = null;

            if (next && next.id) {
                const { error: upsertError } = await supabase
                    .from('user_chapter_progress')
                    .upsert({
                        user_id: userId,
                        chapter_id: next.id,
                        status: 'UNLOCKED',
                        unlocked_at: now,
                        updated_at: now,
                    }, {
                        onConflict: 'user_id,chapter_id',
                    });

                if (upsertError) {
                    throw upsertError;
                }

                nextChapter = next;
            }

            const celebration = ChaptersService.buildCelebrationMeta(chapter, stepsList);
            const xpReward = celebration.xp;

            try {
                // BH-007: Use atomic DB-side increment_xp function to prevent lost-update
                // race conditions from concurrent requests (two tabs, double-click, retries).
                // The idempotency_key ensures exactly-once XP award even on retry.
                await pool.query(
                    `SELECT public.increment_xp($1, $2, $3, $4)`,
                    [userId, xpReward, 'chapter_unlock', `chapter_unlock:${userId}:${chapterId}`]
                );
            } catch (xpErr) {
                logger.warn('XP award on chapter unlock failed', xpErr);
            }

            const streakInfo = await updateStreak(userId);
            const badge = await checkBadges(userId);

            const webhookUrl = process.env.N8N_WEBHOOK_URL;
            if (webhookUrl) {
                // fire and forget
                try {
                    fetch(webhookUrl, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            event: 'chapter_unlocked',
                            user_id: userId,
                            chapter_id: chapterId,
                            next_chapter_id: nextChapter?.id || null,
                        }),
                    }).catch(() => { /* ignore */ });
                } catch {
                    // ignore webhook failures
                }
            }

            // Update course progress asynchronously
            CoursesService.updateCourseProgress(userId, chapter.course_id).catch(() => {});

            return {
                success: true,
                next_chapter: nextChapter,
                streak: streakInfo,
                badge,
                celebration: {
                    ...celebration,
                    xp_earned: xpReward,
                    streak_day: streakInfo?.streak ?? 1,
                },
            };
        } catch (error) {
            logger.error('Unlock chapter error:', { userId, chapterId, error });
            throw new Error('Failed to unlock chapter');
        }
    }

    static async skipUnlockChapter(userId: string, chapterId: string) {
        try {
            const { rows: tokenRows } = await pool.query<{ remaining: number }>(
                `SELECT public.consume_skip_token($1) AS remaining`,
                [userId]
            );
            const remaining = tokenRows[0]?.remaining ?? -1;
            if (remaining < 0) {
                return {
                    error: 'No skip tokens remaining',
                    statusCode: 400,
                };
            }

            const now = new Date().toISOString();

            const { data: progress, error: progressError } = await supabase
                .from('user_chapter_progress')
                .select('id')
                .eq('user_id', userId)
                .eq('chapter_id', chapterId)
                .maybeSingle();

            if (progressError && progressError.code !== 'PGRST116') {
                throw progressError;
            }

            const { error: upsertError } = await supabase
                .from('user_chapter_progress')
                .upsert({
                    id: progress?.id,
                    user_id: userId,
                    chapter_id: chapterId,
                    used_skip_token: true,
                    status: 'COMPLETED',
                    completed_at: now,
                    updated_at: now,
                }, {
                    onConflict: 'user_id,chapter_id',
                });

            if (upsertError) {
                throw upsertError;
            }

            const { data: chapter, error: chapterError } = await supabase
                .from('chapters')
                .select('id, title, chapter_number, course_id')
                .eq('id', chapterId)
                .single();

            if (chapterError || !chapter) {
                throw chapterError || new Error('Chapter not found');
            }

            const nextNumber = (chapter.chapter_number || 0) + 1;

            const { data: next, error: nextError } = await supabase
                .from('chapters')
                .select('id, title, chapter_number')
                .eq('course_id', chapter.course_id)
                .eq('chapter_number', nextNumber)
                .maybeSingle();

            let nextChapter = null;

            if (next && next.id) {
                const { error: nextProgressError } = await supabase
                    .from('user_chapter_progress')
                    .upsert({
                        user_id: userId,
                        chapter_id: next.id,
                        status: 'UNLOCKED',
                        unlocked_at: now,
                        updated_at: now,
                    }, {
                        onConflict: 'user_id,chapter_id',
                    });

                if (nextProgressError) {
                    throw nextProgressError;
                }

                nextChapter = next;
            }

            // Update course progress asynchronously
            CoursesService.updateCourseProgress(userId, chapter.course_id).catch(() => {});

            return {
                success: true,
                tokens_remaining: remaining,
                next_chapter: nextChapter,
            };
        } catch (error) {
            logger.error('Skip unlock chapter error:', { userId, chapterId, error });
            throw new Error('Failed to skip unlock chapter');
        }
    }
}
