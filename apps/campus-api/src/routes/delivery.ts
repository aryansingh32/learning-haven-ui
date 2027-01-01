// Exam delivery extensions (student + staff judge queue).
// Mount points (in app.ts — owned by orchestrator):
//   api.use('/my', deliveryRouter);
//   api.use('/orgs/:orgId/delivery', deliveryRouter);
//
// Security invariant:
//   * Student routes always verify attempt ownership via asUser(userId) first.
//   * Language variants, adaptive next-question evaluation, and low-bandwidth
//     payloads NEVER return correct_options, nat_answer, text_answers, rubric,
//     solution_text, explanation, or hidden test cases.
//   * Staff queue endpoints strictly require req.params.orgId and
//     assessments.grade or org.manage permission.

import { Router } from 'express';
import { z } from 'zod';
import { AnswerState, normalizePolicy, scoreQuestion, ScoringQuestion } from '@repo/assessment-core';
import { userOf } from '../auth';
import { clientOf } from '../controls';
import { asSystem, asUser } from '../db';
import { badRequest, HttpError, notFound } from '../errors';
import { requireAnyPermission } from '../permissions';
import { assertAttemptDevice, assertNotPaused, getAttemptView, saveAnswer, visibleQuestionIds } from '../services/attempts';
import { JUDGED_LANGUAGES } from '../services/judge';
import { getQueueOverview, GradeJobStatus, requeueFailedJob } from '../services/judgeQueue';

export const deliveryRouter = Router({ mergeParams: true });

const uuid = z.string().uuid();
const langSchema = z.string().trim().min(2).max(16).regex(/^[a-z]{2,8}(-[A-Za-z0-9]{2,8})?$/, 'Invalid language tag.');
const PLATFORM_ORG_ID = '00000000-0000-0000-0000-00000000f0f0';

interface OwnedAttempt {
  id: string;
  user_id: string;
  org_id: string;
  assignment_id: string;
  status: 'in_progress' | 'completed';
  started_at: string;
  expires_at: string;
  answers: AnswerState[];
  question_order: {
    questionIds: string[];
    optionOrder: Record<string, string[]>;
    adaptiveBranches?: Record<string, string | null>;
  } | null;
  selected_language?: string;
  low_bandwidth?: boolean;
}

async function loadOwnedAttempt(userId: string, attemptId: string, expectedOrgId?: string): Promise<OwnedAttempt> {
  const row = await asUser(userId, async (db) => {
    const { rows } = await db.query<OwnedAttempt>(
      `select id, user_id, org_id, assignment_id, status, started_at, expires_at,
              answers, question_order, selected_language, low_bandwidth
         from public.test_attempts
        where id = $1 and user_id = $2 and assignment_id is not null`,
      [attemptId, userId]
    );
    return rows[0];
  });
  if (!row) throw notFound('Attempt not found.');
  if (expectedOrgId && row.org_id !== uuid.parse(expectedOrgId)) {
    throw notFound('Attempt not found.');
  }
  return row;
}

function dealtQuestionIds(attempt: OwnedAttempt, fallbackIds: string[]): string[] {
  return attempt.question_order?.questionIds?.length ? attempt.question_order.questionIds : fallbackIds;
}

function orgIdParam(req: { params: Record<string, string | undefined> }): string {
  const raw = req.params.orgId;
  if (!raw) throw notFound('Not found');
  return uuid.parse(raw);
}

function optionalOrgIdParam(req: { params: Record<string, string | undefined> }): string | undefined {
  return req.params.orgId ? uuid.parse(req.params.orgId) : undefined;
}

// ── 1. Persistent rough-work scratchpad (student-only RLS) ──────────────────

