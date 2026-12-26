// W12: Placement Templates (Original Content Only), Drives v2, Interviews,
// Immutable Placement History, Employer Reports & Measured Readiness Profiles.
// Export: placementV2Router = Router({ mergeParams: true })
//
// Recommended mount points (in apps/campus-api/src/app.ts — owned by orchestrator):
//   api.use('/orgs/:orgId/placement-v2', requireOrgModule('placement'), placementV2Router);
//
// Honesty & security invariants:
//   * All company-style templates are 100% original Forge blueprints with
//     is_official = false and explicit "NOT official company material" disclaimer.
//   * Never fabricate placement rates, employer endorsements, or unmeasured
//     readiness scores (unmeasured dimensions are returned strictly as null).
//   * Staff routes enforce org permissions via asUser(userId) before any
//     asSystem() enrichment (always scoped by explicit proven IDs).
//   * Student self-service routes run strictly under asUser(userId) so Postgres
//     RLS enforces own-row visibility.
//   * Placement history and readiness history are append-only immutable ledgers
//     enforced in Postgres by campus.block_mutation().

import crypto from 'crypto';
import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { toCsv } from '@repo/assessment-core';
import { userOf } from '../auth';
import { asSystem, asUser, Db } from '../db';
import { badRequest, conflict, forbidden, notFound } from '../errors';
import { hasPermission, requireAnyPermission, requirePermission } from '../permissions';
import { logExport } from '../services/audit';

export const placementV2Router = Router({ mergeParams: true });

const uuid = z.string().uuid();
const ORIGINAL_DISCLAIMER = 'Original Forge blueprint — NOT official company material';
const FORMULA_LEAD_RE = /^[=+\-@\t\r]/;
const PURE_NUMBER_RE = /^-?\d+(?:\.\d+)?$/;

const STYLE_FAMILIES = [
  'tcs_nqt_style',
  'infosys_style',
  'wipro_style',
  'cognizant_style',
  'accenture_style',
  'product_company',
  'service_company',
  'custom_employer',
] as const;

const SECTION_CATEGORIES = [
  'quantitative',
  'logical',
  'verbal',
  'data_interpretation',
  'programming_fundamentals',
  'technical_mcq',
  'dsa_coding',
  'sql_theory',
  'cs_fundamentals',
  'essay',
  'communication',
  'technical_interview',
] as const;

const ROUND_KINDS = [
  'pre_screen',
  'aptitude',
  'coding',
  'technical',
  'communication',
  'hr',
  'interview',
] as const;

const SCORE_OUTCOMES = ['pending', 'shortlisted', 'passed', 'rejected', 'absent', 'selected'] as const;
const INTERVIEW_OUTCOMES = ['scheduled', 'completed', 'no_show', 'selected', 'hold', 'rejected'] as const;

const READ_PERMS = ['placements.manage', 'reports.view', 'assessments.grade', 'assessments.create', 'audit.view', 'org.manage'] as const;
const TEMPLATE_READ_PERMS = ['placements.manage', 'assessments.create', 'reports.view'] as const;
const TEMPLATE_WRITE_PERMS = ['placements.manage', 'assessments.create'] as const;
const SCORE_WRITE_PERMS = ['placements.manage', 'assessments.grade'] as const;
const READINESS_COMPUTE_PERMS = ['placements.manage', 'org.manage'] as const;

const PLACEMENT_EVENT_KINDS = [
  'applied',
  'shortlisted',
  'round_passed',
  'round_rejected',
  'interview_scheduled',
  'interview_outcome',
  'selected',
  'rejected',
  'offer_withdrawn',
] as const;

const STYLE_LABELS: Record<(typeof STYLE_FAMILIES)[number], string> = {
  tcs_nqt_style: 'National Qualifier Style (Original)',
  infosys_style: 'Systems Engineer Style (Original)',
  wipro_style: 'Project Engineer Style (Original)',
  cognizant_style: 'Early-Career Tech Service Style (Original)',
  accenture_style: 'Cognitive & Technical Style (Original)',
  product_company: 'Product Engineering Blueprint (Original)',
  service_company: 'IT Services Blueprint (Original)',
  custom_employer: 'Custom Employer Starter (Original)',
};

type DimensionKey = 'aptitude' | 'coding' | 'dsa' | 'technical' | 'communication' | 'subject';

const COMPANY_FIT_WEIGHTS: Record<(typeof STYLE_FAMILIES)[number], DimensionKey[]> = {
  tcs_nqt_style: ['aptitude', 'coding', 'dsa', 'communication'],
  infosys_style: ['aptitude', 'coding', 'technical', 'dsa'],
  wipro_style: ['aptitude', 'communication', 'coding'],
  cognizant_style: ['aptitude', 'technical', 'communication', 'coding'],
  accenture_style: ['aptitude', 'technical', 'communication', 'subject'],
  product_company: ['dsa', 'coding', 'technical', 'subject'],
  service_company: ['aptitude', 'communication', 'coding', 'subject'],
  custom_employer: ['aptitude', 'coding', 'technical', 'communication'],
};

const DIMENSION_RECOMMENDATIONS: Record<DimensionKey, { label: string; courseHint: string; practiceHint: string }> = {
  aptitude: {
    label: 'Aptitude',
    courseHint: 'Build quantitative, logical, and verbal foundations in Forge Courses.',
    practiceHint: 'Practice timed reasoning and numerical topic drills.',
  },
  coding: {
    label: 'Coding',
    courseHint: 'Strengthen implementation fluency through guided programming courses.',
    practiceHint: 'Solve hands-on coding problems across your preferred language.',
  },
  dsa: {
    label: 'DSA',
    courseHint: 'Follow structured data structures and algorithms tracks in Courses.',
    practiceHint: 'Work through topic-wise DSA problem sets with edge-case tests.',
  },
  technical: {
    label: 'Technical',
    courseHint: 'Review SQL, OOP, OS, DBMS, and networking courses.',
    practiceHint: 'Test core engineering fundamentals in topic practice.',
  },
  communication: {
    label: 'Communication',
    courseHint: 'Review structured writing and interview communication modules.',
    practiceHint: 'Practice clear written and verbal explanations across topics.',
  },
  subject: {
    label: 'Core Subjects',
    courseHint: 'Complete assigned chapter quizzes and subject modules in Courses.',
    practiceHint: 'Revise weak subject concepts in topic-wise practice.',
  },
};

function optionalOrgId(req: Request): string | undefined {
  const raw = (req.params as Record<string, string | undefined>).orgId;
  return raw ? uuid.parse(raw) : undefined;
}

function orgIdOf(req: Request): string {
  const raw = optionalOrgId(req);
  if (!raw) throw notFound('Not found');
  return raw;
}

function round2(n: number): number {
  const r = Math.round(n * 100) / 100;
  return Object.is(r, -0) ? 0 : r;
}

function avgNullable(values: number[]): number | null {
  if (values.length === 0) return null;
  const total = values.reduce((sum, v) => sum + v, 0);
  return round2(Math.min(100, Math.max(0, total / values.length)));
}

function toNum(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? round2(n) : null;
}

function safeFilename(base: string, ext: string): string {
  const cleaned = base.replace(/[^a-z0-9-_]+/gi, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'report';
  return `${cleaned}.${ext}`;
}

function neutralizeCell(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (FORMULA_LEAD_RE.test(s) && !PURE_NUMBER_RE.test(s)) return `'${s}`;
  return s;
}

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildSpreadsheetXml(
  sheetName: string,
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<unknown>>
): string {
  const safeSheet = xmlEscape(sheetName.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Employer Report');
  const cell = (value: unknown, isHeader = false): string => {
    if (!isHeader && typeof value === 'number' && Number.isFinite(value)) {
      return `<Cell><Data ss:Type="Number">${value}</Data></Cell>`;
    }
    const style = isHeader ? ' ss:StyleID="Header"' : '';
    return `<Cell${style}><Data ss:Type="String">${xmlEscape(neutralizeCell(value))}</Data></Cell>`;
  };
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<?mso-application progid="Excel.Sheet"?>',
    '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">',
    '<Styles><Style ss:ID="Header"><Font ss:Bold="1"/></Style></Styles>',
    `<Worksheet ss:Name="${safeSheet}"><Table>`,
    `<Row>${headers.map((h) => cell(h, true)).join('')}</Row>`,
    ...rows.map((r) => `<Row>${r.map((v) => cell(v, false)).join('')}</Row>`),
    '</Table></Worksheet></Workbook>',
  ].join('\n');
}

function sendCsv(res: Response, baseName: string, headers: readonly string[], rows: ReadonlyArray<ReadonlyArray<unknown>>) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safeFilename(baseName, 'csv')}"`);
  res.send('\uFEFF' + toCsv([...headers], rows.map((r) => r.map((v) => neutralizeCell(v)))));
}

function sendXls(res: Response, baseName: string, sheetName: string, headers: readonly string[], rows: ReadonlyArray<ReadonlyArray<unknown>>) {
  res.setHeader('Content-Type', 'application/vnd.ms-excel; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safeFilename(baseName, 'xls')}"`);
  res.send(buildSpreadsheetXml(sheetName, headers, rows));
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 68) || 'blueprint';
}

interface TemplateSection {
  key: string;
  label: string;
  category: (typeof SECTION_CATEGORIES)[number];
  durationMinutes: number;
  questionCount: number;
  marksPerQuestion: number;
  negativeMarks: number;
  description?: string;
}

