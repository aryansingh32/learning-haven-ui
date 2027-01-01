/**
 * contentImport.schemas.ts
 *
 * Single source of truth for all content-import Zod schemas.
 * Used by:
 *  - contentImport.service.ts  (validate rows before staging)
 *  - apps/api/scripts/seed-chapters.ts  (validate JSON files before seeding)
 *
 * Chapters are now a TWO-FILE pipeline:
 *   1. chapters_meta  – one row per chapter (8 metadata fields)
 *   2. chapter_steps  – one row per step (step_type + step_content_json blob)
 */
import { z } from 'zod';

// ─────────────────────────────────────────────────────────────
// Chapter Meta Row Schema
// Matches public.chapters columns only (no chapter_content).
// "roadmap_slug" is resolved to a courses.slug lookup at validation time.
// ─────────────────────────────────────────────────────────────
export const chapterMetaRowSchema = z.object({
    roadmap_slug:   z.string().min(1, 'roadmap_slug is required'),
    chapter_number: z.union([z.number(), z.string().transform((v) => parseInt(v, 10))]).pipe(
        z.number().int().positive()
    ),
    title:          z.string().min(1, 'title is required'),
    topic_tag:      z.string().optional(),
    difficulty:     z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']).optional(),
    est_minutes:    z.union([
        z.number().int().positive(),
        z.string().transform((v) => parseInt(v, 10)),
    ]).pipe(z.number().int().positive()).optional(),
    story_hook:     z.string().optional(),
    whatsapp_msg:   z.string().optional(),
});

export type ChapterMetaRow = z.infer<typeof chapterMetaRowSchema>;

// ─────────────────────────────────────────────────────────────
// Step Content Discriminated Unions
// One branch per StepType — fields taken directly from what
// LearnChapterPage.tsx reads for that type (renderStepContent switch).
// ─────────────────────────────────────────────────────────────

const storyHookContentSchema = z.object({
    step_type: z.literal('story_hook'),
    // c.story  (LearnChapterPage.tsx line 298)
    story: z.string().optional(),
});

const videoTimelineEventSchema = z.object({
    start_sec:     z.number(),
    end_sec:       z.number().optional(),
    type:          z.enum(['flashcard', 'note', 'quiz', 'doc', 'message']),
    title:         z.string().optional(),
    body:          z.string(),
    front:         z.string().optional(),
    options:       z.array(z.string()).optional(),
    correct_index: z.number().optional(),
});

const videoContentSchema = z.object({
    step_type: z.literal('video'),
    // c.youtube_url / c.youtube_id  (lines 305-306)
    youtube_url:  z.string().optional(),
    youtube_id:   z.string().optional(),
    // c.title, c.channel, c.duration_min, c.focus_note  (lines 306-309)
    title:        z.string().optional(),
    channel:      z.string().optional(),
    duration_min: z.union([z.number(), z.string().transform(Number)]).pipe(z.number()).optional(),
    focus_note:   z.string().optional(),
    // c.timeline — timestamp-synced flashcards/notes/quizzes below the player
    timeline:     z.array(videoTimelineEventSchema).optional(),
});

const docConfigSchema = z.object({
    summary:               z.string().optional(),
    label:                 z.string().optional(),
    show_toc:              z.boolean().optional(),
    show_font_controls:    z.boolean().optional(),
    show_reading_time:     z.boolean().optional(),
    show_key_terms:        z.boolean().optional(),
    allow_markdown_try_it: z.boolean().optional(),
    animation:             z.enum(['none', 'fade', 'slide', 'stagger']).optional(),
});

const docBlockSchema = z.discriminatedUnion('type', [
    z.object({
        id:      z.string(),
        type:    z.literal('markdown'),
        content: z.string(),
    }),
    z.object({
        id:      z.string(),
        type:    z.literal('image'),
        url:     z.string(),
        alt:     z.string(),
        caption: z.string().optional(),
        width:   z.enum(['full', 'wide', 'center']).optional(),
    }),
    z.object({
        id:              z.string(),
        type:            z.literal('code_runner'),
        title:           z.string().optional(),
        language:        z.enum(['javascript', 'typescript', 'python', 'java', 'go', 'html', 'css', 'svg', 'sql', 'text']),
        code:            z.string(),
        expected_output: z.string().optional(),
        hint:            z.string().optional(),
        runnable:        z.boolean().optional(),
        default_open:    z.boolean().optional(),
    }),
    z.object({
        id:    z.string(),
        type:  z.literal('callout'),
        tone:  z.enum(['tip', 'note', 'warning', 'key']),
        title: z.string().optional(),
        body:  z.string(),
    }),
]);