deliveryRouter.get('/attempts/:attemptId/scratchpad', async (req, res) => {
  const userId = userOf(req);
  const attemptId = uuid.parse(req.params.attemptId);
  await loadOwnedAttempt(userId, attemptId, optionalOrgIdParam(req));
  await assertAttemptDevice(userId, attemptId, clientOf(req));

  const row = await asUser(userId, async (db) => {
    const { rows } = await db.query<{ content: string; updated_at: string }>(
      `select content, updated_at from campus.attempt_scratchpads where attempt_id = $1`,
      [attemptId]
    );
    return rows[0] ?? null;
  });

  res.json({
    attemptId,
    content: row?.content ?? '',
    updatedAt: row?.updated_at ?? null,
  });
});

const scratchpadBody = z.object({
  content: z.string().max(50_000, 'Scratchpad content cannot exceed 50 KB.'),
});

deliveryRouter.put('/attempts/:attemptId/scratchpad', async (req, res) => {
  const userId = userOf(req);
  const attemptId = uuid.parse(req.params.attemptId);
  const body = scratchpadBody.parse(req.body ?? {});
  const attempt = await loadOwnedAttempt(userId, attemptId, optionalOrgIdParam(req));
  const guarded = await assertAttemptDevice(userId, attemptId, clientOf(req));
  if (guarded.status === 'in_progress') assertNotPaused(guarded);
  if (guarded.status !== 'in_progress' || new Date(attempt.expires_at) <= new Date()) {
    throw new HttpError(409, 'This attempt has ended; scratchpad is read-only.');
  }

  const saved = await asUser(userId, async (db) => {
    const { rows } = await db.query<{ content: string; updated_at: string }>(
      `insert into campus.attempt_scratchpads (attempt_id, user_id, org_id, content)
       values ($1, $2, $3, $4)
       on conflict (attempt_id) do update
         set content = excluded.content,
             updated_at = now()
       returning content, updated_at`,
      [attemptId, userId, attempt.org_id, body.content]
    );
    return rows[0];
  });

  res.json({
    attemptId,
    content: saved.content,
    updatedAt: saved.updated_at,
  });
});

// ── 2. Idempotent offline batch replay (crash & partial-submission recovery) ─

const batchItemSchema = z.object({
  questionId: uuid,
  clientUpdatedAt: z.string().datetime().optional(),
  selectedOptions: z.array(z.string().min(1).max(64)).max(20).nullable().optional(),
  natValue: z.number().finite().nullable().optional(),
  code: z.string().max(50_000, 'Code exceeds the 50 KB limit.').nullable().optional(),
  language: z.enum(JUDGED_LANGUAGES).nullable().optional(),
  textValue: z.string().max(20_000, 'That answer is too long.').nullable().optional(),
  markedForReview: z.boolean().optional(),
});

const syncBatchBody = z.object({
  items: z.array(batchItemSchema).min(1).max(100),
});