interface TemplateRow {
  id: string;
  org_id: string | null;
  slug: string;
  name: string;
  style_family: (typeof STYLE_FAMILIES)[number];
  is_official: boolean;
  sections: TemplateSection[];
  duration_minutes: number;
  disclaimer: string;
  description: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

function formatTemplate(r: TemplateRow) {
  return {
    id: r.id,
    orgId: r.org_id,
    scope: r.org_id === null ? 'platform' : 'college',
    slug: r.slug,
    name: r.name,
    styleFamily: r.style_family,
    styleLabel: STYLE_LABELS[r.style_family],
    isOfficial: false as const,
    sections: Array.isArray(r.sections) ? r.sections : [],
    durationMinutes: r.duration_minutes,
    disclaimer: r.disclaimer,
    description: r.description,
    createdBy: r.created_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

async function fetchPeopleMap(orgId: string, userIds: string[]) {
  const unique = [...new Set(userIds.filter(Boolean))];
  if (unique.length === 0) {
    return new Map<string, { id: string; name: string | null; email: string; rollNumber: string | null; department: string | null; cgpa: number | null; activeBacklogs: number | null }>();
  }
  const rows = await asSystem(async (db) => (await db.query<{
    id: string;
    full_name: string | null;
    email: string;
    roll_number: string | null;
    department: string | null;
    cgpa: string | null;
    active_backlogs: number | null;
  }>(
    `select u.id, u.full_name, u.email, m.roll_number, d.name as department, m.cgpa, m.active_backlogs
       from public.users u
       left join campus.org_memberships m on m.user_id = u.id and m.org_id = $2
       left join campus.departments d on d.id = m.department_id
      where u.id = any($1::uuid[])`,
    [unique, orgId]
  )).rows);
  return new Map(
    rows.map((r) => [
      r.id,
      {
        id: r.id,
        name: r.full_name,
        email: r.email,
        rollNumber: r.roll_number,
        department: r.department,
        cgpa: toNum(r.cgpa),
        activeBacklogs: r.active_backlogs,
      },
    ])
  );
}

async function verifyDriveInOrg(db: Db, orgId: string, driveId: string) {
  const drive = (await db.query<{
    id: string;
    org_id: string;
    company: string;
    role_title: string;
    ctc: string | null;
    location: string | null;
    job_type: string;
    status: string;
    apply_by: string | null;
  }>(
    `select id, org_id, company, role_title, ctc, location, job_type, status, apply_by
       from campus.placement_drives
      where id = $1 and org_id = $2`,
    [driveId, orgId]
  )).rows[0];
  if (!drive) throw notFound('Placement drive not found in this college.');
  return drive;
}

// ── 0. Workspace Options ────────────────────────────────────────────────────
placementV2Router.get('/options', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...READ_PERMS]);

  const [drives, assignments, canViewMembers, canManagePlacements] = await asUser(userId, async (db) => {
    const dRows = (await db.query<{
      id: string; company: string; role_title: string; status: string; ctc: string | null; location: string | null; apply_by: string | null;
    }>(
      `select id, company, role_title, status, ctc, location, apply_by
         from campus.placement_drives
        where org_id = $1 and status <> 'archived'
        order by created_at desc`,
      [orgId]
    )).rows;
    const aRows = (await db.query<{ id: string; title: string; status: string }>(
      `select id, title, status
         from campus.assignments
        where org_id = $1
        order by created_at desc
        limit 200`,
      [orgId]
    )).rows;
    const canMem = await hasPermission(db, orgId, 'members.view');
    const canPl = await hasPermission(db, orgId, 'placements.manage');
    return [dRows, aRows, canMem, canPl] as const;
  });

  const directory = canViewMembers || canManagePlacements
    ? await asSystem(async (db) => {
        const rows = (await db.query<{
          user_id: string; role: string; roll_number: string | null; full_name: string | null; email: string; department: string | null;
        }>(
          `select m.user_id, m.role, m.roll_number, u.full_name, u.email, d.name as department
             from campus.org_memberships m
             join public.users u on u.id = m.user_id
             left join campus.departments d on d.id = m.department_id
            where m.org_id = $1 and m.status = 'active'
            order by m.role, u.full_name nulls last, u.email
            limit 1000`,
          [orgId]
        )).rows;
        return rows;
      })
    : [];

  res.json({
    drives: drives.map((d) => ({
      id: d.id,
      company: d.company,
      roleTitle: d.role_title,
      status: d.status,
      ctc: d.ctc,
      location: d.location,
      applyBy: d.apply_by,
    })),
    assignments: assignments.map((a) => ({ id: a.id, title: a.title, status: a.status })),
    students: directory
      .filter((m) => m.role === 'student')
      .map((m) => ({
        userId: m.user_id,
        name: m.full_name,
        email: canViewMembers ? m.email : '',
        rollNumber: m.roll_number,
        department: m.department,
      })),
    interviewers: directory
      .filter((m) => m.role !== 'student')
      .map((m) => ({
        userId: m.user_id,
        name: m.full_name,
        email: canViewMembers ? m.email : '',
        role: m.role,
      })),
  });
});

// ── 1. Original Blueprint Templates ─────────────────────────────────────────
const templateSectionSchema = z.object({
  key: z.string().trim().min(1).max(60).regex(/^[a-z0-9_]+$/),
  label: z.string().trim().min(1).max(120),
  category: z.enum(SECTION_CATEGORIES),
  durationMinutes: z.number().int().min(1).max(240),
  questionCount: z.number().int().min(1).max(200),
  marksPerQuestion: z.number().min(0.25).max(100),
  negativeMarks: z.number().min(0).max(50).default(0),
  description: z.string().trim().max(400).optional(),
});

const createTemplateSchema = z.object({
  name: z.string().trim().min(2).max(140),
  slug: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{1,79}$/).optional(),
  styleFamily: z.enum(STYLE_FAMILIES),
  durationMinutes: z.number().int().min(10).max(600).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  disclaimer: z.string().trim().max(500).optional(),
  sections: z.array(templateSectionSchema).min(1).max(20),
});

placementV2Router.get('/templates', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...TEMPLATE_READ_PERMS]);

  const styleFilter = typeof req.query.styleFamily === 'string' && STYLE_FAMILIES.includes(req.query.styleFamily as (typeof STYLE_FAMILIES)[number])
    ? req.query.styleFamily
    : null;

  const rows = await asUser(userId, async (db) => {
    const params: unknown[] = [orgId];
    let sql = `select * from campus.placement_templates where (org_id is null or org_id = $1)`;
    if (styleFilter) {
      params.push(styleFilter);
      sql += ` and style_family = $${params.length}`;
    }
    sql += ` order by (org_id is not null) asc, style_family asc, created_at desc`;
    return (await db.query<TemplateRow>(sql, params)).rows;
  });

  res.json({
    disclaimer: ORIGINAL_DISCLAIMER,
    templates: rows.map(formatTemplate),
  });
});

placementV2Router.post('/templates', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const b = createTemplateSchema.parse(req.body);
  await requireAnyPermission(userId, orgId, [...TEMPLATE_WRITE_PERMS]);

  const durationMinutes = b.durationMinutes ?? b.sections.reduce((sum, s) => sum + s.durationMinutes, 0);
  if (durationMinutes < 10 || durationMinutes > 600) {
    throw badRequest('Total template duration must be between 10 and 600 minutes.');
  }

  const disclaimer = b.disclaimer && b.disclaimer.includes('NOT official')
    ? b.disclaimer
    : ORIGINAL_DISCLAIMER;
  const slug = b.slug ?? `${slugify(b.name)}-${crypto.randomBytes(2).toString('hex')}`;

  try {
    const created = await asUser(userId, async (db) => (await db.query<TemplateRow>(
      `insert into campus.placement_templates (org_id, slug, name, style_family, is_official, sections, duration_minutes, disclaimer, description, created_by)
       values ($1, $2, $3, $4, false, $5::jsonb, $6, $7, $8, $9)
       returning *`,
      [orgId, slug, b.name, b.styleFamily, JSON.stringify(b.sections), durationMinutes, disclaimer, b.description ?? null, userId]
    )).rows[0]);
    res.status(201).json(formatTemplate(created));
  } catch (err: unknown) {
    const pgErr = err as { code?: string };
    if (pgErr?.code === '23505') throw conflict('A blueprint template with this slug already exists in your college.');
    throw err;
  }
});

const createExamFromTemplateSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  instructions: z.string().trim().max(5000).optional(),
  isSectional: z.boolean().default(true),
  sectionTimeLocked: z.boolean().default(false),
});

placementV2Router.post('/templates/:id/create-exam', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const templateId = uuid.parse(req.params.id);
  const b = createExamFromTemplateSchema.parse(req.body ?? {});
  await requireAnyPermission(userId, orgId, [...TEMPLATE_WRITE_PERMS]);

  const template = await asUser(userId, async (db) => (await db.query<TemplateRow>(
    `select * from campus.placement_templates where id = $1 and (org_id is null or org_id = $2)`,
    [templateId, orgId]
  )).rows[0]);
  if (!template) throw notFound('Placement blueprint template not found.');

  const sections = Array.isArray(template.sections) ? template.sections : [];
  const totalSeconds = Math.max(60, template.duration_minutes * 60);
  const examTitle = b.title ?? `${template.name} — Draft`;
  const testSlug = `${slugify(examTitle)}-${crypto.randomBytes(3).toString('hex')}`;
  const instructions = b.instructions ?? `${template.disclaimer}. Generated from blueprint "${template.name}". Review and attach original questions before publishing.`;

  const result = await asSystem(async (db) => {
    const test = (await db.query<{ id: string; slug: string; title: string; duration_seconds: number; is_published: boolean }>(
      `insert into public.tests (owner_org_id, slug, title, instructions, duration_seconds, is_sectional, section_time_locked, is_published, visibility)
       values ($1, $2, $3, $4, $5, $6, $7, false, 'org')
       returning id, slug, title, duration_seconds, is_published`,
      [orgId, testSlug, examTitle, instructions, totalSeconds, b.isSectional, b.sectionTimeLocked]
    )).rows[0];

    const createdSections: Array<{ id: string; name: string; sortOrder: number; durationSeconds: number; sectionMarks: number }> = [];
    for (let i = 0; i < sections.length; i++) {
      const s = sections[i];
      const secMarks = round2((s.questionCount ?? 1) * (s.marksPerQuestion ?? 1));
      const secDur = Math.max(60, (s.durationMinutes ?? 10) * 60);
      const sec = (await db.query<{ id: string; name: string; sort_order: number; duration_seconds: number; section_marks: string }>(
        `insert into public.test_sections (test_id, name, sort_order, duration_seconds, instructions, negative_marks, section_marks, nav_locked)
         values ($1, $2, $3, $4, $5, $6, $7, $8)
         returning id, name, sort_order, duration_seconds, section_marks`,
        [
          test.id,
          s.label,
          i,
          secDur,
          `${s.description ? `${s.description} ` : ''}Category: ${s.category}. Target: ${s.questionCount} question(s).`,
          s.negativeMarks ?? 0,
          secMarks,
          b.sectionTimeLocked,
        ]
      )).rows[0];
      createdSections.push({
        id: sec.id,
        name: sec.name,
        sortOrder: sec.sort_order,
        durationSeconds: sec.duration_seconds,
        sectionMarks: Number(sec.section_marks),
      });
    }

    await db.query(
      `insert into campus.audit_log (org_id, actor_id, action, entity, entity_id, summary, changes)
       values ($1, $2, 'create', 'placement_template_exam', $3, $4, $5::jsonb)`,
      [
        orgId,
        userId,
        test.id,
        `Draft exam created from ${template.slug}`,
        JSON.stringify({ templateId: template.id, templateSlug: template.slug, sectionCount: createdSections.length, isOfficial: false }),
      ]
    );

    return {
      test: {
        id: test.id,
        slug: test.slug,
        title: test.title,
        durationSeconds: test.duration_seconds,
        isPublished: test.is_published,
      },
      sections: createdSections,
      template: { id: template.id, slug: template.slug, name: template.name, disclaimer: template.disclaimer, isOfficial: false as const },
    };
  });

  res.status(201).json(result);
});