const docContentSchema = z.object({
    step_type:  z.literal('doc'),
    // c.doc_md  (line 316) — kept for backwards compatibility
    doc_md:     z.string().optional(),
    doc_config: docConfigSchema.optional(),
    doc_blocks: z.array(docBlockSchema).optional(),
});

const visualizerFrameSchema = z.object({
    array:     z.array(z.union([z.number(), z.string()])).optional(),
    highlight: z.array(z.number()).optional(),
    swapped:   z.array(z.number()).optional(),
    pointer_labels: z.record(z.string(), z.number()).optional(),
    caption:   z.string(),
});

const visualizerContentSchema = z.object({
    step_type: z.literal('visualizer'),
    // c.visualizer.url / .task / .notes  (legacy external-link mode, lines 320-323)
    // c.visualizer.frames  (interactive step-by-step mode, admin-authored)
    visualizer: z.object({
        url:   z.string().optional(),
        task:  z.string().optional(),
        notes: z.string().optional(),
        title: z.string().optional(),
        frames: z.array(visualizerFrameSchema).min(1).optional(),
    }).optional(),
});

const practiceProblemSchema = z.object({
    id:              z.string(),
    prompt:          z.string(),
    input_type:      z.enum(['text', 'code', 'mcq']).optional(),
    buggy_code:      z.string().optional(),
    expected_fix:    z.string().optional(),
    expected_output: z.string().optional(),
    url:             z.string().optional(),
});

const practiceContentSchema = z.object({
    step_type: z.literal('practice'),
    // c.practice_problems  (line 329)
    practice_problems: z.array(practiceProblemSchema).optional(),
});

const quizQuestionSchema = z.object({
    // LearnChapterPage.tsx line 347-350:
    //   q.question, q.options, q.correctAnswer (TEXT — not index!), q.explanation
    question:      z.string(),
    options:       z.array(z.string()),
    correctAnswer: z.string(),   // the answer TEXT; page does options.indexOf(correctAnswer)
    explanation:   z.string().optional(),
});

const quizContentSchema = z.object({
    step_type: z.literal('quiz'),
    // c.quiz_questions  (line 346)
    quiz_questions: z.array(quizQuestionSchema).optional(),
    pass_rule:      z.string().optional(),
});

const challengeWorkspaceConfigSchema = z.object({
    unit_label:            z.string().min(1).max(32).optional(),
    show_notes_tab:        z.boolean().optional(),
    show_short_docs_tab:   z.boolean().optional(),
    show_contract_tab:     z.boolean().optional(),
    show_hints_tab:        z.boolean().optional(),
    show_tutorial_tab:     z.boolean().optional(),
    allow_solution_reveal: z.boolean().optional(),
    show_mac_controls:     z.boolean().optional(),
    submit_label:          z.string().min(1).max(40).optional(),
});

const challengeTestCaseSchema = z.object({
    name:      z.string(),
    sent:      z.string(),
    args:      z.array(z.unknown()).optional(),
    call_expr: z.string().optional(),
    expected:  z.string(),
    stdin:     z.string().optional(),
});

const challengeEvaluationSchema = z.object({
    mode:            z.enum(['stdout', 'function_tests']),
    language:        z.enum(['python', 'javascript', 'typescript', 'java', 'go']),
    entry_file:      z.string().optional(),
    fn_name:         z.string().optional(),
    stdin:           z.string().optional(),
    expected_stdout: z.string().optional(),
    must_contain:    z.array(z.string()).optional(),
    run_cases:       z.array(challengeTestCaseSchema).optional(),
    submit_cases:    z.array(challengeTestCaseSchema).optional(),
});