deliveryRouter.post('/attempts/:attemptId/sync-batch', async (req, res) => {
  const userId = userOf(req);
  const attemptId = uuid.parse(req.params.attemptId);
  const { items } = syncBatchBody.parse(req.body ?? {});
  const attempt = await loadOwnedAttempt(userId, attemptId, optionalOrgIdParam(req));
  // Paused: refuse the whole batch so the page keeps every answer queued.
  if (attempt.status === 'in_progress') assertNotPaused(await assertAttemptDevice(userId, attemptId, clientOf(req)));
  if (attempt.status !== 'in_progress' || new Date(attempt.expires_at) <= new Date()) {
    throw new HttpError(409, 'This attempt has already been submitted.');
  }

  // Deduplicate by questionId, keeping the item with the latest clientUpdatedAt
  // (or latest array position when timestamps tie or are omitted).
  const latestByQuestion = new Map<string, z.infer<typeof batchItemSchema>>();
  for (const item of items) {
    const prev = latestByQuestion.get(item.questionId);
    if (!prev) {
      latestByQuestion.set(item.questionId, item);
      continue;
    }
    const prevTs = prev.clientUpdatedAt ? Date.parse(prev.clientUpdatedAt) : -Infinity;
    const curTs = item.clientUpdatedAt ? Date.parse(item.clientUpdatedAt) : -Infinity;
    if (curTs >= prevTs) {
      latestByQuestion.set(item.questionId, item);
    }
  }

  const client = clientOf(req);
  let synced = 0;
  let locked = 0;
  let rejected = 0;
  let closed = false;
  const results: Array<{
    questionId: string;
    status: 'saved' | 'locked' | 'rejected' | 'closed';
    answerStatus?: string;
    message?: string;
  }> = [];

  for (const item of latestByQuestion.values()) {
    if (closed) {
      results.push({ questionId: item.questionId, status: 'closed', message: 'Attempt submitted before this item synced.' });
      continue;
    }
    try {
      const saved = await saveAnswer(
        userId,
        attemptId,
        item.questionId,
        {
          selectedOptions: item.selectedOptions,
          natValue: item.natValue,
          code: item.code,
          language: item.language,
          textValue: item.textValue,
          markedForReview: item.markedForReview,
        },
        client
      );
      synced++;
      results.push({ questionId: item.questionId, status: 'saved', answerStatus: saved.status });
    } catch (err) {
      // Paused part-way: fail the batch so the page keeps the rest queued.
      if (err instanceof HttpError && err.code === 'ATTEMPT_PAUSED') throw err;
      if (err instanceof HttpError && err.status === 409) {
        closed = true;
        results.push({ questionId: item.questionId, status: 'closed', message: err.message });
      } else if (err instanceof HttpError && err.status === 423) {
        locked++;
        results.push({ questionId: item.questionId, status: 'locked', message: err.message });
      } else if (err instanceof HttpError && (err.status === 400 || err.status === 422)) {
        rejected++;
        results.push({ questionId: item.questionId, status: 'rejected', message: err.message });
      } else {
        throw err;
      }
    }
  }

  let syncedAt: string | null = null;
  if (synced > 0) {
    syncedAt = await asSystem(async (db) => {
      const { rows } = await db.query<{ last_client_sync_at: string }>(
        `update public.test_attempts set last_client_sync_at = now() where id = $1 returning last_client_sync_at`,
        [attemptId]
      );
      return rows[0]?.last_client_sync_at ?? new Date().toISOString();
    });
  }

  res.json({
    synced,
    locked,
    rejected,
    closed,
    syncedAt,
    results,
  });
});

// ── 3. Server-authoritative per-question timers ─────────────────────────────

interface TimerRow {
  started_at: string;
  seconds_limit: number;
  expired_at: string | null;
}

function buildTimerPayload(attemptId: string, questionId: string, timer: TimerRow, nowMs: number) {
  const startedMs = new Date(timer.started_at).getTime();
  const endsMs = startedMs + timer.seconds_limit * 1000;
  const remainingSeconds = Math.max(0, Math.ceil((endsMs - nowMs) / 1000));
  return {
    attemptId,
    questionId,
    startedAt: timer.started_at,
    secondsLimit: timer.seconds_limit,
    remainingSeconds,
    expired: remainingSeconds === 0 || timer.expired_at !== null,
    expiredAt: timer.expired_at,
    serverNow: new Date(nowMs).toISOString(),
  };
}

async function ensureQuestionInAttempt(attempt: OwnedAttempt, questionId: string): Promise<void> {
  const inAnswers = (attempt.answers ?? []).some((a) => a.question_id === questionId);
  const inOrder = (attempt.question_order?.questionIds ?? []).includes(questionId);
  if (!inAnswers && !inOrder) {
    throw badRequest('That question is not part of this test.');
  }
}