// ── 2. Drives v2 Rounds ─────────────────────────────────────────────────────
const roundCreateSchema = z.object({
  roundNumber: z.number().int().min(1).max(50).optional(),
  name: z.string().trim().min(1).max(120),
  kind: z.enum(ROUND_KINDS),
  assignmentId: uuid.nullable().optional(),
  cutoffPercent: z.number().min(0).max(100).nullable().optional(),
  scheduledAt: z.coerce.date().nullable().optional(),
});

const roundPatchSchema = roundCreateSchema.partial();

placementV2Router.get('/drives/:driveId/rounds', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const driveId = uuid.parse(req.params.driveId);
  await requireAnyPermission(userId, orgId, [...READ_PERMS]);

  const rows = await asUser(userId, async (db) => {
    await verifyDriveInOrg(db, orgId, driveId);
    return (await db.query<{
      id: string;
      drive_id: string;
      round_number: number;
      name: string;
      kind: string;
      assignment_id: string | null;
      assignment_title: string | null;
      cutoff_percent: string | null;
      scheduled_at: string | null;
      created_at: string;
      scored_count: number;
      shortlisted_count: number;
      rejected_count: number;
      selected_count: number;
    }>(
      `select r.id, r.drive_id, r.round_number, r.name, r.kind, r.assignment_id, a.title as assignment_title,
              r.cutoff_percent, r.scheduled_at, r.created_at,
              (select count(*)::int from campus.drive_round_scores s where s.round_id = r.id) as scored_count,
              (select count(*)::int from campus.drive_round_scores s where s.round_id = r.id and s.outcome in ('shortlisted', 'passed')) as shortlisted_count,
              (select count(*)::int from campus.drive_round_scores s where s.round_id = r.id and s.outcome = 'rejected') as rejected_count,
              (select count(*)::int from campus.drive_round_scores s where s.round_id = r.id and s.outcome = 'selected') as selected_count
         from campus.drive_rounds_v2 r
         left join campus.assignments a on a.id = r.assignment_id and a.org_id = r.org_id
        where r.org_id = $1 and r.drive_id = $2
        order by r.round_number asc`,
      [orgId, driveId]
    )).rows;
  });

  res.json(rows.map((r) => ({
    id: r.id,
    driveId: r.drive_id,
    roundNumber: r.round_number,
    name: r.name,
    kind: r.kind,
    assignmentId: r.assignment_id,
    assignmentTitle: r.assignment_title,
    cutoffPercent: toNum(r.cutoff_percent),
    scheduledAt: r.scheduled_at,
    createdAt: r.created_at,
    counts: {
      scored: r.scored_count,
      shortlisted: r.shortlisted_count,
      rejected: r.rejected_count,
      selected: r.selected_count,
    },
  })));
});

placementV2Router.post('/drives/:driveId/rounds', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const driveId = uuid.parse(req.params.driveId);
  const b = roundCreateSchema.parse(req.body);
  await requirePermission(userId, orgId, 'placements.manage');

  try {
    const created = await asUser(userId, async (db) => {
      await verifyDriveInOrg(db, orgId, driveId);
      const nextNum = b.roundNumber ?? (await db.query<{ n: number }>(
        `select coalesce(max(round_number), 0)::int + 1 as n from campus.drive_rounds_v2 where drive_id = $1 and org_id = $2`,
        [driveId, orgId]
      )).rows[0].n;
      return (await db.query<{
        id: string; drive_id: string; round_number: number; name: string; kind: string; assignment_id: string | null; cutoff_percent: string | null; scheduled_at: string | null; created_at: string;
      }>(
        `insert into campus.drive_rounds_v2 (org_id, drive_id, round_number, name, kind, assignment_id, cutoff_percent, scheduled_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8)
         returning id, drive_id, round_number, name, kind, assignment_id, cutoff_percent, scheduled_at, created_at`,
        [orgId, driveId, nextNum, b.name, b.kind, b.assignmentId ?? null, b.cutoffPercent ?? null, b.scheduledAt ?? null]
      )).rows[0];
    });
    res.status(201).json({
      id: created.id,
      driveId: created.drive_id,
      roundNumber: created.round_number,
      name: created.name,
      kind: created.kind,
      assignmentId: created.assignment_id,
      cutoffPercent: toNum(created.cutoff_percent),
      scheduledAt: created.scheduled_at,
      createdAt: created.created_at,
    });
  } catch (err: unknown) {
    const pgErr = err as { code?: string };
    if (pgErr?.code === '23505') throw conflict('A round with that round number already exists for this drive.');
    if (pgErr?.code === '23503') throw badRequest('Linked assignment must belong to this college.');
    throw err;
  }
});

placementV2Router.patch('/drives/:driveId/rounds/:roundId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const driveId = uuid.parse(req.params.driveId);
  const roundId = uuid.parse(req.params.roundId);
  const b = roundPatchSchema.parse(req.body);
  await requirePermission(userId, orgId, 'placements.manage');

  const updated = await asUser(userId, async (db) => (await db.query<{
    id: string; drive_id: string; round_number: number; name: string; kind: string; assignment_id: string | null; cutoff_percent: string | null; scheduled_at: string | null;
  }>(
    `update campus.drive_rounds_v2 set
        round_number = coalesce($4, round_number),
        name = coalesce($5, name),
        kind = coalesce($6, kind),
        assignment_id = case when $7::boolean then $8 else assignment_id end,
        cutoff_percent = case when $9::boolean then $10 else cutoff_percent end,
        scheduled_at = case when $11::boolean then $12::timestamptz else scheduled_at end
      where id = $1 and drive_id = $2 and org_id = $3
      returning id, drive_id, round_number, name, kind, assignment_id, cutoff_percent, scheduled_at`,
    [
      roundId, driveId, orgId,
      b.roundNumber ?? null,
      b.name ?? null,
      b.kind ?? null,
      b.assignmentId !== undefined, b.assignmentId ?? null,
      b.cutoffPercent !== undefined, b.cutoffPercent ?? null,
      b.scheduledAt !== undefined, b.scheduledAt ?? null,
    ]
  )).rows[0]);
  if (!updated) throw notFound('Drive round not found.');

  res.json({
    id: updated.id,
    driveId: updated.drive_id,
    roundNumber: updated.round_number,
    name: updated.name,
    kind: updated.kind,
    assignmentId: updated.assignment_id,
    cutoffPercent: toNum(updated.cutoff_percent),
    scheduledAt: updated.scheduled_at,
  });
});

placementV2Router.delete('/drives/:driveId/rounds/:roundId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const driveId = uuid.parse(req.params.driveId);
  const roundId = uuid.parse(req.params.roundId);
  await requirePermission(userId, orgId, 'placements.manage');

  const n = await asUser(userId, async (db) => (await db.query(
    `delete from campus.drive_rounds_v2 where id = $1 and drive_id = $2 and org_id = $3`,
    [roundId, driveId, orgId]
  )).rowCount);
  if (!n) throw notFound('Drive round not found.');
  res.status(204).end();
});

// ── 3. Round Scores & Auto-Shortlisting ─────────────────────────────────────
placementV2Router.get('/drives/:driveId/round-scores', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const driveId = uuid.parse(req.params.driveId);
  const roundId = typeof req.query.roundId === 'string' && req.query.roundId ? uuid.parse(req.query.roundId) : null;
  await requireAnyPermission(userId, orgId, [...READ_PERMS]);

  const { rows, canViewMembers } = await asUser(userId, async (db) => {
    await verifyDriveInOrg(db, orgId, driveId);
    const params: unknown[] = [orgId, driveId];
    let sql = `select s.id, s.drive_id, s.round_id, r.round_number, r.name as round_name, r.kind as round_kind,
                      r.cutoff_percent, s.student_id, s.score, s.max_score, s.percent, s.outcome, s.notes,
                      s.evaluated_by, s.updated_at
                 from campus.drive_round_scores s
                 join campus.drive_rounds_v2 r on r.id = s.round_id and r.org_id = s.org_id
                where s.org_id = $1 and s.drive_id = $2`;
    if (roundId) {
      params.push(roundId);
      sql += ` and s.round_id = $${params.length}`;
    }
    sql += ` order by r.round_number asc, s.percent desc, s.updated_at desc`;
    const list = (await db.query<{
      id: string; drive_id: string; round_id: string; round_number: number; round_name: string; round_kind: string;
      cutoff_percent: string | null; student_id: string; score: string; max_score: string; percent: string;
      outcome: string; notes: string | null; evaluated_by: string | null; updated_at: string;
    }>(sql, params)).rows;
    const canMem = await hasPermission(db, orgId, 'members.view');
    return { rows: list, canViewMembers: canMem };
  });

  const people = await fetchPeopleMap(orgId, rows.flatMap((r) => [r.student_id, ...(r.evaluated_by ? [r.evaluated_by] : [])]));

  res.json(rows.map((r) => {
    const stu = people.get(r.student_id);
    const ev = r.evaluated_by ? people.get(r.evaluated_by) : null;
    return {
      id: r.id,
      driveId: r.drive_id,
      roundId: r.round_id,
      roundNumber: r.round_number,
      roundName: r.round_name,
      roundKind: r.round_kind,
      cutoffPercent: toNum(r.cutoff_percent),
      studentId: r.student_id,
      studentName: stu?.name ?? null,
      studentEmail: canViewMembers ? (stu?.email ?? null) : null,
      rollNumber: stu?.rollNumber ?? null,
      department: stu?.department ?? null,
      score: Number(r.score),
      maxScore: Number(r.max_score),
      percent: Number(r.percent),
      outcome: r.outcome,
      notes: r.notes,
      evaluatedBy: r.evaluated_by,
      evaluatorName: ev?.name ?? null,
      updatedAt: r.updated_at,
    };
  }));
});

