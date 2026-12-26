import { pool } from '../../../config/database';
import { OPTION_TYPES, scoreAttempt, AnswerState, ScoringQuestion } from '@repo/assessment-core';

interface QuestionRow {
  id: string;
  question_group_id: string | null;
  question_type: 'mcq' | 'msq' | 'nat' | 'tf';
  body: string;
  options: unknown;
  correct_options: string[] | null;
  nat_answer: string | null;
  nat_tolerance: string;
  marks: string;
  negative_marks: string;
  topic: string | null;
  difficulty: string | null;
  section_id: string | null;
  sort_order: number;
}

function toScoringQuestion(row: QuestionRow): ScoringQuestion {
  return {
    id: row.id,
    question_type: row.question_type === 'tf' ? 'mcq' : row.question_type,
    correct_options: row.correct_options,
    nat_answer: row.nat_answer !== null ? Number(row.nat_answer) : null,
    nat_tolerance: Number(row.nat_tolerance ?? 0),
    marks: Number(row.marks),
    negative_marks: Number(row.negative_marks ?? 0),
  };
}

// Correct answers are never sent to the client.
function toPublicQuestion(row: QuestionRow) {
  return {
    id: row.id,
    questionGroupId: row.question_group_id,
    questionType: row.question_type === 'tf' ? 'mcq' : row.question_type,
    body: row.body,
    options: row.options,
    marks: Number(row.marks),
    negativeMarks: Number(row.negative_marks ?? 0),
    topic: row.topic,
    difficulty: row.difficulty,
    sectionId: row.section_id,
    sortOrder: row.sort_order,
  };
}

const FORGE_ORG = '00000000-0000-0000-0000-00000000f0f0';

export class TestSeriesService {
  // Public catalog: exam categories -> published series -> published (and
  // released) tests. Read-only, no attempt/timer side effects.
  static async getCatalog() {
    const categoriesResult = await pool.query(
      `SELECT id, slug, name, description, icon_url
       FROM public.exam_categories
       WHERE is_active = true
       ORDER BY sort_order ASC, name ASC`
    );

    const seriesResult = await pool.query(
      `SELECT id, exam_category_id, slug, title, description, year, is_free, price
       FROM public.test_series
       WHERE is_published = true AND deleted_at IS NULL
         AND owner_org_id = '00000000-0000-0000-0000-00000000f0f0' AND visibility = 'public'
       ORDER BY created_at DESC`
    );

    const testsResult = await pool.query(
      `SELECT id, test_series_id, slug, title, duration_seconds, is_sectional, is_free
       FROM public.tests
       WHERE is_published = true AND deleted_at IS NULL AND (release_at IS NULL OR release_at <= NOW())
         AND owner_org_id = '00000000-0000-0000-0000-00000000f0f0' AND visibility = 'public'
       ORDER BY sort_order ASC`
    );

    const testsBySeries = new Map<string, typeof testsResult.rows>();
    for (const t of testsResult.rows) {
      if (!t.test_series_id) continue;
      if (!testsBySeries.has(t.test_series_id)) testsBySeries.set(t.test_series_id, []);
      testsBySeries.get(t.test_series_id)!.push(t);
    }

    const seriesByCategory = new Map<string, any[]>();
    for (const s of seriesResult.rows) {
      const tests = (testsBySeries.get(s.id) || []).map((t) => ({
        id: t.id,
        slug: t.slug,
        title: t.title,
        durationSeconds: t.duration_seconds,
        isSectional: t.is_sectional,
        isFree: t.is_free,
      }));
      if (tests.length === 0) continue; // hide empty series from the public catalog
      if (!seriesByCategory.has(s.exam_category_id)) seriesByCategory.set(s.exam_category_id, []);
      seriesByCategory.get(s.exam_category_id)!.push({
        id: s.id,
        slug: s.slug,
        title: s.title,
        description: s.description,
        year: s.year,
        isFree: s.is_free,
        price: Number(s.price),
        tests,
      });
    }

    return categoriesResult.rows
      .map((c) => ({
        id: c.id,
        slug: c.slug,
        name: c.name,
        description: c.description,
        iconUrl: c.icon_url,
        series: seriesByCategory.get(c.id) || [],
      }))
      .filter((c) => c.series.length > 0);
  }