deliveryRouter.get('/attempts/:attemptId/question-timer/:questionId', async (req, res) => {
  const userId = userOf(req);
  const attemptId = uuid.parse(req.params.attemptId);
  const questionId = uuid.parse(req.params.questionId);
  const attempt = await loadOwnedAttempt(userId, attemptId, optionalOrgIdParam(req));
  await assertAttemptDevice(userId, attemptId, clientOf(req));
  await ensureQuestionInAttempt(attempt, questionId);

  const timer = await asUser(userId, async (db) => {
    const { rows } = await db.query<TimerRow>(
      `select started_at, seconds_limit, expired_at
         from campus.attempt_question_timers
        where attempt_id = $1 and question_id = $2`,
      [attemptId, questionId]
    );
    return rows[0] ?? null;
  });

  const nowMs = Date.now();
  if (!timer) {
    const expected = await asSystem(async (db) => {
      const { rows } = await db.query<{ expected_time_seconds: number | null }>(
        `select expected_time_seconds from public.testseries_questions where id = $1`,
        [questionId]
      );
      return rows[0]?.expected_time_seconds ?? null;
    });
    res.json({
      attemptId,
      questionId,
      startedAt: null,
      secondsLimit: expected,
      remainingSeconds: expected,
      expired: false,
      expiredAt: null,
      serverNow: new Date(nowMs).toISOString(),
    });
    return;
  }

  const payload = buildTimerPayload(attemptId, questionId, timer, nowMs);
  if (payload.expired && !timer.expired_at) {
    const expiredAt = await asSystem(async (db) => {
      const { rows } = await db.query<{ expired_at: string }>(
        `update campus.attempt_question_timers
            set expired_at = coalesce(expired_at, now())
          where attempt_id = $1 and question_id = $2
          returning expired_at`,
        [attemptId, questionId]
      );
      return rows[0]?.expired_at ?? null;
    });
    payload.expiredAt = expiredAt;
  }

  res.json(payload);
});

const startTimerBody = z.object({
  secondsLimit: z.number().int().min(10).max(14_400).optional(),
}).default({});

deliveryRouter.post('/attempts/:attemptId/question-timer/:questionId', async (req, res) => {
  const userId = userOf(req);
  const attemptId = uuid.parse(req.params.attemptId);
  const questionId = uuid.parse(req.params.questionId);
  const body = startTimerBody.parse(req.body ?? {});
  const attempt = await loadOwnedAttempt(userId, attemptId, optionalOrgIdParam(req));
  const guarded = await assertAttemptDevice(userId, attemptId, clientOf(req));
  if (guarded.status === 'in_progress') assertNotPaused(guarded);
  if (guarded.status !== 'in_progress' || new Date(attempt.expires_at) <= new Date()) {
    throw new HttpError(409, 'This attempt has ended.');
  }
  await ensureQuestionInAttempt(attempt, questionId);

  const timer = await asSystem(async (db) => {
    const qMeta = (
      await db.query<{ expected_time_seconds: number | null }>(
        `select expected_time_seconds from public.testseries_questions where id = $1`,
        [questionId]
      )
    ).rows[0];
    const configured = qMeta?.expected_time_seconds && qMeta.expected_time_seconds >= 10
      ? Math.min(14_400, qMeta.expected_time_seconds)
      : null;
    // Server-authoritative: if the question defines a limit, client cannot exceed it.
    const secondsLimit = configured ?? body.secondsLimit ?? 120;

    // Never reset started_at or extend seconds_limit once created.
    await db.query(
      `insert into campus.attempt_question_timers (attempt_id, question_id, org_id, user_id, seconds_limit)
       values ($1, $2, $3, $4, $5)
       on conflict (attempt_id, question_id) do nothing`,
      [attemptId, questionId, attempt.org_id, userId, secondsLimit]
    );
    const { rows } = await db.query<TimerRow>(
      `select started_at, seconds_limit, expired_at
         from campus.attempt_question_timers
        where attempt_id = $1 and question_id = $2`,
      [attemptId, questionId]
    );
    return rows[0];
  });

  const payload = buildTimerPayload(attemptId, questionId, timer, Date.now());
  res.json(payload);
});