const scoreEntrySchema = z.object({
  studentId: uuid,
  score: z.number().min(0).max(100_000),
  maxScore: z.number().positive().max(100_000),
  outcome: z.enum(SCORE_OUTCOMES).optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
}).refine((e) => e.score <= e.maxScore, { message: 'Score cannot exceed maxScore.' });

const upsertScoresSchema = z.object({
  roundId: uuid,
  entries: z.array(scoreEntrySchema).min(1).max(500),
});

placementV2Router.post('/drives/:driveId/round-scores', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const driveId = uuid.parse(req.params.driveId);
  const b = upsertScoresSchema.parse(req.body);
  await requireAnyPermission(userId, orgId, [...SCORE_WRITE_PERMS]);

  const saved = await asUser(userId, async (db) => {
    const canManage = await hasPermission(db, orgId, 'placements.manage');
    if (!canManage && b.entries.some((e) => e.outcome === 'selected')) {
      throw forbidden('Only placement managers can mark candidates as selected.');
    }
    const drive = await verifyDriveInOrg(db, orgId, driveId);
    const round = (await db.query<{ id: string; name: string }>(
      `select id, name from campus.drive_rounds_v2 where id = $1 and drive_id = $2 and org_id = $3`,
      [b.roundId, driveId, orgId]
    )).rows[0];
    if (!round) throw notFound('Drive round not found for this drive.');

    const results: Array<{ id: string; studentId: string; score: number; maxScore: number; percent: number; outcome: string }> = [];
    for (const entry of b.entries) {
      const outcome = entry.outcome ?? 'pending';
      const row = (await db.query<{ id: string; student_id: string; score: string; max_score: string; percent: string; outcome: string }>(
        `insert into campus.drive_round_scores (org_id, drive_id, round_id, student_id, score, max_score, percent, outcome, notes, evaluated_by)
         values ($1, $2, $3, $4, $5, $6, 0, $7, $8, $9)
         on conflict (round_id, student_id) do update set
           score = excluded.score,
           max_score = excluded.max_score,
           outcome = excluded.outcome,
           notes = coalesce(excluded.notes, campus.drive_round_scores.notes),
           evaluated_by = excluded.evaluated_by,
           updated_at = now()
         returning id, student_id, score, max_score, percent, outcome`,
        [orgId, driveId, b.roundId, entry.studentId, entry.score, entry.maxScore, outcome, entry.notes ?? null, userId]
      )).rows[0];
      results.push({
        id: row.id,
        studentId: row.student_id,
        score: Number(row.score),
        maxScore: Number(row.max_score),
        percent: Number(row.percent),
        outcome: row.outcome,
      });

      if (canManage && outcome !== 'pending') {
        const eventKind =
          outcome === 'selected' ? 'selected'
            : outcome === 'shortlisted' ? 'shortlisted'
              : outcome === 'passed' ? 'round_passed'
                : 'round_rejected';
        await db.query(
          `insert into campus.placement_history (org_id, drive_id, student_id, company, role_title, round_name, event_kind, outcome, ctc, notes, actor_id)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [orgId, driveId, entry.studentId, drive.company, drive.role_title, round.name, eventKind, outcome, drive.ctc, entry.notes ?? `Score: ${row.score}/${row.max_score} (${row.percent}%)`, userId]
        );
      }
    }
    return results;
  });

  res.status(201).json({ count: saved.length, scores: saved });
});

const shortlistSchema = z.object({
  cutoffPercent: z.number().min(0).max(100).optional(),
  persistCutoff: z.boolean().default(true),
  syncRegistrations: z.boolean().default(true),
});

placementV2Router.post('/drives/:driveId/rounds/:roundId/shortlist', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const driveId = uuid.parse(req.params.driveId);
  const roundId = uuid.parse(req.params.roundId);
  const b = shortlistSchema.parse(req.body ?? {});
  await requirePermission(userId, orgId, 'placements.manage');

  const summary = await asUser(userId, async (db) => {
    const drive = await verifyDriveInOrg(db, orgId, driveId);
    const round = (await db.query<{ id: string; name: string; cutoff_percent: string | null }>(
      `select id, name, cutoff_percent from campus.drive_rounds_v2 where id = $1 and drive_id = $2 and org_id = $3`,
      [roundId, driveId, orgId]
    )).rows[0];
    if (!round) throw notFound('Drive round not found.');

    const cutoff = b.cutoffPercent ?? toNum(round.cutoff_percent);
    if (cutoff === null) throw badRequest('Set a cutoff percent on the round or provide cutoffPercent in the request.');

    if (b.persistCutoff && b.cutoffPercent !== undefined) {
      await db.query(
        `update campus.drive_rounds_v2 set cutoff_percent = $1 where id = $2 and org_id = $3`,
        [cutoff, roundId, orgId]
      );
    }

    const updated = (await db.query<{ student_id: string; percent: string; outcome: string; previous_outcome: string }>(
      `with prev as (
         select id, student_id, outcome from campus.drive_round_scores
          where org_id = $1 and drive_id = $2 and round_id = $3 and outcome not in ('absent', 'selected')
       )
       update campus.drive_round_scores s
          set outcome = case when s.percent >= $4 then 'shortlisted' else 'rejected' end,
              evaluated_by = $5,
              updated_at = now()
         from prev
        where s.id = prev.id
        returning s.student_id, s.percent, s.outcome, prev.outcome as previous_outcome`,
      [orgId, driveId, roundId, cutoff, userId]
    )).rows;

    const shortlistedIds = updated.filter((r) => r.outcome === 'shortlisted').map((r) => r.student_id);
    const rejectedIds = updated.filter((r) => r.outcome === 'rejected').map((r) => r.student_id);

    if (b.syncRegistrations) {
      if (shortlistedIds.length > 0) {
        await db.query(
          `update campus.drive_registrations set status = 'shortlisted', updated_at = now()
            where drive_id = $1 and org_id = $2 and user_id = any($3::uuid[]) and status not in ('withdrawn', 'selected')`,
          [driveId, orgId, shortlistedIds]
        );
      }
      if (rejectedIds.length > 0) {
        await db.query(
          `update campus.drive_registrations set status = 'rejected', updated_at = now()
            where drive_id = $1 and org_id = $2 and user_id = any($3::uuid[]) and status not in ('withdrawn', 'selected')`,
          [driveId, orgId, rejectedIds]
        );
      }
    }

    for (const row of updated) {
      const eventKind = row.outcome === 'shortlisted' ? 'shortlisted' : 'round_rejected';
      await db.query(
        `insert into campus.placement_history (org_id, drive_id, student_id, company, role_title, round_name, event_kind, outcome, ctc, notes, actor_id)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          orgId, driveId, row.student_id, drive.company, drive.role_title, round.name,
          eventKind, row.outcome, drive.ctc,
          `Cutoff ${cutoff}% applied (scored ${Number(row.percent)}%)`,
          userId,
        ]
      );
    }

    return {
      roundId,
      cutoffPercent: cutoff,
      evaluated: updated.length,
      shortlisted: shortlistedIds.length,
      rejected: rejectedIds.length,
    };
  });

  res.json(summary);
});

// ── 4. Interviews ───────────────────────────────────────────────────────────
placementV2Router.get('/drives/:driveId/interviews', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const driveId = uuid.parse(req.params.driveId);
  await requireAnyPermission(userId, orgId, [...READ_PERMS]);

  const { rows, canViewMembers } = await asUser(userId, async (db) => {
    await verifyDriveInOrg(db, orgId, driveId);
    const list = (await db.query<{
      id: string; drive_id: string; round_id: string | null; round_name: string | null; student_id: string;
      interviewer_id: string | null; scheduled_at: string; duration_minutes: number; location_or_link: string | null;
      outcome: string; score: string | null; feedback: string | null; created_at: string; updated_at: string;
    }>(
      `select i.id, i.drive_id, i.round_id, r.name as round_name, i.student_id, i.interviewer_id,
              i.scheduled_at, i.duration_minutes, i.location_or_link, i.outcome, i.score, i.feedback,
              i.created_at, i.updated_at
         from campus.drive_interviews i
         left join campus.drive_rounds_v2 r on r.id = i.round_id and r.org_id = i.org_id
        where i.org_id = $1 and i.drive_id = $2
        order by i.scheduled_at asc`,
      [orgId, driveId]
    )).rows;
    const canMem = await hasPermission(db, orgId, 'members.view');
    return { rows: list, canViewMembers: canMem };
  });

  const people = await fetchPeopleMap(
    orgId,
    rows.flatMap((r) => [r.student_id, ...(r.interviewer_id ? [r.interviewer_id] : [])])
  );

  res.json(rows.map((r) => {
    const stu = people.get(r.student_id);
    const iv = r.interviewer_id ? people.get(r.interviewer_id) : null;
    return {
      id: r.id,
      driveId: r.drive_id,
      roundId: r.round_id,
      roundName: r.round_name,
      studentId: r.student_id,
      studentName: stu?.name ?? null,
      studentEmail: canViewMembers ? (stu?.email ?? null) : null,
      rollNumber: stu?.rollNumber ?? null,
      interviewerId: r.interviewer_id,
      interviewerName: iv?.name ?? null,
      scheduledAt: r.scheduled_at,
      durationMinutes: r.duration_minutes,
      locationOrLink: r.location_or_link,
      outcome: r.outcome,
      score: toNum(r.score),
      feedback: r.feedback,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }));
});