const challengeLessonSchema = z.object({
    id:                 z.string(),
    lesson_number:      z.number().int().positive(),
    title:              z.string(),
    topic_tag:          z.string().optional(),
    language:           z.string(),
    doc_md:             z.string(),
    assignment_md:      z.string().optional(),
    doc_config:         docConfigSchema.optional(),
    doc_blocks:         z.array(docBlockSchema).optional(),
    short_docs_md:      z.string().optional(),
    visualizer:         visualizerContentSchema.shape.visualizer,
    hints:              z.array(z.string()).optional(),
    tutorial_md:        z.string().optional(),
    tutorial_video_url: z.string().optional(),
    starter_files:      z.record(z.string(), z.string()),
    read_only_files:    z.array(z.string()).optional(),
    solution_files:     z.record(z.string(), z.string()).optional(),
    evaluation:         challengeEvaluationSchema.optional(),
});

const taskContentSchema = z.object({
    step_type:       z.literal('task'),
    // c.task_prompt  (line 365)
    task_prompt:     z.string().optional(),
    language:        z.string().optional(),
    doc_md:          z.string().optional(),
    contract_md:     z.string().optional(),
    doc_config:      docConfigSchema.optional(),
    doc_blocks:      z.array(docBlockSchema).optional(),
    short_docs_md:   z.string().optional(),
    assignment_md:   z.string().optional(),
    hints:           z.array(z.string()).optional(),
    tutorial_md:     z.string().optional(),
    starter_files:   z.record(z.string(), z.string()).optional(),
    read_only_files: z.array(z.string()).optional(),
    solution_files:  z.record(z.string(), z.string()).optional(),
    evaluation:      challengeEvaluationSchema.optional(),
    lessons:         z.array(challengeLessonSchema).optional(),
    workspace_config: challengeWorkspaceConfigSchema.optional(),
});

const microRevisionContentSchema = z.object({
    step_type: z.literal('micro_revision'),
    // c.connection_map, c.recall_questions, c.identity_affirmation, c.streak_reminder
    // (LearnChapterPage.tsx lines 375-378)
    connection_map:       z.string().optional(),
    recall_questions:     z.array(z.string()).optional(),
    identity_affirmation: z.string().optional(),
    streak_reminder:      z.string().optional(),
});

const completeContentSchema = z.object({
    step_type: z.literal('complete'),
    // c.completion_celebration.message  (line 401)
    completion_celebration: z.object({
        message:           z.string().optional(),
        linkedin_card_text: z.string().optional(),
    }).optional(),
    reward_chest: z.object({
        type:    z.enum(['random', 'fixed']).optional(),
        rewards: z.array(z.string()).optional(),
    }).optional(),
});

// Challenge schemas defined above taskContentSchema for reuse across task & challenge steps

const challengeContentSchema = z.object({
    step_type:        z.literal('challenge'),
    challenge_id:     z.string().optional(),
    language:         z.string().optional(),
    doc_md:           z.string().optional(),
    contract_md:      z.string().optional(),
    doc_config:       docConfigSchema.optional(),
    doc_blocks:       z.array(docBlockSchema).optional(),
    short_docs_md:    z.string().optional(),
    assignment_md:    z.string().optional(),
    hints:            z.array(z.string()).optional(),
    tutorial_md:      z.string().optional(),
    starter_files:    z.record(z.string(), z.string()).optional(),
    read_only_files:  z.array(z.string()).optional(),
    solution_files:   z.record(z.string(), z.string()).optional(),
    evaluation:       challengeEvaluationSchema.optional(),
    lessons:          z.array(challengeLessonSchema).optional(),
    workspace_config: challengeWorkspaceConfigSchema.optional(),
});

const projectStageContentSchema = z.object({
    step_type:    z.literal('project_stage'),
    program_slug: z.string(),
    stage_id:     z.string().optional(),
    stage_number: z.number().int().positive(),
    language:     z.string().optional(),
});

/**
 * Discriminated union on step_type — covers all real StepType values.
 * This is what step_content_json must deserialise to.
 */
export const stepContentUnion = z.discriminatedUnion('step_type', [
    storyHookContentSchema,
    challengeContentSchema,
    videoContentSchema,
    docContentSchema,
    visualizerContentSchema,
    practiceContentSchema,
    quizContentSchema,
    taskContentSchema,
    projectStageContentSchema,
    microRevisionContentSchema,
    completeContentSchema,
]);

export type StepContentUnion = z.infer<typeof stepContentUnion>;