// ── 4. Multi-language paper switcher (zero answer-key leak) ─────────────────

const languageBody = z.object({
  language: langSchema,
});

deliveryRouter.post('/attempts/:attemptId/language', async (req, res) => {
  const userId = userOf(req);
  const attemptId = uuid.parse(req.params.attemptId);
  const { language } = languageBody.parse(req.body ?? {});
  const attempt = await loadOwnedAttempt(userId, attemptId, optionalOrgIdParam(req));
  const guarded = await assertAttemptDevice(userId, attemptId, clientOf(req));
  if (guarded.status === 'in_progress') assertNotPaused(guarded);
  if (guarded.status !== 'in_progress' || new Date(attempt.expires_at) <= new Date()) {
    throw new HttpError(409, 'This attempt has ended.');
  }

  const response = await asSystem(async (db) => {
    const snapRows = (
      await db.query<{
        question_id: string;
        body: string;
        options: Array<{ id: string; text: string }> | null;
      }>(
        `select question_id, body, options
           from public.test_attempt_questions
          where attempt_id = $1
          order by sort_order, question_id`,
        [attemptId]
      )
    ).rows;
    // Timed sections: never send wording for a section that isn't open.
    const visible = visibleQuestionIds(guarded);
    const questionIds = dealtQuestionIds(
      attempt,
      snapRows.map((s) => s.question_id)
    ).filter((id) => !visible || visible.has(id));
    const sourceMeta = (
      await db.query<{
        id: string;
        body: string;
        options: Array<{ id: string; text: string }> | null;
        language: string;
        translation_group_id: string | null;
      }>(
        `select id, body, options, language, translation_group_id
           from public.testseries_questions
          where id = any($1::uuid[])`,
        [questionIds]
      )
    ).rows;
    const snapById = new Map(snapRows.map((s) => [s.question_id, s]));
    const groupIds = [...new Set(sourceMeta.map((m) => m.translation_group_id).filter((x): x is string => Boolean(x)))];

    const translations = groupIds.length === 0
      ? []
      : (
          await db.query<{
            translation_group_id: string;
            language: string;
            body: string;
            options: Array<{ id: string; text: string }> | null;
          }>(
            `select translation_group_id, language, body, options
               from public.testseries_questions
              where translation_group_id = any($1::uuid[])
                and archived_at is null
                and (review_status = 'approved' or review_status is null)
                and (owner_org_id = $2 or owner_org_id = $3)`,
            [groupIds, attempt.org_id, PLATFORM_ORG_ID]
          )
        ).rows;

    const available = new Set<string>(['en']);
    for (const m of sourceMeta) if (m.language) available.add(m.language);
    for (const t of translations) if (t.language) available.add(t.language);

    const byGroupLang = new Map<string, typeof translations[number]>();
    for (const t of translations) {
      byGroupLang.set(`${t.translation_group_id}:${t.language.toLowerCase()}`, t);
    }

    const orderMap = attempt.question_order?.optionOrder ?? {};
    const variants: Record<string, {
      body: string;
      options: Array<{ id: string; text: string }> | null;
      hasTranslation: boolean;
      resolvedLanguage: string;
    }> = {};

    for (const m of sourceMeta) {
      const snap = snapById.get(m.id);
      const baseBody = snap?.body ?? m.body;
      const baseOptions = snap?.options ?? m.options;
      const tr = m.translation_group_id
        ? byGroupLang.get(`${m.translation_group_id}:${language.toLowerCase()}`)
        : undefined;

      // Match translation options strictly by option ID (never by positional index) so
      // shuffled or mismatched keys can never scramble answer labels.
      let resolvedOptions: Array<{ id: string; text: string }> | null = baseOptions;
      if (tr?.options && baseOptions && tr.options.length === baseOptions.length) {
        const trById = new Map(tr.options.map((o) => [o.id, o.text]));
        if (baseOptions.every((orig) => trById.has(orig.id))) {
          resolvedOptions = baseOptions.map((orig) => ({ id: orig.id, text: trById.get(orig.id)! }));
        }
      }
      const optOrder = orderMap[m.id];
      if (resolvedOptions && optOrder) {
        resolvedOptions = optOrder
          .map((oid) => resolvedOptions!.find((o) => o.id === oid))
          .filter((o): o is { id: string; text: string } => Boolean(o));
      }

      variants[m.id] = {
        body: tr ? tr.body : baseBody,
        options: resolvedOptions,
        hasTranslation: Boolean(tr) || m.language.toLowerCase() === language.toLowerCase(),
        resolvedLanguage: tr ? tr.language : m.language,
      };
    }

    await db.query(
      `update public.test_attempts set selected_language = $2 where id = $1`,
      [attemptId, language]
    );

    return {
      language,
      availableLanguages: [...available].sort(),
      variants,
    };
  });

  res.json(response);
});