const interviewCreateSchema = z.object({
  roundId: uuid.nullable().optional(),
  studentId: uuid,
  interviewerId: uuid.nullable().optional(),
  scheduledAt: z.coerce.date(),
  durationMinutes: z.number().int().min(5).max(240).default(30),
  locationOrLink: z.string().trim().max(500).nullable().optional(),
});

placementV2Router.post('/drives/:driveId/interviews', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const driveId = uuid.parse(req.params.driveId);
  const b = interviewCreateSchema.parse(req.body);
  await requirePermission(userId, orgId, 'placements.manage');

  try {
    const created = await asUser(userId, async (db) => {
      const drive = await verifyDriveInOrg(db, orgId, driveId);
      let roundName: string | null = null;
      if (b.roundId) {
        const rr = (await db.query<{ name: string }>(
          `select name from campus.drive_rounds_v2 where id = $1 and drive_id = $2 and org_id = $3`,
          [b.roundId, driveId, orgId]
        )).rows[0];
        if (!rr) throw badRequest('Round does not belong to this drive.');
        roundName = rr.name;
      }

      const row = (await db.query<{
        id: string; drive_id: string; round_id: string | null; student_id: string; interviewer_id: string | null;
        scheduled_at: string; duration_minutes: number; location_or_link: string | null; outcome: string; score: string | null; feedback: string | null;
      }>(
        `insert into campus.drive_interviews (org_id, drive_id, round_id, student_id, interviewer_id, scheduled_at, duration_minutes, location_or_link, outcome)
         values ($1, $2, $3, $4, $5, $6, $7, $8, 'scheduled')
         returning id, drive_id, round_id, student_id, interviewer_id, scheduled_at, duration_minutes, location_or_link, outcome, score, feedback`,
        [orgId, driveId, b.roundId ?? null, b.studentId, b.interviewerId ?? null, b.scheduledAt, b.durationMinutes, b.locationOrLink ?? null]
      )).rows[0];

      await db.query(
        `insert into campus.placement_history (org_id, drive_id, student_id, company, role_title, round_name, event_kind, outcome, ctc, notes, actor_id)
         values ($1, $2, $3, $4, $5, $6, 'interview_scheduled', 'scheduled', $7, $8, $9)`,
        [
          orgId, driveId, b.studentId, drive.company, drive.role_title, roundName ?? 'Interview',
          drive.ctc, `Scheduled for ${b.scheduledAt.toISOString()}${b.locationOrLink ? ` (${b.locationOrLink})` : ''}`, userId,
        ]
      );
      return row;
    });

    res.status(201).json({
      id: created.id,
      driveId: created.drive_id,
      roundId: created.round_id,
      studentId: created.student_id,
      interviewerId: created.interviewer_id,
      scheduledAt: created.scheduled_at,
      durationMinutes: created.duration_minutes,
      locationOrLink: created.location_or_link,
      outcome: created.outcome,
      score: toNum(created.score),
      feedback: created.feedback,
    });
  } catch (err: unknown) {
    const pgErr = err as { code?: string };
    if (pgErr?.code === '23503') throw badRequest('Student or round must belong to this college.');
    if (pgErr?.code === '23514') throw badRequest('Interviewer must belong to this college.');
    throw err;
  }
});

const interviewPatchSchema = z.object({
  id: uuid.optional(),
  interviewerId: uuid.nullable().optional(),
  scheduledAt: z.coerce.date().optional(),
  durationMinutes: z.number().int().min(5).max(240).optional(),
  locationOrLink: z.string().trim().max(500).nullable().optional(),
  outcome: z.enum(INTERVIEW_OUTCOMES).optional(),
  score: z.number().min(0).max(100).nullable().optional(),
  feedback: z.string().trim().max(4000).nullable().optional(),
});