  /**
   * Who may take a test here (the self-paced Test Series): Forge's public tests, or a college's
   * practice tests (inside one of its published series) for that college's members. A college's
   * exams (tests given to batches) are never reachable here; they go through Forge Campus.
   */
  static async assertCanTake(userId: string | undefined, testId: string) {
    const { rows } = await pool.query(
      `SELECT t.owner_org_id, t.visibility, t.test_series_id, s.is_published AS series_published, s.owner_org_id AS series_owner,
              EXISTS (SELECT 1 FROM campus.assignments a WHERE a.test_id = t.id) AS is_exam
         FROM public.tests t LEFT JOIN public.test_series s ON s.id = t.test_series_id
        WHERE t.id = $1 AND t.deleted_at IS NULL`, [testId]);
    const t = rows[0];
    if (!t) throw new Error('Test not found');
    if (t.owner_org_id === FORGE_ORG && t.visibility === 'public') return;
    const ok = userId && !t.is_exam && t.test_series_id && t.series_published && t.series_owner === t.owner_org_id
      && (await pool.query(`SELECT campus.user_can_see_content($1, $2, 'org', true) AS ok`, [userId, t.owner_org_id])).rows[0]?.ok;
    if (!ok) throw new Error('Test not found');
  }

  /** Practice test series a learner's colleges published for their own students, per college. */
  static async getCollegeCatalog(userId: string) {
    let colleges: { org_id: string; name: string; slug: string; logo_url: string | null; brand_color: string | null }[] = [];
    try {
      colleges = (await pool.query(`SELECT * FROM campus.user_colleges($1)`, [userId])).rows;
    } catch (e: any) {
      if (e?.code === '42883' || e?.code === '3F000') return [];
      throw e;
    }
    if (!colleges.length) return [];
    const { rows } = await pool.query(
      `SELECT s.id, s.owner_org_id, s.slug, s.title, s.description, c.name AS category,
              COALESCE((SELECT json_agg(json_build_object('id', t.id, 'slug', t.slug, 'title', t.title,
                          'durationSeconds', t.duration_seconds, 'isSectional', t.is_sectional, 'isFree', true) ORDER BY t.sort_order)
                          FROM public.tests t WHERE t.test_series_id = s.id AND t.is_published AND t.deleted_at IS NULL
                           AND NOT EXISTS (SELECT 1 FROM campus.assignments a WHERE a.test_id = t.id)), '[]') AS tests
         FROM public.test_series s LEFT JOIN public.exam_categories c ON c.id = s.exam_category_id
        WHERE s.owner_org_id = ANY($1::uuid[]) AND s.visibility = 'org' AND s.is_published AND s.deleted_at IS NULL
        ORDER BY s.created_at DESC`, [colleges.map((c) => c.org_id)]);
    return colleges
      .map((c) => ({
        college: { id: c.org_id, name: c.name, slug: c.slug, logoUrl: c.logo_url, brandColor: c.brand_color },
        series: rows.filter((r) => r.owner_org_id === c.org_id && r.tests.length > 0)
          .map(({ owner_org_id: _o, ...r }) => ({ ...r, isFree: true, price: 0 })),
      }))
      .filter((c) => c.series.length > 0);
  }

  // Metadata only -- no attempt is created, no timer starts. Used to render
  // the pre-test instructions screen before the learner commits to starting.
  static async getTestMeta(testId: string, userId?: string) {
    await this.assertCanTake(userId, testId);
    const result = await pool.query(
      `SELECT t.id, t.title, t.instructions, t.duration_seconds, t.is_sectional, t.is_free, t.is_published, t.release_at,
              COUNT(tq.id)::int AS question_count
       FROM public.tests t
       LEFT JOIN public.test_questions tq ON tq.test_id = t.id
       WHERE t.id = $1 AND t.deleted_at IS NULL
       GROUP BY t.id`,
      [testId]
    );
    const test = result.rows[0];
    if (!test) throw new Error('Test not found');
    if (!test.is_published || (test.release_at && new Date(test.release_at) > new Date())) {
      throw new Error('Test not available');
    }
    return {
      id: test.id,
      title: test.title,
      instructions: test.instructions,
      durationSeconds: test.duration_seconds,
      isSectional: test.is_sectional,
      isFree: test.is_free,
      questionCount: test.question_count,
    };
  }