// ─────────────────────────────────────────────────────────────
// Chapter Step Row Schema
// One row per step.  step_content_json is a JSON *string* in the CSV;
// validateRows parses it then runs it through stepContentUnion.
// ─────────────────────────────────────────────────────────────
export const stepRowSchema = z.object({
    roadmap_slug:   z.string().min(1, 'roadmap_slug is required'),
    chapter_number: z.union([z.number(), z.string().transform((v) => parseInt(v, 10))]).pipe(
        z.number().int().positive()
    ),
    step_number:    z.union([z.number(), z.string().transform((v) => parseInt(v, 10))]).pipe(
        z.number().int().positive()
    ),
    step_type: z.enum([
        'story_hook',
        'challenge',
        'video',
        'doc',
        'visualizer',
        'practice',
        'quiz',
        'task',
        'project_stage',
        'micro_revision',
        'complete',
    ]),
    step_title:        z.string().min(1, 'step_title is required'),
    // Stored as a JSON string in the CSV; parsed + validated by validateRows
    step_content_json: z.string().min(1, 'step_content_json is required'),
});

export type StepRow = z.infer<typeof stepRowSchema>;

// ─────────────────────────────────────────────────────────────
// Problem Row Schema
// Matches public.problems columns.
// companies and hints arrive as comma-separated strings from CSV
// (GoogleSheetsService.parseCsv / csv.util.parseCsv already splits them).
// ─────────────────────────────────────────────────────────────
export const problemRowSchema = z.object({
    title:           z.string().min(1, 'title is required'),
    description:     z.string().min(1, 'description is required'),
    difficulty:      z.enum(['easy', 'medium', 'hard'] as const),
    topic:           z.string().min(1, 'topic is required'),
    companies:       z.union([
        z.array(z.string()),
        z.string().transform((v) =>
            v ? v.split(',').map((s) => s.trim()).filter(Boolean) : []
        ),
    ]).default([]),
    hints:           z.union([
        z.array(z.string()),
        z.string().transform((v) =>
            v ? v.split(',').map((s) => s.trim()).filter(Boolean) : []
        ),
    ]).default([]),
    is_premium:      z.union([z.boolean(), z.string().transform((v) => v === 'true' || v === '1')]).default(false),
    time_complexity: z.string().optional().default(''),
    space_complexity: z.string().optional().default(''),
});

export type ProblemRow = z.infer<typeof problemRowSchema>;

// ─────────────────────────────────────────────────────────────
// Build Stage Row Schema
// Matches public.build_stages columns.
// "program_slug" is resolved to apprenticeship_programs.slug at validation time.
// ─────────────────────────────────────────────────────────────
export const buildStageRowSchema = z.object({
    program_slug:      z.string().min(1, 'program_slug is required'),
    stage_number:      z.union([
        z.number().int().positive(),
        z.string().transform((v) => parseInt(v, 10)),
    ]).pipe(z.number().int().positive()),
    title:             z.string().min(1, 'title is required'),
    difficulty:        z.enum(['easy', 'medium', 'hard'] as const),
    instructions:      z.string().optional().default(''),
    code_example:      z.string().optional().default(''),
    hints:             z.union([
        z.array(z.string()),
        z.string().transform((v) =>
            v ? v.split(',').map((s) => s.trim()).filter(Boolean) : []
        ),
    ]).default([]),
    test_command:      z.string().optional().default(''),
    docker_test_image: z.string().optional().default(''),
    timeout_seconds:   z.union([
        z.number().int().positive(),
        z.string().transform((v) => parseInt(v, 10)),
    ]).pipe(z.number().int().positive()).default(120),
    expected_exit_code: z.union([
        z.number().int().nonnegative(),
        z.string().transform((v) => parseInt(v, 10)),
    ]).pipe(z.number().int().nonnegative()).default(0),
});

export type BuildStageRow = z.infer<typeof buildStageRowSchema>;

// ─────────────────────────────────────────────────────────────
// Test-Series Question Row Schema
// Flat, CSV/Excel-friendly shape for the standalone CBT question
// bank (public.testseries_questions) — options are plain columns
// (option_a..option_f) rather than nested JSON, since that's what
// spreadsheet-authored question banks actually look like.
// "test_slug" is optional: when given, the question is also
// auto-attached to that test's question list (public.test_questions)
// at the next sort position. Omit it to import into the bank only,
// for later assignment via the admin test-builder UI.
// ─────────────────────────────────────────────────────────────
const optionalNumber = (fallback: number) =>
    z.union([
        z.number(),
        z.string().transform((v) => (v.trim() === '' ? fallback : Number(v))),
    ]).pipe(z.number()).default(fallback);