async function handleInterviewPatch(req: Request, res: Response, explicitInterviewId?: string) {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const driveId = uuid.parse(req.params.driveId);
  const b = interviewPatchSchema.parse(req.body);
  const interviewId = explicitInterviewId ? uuid.parse(explicitInterviewId) : b.id;
  if (!interviewId) throw badRequest('Interview id is required.');

  // Allowed for placements.manage or the assigned interviewer (score & feedback only).
  const updated = await asUser(userId, async (db) => {
    const canManage = await hasPermission(db, orgId, 'placements.manage');
    const drive = await verifyDriveInOrg(db, orgId, driveId);
    const existing = (await db.query<{ id: string; student_id: string; round_id: string | null; interviewer_id: string | null; outcome: string }>(
      `select id, student_id, round_id, interviewer_id, outcome from campus.drive_interviews where id = $1 and drive_id = $2 and org_id = $3`,
      [interviewId, driveId, orgId]
    )).rows[0];
    if (!existing) throw notFound('Interview not found.');

    if (!canManage) {
      if (existing.interviewer_id !== userId) {
        throw forbidden('You do not have permission to update this interview.');
      }
      if (
        b.interviewerId !== undefined ||
        b.scheduledAt !== undefined ||
        b.durationMinutes !== undefined ||
        b.locationOrLink !== undefined ||
        b.outcome !== undefined
      ) {
        throw forbidden('Assigned interviewers may only update score and feedback.');
      }
    }

    const row = (await db.query<{
      id: string; drive_id: string; round_id: string | null; student_id: string; interviewer_id: string | null;
      scheduled_at: string; duration_minutes: number; location_or_link: string | null; outcome: string; score: string | null; feedback: string | null; updated_at: string;
    }>(
      `update campus.drive_interviews set
          interviewer_id = case when $4::boolean then $5 else interviewer_id end,
          scheduled_at = coalesce($6::timestamptz, scheduled_at),
          duration_minutes = coalesce($7, duration_minutes),
          location_or_link = case when $8::boolean then $9 else location_or_link end,
          outcome = coalesce($10, outcome),
          score = case when $11::boolean then $12 else score end,
          feedback = case when $13::boolean then $14 else feedback end,
          updated_at = now()
        where id = $1 and drive_id = $2 and org_id = $3
        returning id, drive_id, round_id, student_id, interviewer_id, scheduled_at, duration_minutes, location_or_link, outcome, score, feedback, updated_at`,
      [
        interviewId, driveId, orgId,
        canManage && b.interviewerId !== undefined, b.interviewerId ?? null,
        canManage ? (b.scheduledAt ?? null) : null,
        canManage ? (b.durationMinutes ?? null) : null,
        canManage && b.locationOrLink !== undefined, b.locationOrLink ?? null,
        canManage ? (b.outcome ?? null) : null,
        b.score !== undefined, b.score ?? null,
        b.feedback !== undefined, b.feedback ?? null,
      ]
    )).rows[0];
    if (!row) throw notFound('You do not have permission to update this interview.');

    if (canManage && b.outcome && b.outcome !== existing.outcome) {
      const roundName = row.round_id
        ? (await db.query<{ name: string }>(`select name from campus.drive_rounds_v2 where id = $1 and org_id = $2`, [row.round_id, orgId])).rows[0]?.name ?? 'Interview'
        : 'Interview';
      const eventKind = row.outcome === 'selected' ? 'selected' : row.outcome === 'rejected' ? 'rejected' : 'interview_outcome';
      await db.query(
        `insert into campus.placement_history (org_id, drive_id, student_id, company, role_title, round_name, event_kind, outcome, ctc, notes, actor_id)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [orgId, driveId, row.student_id, drive.company, drive.role_title, roundName, eventKind, row.outcome, drive.ctc, row.feedback ?? (row.score !== null ? `Interview score: ${row.score}/100` : null), userId]
      );
      if (row.outcome === 'selected' || row.outcome === 'rejected') {
        await db.query(
          `update campus.drive_registrations set status = $4, updated_at = now()
            where drive_id = $1 and org_id = $2 and user_id = $3 and status <> 'withdrawn'`,
          [driveId, orgId, row.student_id, row.outcome]
        );
      }
    }
    return row;
  });

  res.json({
    id: updated.id,
    driveId: updated.drive_id,
    roundId: updated.round_id,
    studentId: updated.student_id,
    interviewerId: updated.interviewer_id,
    scheduledAt: updated.scheduled_at,
    durationMinutes: updated.duration_minutes,
    locationOrLink: updated.location_or_link,
    outcome: updated.outcome,
    score: toNum(updated.score),
    feedback: updated.feedback,
    updatedAt: updated.updated_at,
  });
}

placementV2Router.patch('/drives/:driveId/interviews', (req, res) => handleInterviewPatch(req, res));
placementV2Router.patch('/drives/:driveId/interviews/:interviewId', (req, res) => handleInterviewPatch(req, res, req.params.interviewId));

// ── 5. Immutable Placement History ──────────────────────────────────────────
placementV2Router.get('/history', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...READ_PERMS]);

  const studentId = typeof req.query.studentId === 'string' && req.query.studentId ? uuid.parse(req.query.studentId) : null;
  const driveId = typeof req.query.driveId === 'string' && req.query.driveId ? uuid.parse(req.query.driveId) : null;
  const eventKind = typeof req.query.eventKind === 'string' && req.query.eventKind
    ? z.enum(PLACEMENT_EVENT_KINDS).parse(req.query.eventKind)
    : null;
  const limit = Math.min(500, Math.max(1, Number(req.query.limit ?? 200) || 200));

  const { rows, canViewMembers } = await asUser(userId, async (db) => {
    const params: unknown[] = [orgId];
    let sql = `select id, drive_id, student_id, company, role_title, round_name, event_kind, outcome, ctc, notes, actor_id, recorded_at
                 from campus.placement_history
                where org_id = $1`;
    if (studentId) {
      params.push(studentId);
      sql += ` and student_id = $${params.length}`;
    }
    if (driveId) {
      params.push(driveId);
      sql += ` and drive_id = $${params.length}`;
    }
    if (eventKind) {
      params.push(eventKind);
      sql += ` and event_kind = $${params.length}`;
    }
    params.push(limit);
    sql += ` order by recorded_at desc limit $${params.length}`;
    const list = (await db.query<{
      id: string; drive_id: string | null; student_id: string; company: string; role_title: string; round_name: string | null;
      event_kind: string; outcome: string; ctc: string | null; notes: string | null; actor_id: string | null; recorded_at: string;
    }>(sql, params)).rows;
    const canMem = await hasPermission(db, orgId, 'members.view');
    return { rows: list, canViewMembers: canMem };
  });

  const people = await fetchPeopleMap(
    orgId,
    rows.flatMap((r) => [r.student_id, ...(r.actor_id ? [r.actor_id] : [])])
  );

  res.json(rows.map((r) => {
    const stu = people.get(r.student_id);
    const act = r.actor_id ? people.get(r.actor_id) : null;
    return {
      id: r.id,
      driveId: r.drive_id,
      studentId: r.student_id,
      studentName: stu?.name ?? null,
      studentEmail: canViewMembers ? (stu?.email ?? null) : null,
      rollNumber: stu?.rollNumber ?? null,
      company: r.company,
      roleTitle: r.role_title,
      roundName: r.round_name,
      eventKind: r.event_kind,
      outcome: r.outcome,
      ctc: r.ctc,
      notes: r.notes,
      actorId: r.actor_id,
      actorName: act?.name ?? null,
      recordedAt: r.recorded_at,
    };
  }));
});

// ── 6. Employer Report (JSON / CSV / XLS) ───────────────────────────────────
placementV2Router.get('/drives/:driveId/employer-report', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const driveId = uuid.parse(req.params.driveId);
  const format = z.enum(['json', 'csv', 'xls']).default('json').parse(req.query.format ?? 'json');
  await requireAnyPermission(userId, orgId, ['placements.manage', 'reports.view']);
  if (format !== 'json') {
    await requirePermission(userId, orgId, 'reports.export');
  }

  const data = await asUser(userId, async (db) => {
    const drive = await verifyDriveInOrg(db, orgId, driveId);
    const canViewRecords = await hasPermission(db, orgId, 'records.view');
    const canViewMembers = await hasPermission(db, orgId, 'members.view');
    const rounds = (await db.query<{ id: string; round_number: number; name: string; kind: string; cutoff_percent: string | null }>(
      `select id, round_number, name, kind, cutoff_percent from campus.drive_rounds_v2 where org_id = $1 and drive_id = $2 order by round_number asc`,
      [orgId, driveId]
    )).rows;
    const regs = (await db.query<{ user_id: string; status: string; registered_at: string }>(
      `select user_id, status, registered_at from campus.drive_registrations where org_id = $1 and drive_id = $2 and status <> 'withdrawn'`,
      [orgId, driveId]
    )).rows;
    const scores = (await db.query<{ round_id: string; student_id: string; score: string; max_score: string; percent: string; outcome: string }>(
      `select round_id, student_id, score, max_score, percent, outcome from campus.drive_round_scores where org_id = $1 and drive_id = $2`,
      [orgId, driveId]
    )).rows;
    const interviews = (await db.query<{ student_id: string; outcome: string; score: string | null; feedback: string | null; scheduled_at: string }>(
      `select student_id, outcome, score, feedback, scheduled_at from campus.drive_interviews where org_id = $1 and drive_id = $2 order by scheduled_at desc`,
      [orgId, driveId]
    )).rows;
    const readiness = (await db.query<{ student_id: string; overall_score: string | null }>(
      `select student_id, overall_score from campus.readiness_profiles where org_id = $1`,
      [orgId]
    )).rows;
    return { drive, canViewRecords, canViewMembers, rounds, regs, scores, interviews, readiness };
  });

  const candidateIds = [...new Set([
    ...data.regs.map((r) => r.user_id),
    ...data.scores.map((s) => s.student_id),
    ...data.interviews.map((i) => i.student_id),
  ])];
  const people = await fetchPeopleMap(orgId, candidateIds);
  const regMap = new Map(data.regs.map((r) => [r.user_id, r]));
  const readinessMap = new Map(data.readiness.map((r) => [r.student_id, toNum(r.overall_score)]));

  const candidates = candidateIds
    .map((sid) => {
      const p = people.get(sid);
      const reg = regMap.get(sid);
      const stuScores: Record<string, { score: number; maxScore: number; percent: number; outcome: string }> = {};
      for (const sc of data.scores) {
        if (sc.student_id === sid) {
          stuScores[sc.round_id] = {
            score: Number(sc.score),
            maxScore: Number(sc.max_score),
            percent: Number(sc.percent),
            outcome: sc.outcome,
          };
        }
      }
      const latestInterview = data.interviews.find((i) => i.student_id === sid) ?? null;
      return {
        studentId: sid,
        rollNumber: p?.rollNumber ?? null,
        name: p?.name ?? null,
        email: data.canViewMembers ? (p?.email ?? null) : null,
        department: p?.department ?? null,
        ...(data.canViewRecords ? { cgpa: p?.cgpa ?? null, activeBacklogs: p?.activeBacklogs ?? null } : {}),
        applicationStatus: reg?.status ?? 'unregistered',
        measuredReadiness: readinessMap.get(sid) ?? null,
        roundScores: stuScores,
        latestInterview: latestInterview
          ? {
              outcome: latestInterview.outcome,
              score: toNum(latestInterview.score),
              feedback: latestInterview.feedback,
              scheduledAt: latestInterview.scheduled_at,
            }
          : null,
      };
    })
    .sort((a, b) => (a.rollNumber ?? '').localeCompare(b.rollNumber ?? '', undefined, { numeric: true }));

  const notice = 'Original Forge assessment data — verified records only, no fabricated placement rates or official company endorsements.';

  if (format === 'json') {
    res.json({
      notice,
      generatedAt: new Date().toISOString(),
      drive: {
        id: data.drive.id,
        company: data.drive.company,
        roleTitle: data.drive.role_title,
        jobType: data.drive.job_type,
        ctc: data.drive.ctc,
        location: data.drive.location,
        status: data.drive.status,
      },
      summary: {
        candidates: candidates.length,
        shortlisted: candidates.filter((c) => c.applicationStatus === 'shortlisted').length,
        selected: candidates.filter((c) => c.applicationStatus === 'selected').length,
        rejected: candidates.filter((c) => c.applicationStatus === 'rejected').length,
      },
      rounds: data.rounds.map((r) => ({
        id: r.id,
        roundNumber: r.round_number,
        name: r.name,
        kind: r.kind,
        cutoffPercent: toNum(r.cutoff_percent),
      })),
      candidates,
    });
    return;
  }

  await logExport(orgId, userId, `employer_report_${format}`, `${data.drive.company} — ${data.drive.role_title}`);
  const headers = [
    'Roll number',
    'Name',
    'Email',
    'Department',
    ...(data.canViewRecords ? ['CGPA', 'Active backlogs'] : []),
    'Application status',
    'Measured readiness %',
    ...data.rounds.flatMap((r) => [`R${r.round_number} ${r.name} %`, `R${r.round_number} Outcome`]),
    'Latest interview outcome',
    'Latest interview score',
    'Latest interview feedback',
  ];
  const exportRows = candidates.map((c) => [
    c.rollNumber ?? '',
    c.name ?? '',
    c.email ?? '',
    c.department ?? '',
    ...(data.canViewRecords ? [c.cgpa ?? '', c.activeBacklogs ?? ''] : []),
    c.applicationStatus,
    c.measuredReadiness === null ? 'Not yet measured' : c.measuredReadiness,
    ...data.rounds.flatMap((r) => {
      const sc = c.roundScores[r.id];
      return sc ? [sc.percent, sc.outcome] : ['', ''];
    }),
    c.latestInterview?.outcome ?? '',
    c.latestInterview?.score ?? '',
    c.latestInterview?.feedback ?? '',
  ]);
  const fileBase = `${data.drive.company}-${data.drive.role_title}-employer-report`;
  if (format === 'csv') return sendCsv(res, fileBase, headers, exportRows);
  return sendXls(res, fileBase, `${data.drive.company} Report`, headers, exportRows);
});

// ── 7. Honest Readiness Profile Computation & History ───────────────────────
interface ComputedReadiness {
  aptitudeScore: number | null;
  codingScore: number | null;
  dsaScore: number | null;
  technicalScore: number | null;
  communicationScore: number | null;
  subjectScore: number | null;
  overallScore: number | null;
  companyFit: Array<{
    styleFamily: (typeof STYLE_FAMILIES)[number];
    label: string;
    fitScore: number | null;
    measuredDimensions: number;
    totalDimensions: number;
    status: 'measured' | 'not_yet_measured';
    disclaimer: string;
  }>;
  evidenceSummary: {
    completedAttempts: number;
    roundScores: number;
    completedInterviews: number;
    problemSubmissions: number;
    solvedProblems: number;
    triedProblems: number;
    resultRecords: number;
    chapterQuizzes: number;
    measuredDimensions: number;
  };
}

function buildRecommendations(scores: Record<DimensionKey, number | null>) {
  return (Object.keys(DIMENSION_RECOMMENDATIONS) as DimensionKey[])
    .filter((k) => scores[k] === null || (scores[k] as number) < 65)
    .map((k) => ({
      dimension: k,
      label: DIMENSION_RECOMMENDATIONS[k].label,
      score: scores[k],
      status: scores[k] === null ? 'not_yet_measured' : 'needs_practice',
      courseHint: DIMENSION_RECOMMENDATIONS[k].courseHint,
      practiceHint: DIMENSION_RECOMMENDATIONS[k].practiceHint,
      coursesUrl: '/courses',
      practiceUrl: '/topics',
    }));
}

async function computeReadinessForStudent(orgId: string, studentId: string): Promise<ComputedReadiness> {
  return asSystem(async (db) => {
    const attempts = (await db.query<{ score: string | null; total_marks: string; title: string; exam_type: string | null }>(
      `select ta.score, ta.total_marks, coalesce(a.title, t.title) as title, a.exam_type
         from public.test_attempts ta
         left join campus.assignments a on a.id = ta.assignment_id
         left join public.tests t on t.id = ta.test_id
        where ta.user_id = $1
          and ta.status = 'completed'
          and ta.score is not null
          and ta.total_marks > 0
          and (
            ta.org_id is null
            or (
              ta.org_id = $2
              and a.results_released_at is not null
              and not exists (
                select 1 from campus.result_records rr
                 where rr.org_id = ta.org_id
                   and rr.assignment_id = ta.assignment_id
                   and rr.student_id = ta.user_id
                   and rr.withheld = true
              )
            )
          )`,
      [studentId, orgId]
    )).rows;

    const roundScores = (await db.query<{ kind: string; percent: string }>(
      `select r.kind, s.percent
         from campus.drive_round_scores s
         join campus.drive_rounds_v2 r on r.id = s.round_id and r.org_id = s.org_id
        where s.org_id = $1 and s.student_id = $2 and s.outcome <> 'absent'`,
      [orgId, studentId]
    )).rows;

    const interviews = (await db.query<{ score: string | null; outcome: string }>(
      `select score, outcome
         from campus.drive_interviews
        where org_id = $1 and student_id = $2 and score is not null`,
      [orgId, studentId]
    )).rows;

    const submissions = (await db.query<{ passed: number; total: number }>(
      `select passed, total from public.problem_submissions where user_id = $1 and total > 0`,
      [studentId]
    )).rows;

    const problemStatuses = (await db.query<{ status: string }>(
      `select status::text from public.user_problem_status where user_id = $1`,
      [studentId]
    )).rows;

    const resultRecords = (await db.query<{ percent: string }>(
      `select percent
         from campus.result_records
        where org_id = $1 and student_id = $2 and published_at is not null and withheld = false and is_absent = false and percent is not null`,
      [orgId, studentId]
    )).rows;

    const chapterQuizzes = (await db.query<{ quiz_score: number }>(
      `select quiz_score from public.user_chapter_progress where user_id = $1 and quiz_score is not null`,
      [studentId]
    )).rows;

    const apt: number[] = [];
    const cod: number[] = [];
    const dsa: number[] = [];
    const tech: number[] = [];
    const comm: number[] = [];
    const subj: number[] = [];

    for (const a of attempts) {
      const pct = Math.min(100, Math.max(0, (Number(a.score) / Number(a.total_marks)) * 100));
      const label = `${a.title} ${a.exam_type ?? ''}`.toLowerCase();
      if (/aptitude|quant|logical|reasoning|verbal|nqt|pre.?screen/.test(label)) apt.push(pct);
      else if (/dsa|algorithm|data.?struct/.test(label)) dsa.push(pct);
      else if (/coding|program|code/.test(label)) cod.push(pct);
      else if (/comm|essay|english|hr|soft/.test(label)) comm.push(pct);
      else if (/sql|dbms|os|network|technical|system|oop|cs /.test(label)) tech.push(pct);
      else subj.push(pct);
    }

    for (const rs of roundScores) {
      const p = Number(rs.percent);
      if (rs.kind === 'aptitude' || rs.kind === 'pre_screen') apt.push(p);
      else if (rs.kind === 'coding') cod.push(p);
      else if (rs.kind === 'communication' || rs.kind === 'hr') comm.push(p);
      else if (rs.kind === 'technical' || rs.kind === 'interview') tech.push(p);
    }

    for (const iv of interviews) {
      if (iv.score !== null) tech.push(Number(iv.score));
    }

    for (const sub of submissions) {
      cod.push((sub.passed / sub.total) * 100);
    }

    const solvedCount = problemStatuses.filter((p) => p.status === 'solved').length;
    const triedCount = problemStatuses.length;
    if (triedCount > 0) {
      dsa.push((solvedCount / triedCount) * 100);
    }

    for (const rr of resultRecords) {
      subj.push(Number(rr.percent));
    }
    for (const cq of chapterQuizzes) {
      const val = cq.quiz_score <= 1 ? cq.quiz_score * 100 : cq.quiz_score;
      subj.push(Math.min(100, Math.max(0, val)));
    }

    const aptitudeScore = avgNullable(apt);
    const codingScore = avgNullable(cod);
    const dsaScore = avgNullable(dsa);
    const technicalScore = avgNullable(tech);
    const communicationScore = avgNullable(comm);
    const subjectScore = avgNullable(subj);

    const dims: Record<DimensionKey, number | null> = {
      aptitude: aptitudeScore,
      coding: codingScore,
      dsa: dsaScore,
      technical: technicalScore,
      communication: communicationScore,
      subject: subjectScore,
    };
    const measuredVals = Object.values(dims).filter((v): v is number => v !== null);
    const overallScore = avgNullable(measuredVals);

    const companyFit = STYLE_FAMILIES.map((family) => {
      const reqDims = COMPANY_FIT_WEIGHTS[family];
      const vals = reqDims.map((d) => dims[d]).filter((v): v is number => v !== null);
      const fitScore = avgNullable(vals);
      return {
        styleFamily: family,
        label: STYLE_LABELS[family],
        fitScore,
        measuredDimensions: vals.length,
        totalDimensions: reqDims.length,
        status: fitScore === null ? ('not_yet_measured' as const) : ('measured' as const),
        disclaimer: 'Original Forge blueprint heuristic — NOT official company cutoff',
      };
    });

    return {
      aptitudeScore,
      codingScore,
      dsaScore,
      technicalScore,
      communicationScore,
      subjectScore,
      overallScore,
      companyFit,
      evidenceSummary: {
        completedAttempts: attempts.length,
        roundScores: roundScores.length,
        completedInterviews: interviews.length,
        problemSubmissions: submissions.length,
        solvedProblems: solvedCount,
        triedProblems: triedCount,
        resultRecords: resultRecords.length,
        chapterQuizzes: chapterQuizzes.length,
        measuredDimensions: measuredVals.length,
      },
    };
  });
}

async function persistReadiness(orgId: string, studentId: string, computed: ComputedReadiness, sourceNote: string) {
  await asSystem(async (db) => {
    await db.query(
      `insert into campus.readiness_profiles (
         org_id, student_id, aptitude_score, coding_score, dsa_score,
         technical_score, communication_score, subject_score, overall_score,
         company_fit, evidence_summary, computed_at
       ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, now())
       on conflict (org_id, student_id) do update set
         aptitude_score = excluded.aptitude_score,
         coding_score = excluded.coding_score,
         dsa_score = excluded.dsa_score,
         technical_score = excluded.technical_score,
         communication_score = excluded.communication_score,
         subject_score = excluded.subject_score,
         overall_score = excluded.overall_score,
         company_fit = excluded.company_fit,
         evidence_summary = excluded.evidence_summary,
         computed_at = now()`,
      [
        orgId, studentId,
        computed.aptitudeScore, computed.codingScore, computed.dsaScore,
        computed.technicalScore, computed.communicationScore, computed.subjectScore,
        computed.overallScore,
        JSON.stringify(computed.companyFit),
        JSON.stringify(computed.evidenceSummary),
      ]
    );
    await db.query(
      `insert into campus.readiness_history (
         org_id, student_id, aptitude_score, coding_score, dsa_score,
         technical_score, communication_score, subject_score, overall_score,
         company_fit, source_note
       ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11)`,
      [
        orgId, studentId,
        computed.aptitudeScore, computed.codingScore, computed.dsaScore,
        computed.technicalScore, computed.communicationScore, computed.subjectScore,
        computed.overallScore,
        JSON.stringify(computed.companyFit),
        sourceNote,
      ]
    );
  });
}

function formatReadinessRow(r: {
  org_id: string;
  student_id: string;
  aptitude_score: string | null;
  coding_score: string | null;
  dsa_score: string | null;
  technical_score: string | null;
  communication_score: string | null;
  subject_score: string | null;
  overall_score: string | null;
  company_fit: unknown;
  evidence_summary: unknown;
  computed_at: string;
}) {
  const scores: Record<DimensionKey, number | null> = {
    aptitude: toNum(r.aptitude_score),
    coding: toNum(r.coding_score),
    dsa: toNum(r.dsa_score),
    technical: toNum(r.technical_score),
    communication: toNum(r.communication_score),
    subject: toNum(r.subject_score),
  };
  return {
    orgId: r.org_id,
    studentId: r.student_id,
    aptitudeScore: scores.aptitude,
    codingScore: scores.coding,
    dsaScore: scores.dsa,
    technicalScore: scores.technical,
    communicationScore: scores.communication,
    subjectScore: scores.subject,
    overallScore: toNum(r.overall_score),
    companyFit: Array.isArray(r.company_fit) ? r.company_fit : [],
    evidenceSummary: r.evidence_summary && typeof r.evidence_summary === 'object' ? r.evidence_summary : {},
    computedAt: r.computed_at,
    recommendations: buildRecommendations(scores),
  };
}

const computeReadinessSchema = z.object({
  studentIds: z.array(uuid).max(500).optional(),
  sourceNote: z.string().trim().max(300).optional(),
});

placementV2Router.post('/readiness/compute', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const b = computeReadinessSchema.parse(req.body ?? {});
  await requireAnyPermission(userId, orgId, [...READINESS_COMPUTE_PERMS]);

  const targetIds = await asSystem(async (db) => {
    if (b.studentIds && b.studentIds.length > 0) {
      return (await db.query<{ user_id: string }>(
        `select user_id from campus.org_memberships where org_id = $1 and role = 'student' and user_id = any($2::uuid[])`,
        [orgId, b.studentIds]
      )).rows.map((r) => r.user_id);
    }
    return (await db.query<{ user_id: string }>(
      `select user_id from campus.org_memberships where org_id = $1 and role = 'student' and status = 'active' limit 500`,
      [orgId]
    )).rows.map((r) => r.user_id);
  });

  const note = b.sourceNote ?? 'Computed from verified attempts, coding submissions, round scores, and course progress';
  const results = [];
  for (const sid of targetIds) {
    const computed = await computeReadinessForStudent(orgId, sid);
    await persistReadiness(orgId, sid, computed, note);
    results.push({ studentId: sid, overallScore: computed.overallScore, measuredDimensions: computed.evidenceSummary.measuredDimensions });
  }

  res.json({ computedCount: results.length, profiles: results });
});

placementV2Router.get('/readiness', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...READ_PERMS]);

  const { rows, canViewMembers } = await asUser(userId, async (db) => {
    const list = (await db.query<{
      org_id: string; student_id: string; aptitude_score: string | null; coding_score: string | null; dsa_score: string | null;
      technical_score: string | null; communication_score: string | null; subject_score: string | null; overall_score: string | null;
      company_fit: unknown; evidence_summary: unknown; computed_at: string;
    }>(
      `select org_id, student_id, aptitude_score, coding_score, dsa_score, technical_score, communication_score, subject_score,
              overall_score, company_fit, evidence_summary, computed_at
         from campus.readiness_profiles
        where org_id = $1
        order by overall_score desc nulls last, computed_at desc`,
      [orgId]
    )).rows;
    const canMem = await hasPermission(db, orgId, 'members.view');
    return { rows: list, canViewMembers: canMem };
  });

  const people = await fetchPeopleMap(orgId, rows.map((r) => r.student_id));
  res.json(rows.map((r) => {
    const stu = people.get(r.student_id);
    return {
      ...formatReadinessRow(r),
      studentName: stu?.name ?? null,
      studentEmail: canViewMembers ? (stu?.email ?? null) : null,
      rollNumber: stu?.rollNumber ?? null,
      department: stu?.department ?? null,
    };
  }));
});

// Register /my/* BEFORE /readiness/:studentId so paths never collide
placementV2Router.get('/my/readiness', async (req, res) => {
  const userId = userOf(req);
  const orgId = optionalOrgId(req);

  if (!orgId) {
    // Allow fallback when mounted at /my without :orgId — find student's active college org.
    const membership = await asUser(userId, async (db) => (await db.query<{ org_id: string }>(
      `select org_id from campus.org_memberships where user_id = $1 and role = 'student' and status = 'active' order by created_at asc limit 1`,
      [userId]
    )).rows[0]);
    if (!membership) {
      return res.json({
        notice: 'Join a college workspace to track placement readiness from verified assessments.',
        profile: null,
        history: [],
        recommendations: buildRecommendations({
          aptitude: null, coding: null, dsa: null, technical: null, communication: null, subject: null,
        }),
      });
    }
    return respondMyReadiness(res, userId, membership.org_id);
  }

  // Verify student belongs to this org (RLS also enforces own-row).
  const isMember = await asUser(userId, async (db) => (await db.query<{ ok: boolean }>(
    `select exists (select 1 from campus.org_memberships where org_id = $1 and user_id = $2 and status = 'active') as ok`,
    [orgId, userId]
  )).rows[0]?.ok === true);
  if (!isMember) throw notFound('College membership not found.');

  return respondMyReadiness(res, userId, orgId);
});

async function respondMyReadiness(res: Response, userId: string, orgId: string) {
  const stored = await asUser(userId, async (db) => {
    const profile = (await db.query<{
      org_id: string; student_id: string; aptitude_score: string | null; coding_score: string | null; dsa_score: string | null;
      technical_score: string | null; communication_score: string | null; subject_score: string | null; overall_score: string | null;
      company_fit: unknown; evidence_summary: unknown; computed_at: string;
    }>(
      `select org_id, student_id, aptitude_score, coding_score, dsa_score, technical_score, communication_score, subject_score,
              overall_score, company_fit, evidence_summary, computed_at
         from campus.readiness_profiles
        where org_id = $1 and student_id = $2`,
      [orgId, userId]
    )).rows[0];
    const history = (await db.query<{
      id: string; overall_score: string | null; aptitude_score: string | null; coding_score: string | null; dsa_score: string | null;
      technical_score: string | null; communication_score: string | null; subject_score: string | null; source_note: string | null; recorded_at: string;
    }>(
      `select id, overall_score, aptitude_score, coding_score, dsa_score, technical_score, communication_score, subject_score, source_note, recorded_at
         from campus.readiness_history
        where org_id = $1 and student_id = $2
        order by recorded_at desc
        limit 20`,
      [orgId, userId]
    )).rows;
    return { profile, history };
  });

  let formattedProfile = stored.profile ? formatReadinessRow(stored.profile) : null;
  if (!formattedProfile) {
    // Live honest preview strictly from real records (does not fabricate any value).
    const live = await computeReadinessForStudent(orgId, userId);
    const scores: Record<DimensionKey, number | null> = {
      aptitude: live.aptitudeScore,
      coding: live.codingScore,
      dsa: live.dsaScore,
      technical: live.technicalScore,
      communication: live.communicationScore,
      subject: live.subjectScore,
    };
    formattedProfile = {
      orgId,
      studentId: userId,
      aptitudeScore: live.aptitudeScore,
      codingScore: live.codingScore,
      dsaScore: live.dsaScore,
      technicalScore: live.technicalScore,
      communicationScore: live.communicationScore,
      subjectScore: live.subjectScore,
      overallScore: live.overallScore,
      companyFit: live.companyFit,
      evidenceSummary: live.evidenceSummary,
      computedAt: new Date().toISOString(),
      recommendations: buildRecommendations(scores),
    };
  }

  res.json({
    notice: 'Scores reflect only verified attempts, coding submissions, drive rounds, and course quizzes. Unmeasured dimensions remain Not yet measured.',
    profile: formattedProfile,
    history: stored.history.map((h) => ({
      id: h.id,
      overallScore: toNum(h.overall_score),
      aptitudeScore: toNum(h.aptitude_score),
      codingScore: toNum(h.coding_score),
      dsaScore: toNum(h.dsa_score),
      technicalScore: toNum(h.technical_score),
      communicationScore: toNum(h.communication_score),
      subjectScore: toNum(h.subject_score),
      sourceNote: h.source_note,
      recordedAt: h.recorded_at,
    })),
    recommendations: formattedProfile.recommendations,
  });
}

placementV2Router.get('/my/drives-detail', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);

  const data = await asUser(userId, async (db) => {
    const scores = (await db.query<{
      drive_id: string; round_id: string; round_number: number; round_name: string; round_kind: string;
      cutoff_percent: string | null; score: string; max_score: string; percent: string; outcome: string; updated_at: string;
    }>(
      `select s.drive_id, s.round_id, r.round_number, r.name as round_name, r.kind as round_kind,
              r.cutoff_percent, s.score, s.max_score, s.percent, s.outcome, s.updated_at
         from campus.drive_round_scores s
         join campus.drive_rounds_v2 r on r.id = s.round_id and r.org_id = s.org_id
        where s.org_id = $1 and s.student_id = $2
        order by r.round_number asc`,
      [orgId, userId]
    )).rows;
    const interviews = (await db.query<{
      id: string; drive_id: string; round_name: string | null; scheduled_at: string;
      duration_minutes: number; location_or_link: string | null; outcome: string; score: string | null; feedback: string | null;
    }>(
      `select i.id, i.drive_id, r.name as round_name, i.scheduled_at, i.duration_minutes,
              i.location_or_link, i.outcome, i.score, i.feedback
         from campus.drive_interviews i
         left join campus.drive_rounds_v2 r on r.id = i.round_id and r.org_id = i.org_id
        where i.org_id = $1 and i.student_id = $2
        order by i.scheduled_at asc`,
      [orgId, userId]
    )).rows;
    return { scores, interviews };
  });

  res.json({
    scores: data.scores.map((s) => ({
      driveId: s.drive_id,
      roundId: s.round_id,
      roundNumber: s.round_number,
      roundName: s.round_name,
      roundKind: s.round_kind,
      cutoffPercent: toNum(s.cutoff_percent),
      score: Number(s.score),
      maxScore: Number(s.max_score),
      percent: Number(s.percent),
      outcome: s.outcome,
      updatedAt: s.updated_at,
    })),
    interviews: data.interviews.map((i) => ({
      id: i.id,
      driveId: i.drive_id,
      roundName: i.round_name,
      scheduledAt: i.scheduled_at,
      durationMinutes: i.duration_minutes,
      locationOrLink: i.location_or_link,
      outcome: i.outcome,
      score: toNum(i.score),
      feedback: i.feedback,
    })),
  });
});

placementV2Router.get('/readiness/:studentId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const studentId = uuid.parse(req.params.studentId);
  await requireAnyPermission(userId, orgId, [...READ_PERMS]);

  const stored = await asUser(userId, async (db) => {
    const profile = (await db.query<{
      org_id: string; student_id: string; aptitude_score: string | null; coding_score: string | null; dsa_score: string | null;
      technical_score: string | null; communication_score: string | null; subject_score: string | null; overall_score: string | null;
      company_fit: unknown; evidence_summary: unknown; computed_at: string;
    }>(
      `select org_id, student_id, aptitude_score, coding_score, dsa_score, technical_score, communication_score, subject_score,
              overall_score, company_fit, evidence_summary, computed_at
         from campus.readiness_profiles
        where org_id = $1 and student_id = $2`,
      [orgId, studentId]
    )).rows[0];
    const history = (await db.query<{
      id: string; overall_score: string | null; aptitude_score: string | null; coding_score: string | null; dsa_score: string | null;
      technical_score: string | null; communication_score: string | null; subject_score: string | null; source_note: string | null; recorded_at: string;
    }>(
      `select id, overall_score, aptitude_score, coding_score, dsa_score, technical_score, communication_score, subject_score, source_note, recorded_at
         from campus.readiness_history
        where org_id = $1 and student_id = $2
        order by recorded_at desc
        limit 30`,
      [orgId, studentId]
    )).rows;
    const canViewMembers = await hasPermission(db, orgId, 'members.view');
    return { profile, history, canViewMembers };
  });

  if (!stored.profile) throw notFound('No readiness profile has been computed for this student yet.');
  const people = await fetchPeopleMap(orgId, [studentId]);
  const stu = people.get(studentId);
  const formatted = formatReadinessRow(stored.profile);

  res.json({
    student: {
      userId: studentId,
      name: stu?.name ?? null,
      email: stored.canViewMembers ? (stu?.email ?? null) : null,
      rollNumber: stu?.rollNumber ?? null,
      department: stu?.department ?? null,
    },
    profile: formatted,
    history: stored.history.map((h) => ({
      id: h.id,
      overallScore: toNum(h.overall_score),
      aptitudeScore: toNum(h.aptitude_score),
      codingScore: toNum(h.coding_score),
      dsaScore: toNum(h.dsa_score),
      technicalScore: toNum(h.technical_score),
      communicationScore: toNum(h.communication_score),
      subjectScore: toNum(h.subject_score),
      sourceNote: h.source_note,
      recordedAt: h.recorded_at,
    })),
    recommendations: formatted.recommendations,
  });
});