  static async getTestQuestions(testId: string): Promise<QuestionRow[]> {
    const result = await pool.query(
      `SELECT q.id, q.question_group_id, q.question_type, q.body, q.options, q.correct_options,
              q.nat_answer, q.nat_tolerance, q.marks, q.negative_marks, q.topic, q.difficulty,
              tq.section_id, tq.sort_order
       FROM public.test_questions tq
       JOIN public.testseries_questions q ON q.id = tq.question_id
       WHERE tq.test_id = $1
       ORDER BY tq.sort_order ASC`,
      [testId]
    );
    return result.rows;
  }

  static async getAttemptQuestions(
    attemptId: string,
    testId: string,
    db: { query: typeof pool.query } = pool
  ): Promise<QuestionRow[]> {
    const snap = await db.query(
      `SELECT question_id AS id, question_group_id, question_type, body, options, correct_options,
              nat_answer, nat_tolerance, marks, negative_marks, topic, null::text AS difficulty,
              section_id, sort_order
       FROM public.test_attempt_questions
       WHERE attempt_id = $1
       ORDER BY sort_order ASC`,
      [attemptId]
    );
    if (snap.rows.length > 0) return snap.rows;
    // Legacy pre-S1 attempts created before snapshots existed.
    return this.getTestQuestions(testId);
  }

  private static async writeAttemptSnapshots(
    client: { query: typeof pool.query },
    attemptId: string,
    questions: QuestionRow[]
  ) {
    for (const q of questions) {
      await client.query(
        `INSERT INTO public.test_attempt_questions
           (attempt_id, question_id, sort_order, section_id, question_group_id, question_type,
            body, options, correct_options, nat_answer, nat_tolerance, marks, negative_marks, topic)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11, $12, $13, $14)
         ON CONFLICT (attempt_id, question_id) DO NOTHING`,
        [
          attemptId,
          q.id,
          q.sort_order ?? 0,
          q.section_id ?? null,
          q.question_group_id ?? null,
          q.question_type,
          q.body,
          q.options === undefined ? null : JSON.stringify(q.options),
          q.correct_options === undefined || q.correct_options === null ? null : JSON.stringify(q.correct_options),
          q.nat_answer ?? null,
          Number(q.nat_tolerance ?? 0),
          Number(q.marks),
          Number(q.negative_marks ?? 0),
          q.topic ?? null,
        ]
      );
    }
  }

  static async startAttempt(userId: string, testId: string) {
    await this.assertCanTake(userId, testId);
    const testResult = await pool.query(
      `SELECT t.id, t.title, t.instructions, t.duration_seconds, t.is_sectional, t.section_time_locked,
              t.is_published, t.release_at, t.is_free AS test_is_free,
              COALESCE(s.is_free, false) AS series_is_free
       FROM public.tests t
       LEFT JOIN public.test_series s ON s.id = t.test_series_id
       WHERE t.id = $1`,
      [testId]
    );
    const test = testResult.rows[0];
    if (!test) throw new Error('Test not found');
    if (!test.is_published || (test.release_at && new Date(test.release_at) > new Date())) {
      throw new Error('Test not available');
    }
    // No purchase/entitlement layer exists yet (marketplace commerce is a
    // later phase) -- until it does, a test is attemptable only if it (or
    // its parent series) is explicitly marked free. This must be checked
    // here, not just hidden in the UI, or a paid test is fully accessible
    // to anyone who calls this endpoint directly.
    if (!test.test_is_free && !test.series_is_free) {
      throw new Error('This test requires purchase, which is not available yet');
    }

    const existing = await pool.query(
      `SELECT * FROM public.test_attempts WHERE user_id = $1 AND test_id = $2 AND assignment_id IS NULL AND status = 'in_progress'`,
      [userId, testId]
    );
    let attempt = existing.rows[0];
    if (attempt) {
      attempt = await this.finalizeIfExpired(attempt);
    }

    let questions: QuestionRow[];
    if (attempt) {
      questions = await this.getAttemptQuestions(attempt.id, testId);
    } else {
      questions = await this.getTestQuestions(testId);
    }
    if (questions.length === 0) throw new Error('Test has no questions yet');

    if (!attempt) {
      const totalMarks = questions.reduce((sum, q) => sum + Number(q.marks), 0);
      const initialAnswers: AnswerState[] = questions.map((q) => ({
        question_id: q.id,
        status: 'not_visited',
        selected_options: null,
        nat_value: null,
      }));
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const insertResult = await client.query(
          `INSERT INTO public.test_attempts
             (user_id, test_id, status, started_at, expires_at, answers, total_questions, total_marks)
           VALUES ($1, $2, 'in_progress', NOW(), NOW() + make_interval(secs => $3::int), $4::jsonb, $5, $6)
           RETURNING *`,
          [userId, testId, test.duration_seconds, JSON.stringify(initialAnswers), questions.length, totalMarks]
        );
        attempt = insertResult.rows[0];
        await this.writeAttemptSnapshots(client, attempt.id, questions);
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    }

    return {
      attemptId: attempt.id,
      test: {
        id: test.id,
        title: test.title,
        instructions: test.instructions,
        isSectional: test.is_sectional,
        sectionTimeLocked: test.section_time_locked,
      },
      questions: questions.map(toPublicQuestion),
      startedAt: attempt.started_at,
      expiresAt: attempt.expires_at,
      status: attempt.status,
      answers: attempt.answers,
      ...(attempt.status === 'completed'
        ? { score: Number(attempt.score), correctCount: attempt.correct_count, totalMarks: Number(attempt.total_marks) }
        : {}),
    };
  }

