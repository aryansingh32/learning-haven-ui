import { z } from 'zod';

/** Request bodies for admin content writes. Strict: unknown fields are refused, not written. */
const testCase = z.object({
    input: z.string().max(20_000),
    expected_output: z.string().max(20_000),
    is_sample: z.boolean().optional(),
    explanation: z.string().max(2000).nullable().optional(),
}).strict();

export const problemSchema = z.object({
    title: z.string().trim().min(2).max(200),
    slug: z.string().trim().regex(/^[a-z0-9][a-z0-9-]*$/, 'Use lowercase letters, numbers and hyphens'),
    description: z.string().trim().min(1),
    difficulty: z.string().toLowerCase().pipe(z.enum(['easy', 'medium', 'hard'])),
    category_id: z.string().uuid().nullable(),
    topic: z.string().trim().min(1).max(100),
    is_premium: z.boolean(),
    starter_code: z.record(z.string(), z.string()),
    test_cases: z.array(testCase).max(200),
}).partial().strict();

export const newProblemSchema = problemSchema.required({ title: true, description: true, difficulty: true });
export type ProblemInput = z.infer<typeof problemSchema>;

export const categorySchema = z.object({
    name: z.string().trim().min(1).max(100),
    description: z.string().max(2000).nullable(),
    icon: z.string().max(100).nullable(),
    color: z.string().max(30).nullable(),
    order_index: z.number().int(),
    is_active: z.boolean(),
}).partial().strict();

export const patternSchema = z.object({
    category_id: z.string().uuid(),
    name: z.string().trim().min(1).max(100),
    description: z.string().max(2000).nullable(),
    order_index: z.number().int(),
    is_active: z.boolean(),
}).partial().strict();

export const feedbackSchema = z.object({
    status: z.enum(['new', 'read', 'in_progress', 'resolved', 'dismissed']),
    admin_notes: z.string().max(4000),
}).partial().strict().refine((b) => Object.keys(b).length > 0, { message: 'Nothing to update' });

export const withdrawalSchema = z.object({
    action: z.enum(['approve', 'reject'], { message: 'Action must be approve or reject' }),
    transactionId: z.string().trim().min(4).max(100).optional(),
    notes: z.string().trim().max(1000).optional(),
}).strict();

const chapterStep = z.object({
    step_number: z.number().int().min(0),
    type: z.string().trim().min(1).max(50),
    title: z.string().trim().min(1).max(300),
    content: z.record(z.string(), z.unknown()).default({}),
    step_version: z.number().int().min(1).optional(),
}).passthrough(); // the editor sends saved rows back (id, created_at); only the fields above are written

export const chapterStepsSchema = z.array(chapterStep).max(200);