// ── 5. Low-bandwidth stripped payload ───────────────────────────────────────

deliveryRouter.get('/attempts/:attemptId/payload', async (req, res) => {
  const userId = userOf(req);
  const attemptId = uuid.parse(req.params.attemptId);
  const lbParam = String(req.query.lowBandwidth ?? '');
  const lowBandwidth = lbParam === '1' || lbParam.toLowerCase() === 'true';

  const attempt = await loadOwnedAttempt(userId, attemptId, optionalOrgIdParam(req));
  const view = await getAttemptView(userId, attempt.id, clientOf(req));

  const selectedLanguage = await asSystem(async (db) => {
    if (lbParam === '1' || lbParam === '0' || lbParam.toLowerCase() === 'true' || lbParam.toLowerCase() === 'false') {
      const { rows } = await db.query<{ selected_language: string }>(
        `update public.test_attempts set low_bandwidth = $2 where id = $1 returning selected_language`,
        [attemptId, lowBandwidth]
      );
      return rows[0]?.selected_language ?? 'en';
    }
    const { rows } = await db.query<{ selected_language: string }>(
      `select selected_language from public.test_attempts where id = $1`,
      [attemptId]
    );
    return rows[0]?.selected_language ?? 'en';
  });

  if (!lowBandwidth) {
    res.json({ ...view, selectedLanguage, lowBandwidth: false });
    return;
  }

  // Strip heavy markup, verbose instructions, starter-code comments, and nulls.
  const compactQuestions = view.questions.map((q) => {
    const out: Record<string, unknown> = {
      id: q.id,
      type: q.type,
      body: q.body,
      marks: q.marks,
    };
    if (q.negativeMarks) out.negativeMarks = q.negativeMarks;
    if (q.options) out.options = q.options.map((o) => ({ id: o.id, text: o.text }));
    if (q.section) out.section = q.section;
    if (q.passage) out.passage = q.passage;
    if (q.maxWords) out.maxWords = q.maxWords;
    if (q.languages?.length) out.languages = q.languages;
    if (q.starterCode && Object.keys(q.starterCode).length) out.starterCode = q.starterCode;
    if (q.samples?.length) out.samples = q.samples;
    return out;
  });

  const compactAnswers = (view.answers ?? []).map((a) => {
    const out: Record<string, unknown> = { question_id: a.question_id, status: a.status };
    if (a.selected_options?.length) out.selected_options = a.selected_options;
    if (a.nat_value !== null && a.nat_value !== undefined) out.nat_value = a.nat_value;
    if (a.text_value) out.text_value = a.text_value;
    if (a.code) out.code = a.code;
    if (a.language) out.language = a.language;
    return out;
  });

  res.json({
    attemptId: view.attemptId,
    title: view.assignment.title,
    status: view.status,
    expiresAt: view.expiresAt,
    serverNow: view.serverNow,
    selectedLanguage,
    lowBandwidth: true,
    proctoring: normalizePolicy(view.proctoring),
    ...(view.sections ? { sections: view.sections, currentSection: view.currentSection } : {}),
    questions: compactQuestions,
    answers: compactAnswers,
  });
});