  private static async finalizeIfExpired(attempt: any) {
    if (attempt.status !== 'in_progress') return attempt;
    if (new Date(attempt.expires_at) > new Date()) return attempt;
    return this.finalize(attempt);
  }

  // Scores using the attempt's own server-persisted `answers` -- never a
  // client-supplied payload -- and pins submitted_at to the deadline when
  // called after expiry, so a late/manipulated client clock can't extend it.
  private static async finalize(attempt: any, db: { query: typeof pool.query } = pool) {
    const questions = await this.getAttemptQuestions(attempt.id, attempt.test_id, db);
    const scoringQuestions = questions.map(toScoringQuestion);
    const answers: AnswerState[] = attempt.answers || [];
    const { totalScore, correctCount, totalMarks } = scoreAttempt(scoringQuestions, answers);

    const result = await db.query(
      `UPDATE public.test_attempts
       SET status = 'completed', submitted_at = LEAST(NOW(), expires_at), score = $2, correct_count = $3, total_marks = $4
       WHERE id = $1 AND assignment_id IS NULL AND status = 'in_progress'
       RETURNING *`,
      [attempt.id, totalScore, correctCount, totalMarks]
    );
    if (result.rows.length > 0) return result.rows[0];

    // Lost a race against a concurrent finalize -- return the authoritative row.
    const fresh = await db.query(`SELECT * FROM public.test_attempts WHERE id = $1 AND assignment_id IS NULL`, [attempt.id]);
    return fresh.rows[0];
  }