export const testseriesQuestionRowSchema = z.object({
    test_slug:       z.string().optional(),
    question_type:   z.enum(['mcq', 'msq', 'nat']),
    body:            z.string().min(1, 'body is required'),
    option_a:        z.string().optional(),
    option_b:        z.string().optional(),
    option_c:        z.string().optional(),
    option_d:        z.string().optional(),
    option_e:        z.string().optional(),
    option_f:        z.string().optional(),
    // Comma-separated option letters, e.g. "b" (mcq) or "a,c" (msq)
    correct_options: z.string().optional(),
    nat_answer:      z.union([
        z.number(),
        z.string().transform((v) => (v.trim() === '' ? undefined : Number(v))),
    ]).optional(),
    nat_tolerance:   optionalNumber(0),
    marks:           optionalNumber(1),
    negative_marks:  optionalNumber(0),
    topic:           z.string().optional(),
    difficulty:      z.enum(['easy', 'medium', 'hard']).optional(),
    explanation:     z.string().optional(),
});

export type TestseriesQuestionRow = z.infer<typeof testseriesQuestionRowSchema>;

// ─────────────────────────────────────────────────────────────
// Content type → schema mapping (convenience)
// 'chapters' is split into 'chapters_meta' + 'chapter_steps'
// ─────────────────────────────────────────────────────────────
export const CONTENT_TYPE_SCHEMAS = {
    chapters_meta:        chapterMetaRowSchema,
    chapter_steps:        stepRowSchema,
    problems:             problemRowSchema,
    build_stages:         buildStageRowSchema,
    testseries_questions: testseriesQuestionRowSchema,
} as const;

export type ContentType = keyof typeof CONTENT_TYPE_SCHEMAS;

// ─────────────────────────────────────────────────────────────
// Template example rows — one filled example per content type.
// generateTemplate() uses these so the template can never drift
// from the actual Zod schema field names.
// ─────────────────────────────────────────────────────────────
export const TEMPLATE_EXAMPLES: Record<ContentType, Record<string, string>> = {
    chapters_meta: {
        roadmap_slug:   'dsa-masterclass',
        chapter_number: '1',
        title:          'Arrays & Hashing',
        topic_tag:      'Arrays',
        difficulty:     'BEGINNER',
        est_minutes:    '45',
        story_hook:     'In this chapter you will master array manipulation.',
        whatsapp_msg:   'Chapter 1 is now live!',
    },
    chapter_steps: {
        roadmap_slug:      'dsa-masterclass',
        chapter_number:    '1',
        step_number:       '1',
        step_type:         'story_hook',
        step_title:        'Why Arrays Matter',
        step_content_json: JSON.stringify({ step_type: 'story_hook', story: 'Arrays are the backbone of every algorithm you will ever write.' }),
    },
    problems: {
        title:           'Two Sum',
        description:     'Given an array of integers nums and an integer target, return indices of the two numbers such that they add up to target.',
        difficulty:      'easy',
        topic:           'Arrays',
        companies:       'Google,Amazon,Meta',
        hints:           'Try using a hash map to store complements',
        is_premium:      'false',
        time_complexity: 'O(n)',
        space_complexity: 'O(n)',
    },
    build_stages: {
        program_slug:      'react-todo-app',
        stage_number:      '1',
        title:             'Project Setup',
        difficulty:        'easy',
        instructions:      'Initialize a new React project using Vite.',
        code_example:      'npm create vite@latest my-app -- --template react',
        hints:             'Use node 18+,Check the vite docs',
        test_command:      'npm test',
        docker_test_image: 'node:18-alpine',
        timeout_seconds:   '120',
        expected_exit_code: '0',
    },
    testseries_questions: {
        test_slug:       'gate-cs-2026-mock-1',
        question_type:   'mcq',
        body:            'What is the time complexity of binary search on a sorted array of n elements?',
        option_a:        'O(n)',
        option_b:        'O(log n)',
        option_c:        'O(n log n)',
        option_d:        'O(1)',
        option_e:        '',
        option_f:        '',
        correct_options: 'b',
        nat_answer:      '',
        nat_tolerance:   '0',
        marks:           '1',
        negative_marks:  '0.33',
        topic:           'Algorithms',
        difficulty:      'medium',
        explanation:     'Binary search halves the search space each step, giving O(log n).',
    },
};