// ── 6. Server-side adaptive next-question evaluator (zero answer-key leak) ──

const adaptiveNextBody = z.object({
  currentQuestionId: uuid,
});

interface AdaptiveRuleRow {
  id: string;
  condition: 'correct' | 'incorrect' | 'score_gte' | 'score_lt';
  threshold: string | null;
  target_difficulty: string | null;
  next_question_id: string | null;
}

deliveryRouter.post('/attempts/:attemptId/adaptive-next', async (req, res) => {
  const userId = userOf(req);
  const attemptId = uuid.parse(req.params.attemptId);
  const { currentQuestionId } = adaptiveNextBody.parse(req.body ?? {});
  const attempt = await loadOwnedAttempt(userId, attemptId, optionalOrgIdParam(req));
  const guarded = await assertAttemptDevice(userId, attemptId, clientOf(req));
  if (guarded.status === 'in_progress') assertNotPaused(guarded);
  if (guarded.status !== 'in_progress' || new Date(attempt.expires_at) <= new Date()) {
    throw new HttpError(409, 'This attempt has ended.');
  }
  await ensureQuestionInAttempt(attempt, currentQuestionId);

  const next = await asSystem(async (db) => {
    const locked = (
      await db.query<{
        answers: AnswerState[];
        question_order: OwnedAttempt['question_order'];
      }>(
        `select answers, question_order
           from public.test_attempts
          where id = $1 and status = 'in_progress'
          for update`,
        [attemptId]
      )
    ).rows[0];
    if (!locked) throw new HttpError(409, 'This attempt has ended.');

    const existingBranches = locked.question_order?.adaptiveBranches;
    if (existingBranches && Object.prototype.hasOwnProperty.call(existingBranches, currentQuestionId)) {
      const storedTarget = existingBranches[currentQuestionId] ?? null;
      return {
        nextQuestionId: storedTarget,
        completed: storedTarget === null,
      };
    }

    const snapRows = (
      await db.query<{
        id: string;
        question_type: ScoringQuestion['question_type'];
        correct_options: string[] | null;
        nat_answer: string | null;
        nat_tolerance: string;
        marks: string;
        negative_marks: string;
        text_answers: string[] | null;
        judge_config: { caseSensitive?: boolean };
      }>(
        `select question_id as id, question_type, correct_options, nat_answer, nat_tolerance,
                marks, negative_marks, text_answers, judge_config
           from public.test_attempt_questions
          where attempt_id = $1`,
        [attemptId]
      )
    ).rows;
    const currentSnap = snapRows.find((s) => s.id === currentQuestionId);
    const orderedIds = locked.question_order?.questionIds?.length
      ? locked.question_order.questionIds
      : snapRows.map((s) => s.id);
    const answers = locked.answers ?? [];
    const answerByQ = new Map(answers.map((a) => [a.question_id, a]));
    const currentAnswer = answerByQ.get(currentQuestionId);

    const rules = (
      await db.query<AdaptiveRuleRow>(
        `select id, condition, threshold, target_difficulty, next_question_id
           from campus.exam_adaptive_rules
          where org_id = $1 and assignment_id = $2 and source_question_id = $3
          order by created_at asc`,
        [attempt.org_id, attempt.assignment_id, currentQuestionId]
      )
    ).rows;

    let targetId: string | null = null;

    if (currentSnap && rules.length > 0) {
      const scored = scoreQuestion(
        {
          id: currentSnap.id,
          question_type: currentSnap.question_type,
          correct_options: currentSnap.correct_options,
          nat_answer: currentSnap.nat_answer !== null ? Number(currentSnap.nat_answer) : null,
          nat_tolerance: Number(currentSnap.nat_tolerance ?? 0),
          marks: Number(currentSnap.marks),
          negative_marks: Number(currentSnap.negative_marks ?? 0),
          text_answers: currentSnap.text_answers,
          case_sensitive: currentSnap.judge_config?.caseSensitive === true,
        },
        currentAnswer
      );

      for (const rule of rules) {
        let matched = false;
        if (rule.condition === 'correct') matched = scored.attempted && scored.isCorrect === true;
        else if (rule.condition === 'incorrect') matched = scored.attempted && scored.isCorrect === false;
        else if (rule.condition === 'score_gte') matched = scored.attempted && scored.marksAwarded >= Number(rule.threshold);
        else if (rule.condition === 'score_lt') matched = scored.attempted && scored.marksAwarded < Number(rule.threshold);
        if (!matched) continue;

        if (rule.next_question_id && orderedIds.includes(rule.next_question_id)) {
          targetId = rule.next_question_id;
          break;
        }
        if (rule.target_difficulty) {
          const candidates = orderedIds.filter((qid) => {
            if (qid === currentQuestionId) return false;
            const st = answerByQ.get(qid)?.status;
            return st !== 'answered' && st !== 'answered_marked';
          });
          if (candidates.length > 0) {
            const match = (
              await db.query<{ id: string }>(
                `select id from public.testseries_questions
                  where id = any($1::uuid[]) and difficulty = $2
                  limit 1`,
                [candidates, rule.target_difficulty]
              )
            ).rows[0];
            if (match) {
              targetId = match.id;
              break;
            }
          }
        }
      }
    }

    // Fallback: next question in dealt order (never reveal whether a rule matched!).
    if (!targetId) {
      const idx = orderedIds.indexOf(currentQuestionId);
      if (idx >= 0 && idx < orderedIds.length - 1) {
        targetId = orderedIds[idx + 1];
      }
    }

    await db.query(
      `update public.test_attempts
          set question_order = jsonb_set(
            coalesce(question_order, '{}'::jsonb),
            '{adaptiveBranches}',
            coalesce(question_order->'adaptiveBranches', '{}'::jsonb) || jsonb_build_object($2::text, to_jsonb($3::text)),
            true
          )
        where id = $1`,
      [attemptId, currentQuestionId, targetId]
    );

    return {
      nextQuestionId: targetId,
      completed: targetId === null,
    };
  });

  res.json(next);
});