  static async autosaveAnswer(
    userId: string,
    attemptId: string,
    questionId: string,
    payload: { selectedOptions?: string[] | null; natValue?: number | null; markedForReview?: boolean }
  ) {
    if (payload.natValue !== undefined && payload.natValue !== null && !Number.isFinite(payload.natValue)) {
      throw new Error('Invalid numeric answer');
    }

    const client = await pool.connect();
    let committed = false;
    try {
      await client.query('BEGIN');
      const attemptResult = await client.query(
        `SELECT * FROM public.test_attempts WHERE id = $1 AND user_id = $2 AND assignment_id IS NULL FOR UPDATE`,
        [attemptId, userId]
      );
      const attempt = attemptResult.rows[0];
      if (!attempt) throw new Error('Attempt not found');

      if (attempt.status !== 'in_progress') {
        await client.query('COMMIT');
        committed = true;
        throw new Error('Attempt already finalized');
      }
      if (new Date(attempt.expires_at) <= new Date()) {
        await this.finalize(attempt, client);
        await client.query('COMMIT');
        committed = true;
        throw new Error('Attempt already finalized');
      }

      const answers: AnswerState[] = Array.isArray(attempt.answers) ? [...attempt.answers] : [];
      const idx = answers.findIndex((a) => a.question_id === questionId);
      if (idx < 0) {
        throw new Error('Question not found in attempt');
      }

      const hasSelectedOptions = Array.isArray(payload.selectedOptions) && payload.selectedOptions.length > 0;
      const hasNatValue = payload.natValue !== undefined && payload.natValue !== null;
      if (hasSelectedOptions || hasNatValue) {
        const snapRes = await client.query(
          `SELECT question_type, options FROM public.test_attempt_questions WHERE attempt_id = $1 AND question_id = $2`,
          [attemptId, questionId]
        );
        let qMeta = snapRes.rows[0];
        if (!qMeta) {
          // Legacy pre-S1 attempt created before snapshots existed.
          const legacyRes = await client.query(
            `SELECT q.question_type, q.options
             FROM public.test_questions tq
             JOIN public.testseries_questions q ON q.id = tq.question_id
             WHERE tq.test_id = $1 AND q.id = $2`,
            [attempt.test_id, questionId]
          );
          qMeta = legacyRes.rows[0];
        }
        if (!qMeta) {
          throw new Error('Question not found in attempt');
        }
        if (hasNatValue && qMeta.question_type !== 'nat') {
          throw new Error('Numeric answers are not allowed for this question type');
        }
        if (hasSelectedOptions) {
          if (!OPTION_TYPES.includes(qMeta.question_type)) {
            throw new Error('Selected options are not allowed for this question type');
          }
          if ((qMeta.question_type === 'mcq' || qMeta.question_type === 'tf') && payload.selectedOptions!.length > 1) {
            throw new Error('Only one option may be selected for this question');
          }
          const validOptionIds = new Set(
            Array.isArray(qMeta.options)
              ? qMeta.options
                  .filter((opt: any) => opt?.id !== undefined && opt?.id !== null)
                  .map((opt: any) => String(opt.id))
              : []
          );
          for (const optionId of payload.selectedOptions!) {
            if (typeof optionId !== 'string' || !validOptionIds.has(optionId)) {
              throw new Error('Invalid option selected');
            }
          }
        }
      }

      const prev = answers[idx];
      const nextSelected = payload.selectedOptions !== undefined ? payload.selectedOptions : prev.selected_options;
      const nextNat = payload.natValue !== undefined ? payload.natValue : prev.nat_value;
      const hasAnswer =
        (Array.isArray(nextSelected) && nextSelected.length > 0) ||
        (nextNat !== undefined && nextNat !== null);

      const status = hasAnswer
        ? payload.markedForReview
          ? 'answered_marked'
          : 'answered'
        : payload.markedForReview
          ? 'marked_for_review'
          : 'visited';

      const entry: AnswerState = {
        question_id: questionId,
        status,
        selected_options: nextSelected ?? null,
        nat_value: nextNat ?? null,
      };
      answers[idx] = entry;

      // Guard against concurrent expiry-finalize and Campus assignment attempts.
      const updateResult = await client.query(
        `UPDATE public.test_attempts SET answers = $2::jsonb WHERE id = $1 AND assignment_id IS NULL AND status = 'in_progress' RETURNING id`,
        [attemptId, JSON.stringify(answers)]
      );
      if (updateResult.rows.length === 0) {
        throw new Error('Attempt already finalized');
      }
      await client.query('COMMIT');
      committed = true;
      return { attemptId, questionId, status };
    } catch (err) {
      if (!committed) {
        await client.query('ROLLBACK').catch(() => {});
      }
      throw err;
    } finally {
      client.release();
    }
  }

  static async submitAttempt(userId: string, attemptId: string) {
    const attemptResult = await pool.query(
      `SELECT * FROM public.test_attempts WHERE id = $1 AND user_id = $2 AND assignment_id IS NULL`,
      [attemptId, userId]
    );
    const attempt = attemptResult.rows[0];
    if (!attempt) throw new Error('Attempt not found');

    if (attempt.status === 'completed') return this.toResult(attempt);

    const finalized = await this.finalize(attempt);
    return this.toResult(finalized);
  }

  static async getAttempt(userId: string, attemptId: string) {
    const attemptResult = await pool.query(
      `SELECT * FROM public.test_attempts WHERE id = $1 AND user_id = $2 AND assignment_id IS NULL`,
      [attemptId, userId]
    );
    let attempt = attemptResult.rows[0];
    if (!attempt) throw new Error('Attempt not found');
    attempt = await this.finalizeIfExpired(attempt);
    return this.toResult(attempt);
  }

  private static toResult(attempt: any) {
    return {
      attemptId: attempt.id,
      status: attempt.status,
      startedAt: attempt.started_at,
      expiresAt: attempt.expires_at,
      submittedAt: attempt.submitted_at,
      answers: attempt.answers,
      score: attempt.score !== null && attempt.score !== undefined ? Number(attempt.score) : null,
      correctCount: attempt.correct_count,
      totalQuestions: attempt.total_questions,
      totalMarks: Number(attempt.total_marks),
    };
  }
}