// ── 7. Staff judge queue monitoring & manual retry ──────────────────────────

const VALID_JOB_STATUSES = ['queued', 'running', 'completed', 'failed', 'retrying'] as const;

deliveryRouter.get('/jobs', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdParam(req);
  await requireAnyPermission(userId, orgId, ['assessments.grade', 'org.manage']);

  const rawStatus = typeof req.query.status === 'string' && req.query.status.trim() !== ''
    ? z.enum(VALID_JOB_STATUSES).parse(req.query.status)
    : undefined;
  const rawLimit = req.query.limit !== undefined ? Number(req.query.limit) : 50;
  const limit = Number.isFinite(rawLimit) ? rawLimit : 50;

  res.json(await getQueueOverview(orgId, rawStatus as GradeJobStatus | undefined, limit));
});

deliveryRouter.post('/jobs/:jobId/retry', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdParam(req);
  const jobId = uuid.parse(req.params.jobId);
  await requireAnyPermission(userId, orgId, ['assessments.grade', 'org.manage']);

  const job = await requeueFailedJob(orgId, jobId);

  await asSystem(async (db) => {
    await db.query(
      `insert into campus.audit_log (org_id, actor_id, action, entity, entity_id, summary, changes)
       values ($1, $2, 'update', 'assignments', $3, 'Requeued failed coding grade job', $4::jsonb)`,
      [orgId, userId, job.attemptId, JSON.stringify({ jobId: job.id, questionId: job.questionId })]
    );
  });

  res.json(job);
});
