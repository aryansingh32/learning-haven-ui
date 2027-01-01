// W9: Results, Grading Scales, SGPA/CGPA, Marksheets, Answer Keys & Objections
// Export: resultsRouter = Router({ mergeParams: true })
//
// Mount points (in apps/campus-api/src/app.ts — owned by orchestrator):
//   api.use('/my', resultsRouter);
//   api.use('/orgs/:orgId/results', resultsRouter);
//
// Security invariants:
//   * Staff routes require req.params.orgId and explicit org permissions before
//     any asSystem() lookup (which is always scoped by explicit proven IDs).
//   * Student self-service routes run strictly under asUser(userId) first so
//     PostgreSQL RLS enforces own-row, published, non-withheld, and released-key
//     visibility at the database layer.
//   * S1 public.test_attempt_questions snapshots are NEVER mutated; answer key
//     amendments live exclusively in immutable campus.answer_key_amendments and
//     are layered dynamically during scoring / response-sheet comparison.
//   * Every recompute, amendment rescore, withhold/release, publish/revoke, and
//     re-evaluation writes an immutable row to campus.result_history.

import crypto from 'crypto';
import { Request, Router } from 'express';
import { z } from 'zod';
import { AnswerState, scoreQuestion, ScoringQuestion, toCsv } from '@repo/assessment-core';
import { userOf } from '../auth';
import { getOrgModuleState } from '../controls';
import { asSystem, asUser, Db } from '../db';
import { badRequest, conflict, forbidden, HttpError, notFound } from '../errors';
import { requireAnyPermission, requirePermission } from '../permissions';
import { logExport } from '../services/audit';
import { publishResultRecords, ReleaseFields, releasedToStudent } from '../services/publication';

export const resultsRouter = Router({ mergeParams: true });

const uuid = z.string().uuid();

const READ_PERMS = ['reports.view', 'assessments.grade', 'assessments.create', 'audit.view', 'org.manage'] as const;
const GRADE_PERMS = ['assessments.grade', 'assessments.create', 'org.manage'] as const;
const SCALE_WRITE_PERMS = ['org.manage', 'assessments.create'] as const;
const PUBLISH_PERMS = ['assessments.create', 'org.manage'] as const;

const FORMULA_LEAD_RE = /^[=+\-@\t\r\n|]/;
const PURE_NUMBER_RE = /^-?\d+(?:\.\d+)?$/;

function optionalOrgIdParam(req: Request): string | undefined {
  const raw = (req.params as Record<string, string | undefined>).orgId;
  return raw ? uuid.parse(raw) : undefined;
}

function orgIdParam(req: Request): string {
  const raw = optionalOrgIdParam(req);
  if (!raw) throw notFound('Not found');
  return raw;
}

function round2(n: number): number {
  const r = Math.round(n * 100) / 100;
  return r === 0 ? 0 : r;
}

function safeFilename(base: string, ext: string): string {
  const cleaned = base.replace(/[^a-z0-9-_]+/gi, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'export';
  return `${cleaned}.${ext}`;
}

export function neutralizeSpreadsheetCell(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (FORMULA_LEAD_RE.test(s) && !PURE_NUMBER_RE.test(s)) return `'${s}`;
  return s;
}

export function xmlEscape(value: string): string {
  return value
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Standards-compliant SpreadsheetML 2003 XML (.xls) export with formula neutralization & XML escaping. */
export function buildSpreadsheetXml(
  sheetName: string,
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<unknown>>
): string {
  const safeSheet = xmlEscape(sheetName.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Results');
  const renderCell = (value: unknown, isHeader = false): string => {
    if (!isHeader && typeof value === 'number' && Number.isFinite(value)) {
      return `<Cell><Data ss:Type="Number">${value}</Data></Cell>`;
    }
    const text = xmlEscape(neutralizeSpreadsheetCell(value));
    const style = isHeader ? ' ss:StyleID="Header"' : '';
    return `<Cell${style}><Data ss:Type="String">${text}</Data></Cell>`;
  };
  const headerXml = `<Row>${headers.map((h) => renderCell(h, true)).join('')}</Row>`;
  const bodyXml = rows
    .map((row) => `<Row>${row.map((cell) => renderCell(cell, false)).join('')}</Row>`)
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<?mso-application progid="Excel.Sheet"?>',
    '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"',
    ' xmlns:o="urn:schemas-microsoft-com:office:office"',
    ' xmlns:x="urn:schemas-microsoft-com:office:excel"',
    ' xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">',
    ' <Styles>',
    '  <Style ss:ID="Header"><Font ss:Bold="1"/></Style>',
    ' </Styles>',
    ` <Worksheet ss:Name="${safeSheet}">`,
    '  <Table>',
    `   ${headerXml}`,
    bodyXml,
    '  </Table>',
    ' </Worksheet>',
    '</Workbook>',
  ].join('\n');
}

// ── Pure-JS Deterministic PDF 1.4 Marksheet Generator (zero npm deps) ──────

function sanitizePdfText(input: unknown): string {
  return String(input ?? '')
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pdfEscape(text: string): string {
  return sanitizePdfText(text)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function truncateText(text: string, maxLen: number): string {
  const clean = sanitizePdfText(text);
  return clean.length <= maxLen ? clean : `${clean.slice(0, Math.max(0, maxLen - 3))}...`;
}

export interface MarksheetPdfInput {
  orgName: string;
  studentName: string;
  email: string | null;
  rollNumber: string | null;
  registrationNumber: string | null;
  departmentName: string | null;
  academicYearLabel: string | null;
  semesterLabel: string;
  issuedAt: string;
  verificationCode: string;
  summary: {
    totalCredits: number;
    earnedCredits: number;
    sgpa: number | null;
    cgpa: number | null;
    backlogs: number;
    status: string;
  };
  records: Array<{
    subjectCode: string | null;
    subjectName: string;
    internalMarks: number;
    finalMarks: number;
    totalMarks: number;
    maxMarks: number;
    percent: number;
    credits: number;
    letterGrade: string | null;
    gradePoint: number;
    statusLabel: string;
  }>;
}

/**
 * Generates valid, deterministic PDF 1.4 bytes for a student semester marksheet
 * using standard Type1 Helvetica/Helvetica-Bold fonts and exact Latin-1 byte offsets.
 */
export function buildMarksheetPdf(data: MarksheetPdfInput): Buffer {
  const PAGE_W = 595; // A4 portrait pt
  const PAGE_H = 842;
  const LEFT = 40;
  const RIGHT = 555;

  const drawText = (x: number, y: number, text: string, size = 10, bold = false) =>
    `BT /${bold ? 'F2' : 'F1'} ${size} Tf 1 0 0 1 ${x} ${y} Tm (${pdfEscape(text)}) Tj ET`;

  const drawLine = (x1: number, y1: number, x2: number, y2: number, width = 0.6) =>
    `${width} w ${x1} ${y1} m ${x2} ${y2} l S`;

  const ROWS_PER_PAGE = 22;
  const rowChunks: Array<MarksheetPdfInput['records']> = [];
  if (data.records.length === 0) {
    rowChunks.push([]);
  } else {
    for (let i = 0; i < data.records.length; i += ROWS_PER_PAGE) {
      rowChunks.push(data.records.slice(i, i + ROWS_PER_PAGE));
    }
  }

  const pageStreams: string[] = rowChunks.map((chunk, pageIdx) => {
    const ops: string[] = [];
    let y = PAGE_H - 48;

    // Header
    ops.push('0.1 0.12 0.22 rg');
    ops.push(drawText(LEFT, y, truncateText(data.orgName, 60), 16, true));
    y -= 18;
    ops.push('0.35 0.37 0.48 rg');
    ops.push(drawText(LEFT, y, `Official Semester Statement of Marks  |  ${truncateText(data.semesterLabel, 36)}`, 10, false));
    ops.push(drawText(RIGHT - 120, y, `Page ${pageIdx + 1} of ${rowChunks.length}`, 9, false));
    y -= 10;
    ops.push('0.75 0.78 0.85 RG');
    ops.push(drawLine(LEFT, y, RIGHT, y, 1.0));
    y -= 20;

    // Candidate details (first page full block, continuation compact)
    ops.push('0.1 0.12 0.22 rg');
    if (pageIdx === 0) {
      ops.push(drawText(LEFT, y, `Student: ${truncateText(data.studentName, 44)}`, 10, true));
      ops.push(drawText(320, y, `Roll No: ${truncateText(data.rollNumber || '-', 24)}`, 10, false));
      y -= 16;
      ops.push(drawText(LEFT, y, `Department: ${truncateText(data.departmentName || '-', 38)}`, 10, false));
      ops.push(drawText(320, y, `Reg No: ${truncateText(data.registrationNumber || '-', 24)}`, 10, false));
      y -= 16;
      ops.push(drawText(LEFT, y, `Academic Year: ${truncateText(data.academicYearLabel || '-', 32)}`, 10, false));
      ops.push(drawText(320, y, `Verification: ${truncateText(data.verificationCode, 22)}`, 10, false));
      y -= 14;
      ops.push('0.75 0.78 0.85 RG');
      ops.push(drawLine(LEFT, y, RIGHT, y, 0.6));
      y -= 18;
    } else {
      ops.push(drawText(LEFT, y, `${truncateText(data.studentName, 40)}  (${truncateText(data.rollNumber || '-', 20)}) - Continued`, 10, true));
      y -= 18;
    }

    // Table header
    const cols = {
      code: LEFT,
      subject: LEFT + 62,
      internal: LEFT + 245,
      final: LEFT + 292,
      total: LEFT + 338,
      credits: LEFT + 402,
      grade: LEFT + 438,
      gp: LEFT + 468,
      status: LEFT + 492,
    };

    ops.push('0.93 0.94 0.97 rg');
    ops.push(`${LEFT} ${y - 5} ${RIGHT - LEFT} 18 re f`);
    ops.push('0.1 0.12 0.22 rg');
    ops.push(drawText(cols.code + 2, y, 'Code', 8.5, true));
    ops.push(drawText(cols.subject, y, 'Course / Exam', 8.5, true));
    ops.push(drawText(cols.internal, y, 'Int', 8.5, true));
    ops.push(drawText(cols.final, y, 'Final', 8.5, true));
    ops.push(drawText(cols.total, y, 'Total/Max', 8.5, true));
    ops.push(drawText(cols.credits, y, 'Cr', 8.5, true));
    ops.push(drawText(cols.grade, y, 'Gr', 8.5, true));
    ops.push(drawText(cols.gp, y, 'GP', 8.5, true));
    ops.push(drawText(cols.status, y, 'Result', 8.5, true));
    y -= 20;

    if (chunk.length === 0) {
      ops.push('0.35 0.37 0.48 rg');
      ops.push(drawText(LEFT + 4, y, 'No released course results recorded for this semester.', 9.5, false));
      y -= 20;
    } else {
      for (const rec of chunk) {
        ops.push('0.1 0.12 0.22 rg');
        ops.push(drawText(cols.code + 2, y, truncateText(rec.subjectCode || '-', 10), 8.5, false));
        ops.push(drawText(cols.subject, y, truncateText(rec.subjectName, 31), 8.5, false));
        ops.push(drawText(cols.internal, y, rec.internalMarks.toFixed(1), 8.5, false));
        ops.push(drawText(cols.final, y, rec.finalMarks.toFixed(1), 8.5, false));
        ops.push(drawText(cols.total, y, `${rec.totalMarks.toFixed(1)}/${rec.maxMarks.toFixed(0)}`, 8.5, false));
        ops.push(drawText(cols.credits, y, rec.credits.toFixed(1), 8.5, false));
        ops.push(drawText(cols.grade, y, truncateText(rec.letterGrade || '-', 5), 8.5, true));
        ops.push(drawText(cols.gp, y, rec.gradePoint.toFixed(1), 8.5, false));
        ops.push(drawText(cols.status, y, truncateText(rec.statusLabel, 8), 8.5, false));
        y -= 6;
        ops.push('0.86 0.88 0.92 RG');
        ops.push(drawLine(LEFT, y, RIGHT, y, 0.4));
        y -= 14;
      }
    }

    // Summary block on last page
    if (pageIdx === rowChunks.length - 1) {
      y -= 14;
      ops.push('0.96 0.97 0.99 rg');
      ops.push(`${LEFT} ${y - 38} ${RIGHT - LEFT} 50 re f`);
      ops.push('0.75 0.78 0.85 RG');
      ops.push(`${LEFT} ${y - 38} ${RIGHT - LEFT} 50 re S`);
      ops.push('0.1 0.12 0.22 rg');
      ops.push(drawText(LEFT + 12, y - 6, `Total Credits: ${data.summary.totalCredits.toFixed(2)}`, 9.5, true));
      ops.push(drawText(LEFT + 160, y - 6, `Earned Credits: ${data.summary.earnedCredits.toFixed(2)}`, 9.5, true));
      ops.push(drawText(LEFT + 320, y - 6, `Active Backlogs: ${data.summary.backlogs}`, 9.5, true));
      ops.push(drawText(LEFT + 12, y - 24, `SGPA: ${data.summary.sgpa === null ? 'Withheld/NA' : data.summary.sgpa.toFixed(2)}`, 10.5, true));
      ops.push(drawText(LEFT + 160, y - 24, `CGPA: ${data.summary.cgpa === null ? 'Withheld/NA' : data.summary.cgpa.toFixed(2)}`, 10.5, true));
      ops.push(drawText(LEFT + 320, y - 24, `Status: ${data.summary.status.toUpperCase()}`, 10.5, true));
    }

    // Footer
    ops.push('0.45 0.48 0.56 rg');
    ops.push(drawLine(LEFT, 52, RIGHT, 52, 0.5));
    ops.push(drawText(LEFT, 38, `Issued: ${truncateText(data.issuedAt, 32)}  |  Ref: ${data.verificationCode}`, 8, false));
    ops.push(drawText(RIGHT - 190, 38, 'Computer-generated statement via Forge Campus', 8, false));

    return ops.join('\n');
  });

  // Object layout:
  // 1: Catalog, 2: Pages, 3: Font F1 (Helvetica), 4: Font F2 (Helvetica-Bold)
  // Then for each page i: (5 + 2*i) = Page object, (6 + 2*i) = Content stream object
  const objects: string[] = [];
  const pageRefs: string[] = [];
  for (let i = 0; i < pageStreams.length; i++) {
    pageRefs.push(`${5 + i * 2} 0 R`);
  }

  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(`2 0 obj\n<< /Type /Pages /Kids [ ${pageRefs.join(' ')} ] /Count ${pageRefs.length} >>\nendobj\n`);
  objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n');
  objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n');

  for (let i = 0; i < pageStreams.length; i++) {
    const pageNum = 5 + i * 2;
    const contentNum = 6 + i * 2;
    const stream = pageStreams[i];
    const len = Buffer.byteLength(stream, 'latin1');
    objects.push(
      `${pageNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentNum} 0 R >>\nendobj\n`
    );
    objects.push(`${contentNum} 0 obj\n<< /Length ${len} >>\nstream\n${stream}\nendstream\nendobj\n`);
  }

  const parts: string[] = ['%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'];
  const offsets: number[] = [0];
  let cursor = Buffer.byteLength(parts[0], 'latin1');

  for (const obj of objects) {
    offsets.push(cursor);
    parts.push(obj);
    cursor += Buffer.byteLength(obj, 'latin1');
  }

  const xrefOffset = cursor;
  parts.push(`xref\n0 ${offsets.length}\n`);
  parts.push('0000000000 65535 f \n');
  for (let i = 1; i < offsets.length; i++) {
    parts.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  parts.push(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  return Buffer.from(parts.join(''), 'latin1');
}

// ── Grade Scale & Scoring Helpers (pure & testable) ─────────────────────────

export interface GradeBand {
  grade: string;
  minPercent: number;
  maxPercent: number;
  gradePoint: number;
  pass: boolean;
}

export const DEFAULT_CBCS_BANDS: GradeBand[] = [
  { grade: 'O', minPercent: 90, maxPercent: 100, gradePoint: 10, pass: true },
  { grade: 'A+', minPercent: 80, maxPercent: 89.99, gradePoint: 9, pass: true },
  { grade: 'A', minPercent: 70, maxPercent: 79.99, gradePoint: 8, pass: true },
  { grade: 'B+', minPercent: 60, maxPercent: 69.99, gradePoint: 7, pass: true },
  { grade: 'B', minPercent: 50, maxPercent: 59.99, gradePoint: 6, pass: true },
  { grade: 'C', minPercent: 40, maxPercent: 49.99, gradePoint: 5, pass: true },
  { grade: 'F', minPercent: 0, maxPercent: 39.99, gradePoint: 0, pass: false },
];

export function mapPercentToBand(percent: number, bands: GradeBand[]): GradeBand {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  const sorted = [...bands].sort((a, b) => b.minPercent - a.minPercent);
  const exact = sorted.find((b) => clamped >= b.minPercent - 1e-9 && clamped <= b.maxPercent + 1e-9);
  if (exact) return exact;
  const fallback = sorted.find((b) => clamped >= b.minPercent - 1e-9);
  return fallback ?? sorted[sorted.length - 1];
}

export function computeRanksAndPercentiles(
  entries: Array<{ studentId: string; totalMarks: number; isAbsent: boolean }>
): Map<string, { rank: number | null; percentile: number | null }> {
  const out = new Map<string, { rank: number | null; percentile: number | null }>();
  const present = entries.filter((e) => !e.isAbsent).sort((a, b) => b.totalMarks - a.totalMarks);
  const n = present.length;

  for (const e of entries) {
    if (e.isAbsent) out.set(e.studentId, { rank: null, percentile: null });
  }

  for (let i = 0; i < n; i++) {
    const cur = present[i];
    const rank = present.findIndex((p) => Math.abs(p.totalMarks - cur.totalMarks) < 1e-9) + 1;
    const countLessOrEqual = present.filter((p) => p.totalMarks <= cur.totalMarks + 1e-9).length;
    const percentile = n > 0 ? round2((countLessOrEqual / n) * 100) : null;
    out.set(cur.studentId, { rank, percentile });
  }

  return out;
}

export interface SnapshotQuestionRow {
  question_id: string;
  question_type: string;
  body: string;
  options: Array<{ id: string; text: string }> | null;
  correct_options: string[] | null;
  nat_answer: string | number | null;
  nat_tolerance: string | number | null;
  marks: string | number;
  negative_marks: string | number;
  text_answers: string[] | null;
  judge_config: { caseSensitive?: boolean } | null;
  sort_order: number;
  section_name: string | null;
}

export interface AmendmentRow {
  id: string;
  question_id: string;
  action: 'correct_key' | 'withdraw_full_marks' | 'withdraw_drop_total' | 'bonus_marks';
  amended_key: {
    correct_options?: string[];
    nat_answer?: number;
    nat_tolerance?: number;
    text_answers?: string[];
    case_sensitive?: boolean;
    bonus?: number;
  };
  reason: string;
  approved_by: string | null;
  created_at: string;
}

export interface AmendedQuestionScore {
  questionId: string;
  marksAwarded: number;
  maxMarks: number;
  dropped: boolean;
  attempted: boolean;
  isCorrect: boolean | null;
  amendmentActions: string[];
  effectiveKey: {
    correctOptions: string[] | null;
    natAnswer: number | null;
    natTolerance: number;
    textAnswers: string[] | null;
    caseSensitive: boolean;
    withdrawnMode: 'full_marks' | 'drop_total' | null;
    bonusMarks: number;
  };
}

/**
 * Dynamically scores an attempt's immutable S1 snapshot with chronological
 * answer_key_amendments layered ON TOP — NEVER mutating the snapshot rows.
 */
export function scoreSnapshotWithAmendments(
  snapshotQuestions: SnapshotQuestionRow[],
  answers: AnswerState[],
  amendments: AmendmentRow[],
  reevalOverridesByQuestion?: Map<string, number>
): { finalMarks: number; maxMarks: number; perQuestion: AmendedQuestionScore[] } {
  const answerMap = new Map(answers.map((a) => [a.question_id, a]));
  const amendsByQ = new Map<string, AmendmentRow[]>();
  for (const am of amendments) {
    const list = amendsByQ.get(am.question_id) ?? [];
    list.push(am);
    amendsByQ.set(am.question_id, list);
  }

  let totalAwarded = 0;
  let totalMax = 0;
  const perQuestion: AmendedQuestionScore[] = [];

  for (const raw of snapshotQuestions) {
    const qMarks = Number(raw.marks) || 0;
    const qNeg = Number(raw.negative_marks) || 0;
    let correctOptions = raw.correct_options ? [...raw.correct_options] : null;
    let natAnswer = raw.nat_answer !== null && raw.nat_answer !== undefined ? Number(raw.nat_answer) : null;
    let natTolerance = raw.nat_tolerance !== null && raw.nat_tolerance !== undefined ? Number(raw.nat_tolerance) : 0;
    let textAnswers = raw.text_answers ? [...raw.text_answers] : null;
    let caseSensitive = Boolean(raw.judge_config?.caseSensitive);
    let withdrawnMode: 'full_marks' | 'drop_total' | null = null;
    let bonusMarks = 0;
    const actions: string[] = [];

    for (const am of amendsByQ.get(raw.question_id) ?? []) {
      actions.push(am.action);
      if (am.action === 'correct_key') {
        const k = am.amended_key ?? {};
        if (Array.isArray(k.correct_options)) correctOptions = [...k.correct_options];
        if (typeof k.nat_answer === 'number' && Number.isFinite(k.nat_answer)) natAnswer = k.nat_answer;
        if (typeof k.nat_tolerance === 'number' && Number.isFinite(k.nat_tolerance) && k.nat_tolerance >= 0) {
          natTolerance = k.nat_tolerance;
        }
        if (Array.isArray(k.text_answers)) textAnswers = [...k.text_answers];
        if (typeof k.case_sensitive === 'boolean') caseSensitive = k.case_sensitive;
        withdrawnMode = null;
      } else if (am.action === 'withdraw_full_marks') {
        withdrawnMode = 'full_marks';
      } else if (am.action === 'withdraw_drop_total') {
        withdrawnMode = 'drop_total';
      } else if (am.action === 'bonus_marks') {
        const b = Number(am.amended_key?.bonus ?? 0);
        if (Number.isFinite(b) && b > 0) bonusMarks += b;
      }
    }

    const ans = answerMap.get(raw.question_id);
    const effectiveKey = {
      correctOptions,
      natAnswer,
      natTolerance,
      textAnswers,
      caseSensitive,
      withdrawnMode,
      bonusMarks: round2(bonusMarks),
    };

    const reevalMarks = reevalOverridesByQuestion?.get(raw.question_id);
    if (withdrawnMode === 'drop_total') {
      perQuestion.push({
        questionId: raw.question_id,
        marksAwarded: 0,
        maxMarks: 0,
        dropped: true,
        attempted: Boolean(ans),
        isCorrect: null,
        amendmentActions: actions,
        effectiveKey,
      });
      continue;
    }

    if (reevalMarks !== undefined && Number.isFinite(reevalMarks)) {
      const clamped = round2(Math.max(-Math.abs(qNeg), Math.min(qMarks + bonusMarks, reevalMarks)));
      totalAwarded += clamped;
      totalMax += qMarks;
      perQuestion.push({
        questionId: raw.question_id,
        marksAwarded: clamped,
        maxMarks: qMarks,
        dropped: false,
        attempted: true,
        isCorrect: clamped >= qMarks - 1e-9,
        amendmentActions: [...actions, 'reevaluation'],
        effectiveKey,
      });
      continue;
    }

    if (withdrawnMode === 'full_marks') {
      const awarded = round2(qMarks + bonusMarks);
      totalAwarded += awarded;
      totalMax += qMarks;
      perQuestion.push({
        questionId: raw.question_id,
        marksAwarded: awarded,
        maxMarks: qMarks,
        dropped: false,
        attempted: Boolean(ans),
        isCorrect: true,
        amendmentActions: actions,
        effectiveKey,
      });
      continue;
    }

    const scoringQ: ScoringQuestion = {
      id: raw.question_id,
      question_type: raw.question_type as ScoringQuestion['question_type'],
      correct_options: correctOptions,
      nat_answer: natAnswer,
      nat_tolerance: natTolerance,
      marks: qMarks,
      negative_marks: qNeg,
      text_answers: textAnswers,
      case_sensitive: caseSensitive,
    };
    const scored = scoreQuestion(scoringQ, ans);
    const awarded = round2(scored.marksAwarded + bonusMarks);
    totalAwarded += awarded;
    totalMax += qMarks;
    perQuestion.push({
      questionId: raw.question_id,
      marksAwarded: awarded,
      maxMarks: qMarks,
      dropped: false,
      attempted: scored.attempted,
      isCorrect: scored.isCorrect,
      amendmentActions: actions,
      effectiveKey,
    });
  }

  return {
    finalMarks: round2(totalAwarded),
    maxMarks: round2(totalMax),
    perQuestion,
  };
}

// ── Schemas ─────────────────────────────────────────────────────────────────

const gradeBandSchema = z.object({
  grade: z.string().trim().min(1).max(16),
  minPercent: z.number().finite().min(0).max(100),
  maxPercent: z.number().finite().min(0).max(100),
  gradePoint: z.number().finite().min(0).max(100),
  pass: z.boolean(),
}).refine((b) => b.minPercent <= b.maxPercent, { message: 'minPercent must be <= maxPercent.' });

const gradeScaleCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  isDefault: z.boolean().optional().default(false),
  bands: z.array(gradeBandSchema).min(1).max(50),
});

const gradeScalePatchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  isDefault: z.boolean().optional(),
  bands: z.array(gradeBandSchema).min(1).max(50).optional(),
});

const computeResultsSchema = z.object({
  gradeScaleId: uuid.optional(),
  // Omitted on a recompute means "keep what was used last time".
  internalMaxMarks: z.number().finite().min(0).max(1000).optional(),
  internalMarksByStudent: z.record(uuid, z.number().finite().min(0).max(1000)).optional(),
  credits: z.number().finite().min(0).max(50).optional(),
  reason: z.string().trim().max(500).optional(),
});

const computeSemesterSchema = z.object({
  semesterId: uuid,
  academicYearId: uuid.optional(),
  batchId: uuid.optional(),
  studentIds: z.array(uuid).max(1000).optional(),
});

const withholdSchema = z.object({
  withheld: z.boolean(),
  reason: z.string().trim().min(3).max(1000),
});

const publishScheduleSchema = z.object({
  action: z.enum(['draft', 'schedule', 'publish_now', 'revoke']),
  scheduledFor: z.string().datetime({ offset: true }).optional().nullable(),
  visibilityNote: z.string().trim().max(1000).optional().nullable(),
  reason: z.string().trim().max(500).optional(),
});

const releaseKeySchema = z.object({
  kind: z.enum(['provisional', 'final']),
  releasedAt: z.string().datetime({ offset: true }).optional(),
  objectionDeadline: z.string().datetime({ offset: true }).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

const amendKeySchema = z.object({
  questionId: uuid,
  action: z.enum(['correct_key', 'withdraw_full_marks', 'withdraw_drop_total', 'bonus_marks']),
  amendedKey: z.object({
    correct_options: z.array(z.string().min(1).max(64)).max(20).optional(),
    nat_answer: z.number().finite().optional(),
    nat_tolerance: z.number().finite().min(0).optional(),
    text_answers: z.array(z.string().min(1).max(500)).max(50).optional(),
    case_sensitive: z.boolean().optional(),
    bonus: z.number().finite().gt(0).max(100).optional(),
  }).default({}),
  reason: z.string().trim().min(3).max(2000),
});

const objectionCreateSchema = z.object({
  attemptId: uuid.optional().nullable(),
  questionId: uuid,
  studentId: uuid.optional(), // staff only
  claimText: z.string().trim().min(5).max(3000),
  evidenceUrl: z.string().trim().max(2000).url().refine(
    (u) => /^https?:\/\//i.test(u),
    { message: 'Evidence URL must start with http:// or https://.' }
  ).optional().nullable(),
});

const objectionReviewSchema = z.object({
  status: z.enum(['under_review', 'accepted', 'rejected', 'resolved']),
  reviewerNote: z.string().trim().max(2000).optional().nullable(),
  committeeDecision: z.string().trim().max(2000).optional().nullable(),
});

const reevalCreateSchema = z.object({
  attemptId: uuid,
  studentId: uuid.optional(), // staff only
  questionId: uuid.optional().nullable(),
  reason: z.string().trim().min(5).max(3000),
});

const reevalResolveSchema = z.object({
  status: z.enum(['assigned', 'completed', 'rejected']),
  newMarks: z.number().finite().min(-1000).max(10000).optional().nullable(),
  decisionNote: z.string().trim().max(2000).optional().nullable(),
});

// ── Internal DB helpers ─────────────────────────────────────────────────────

interface AssignmentMeta {
  id: string;
  org_id: string;
  title: string;
  test_id: string;
  batch_id: string | null;
  academic_year_id: string | null;
  semester_id: string | null;
  subject_id: string | null;
  department_id: string | null;
  passing_marks: string | null;
  subject_credits: string | null;
  subject_code: string | null;
  subject_name: string | null;
  batch_name: string | null;
  department_name: string | null;
  semester_label: string | null;
  academic_year_name: string | null;
}

async function loadAssignmentMeta(db: Db, orgId: string, assignmentId: string): Promise<AssignmentMeta | null> {
  const { rows } = await db.query<AssignmentMeta>(
    `select a.id, a.org_id, a.title, a.test_id, a.batch_id, a.academic_year_id,
            a.semester_id, a.subject_id, a.department_id, a.passing_marks,
            s.credits as subject_credits, s.code as subject_code, s.name as subject_name,
            b.name as batch_name, d.name as department_name,
            sem.label as semester_label, ay.name as academic_year_name
       from campus.assignments a
       left join campus.subjects s on s.id = a.subject_id and s.org_id = a.org_id
       left join campus.batches b on b.id = a.batch_id and b.org_id = a.org_id
       left join campus.departments d on d.id = a.department_id and d.org_id = a.org_id
       left join campus.semesters sem on sem.id = a.semester_id and sem.org_id = a.org_id
       left join campus.academic_years ay on ay.id = a.academic_year_id and ay.org_id = a.org_id
      where a.id = $1 and a.org_id = $2`,
    [assignmentId, orgId]
  );
  return rows[0] ?? null;
}

async function peopleMap(orgId: string, userIds: string[]) {
  const unique = [...new Set(userIds.filter(Boolean))];
  if (unique.length === 0) return new Map<string, { name: string | null; email: string; rollNumber: string | null; registrationNumber: string | null }>();
  return asSystem(async (db) => {
    const { rows } = await db.query<{
      id: string;
      full_name: string | null;
      email: string;
      roll_number: string | null;
      registration_number: string | null;
    }>(
      `select u.id, u.full_name, u.email, m.roll_number, m.registration_number
         from public.users u
         left join campus.org_memberships m on m.org_id = $1 and m.user_id = u.id
        where u.id = any($2::uuid[])`,
      [orgId, unique]
    );
    return new Map(rows.map((r) => [r.id, {
      name: r.full_name,
      email: r.email,
      rollNumber: r.roll_number,
      registrationNumber: r.registration_number,
    }]));
  });
}

async function loadScale(orgId: string, requestedScaleId?: string): Promise<{ id: string | null; name: string; bands: GradeBand[] }> {
  return asSystem(async (db) => {
    if (requestedScaleId) {
      const { rows } = await db.query<{ id: string; name: string; bands: GradeBand[] }>(
        `select id, name, bands from campus.grade_scales where id = $1 and org_id = $2`,
        [requestedScaleId, orgId]
      );
      if (!rows[0]) throw notFound('Grade scale not found in this college.');
      return rows[0];
    }
    const { rows } = await db.query<{ id: string; name: string; bands: GradeBand[] }>(
      `select id, name, bands from campus.grade_scales
        where org_id = $1
        order by is_default desc, created_at asc
        limit 1`,
      [orgId]
    );
    if (rows[0]) return rows[0];
    return { id: null, name: 'Standard CBCS 10-Point (Default Fallback)', bands: DEFAULT_CBCS_BANDS };
  });
}

async function isOrgResultsActive(orgId: string): Promise<boolean> {
  const status = await asSystem(async (db) =>
    (await db.query<{ status: string }>(`select status from campus.organizations where id = $1`, [orgId])).rows[0]?.status
  );
  if (status !== 'active') return false;
  const state = await getOrgModuleState(orgId, 'results');
  return state.enabled;
}

async function assertOrgResultsActive(orgId: string): Promise<void> {
  const status = await asSystem(async (db) =>
    (await db.query<{ status: string }>(`select status from campus.organizations where id = $1`, [orgId])).rows[0]?.status
  );
  if (status && status !== 'active') {
    throw forbidden(
      status === 'suspended'
        ? 'This college is suspended. Contact Forge to restore access.'
        : 'This college is archived.'
    );
  }
  const state = await getOrgModuleState(orgId, 'results');
  if (!state.enabled) {
    throw new HttpError(503, 'The Results module is currently disabled for this college.');
  }
}

async function assertGradesNotLocked(orgId: string, assignmentId: string): Promise<void> {
  const locked = await asSystem(async (db) =>
    (await db.query<{ grade_locked: boolean }>(
      `select grade_locked from campus.assignment_eval_policies where org_id = $1 and assignment_id = $2`,
      [orgId, assignmentId]
    )).rows[0]?.grade_locked === true
  );
  if (locked) {
    throw new HttpError(
      423,
      'Grades are locked for this assignment. Unlock with a reason before making changes.',
      undefined,
      'GRADES_LOCKED'
    );
  }
}

async function questionBelongsToAssignment(
  orgId: string,
  assignmentId: string,
  testId: string,
  questionId: string,
  attemptId?: string | null
): Promise<boolean> {
  return asSystem(async (db) => {
    const { rows } = await db.query<{ ok: boolean }>(
      `select exists (
         select 1 from public.test_questions where test_id = $1 and question_id = $2
       ) or exists (
         select 1 from public.test_attempt_questions taq
           join public.test_attempts ta on ta.id = taq.attempt_id
          where ta.assignment_id = $3 and ta.org_id = $4
            and ($5::uuid is null or ta.id = $5)
            and taq.question_id = $2
       ) as ok`,
      [testId, questionId, assignmentId, orgId, attemptId ?? null]
    );
    return rows[0]?.ok === true;
  });
}

async function recomputeStudentSemesterSummariesFrom(
  db: Db,
  orgId: string,
  studentId: string,
  fromSemesterId: string
): Promise<void> {
  const originSem = (await db.query<{ starts_on: string; number: number }>(
    `select starts_on, number from campus.semesters where id = $1 and org_id = $2`,
    [fromSemesterId, orgId]
  )).rows[0];
  if (!originSem) return;

  const affected = (await db.query<{ id: string; academic_year_id: string; starts_on: string; number: number }>(
    `select distinct s.id, s.academic_year_id, s.starts_on, s.number
       from campus.semesters s
       left join campus.semester_summaries ss
         on ss.org_id = s.org_id and ss.semester_id = s.id and ss.student_id = $2
      where s.org_id = $1
        and (s.id = $3 or (ss.id is not null and (s.starts_on > $4::date or (s.starts_on = $4::date and s.number >= $5))))
      order by s.starts_on asc, s.number asc`,
    [orgId, studentId, fromSemesterId, originSem.starts_on, originSem.number]
  )).rows;

  for (const sem of affected) {
    const stuSem = (await db.query<{
      assignment_id: string;
      subject_id: string | null;
      credits: string;
      grade_point: string;
      passed: boolean;
      is_absent: boolean;
      is_backlog: boolean;
      withheld: boolean;
      updated_at: string;
    }>(
      `select assignment_id, subject_id, credits, grade_point, passed, is_absent, is_backlog, withheld, updated_at
         from campus.result_records
        where org_id = $1 and student_id = $2 and semester_id = $3
        order by updated_at desc`,
      [orgId, studentId, sem.id]
    )).rows;

    const dedupSem = new Map<string, (typeof stuSem)[number]>();
    for (const r of stuSem) {
      const key = r.subject_id ? `sub:${r.subject_id}` : `asg:${r.assignment_id}`;
      if (!dedupSem.has(key)) dedupSem.set(key, r);
    }
    const semCourses = [...dedupSem.values()];
    const anyWithheld = semCourses.some((r) => r.withheld);
    const totalCredits = round2(semCourses.reduce((s, r) => s + Number(r.credits), 0));
    const earnedCredits = round2(
      semCourses.filter((r) => r.passed && !r.is_absent && !r.withheld).reduce((s, r) => s + Number(r.credits), 0)
    );
    const weightedPts = semCourses.reduce((s, r) => s + Number(r.credits) * Number(r.grade_point), 0);
    const sgpa = !anyWithheld && totalCredits > 0 ? round2(weightedPts / totalCredits) : null;
    const backlogs = semCourses.filter((r) => r.is_backlog).length;
    const status: 'pass' | 'backlog' | 'withheld' | 'pending' = anyWithheld
      ? 'withheld'
      : semCourses.length === 0
        ? 'pending'
        : backlogs > 0
          ? 'backlog'
          : 'pass';

    const stuAll = (await db.query<{
      assignment_id: string;
      subject_id: string | null;
      credits: string;
      grade_point: string;
    }>(
      `select rr.assignment_id, rr.subject_id, rr.credits, rr.grade_point
         from campus.result_records rr
         left join campus.semesters s on s.id = rr.semester_id and s.org_id = rr.org_id
        where rr.org_id = $1 and rr.student_id = $2 and not rr.withheld
          and (rr.semester_id = $3 or (s.starts_on <= $4::date))
        order by s.starts_on asc nulls last, s.number asc nulls last, rr.updated_at asc`,
      [orgId, studentId, sem.id, sem.starts_on]
    )).rows;
    const dedupAll = new Map<string, (typeof stuAll)[number]>();
    for (const r of stuAll) {
      const key = r.subject_id ? `sub:${r.subject_id}` : `asg:${r.assignment_id}`;
      dedupAll.set(key, r);
    }
    const allCourses = [...dedupAll.values()];
    const cumCredits = allCourses.reduce((s, r) => s + Number(r.credits), 0);
    const cumWeighted = allCourses.reduce((s, r) => s + Number(r.credits) * Number(r.grade_point), 0);
    const cgpa = !anyWithheld && cumCredits > 0 ? round2(cumWeighted / cumCredits) : null;

    await db.query(
      `update campus.semester_summaries
          set total_credits = $4,
              earned_credits = $5,
              sgpa = $6,
              cgpa = $7,
              backlogs = $8,
              status = $9,
              computed_at = now()
        where org_id = $1 and student_id = $2 and semester_id = $3`,
      [orgId, studentId, sem.id, totalCredits, earnedCredits, sgpa, cgpa, backlogs, status]
    );
  }
}

async function computeAssignmentResults(params: {
  orgId: string;
  actorId: string;
  assignmentId: string;
  eventType: 'compute' | 'recompute' | 'rescore_amendment';
  gradeScaleId?: string;
  internalMaxMarks?: number;
  internalMarksByStudent?: Record<string, number>;
  credits?: number;
  reason?: string;
}) {
  const { orgId, actorId, assignmentId, eventType } = params;
  const meta = await asUser(actorId, (db) => loadAssignmentMeta(db, orgId, assignmentId));
  if (!meta) throw notFound('Assignment not found in this college.');
  await assertGradesNotLocked(orgId, assignmentId);

  const scale = await loadScale(orgId, params.gradeScaleId);

  const computed = await asSystem(async (db) => {
    const lockedPolicy = (await db.query<{ grade_locked: boolean }>(
      `select grade_locked from campus.assignment_eval_policies where org_id = $1 and assignment_id = $2 for share`,
      [orgId, assignmentId]
    )).rows[0];
    if (lockedPolicy?.grade_locked === true) {
      throw new HttpError(423, 'Grades are locked for this assignment. Unlock with a reason before making changes.', undefined, 'GRADES_LOCKED');
    }

    const targetRows = (await db.query<{ user_id: string }>(
      `select distinct user_id from campus.assignment_students($1)`,
      [assignmentId]
    )).rows;

    const attemptRows = (await db.query<{
      id: string;
      user_id: string;
      status: string;
      score: string | null;
      total_marks: string;
      answers: AnswerState[];
      submitted_at: string | null;
    }>(
      `select id, user_id, status, score, total_marks, answers, submitted_at
         from public.test_attempts
        where assignment_id = $1 and org_id = $2 and status = 'completed'
        order by submitted_at desc nulls last, created_at desc`,
      [assignmentId, orgId]
    )).rows;

    const amendments = (await db.query<AmendmentRow>(
      `select id, question_id, action, amended_key, reason, approved_by, created_at
         from campus.answer_key_amendments
        where org_id = $1 and assignment_id = $2
        order by created_at asc, id asc`,
      [orgId, assignmentId]
    )).rows;

    const reevalRows = (await db.query<{
      attempt_id: string;
      question_id: string | null;
      new_marks: string | null;
    }>(
      `select attempt_id, question_id, new_marks
         from campus.reevaluation_requests
        where org_id = $1 and assignment_id = $2 and status = 'completed' and new_marks is not null
        order by resolved_at asc nulls last, created_at asc`,
      [orgId, assignmentId]
    )).rows;

    const existingRecords = (await db.query<{
      id: string;
      student_id: string;
      internal_marks: string;
      credits: string;
      withheld: boolean;
      withheld_reason: string | null;
      version: number;
      published_at: string | null;
      internal_max_marks: string | null;
    }>(
      `select id, student_id, internal_marks, credits, withheld, withheld_reason, version, published_at, internal_max_marks
         from campus.result_records
        where org_id = $1 and assignment_id = $2
        for update`,
      [orgId, assignmentId]
    )).rows;
    const existingByStudent = new Map(existingRecords.map((r) => [r.student_id, r]));

    const studentSet = new Set<string>([
      ...targetRows.map((r) => r.user_id),
      ...attemptRows.map((a) => a.user_id),
      ...existingRecords.map((r) => r.student_id),
    ]);

    // Fetch immutable snapshots for all completed attempts in one query (read-only!)
    const attemptIds = attemptRows.map((a) => a.id);
    const snapshotsByAttempt = new Map<string, SnapshotQuestionRow[]>();
    if (attemptIds.length > 0) {
      const snapRows = (await db.query<SnapshotQuestionRow & { attempt_id: string }>(
        `select attempt_id, question_id, question_type, body, options, correct_options,
                nat_answer, nat_tolerance, marks, negative_marks, text_answers, judge_config,
                sort_order, section_name
           from public.test_attempt_questions
          where attempt_id = any($1::uuid[])
          order by sort_order asc`,
        [attemptIds]
      )).rows;
      for (const s of snapRows) {
        const list = snapshotsByAttempt.get(s.attempt_id) ?? [];
        list.push(s);
        snapshotsByAttempt.set(s.attempt_id, list);
      }
    }

    // Group completed reevals per attempt
    const reevalByAttemptQ = new Map<string, Map<string, number>>();
    const reevalFullByAttempt = new Map<string, number>();
    for (const rv of reevalRows) {
      const nm = Number(rv.new_marks);
      if (!Number.isFinite(nm)) continue;
      if (rv.question_id) {
        const qMap = reevalByAttemptQ.get(rv.attempt_id) ?? new Map<string, number>();
        qMap.set(rv.question_id, nm);
        reevalByAttemptQ.set(rv.attempt_id, qMap);
      } else {
        reevalFullByAttempt.set(rv.attempt_id, nm);
      }
    }

    // Derive fallback test max marks when a student is absent
    const fallbackMaxFromAttempts = attemptRows.length > 0
      ? Math.max(...attemptRows.map((a) => Number(a.total_marks) || 0))
      : 0;
    const testMaxRow = fallbackMaxFromAttempts > 0
      ? null
      : (await db.query<{ m: string }>(
          `select coalesce(sum(coalesce(tq.marks_override, q.marks)), 0) as m
             from public.test_questions tq
             join public.testseries_questions q on q.id = tq.question_id
            where tq.test_id = $1`,
          [meta.test_id]
        )).rows[0];
    const defaultExamMax = fallbackMaxFromAttempts > 0 ? fallbackMaxFromAttempts : Number(testMaxRow?.m ?? 0);

    // Check assignment publication status so already-published exams assign published_at
    const pubRow = (await db.query<{ status: string; published_at: string | null }>(
      `select status, published_at from campus.result_publications where org_id = $1 and assignment_id = $2`,
      [orgId, assignmentId]
    )).rows[0];
    const defaultPublishedAt = pubRow?.status === 'published' ? (pubRow.published_at ?? new Date().toISOString()) : null;

    // A student new to this recompute gets the maximum already used for the assignment.
    const storedMaxes = existingRecords.filter((r) => r.internal_max_marks !== null).map((r) => Number(r.internal_max_marks));
    const assignmentInternalMax = storedMaxes.length > 0 ? Math.max(...storedMaxes) : 0;
    const passingMarks = meta.passing_marks !== null ? Number(meta.passing_marks) : null;
    const defaultCredits = params.credits ?? (meta.subject_credits !== null ? Number(meta.subject_credits) : 0);

    interface PreparedEntry {
      internalMaxMarks: number;
      studentId: string;
      attemptId: string | null;
      internalMarks: number;
      finalMarks: number;
      totalMarks: number;
      maxMarks: number;
      percent: number;
      letterGrade: string;
      gradePoint: number;
      credits: number;
      passed: boolean;
      isAbsent: boolean;
      isBacklog: boolean;
      withheld: boolean;
      withheldReason: string | null;
      publishedAt: string | null;
      nextVersion: number;
      eventType: 'compute' | 'recompute' | 'rescore_amendment';
      existingId: string | null;
    }

    const attemptsByStudent = new Map<string, typeof attemptRows>();
    for (const a of attemptRows) {
      const list = attemptsByStudent.get(a.user_id) ?? [];
      list.push(a);
      attemptsByStudent.set(a.user_id, list);
    }

    const prepared: PreparedEntry[] = [];
    for (const studentId of studentSet) {
      const existing = existingByStudent.get(studentId);
      const stuAttempts = attemptsByStudent.get(studentId) ?? [];
      const internalMarks = params.internalMarksByStudent?.[studentId] !== undefined
        ? round2(params.internalMarksByStudent[studentId])
        : (existing ? Number(existing.internal_marks) : 0);
      const credits = params.credits !== undefined
        ? round2(params.credits)
        : (existing && Number(existing.credits) > 0 ? Number(existing.credits) : defaultCredits);

      let bestAttemptId: string | null = null;
      let finalMarks = 0;
      let examMax = defaultExamMax;
      let isAbsent = true;

      if (stuAttempts.length > 0) {
        isAbsent = false;
        let bestScore = -Infinity;
        for (const a of stuAttempts) {
          const snap = snapshotsByAttempt.get(a.id) ?? [];
          let candidateScore = Number(a.score ?? 0);
          let candidateMax = Number(a.total_marks ?? defaultExamMax);
          const fullReeval = reevalFullByAttempt.get(a.id);

          if (fullReeval !== undefined) {
            const droppedSet = new Set(
              amendments.filter((am) => am.action === 'withdraw_drop_total').map((am) => am.question_id)
            );
            const bonusTotal = amendments
              .filter((am) => am.action === 'bonus_marks' && !droppedSet.has(am.question_id))
              .reduce((s, am) => s + Math.max(0, Number(am.amended_key?.bonus ?? 0) || 0), 0);
            const minBound = snap.length > 0
              ? -snap
                  .filter((q) => !droppedSet.has(q.question_id))
                  .reduce((s, q) => s + Math.abs(Number(q.negative_marks) || 0), 0)
              : 0;
            const maxBase = snap.length > 0
              ? snap
                  .filter((q) => !droppedSet.has(q.question_id))
                  .reduce((s, q) => s + (Number(q.marks) || 0), 0)
              : candidateMax;
            const maxBound = maxBase + bonusTotal;
            candidateScore = Math.max(minBound, Math.min(maxBound, fullReeval));
            candidateMax = maxBase;
          } else if (snap.length > 0 && (amendments.length > 0 || reevalByAttemptQ.has(a.id))) {
            const rescored = scoreSnapshotWithAmendments(
              snap,
              Array.isArray(a.answers) ? a.answers : [],
              amendments,
              reevalByAttemptQ.get(a.id)
            );
            candidateScore = rescored.finalMarks;
            candidateMax = rescored.maxMarks;
          } else if (a.score === null && snap.length > 0) {
            const scored = scoreSnapshotWithAmendments(snap, Array.isArray(a.answers) ? a.answers : [], amendments);
            candidateScore = scored.finalMarks;
            candidateMax = scored.maxMarks;
          }

          if (candidateScore > bestScore) {
            bestScore = candidateScore;
            bestAttemptId = a.id;
            finalMarks = round2(candidateScore);
            examMax = round2(candidateMax);
          }
        }
      }

      const totalMarks = round2(internalMarks + finalMarks);
      const internalMaxMarks = params.internalMaxMarks
        ?? (existing && existing.internal_max_marks !== null ? Number(existing.internal_max_marks) : assignmentInternalMax);
      const maxMarks = round2(examMax + internalMaxMarks);
      const percent = maxMarks > 0 ? round2((totalMarks / maxMarks) * 100) : 0;

      let letterGrade = 'AB';
      let gradePoint = 0;
      let passed = false;

      if (!isAbsent) {
        const band = mapPercentToBand(percent, scale.bands);
        letterGrade = band.grade;
        gradePoint = round2(band.gradePoint);
        passed = band.pass && (passingMarks === null || totalMarks >= passingMarks - 1e-9);
        if (!passed && band.pass) {
          // Failed assignment passing_marks threshold despite grade band
          const failBand = [...scale.bands].sort((a, b) => a.minPercent - b.minPercent).find((b) => !b.pass);
          if (failBand) {
            letterGrade = failBand.grade;
            gradePoint = round2(failBand.gradePoint);
          }
        }
      }

      const isBacklog = !passed;
      const nextVersion = existing ? existing.version + 1 : 1;
      const rowEvent = eventType === 'rescore_amendment'
        ? 'rescore_amendment'
        : existing ? 'recompute' : 'compute';

      prepared.push({
        internalMaxMarks,
        studentId,
        attemptId: bestAttemptId,
        internalMarks,
        finalMarks,
        totalMarks,
        maxMarks,
        percent,
        letterGrade,
        gradePoint,
        credits,
        passed,
        isAbsent,
        isBacklog,
        withheld: existing?.withheld ?? false,
        withheldReason: existing?.withheld_reason ?? null,
        publishedAt: existing?.published_at ?? defaultPublishedAt,
        nextVersion,
        eventType: rowEvent,
        existingId: existing?.id ?? null,
      });
    }

    const rankMap = computeRanksAndPercentiles(prepared);
    const saved: Array<{
      id: string;
      studentId: string;
      totalMarks: number;
      maxMarks: number;
      percent: number;
      letterGrade: string;
      gradePoint: number;
      passed: boolean;
      isAbsent: boolean;
      isBacklog: boolean;
      withheld: boolean;
      rank: number | null;
      percentile: number | null;
      version: number;
    }> = [];

    for (const p of prepared) {
      const rp = rankMap.get(p.studentId) ?? { rank: null, percentile: null };
      const { rows } = await db.query<{ id: string; version: number }>(
        `insert into campus.result_records (
           org_id, assignment_id, student_id, academic_year_id, semester_id, subject_id, batch_id,
           attempt_id, grade_scale_id, internal_marks, final_marks, total_marks, max_marks,
           percent, letter_grade, grade_point, credits, passed, is_absent, is_backlog,
           withheld, withheld_reason, rank_in_cohort, percentile, version, published_at, internal_max_marks
         ) values (
           $1, $2, $3, $4, $5, $6, $7,
           $8, $9, $10, $11, $12, $13,
           $14, $15, $16, $17, $18, $19, $20,
           $21, $22, $23, $24, $25, $26, $27
         )
         on conflict (org_id, assignment_id, student_id) do update set
           academic_year_id = excluded.academic_year_id,
           semester_id      = excluded.semester_id,
           subject_id       = excluded.subject_id,
           batch_id         = excluded.batch_id,
           attempt_id       = excluded.attempt_id,
           grade_scale_id   = excluded.grade_scale_id,
           internal_marks   = excluded.internal_marks,
           final_marks      = excluded.final_marks,
           total_marks      = excluded.total_marks,
           max_marks        = excluded.max_marks,
           percent          = excluded.percent,
           letter_grade     = excluded.letter_grade,
           grade_point      = excluded.grade_point,
           credits          = excluded.credits,
           passed           = excluded.passed,
           is_absent        = excluded.is_absent,
           is_backlog       = excluded.is_backlog,
           rank_in_cohort   = excluded.rank_in_cohort,
           percentile       = excluded.percentile,
           internal_max_marks = excluded.internal_max_marks,
           version          = campus.result_records.version + 1,
           published_at     = coalesce(campus.result_records.published_at, excluded.published_at)
         returning id, version`,
        [
          orgId, assignmentId, p.studentId, meta.academic_year_id, meta.semester_id, meta.subject_id, meta.batch_id,
          p.attemptId, scale.id, p.internalMarks, p.finalMarks, p.totalMarks, p.maxMarks,
          p.percent, p.letterGrade, p.gradePoint, p.credits, p.passed, p.isAbsent, p.isBacklog,
          p.withheld, p.withheldReason, rp.rank, rp.percentile, p.nextVersion, p.publishedAt, p.internalMaxMarks,
        ]
      );
      const recordId = rows[0].id;
      const savedVersion = rows[0].version;

      await db.query(
        `insert into campus.result_history (
           org_id, result_record_id, assignment_id, student_id, version, event_type, snapshot, reason, actor_id
         ) values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)`,
        [
          orgId,
          recordId,
          assignmentId,
          p.studentId,
          savedVersion,
          p.eventType,
          JSON.stringify({
            internalMarks: p.internalMarks,
            finalMarks: p.finalMarks,
            totalMarks: p.totalMarks,
            maxMarks: p.maxMarks,
            percent: p.percent,
            letterGrade: p.letterGrade,
            gradePoint: p.gradePoint,
            credits: p.credits,
            passed: p.passed,
            isAbsent: p.isAbsent,
            isBacklog: p.isBacklog,
            withheld: p.withheld,
            rankInCohort: rp.rank,
            percentile: rp.percentile,
            amendmentsApplied: amendments.length,
            gradeScaleName: scale.name,
          }),
          params.reason ?? (eventType === 'rescore_amendment'
            ? `Rescored with ${amendments.length} key amendment(s)`
            : `Computed using ${scale.name}`),
          actorId,
        ]
      );

      saved.push({
        id: recordId,
        studentId: p.studentId,
        totalMarks: p.totalMarks,
        maxMarks: p.maxMarks,
        percent: p.percent,
        letterGrade: p.letterGrade,
        gradePoint: p.gradePoint,
        passed: p.passed,
        isAbsent: p.isAbsent,
        isBacklog: p.isBacklog,
        withheld: p.withheld,
        rank: rp.rank,
        percentile: rp.percentile,
        version: savedVersion,
      });
    }

    return { saved, amendmentsApplied: amendments.length };
  });

  return {
    assignmentId,
    assignmentTitle: meta.title,
    gradeScale: { id: scale.id, name: scale.name },
    amendmentsApplied: computed.amendmentsApplied,
    count: computed.saved.length,
    records: computed.saved,
  };
}

async function buildMarksheetData(orgId: string, studentId: string, semesterId: string, studentOnlyPublished: boolean) {
  return asSystem(async (db) => {
    const orgRow = (await db.query<{ name: string }>(`select name from campus.organizations where id = $1`, [orgId])).rows[0];
    if (!orgRow) throw notFound('College not found.');

    const semRow = (await db.query<{ id: string; label: string; academic_year_id: string; academic_year_name: string; starts_on: string }>(
      `select s.id, s.label, s.academic_year_id, ay.name as academic_year_name, s.starts_on
         from campus.semesters s
         join campus.academic_years ay on ay.id = s.academic_year_id and ay.org_id = s.org_id
        where s.id = $1 and s.org_id = $2`,
      [semesterId, orgId]
    )).rows[0];
    if (!semRow) throw notFound('Semester not found in this college.');

    const personRow = (await db.query<{
      full_name: string | null;
      email: string;
      roll_number: string | null;
      registration_number: string | null;
      department_name: string | null;
    }>(
      `select u.full_name, u.email, m.roll_number, m.registration_number, d.name as department_name
         from public.users u
         inner join campus.org_memberships m on m.org_id = $1 and m.user_id = u.id
         left join campus.departments d on d.id = m.department_id and d.org_id = m.org_id
        where u.id = $2`,
      [orgId, studentId]
    )).rows[0];
    if (!personRow) throw notFound('Student not found in this college.');

    const summaryRow = (await db.query<{
      total_credits: string;
      earned_credits: string;
      sgpa: string | null;
      cgpa: string | null;
      backlogs: number;
      status: string;
      computed_at: string;
    }>(
      `select total_credits, earned_credits, sgpa, cgpa, backlogs, status, computed_at
         from campus.semester_summaries
        where org_id = $1 and student_id = $2 and semester_id = $3`,
      [orgId, studentId, semesterId]
    )).rows[0];

    const recordRows = (await db.query<{
      id: string;
      assignment_id: string;
      assignment_title: string;
      subject_code: string | null;
      subject_name: string | null;
      internal_marks: string;
      final_marks: string;
      total_marks: string;
      max_marks: string;
      percent: string;
      credits: string;
      letter_grade: string | null;
      grade_point: string;
      passed: boolean;
      is_absent: boolean;
      is_backlog: boolean;
      withheld: boolean;
      withheld_reason: string | null;
      rank_in_cohort: number | null;
      percentile: string | null;
      version: number;
      published_at: string | null;
    }>(
      `select rr.id, rr.assignment_id, a.title as assignment_title,
              s.code as subject_code, s.name as subject_name,
              rr.internal_marks, rr.final_marks, rr.total_marks, rr.max_marks,
              rr.percent, rr.credits, rr.letter_grade, rr.grade_point,
              rr.passed, rr.is_absent, rr.is_backlog, rr.withheld, rr.withheld_reason,
              rr.rank_in_cohort, rr.percentile, rr.version, rr.published_at
         from campus.result_records rr
         join campus.assignments a on a.id = rr.assignment_id and a.org_id = rr.org_id
         left join campus.subjects s on s.id = rr.subject_id and s.org_id = rr.org_id
        where rr.org_id = $1 and rr.student_id = $2 and rr.semester_id = $3
          ${studentOnlyPublished ? 'and rr.published_at is not null and not rr.withheld' : ''}
        order by coalesce(s.code, a.title) asc`,
      [orgId, studentId, semesterId]
    )).rows;

    let useStoredSummary = Boolean(summaryRow);
    let computedSgpa: number | null = null;
    let computedCgpa: number | null = null;

    if (studentOnlyPublished) {
      if (summaryRow?.status === 'withheld') {
        throw forbidden('This semester marksheet is currently withheld.');
      }
      if (recordRows.length === 0) {
        throw notFound('No published results are available for this semester.');
      }
      const hiddenCheck = (await db.query<{ has_hidden: boolean }>(
        `select exists (
           select 1 from campus.result_records
            where org_id = $1 and student_id = $2 and semester_id = $3
              and (published_at is null or withheld)
         ) as has_hidden`,
        [orgId, studentId, semesterId]
      )).rows[0];
      if (hiddenCheck?.has_hidden) {
        useStoredSummary = false;
      }
    }

    if (!useStoredSummary && recordRows.length > 0) {
      const pubTotalCredits = round2(recordRows.reduce((s, r) => s + Number(r.credits), 0));
      const pubWeighted = recordRows.reduce((s, r) => s + Number(r.credits) * Number(r.grade_point), 0);
      computedSgpa = pubTotalCredits > 0 ? round2(pubWeighted / pubTotalCredits) : null;
      const cumRows = (await db.query<{
        assignment_id: string;
        subject_id: string | null;
        credits: string;
        grade_point: string;
      }>(
        `select rr.assignment_id, rr.subject_id, rr.credits, rr.grade_point
           from campus.result_records rr
           left join campus.semesters s on s.id = rr.semester_id and s.org_id = rr.org_id
          where rr.org_id = $1 and rr.student_id = $2
            ${studentOnlyPublished ? 'and rr.published_at is not null and not rr.withheld' : 'and not rr.withheld'}
            and (rr.semester_id = $3 or (s.starts_on <= $4::date))
          order by s.starts_on asc nulls last, s.number asc nulls last, rr.updated_at asc`,
        [orgId, studentId, semesterId, semRow.starts_on]
      )).rows;
      const dedupCum = new Map<string, (typeof cumRows)[number]>();
      for (const r of cumRows) {
        dedupCum.set(r.subject_id ? `sub:${r.subject_id}` : `asg:${r.assignment_id}`, r);
      }
      const cumCourses = [...dedupCum.values()];
      const cumCredits = cumCourses.reduce((s, r) => s + Number(r.credits), 0);
      const cumWeighted = cumCourses.reduce((s, r) => s + Number(r.credits) * Number(r.grade_point), 0);
      computedCgpa = cumCredits > 0 ? round2(cumWeighted / cumCredits) : null;
    }

    const totalCredits = useStoredSummary && summaryRow
      ? Number(summaryRow.total_credits)
      : round2(recordRows.reduce((s, r) => s + Number(r.credits), 0));
    const earnedCredits = useStoredSummary && summaryRow
      ? Number(summaryRow.earned_credits)
      : round2(recordRows.filter((r) => r.passed && !r.is_absent && !r.withheld).reduce((s, r) => s + Number(r.credits), 0));
    const backlogs = useStoredSummary && summaryRow
      ? summaryRow.backlogs
      : recordRows.filter((r) => r.is_backlog).length;
    const status = useStoredSummary && summaryRow
      ? summaryRow.status
      : (recordRows.some((r) => r.withheld) ? 'withheld' : recordRows.length === 0 ? 'pending' : backlogs > 0 ? 'backlog' : 'pass');
    const sgpaOut = useStoredSummary && summaryRow
      ? (summaryRow.sgpa !== null && summaryRow.sgpa !== undefined ? Number(summaryRow.sgpa) : null)
      : computedSgpa;
    const cgpaOut = useStoredSummary && summaryRow
      ? (summaryRow.cgpa !== null && summaryRow.cgpa !== undefined ? Number(summaryRow.cgpa) : null)
      : computedCgpa;
    const maxVersion = recordRows.reduce((m, r) => Math.max(m, r.version), 0);
    const issuedAt = (useStoredSummary && summaryRow?.computed_at) || new Date().toISOString();
    const verificationCode = `MK-${crypto.createHash('sha256').update(`${orgId}:${studentId}:${semesterId}:v${maxVersion}`).digest('hex').slice(0, 10).toUpperCase()}`;

    return {
      orgId,
      orgName: orgRow.name,
      verificationCode,
      issuedAt,
      student: {
        id: studentId,
        name: personRow.full_name || personRow.email,
        email: personRow.email,
        rollNumber: personRow.roll_number,
        registrationNumber: personRow.registration_number,
        departmentName: personRow.department_name,
      },
      semester: {
        id: semRow.id,
        label: semRow.label,
        academicYearId: semRow.academic_year_id,
        academicYearName: semRow.academic_year_name,
      },
      summary: {
        totalCredits,
        earnedCredits,
        sgpa: sgpaOut,
        cgpa: cgpaOut,
        backlogs,
        status,
      },
      records: recordRows.map((r) => ({
        id: r.id,
        assignmentId: r.assignment_id,
        assignmentTitle: r.assignment_title,
        subjectCode: r.subject_code,
        subjectName: r.subject_name || r.assignment_title,
        internalMarks: Number(r.internal_marks),
        finalMarks: Number(r.final_marks),
        totalMarks: Number(r.total_marks),
        maxMarks: Number(r.max_marks),
        percent: Number(r.percent),
        credits: Number(r.credits),
        letterGrade: r.letter_grade,
        gradePoint: Number(r.grade_point),
        passed: r.passed,
        isAbsent: r.is_absent,
        isBacklog: r.is_backlog,
        withheld: r.withheld,
        withheldReason: studentOnlyPublished ? null : r.withheld_reason,
        rankInCohort: r.rank_in_cohort,
        percentile: r.percentile !== null ? Number(r.percentile) : null,
        version: r.version,
        publishedAt: r.published_at,
        statusLabel: r.withheld ? 'Withheld' : r.is_absent ? 'Absent' : r.passed ? 'Pass' : 'Backlog',
      })),
    };
  });
}

// ===========================================================================
// STAFF ROUTES (mounted at /campus/v1/orgs/:orgId/results)
// ===========================================================================

resultsRouter.get('/options', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdParam(req);
  await requireAnyPermission(userId, orgId, [...READ_PERMS]);

  const data = await asUser(userId, async (db) => {
    const [assignments, academicYears, semesters, subjects, batches, departments, gradeScales] = await Promise.all([
      db.query(
        `select a.id, a.title, a.status, a.batch_id as "batchId", a.academic_year_id as "academicYearId",
                a.semester_id as "semesterId", a.subject_id as "subjectId", a.department_id as "departmentId",
                a.passing_marks::float as "passingMarks", a.closes_at as "closesAt"
           from campus.assignments a
          where a.org_id = $1
          order by a.closes_at desc nulls last, a.created_at desc
          limit 200`,
        [orgId]
      ),
      db.query(
        `select id, name, is_current as "isCurrent", status
           from campus.academic_years where org_id = $1 order by starts_on desc`,
        [orgId]
      ),
      db.query(
        `select id, label, number, academic_year_id as "academicYearId", status
           from campus.semesters where org_id = $1 order by starts_on desc, number asc`,
        [orgId]
      ),
      db.query(
        `select id, code, name, credits::float as credits, department_id as "departmentId"
           from campus.subjects where org_id = $1 order by code asc`,
        [orgId]
      ),
      db.query(
        `select id, name, department_id as "departmentId"
           from campus.batches where org_id = $1 order by name asc`,
        [orgId]
      ),
      db.query(
        `select id, name, code from campus.departments where org_id = $1 order by name asc`,
        [orgId]
      ),
      db.query(
        `select id, name, is_default as "isDefault", bands, created_at as "createdAt", updated_at as "updatedAt"
           from campus.grade_scales where org_id = $1 order by is_default desc, name asc`,
        [orgId]
      ),
    ]);
    return {
      assignments: assignments.rows,
      academicYears: academicYears.rows,
      semesters: semesters.rows,
      subjects: subjects.rows,
      batches: batches.rows,
      departments: departments.rows,
      gradeScales: gradeScales.rows,
    };
  });

  const students = await asSystem(async (db) => (await db.query<{
    id: string;
    name: string | null;
    email: string;
    rollNumber: string | null;
  }>(
    `select u.id, u.full_name as name, u.email, m.roll_number as "rollNumber"
       from campus.org_memberships m
       join public.users u on u.id = m.user_id
      where m.org_id = $1 and m.role = 'student'
      order by m.roll_number asc nulls last, u.full_name asc nulls last
      limit 500`,
    [orgId]
  )).rows);

  res.json({ ...data, students });
});

// ── Grade Scales CRUD (H5.01, H5.02, H3.03) ─────────────────────────────────

resultsRouter.get('/grade-scales', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdParam(req);
  await requireAnyPermission(userId, orgId, [...READ_PERMS]);

  const rows = await asUser(userId, async (db) => (await db.query(
    `select id, org_id as "orgId", name, is_default as "isDefault", bands,
            created_at as "createdAt", updated_at as "updatedAt"
       from campus.grade_scales
      where org_id = $1
      order by is_default desc, name asc`,
    [orgId]
  )).rows);

  res.json(rows);
});

resultsRouter.post('/grade-scales', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdParam(req);
  await requireAnyPermission(userId, orgId, [...SCALE_WRITE_PERMS]);
  const body = gradeScaleCreateSchema.parse(req.body ?? {});

  const row = await asUser(userId, async (db) => {
    if (body.isDefault) {
      await db.query(`update campus.grade_scales set is_default = false where org_id = $1 and is_default`, [orgId]);
    }
    try {
      const { rows } = await db.query(
        `insert into campus.grade_scales (org_id, name, is_default, bands)
         values ($1, $2, $3, $4::jsonb)
         returning id, org_id as "orgId", name, is_default as "isDefault", bands,
                   created_at as "createdAt", updated_at as "updatedAt"`,
        [orgId, body.name, body.isDefault, JSON.stringify(body.bands)]
      );
      return rows[0];
    } catch (err: unknown) {
      if ((err as { code?: string }).code === '23505') {
        throw conflict('A grade scale with this name already exists.');
      }
      throw err;
    }
  });

  res.status(201).json(row);
});

resultsRouter.patch('/grade-scales/:scaleId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdParam(req);
  const scaleId = uuid.parse(req.params.scaleId);
  await requireAnyPermission(userId, orgId, [...SCALE_WRITE_PERMS]);
  const body = gradeScalePatchSchema.parse(req.body ?? {});

  const row = await asUser(userId, async (db) => {
    const existing = (await db.query<{ id: string }>(
      `select id from campus.grade_scales where id = $1 and org_id = $2`,
      [scaleId, orgId]
    )).rows[0];
    if (!existing) throw notFound('Grade scale not found.');

    if (body.isDefault === true) {
      await db.query(`update campus.grade_scales set is_default = false where org_id = $1 and is_default and id <> $2`, [orgId, scaleId]);
    }

    const sets: string[] = [];
    const vals: unknown[] = [];
    if (body.name !== undefined) {
      vals.push(body.name);
      sets.push(`name = $${vals.length}`);
    }
    if (body.isDefault !== undefined) {
      vals.push(body.isDefault);
      sets.push(`is_default = $${vals.length}`);
    }
    if (body.bands !== undefined) {
      vals.push(JSON.stringify(body.bands));
      sets.push(`bands = $${vals.length}::jsonb`);
    }
    if (sets.length === 0) throw badRequest('No fields provided to update.');

    vals.push(scaleId, orgId);
    try {
      const { rows } = await db.query(
        `update campus.grade_scales
            set ${sets.join(', ')}
          where id = $${vals.length - 1} and org_id = $${vals.length}
          returning id, org_id as "orgId", name, is_default as "isDefault", bands,
                    created_at as "createdAt", updated_at as "updatedAt"`,
        vals
      );
      return rows[0];
    } catch (err: unknown) {
      if ((err as { code?: string }).code === '23505') {
        throw conflict('A grade scale with this name already exists.');
      }
      throw err;
    }
  });

  res.json(row);
});

// ── Compute & Query Results (H3.01-H3.11, H3.14, H5.03, H5.04) ─────────────

resultsRouter.post('/assignments/:assignmentId/compute', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdParam(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...GRADE_PERMS]);
  const body = computeResultsSchema.parse(req.body ?? {});

  const result = await computeAssignmentResults({
    orgId,
    actorId: userId,
    assignmentId,
    eventType: 'compute',
    gradeScaleId: body.gradeScaleId,
    internalMaxMarks: body.internalMaxMarks,
    internalMarksByStudent: body.internalMarksByStudent,
    credits: body.credits,
    reason: body.reason,
  });

  res.json(result);
});

resultsRouter.get('/assignments/:assignmentId/summary', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdParam(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...READ_PERMS]);

  const meta = await asUser(userId, (db) => loadAssignmentMeta(db, orgId, assignmentId));
  if (!meta) throw notFound('Assignment not found in this college.');

  const data = await asUser(userId, async (db) => {
    const records = (await db.query<{
      id: string;
      student_id: string;
      internal_marks: string;
      final_marks: string;
      total_marks: string;
      max_marks: string;
      percent: string;
      letter_grade: string | null;
      grade_point: string;
      credits: string;
      passed: boolean;
      is_absent: boolean;
      is_backlog: boolean;
      withheld: boolean;
      withheld_reason: string | null;
      rank_in_cohort: number | null;
      percentile: string | null;
      version: number;
      published_at: string | null;
      attempt_id: string | null;
    }>(
      `select id, student_id, internal_marks, final_marks, total_marks, max_marks,
              percent, letter_grade, grade_point, credits, passed, is_absent,
              is_backlog, withheld, withheld_reason, rank_in_cohort, percentile,
              version, published_at, attempt_id
         from campus.result_records
        where org_id = $1 and assignment_id = $2
        order by rank_in_cohort asc nulls last, percent desc`,
      [orgId, assignmentId]
    )).rows;

    const publication = (await db.query(
      `select id, status, scheduled_for as "scheduledFor", published_at as "publishedAt",
              published_by as "publishedBy", visibility_note as "visibilityNote", updated_at as "updatedAt"
         from campus.result_publications
        where org_id = $1 and assignment_id = $2`,
      [orgId, assignmentId]
    )).rows[0] ?? null;

    return { records, publication };
  });

  const people = await peopleMap(orgId, data.records.map((r) => r.student_id));
  const formatted = data.records.map((r) => {
    const p = people.get(r.student_id);
    return {
      id: r.id,
      studentId: r.student_id,
      studentName: p?.name ?? p?.email ?? r.student_id,
      email: p?.email ?? null,
      rollNumber: p?.rollNumber ?? null,
      attemptId: r.attempt_id,
      internalMarks: Number(r.internal_marks),
      finalMarks: Number(r.final_marks),
      totalMarks: Number(r.total_marks),
      maxMarks: Number(r.max_marks),
      percent: Number(r.percent),
      letterGrade: r.letter_grade,
      gradePoint: Number(r.grade_point),
      credits: Number(r.credits),
      passed: r.passed,
      isAbsent: r.is_absent,
      isBacklog: r.is_backlog,
      withheld: r.withheld,
      withheldReason: r.withheld_reason,
      rankInCohort: r.rank_in_cohort,
      percentile: r.percentile !== null ? Number(r.percentile) : null,
      version: r.version,
      publishedAt: r.published_at,
    };
  });

  const present = formatted.filter((r) => !r.isAbsent);
  const avg = present.length ? round2(present.reduce((s, r) => s + r.percent, 0) / present.length) : null;
  const toppers = formatted.filter((r) => !r.isAbsent && !r.withheld).slice(0, 5);
  const gradeDistribution: Record<string, number> = {};
  for (const r of formatted) {
    const g = r.letterGrade ?? 'NA';
    gradeDistribution[g] = (gradeDistribution[g] ?? 0) + 1;
  }

  res.json({
    assignment: {
      id: meta.id,
      title: meta.title,
      batchName: meta.batch_name,
      subjectCode: meta.subject_code,
      subjectName: meta.subject_name,
      semesterLabel: meta.semester_label,
      academicYearName: meta.academic_year_name,
      passingMarks: meta.passing_marks !== null ? Number(meta.passing_marks) : null,
    },
    publication: data.publication,
    stats: {
      totalStudents: formatted.length,
      present: present.length,
      absent: formatted.filter((r) => r.isAbsent).length,
      passed: formatted.filter((r) => r.passed).length,
      backlogs: formatted.filter((r) => r.isBacklog).length,
      withheld: formatted.filter((r) => r.withheld).length,
      averagePercent: avg,
      highestPercent: present.length ? Math.max(...present.map((r) => r.percent)) : null,
      lowestPercent: present.length ? Math.min(...present.map((r) => r.percent)) : null,
      gradeDistribution,
    },
    toppers,
    records: formatted,
  });
});

resultsRouter.get('/cohort', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdParam(req);
  await requireAnyPermission(userId, orgId, [...READ_PERMS]);

  const query = z.object({
    assignmentId: uuid.optional(),
    subjectId: uuid.optional(),
    batchId: uuid.optional(),
    departmentId: uuid.optional(),
    semesterId: uuid.optional(),
    academicYearId: uuid.optional(),
    onlyBacklogs: z.enum(['true', 'false']).optional(),
    onlyWithheld: z.enum(['true', 'false']).optional(),
    onlyAbsent: z.enum(['true', 'false']).optional(),
    search: z.string().trim().max(120).optional(),
  }).parse(req.query);

  const rows = await asUser(userId, async (db) => {
    const wheres: string[] = ['rr.org_id = $1'];
    const vals: unknown[] = [orgId];

    if (query.assignmentId) { vals.push(query.assignmentId); wheres.push(`rr.assignment_id = $${vals.length}`); }
    if (query.subjectId) { vals.push(query.subjectId); wheres.push(`rr.subject_id = $${vals.length}`); }
    if (query.batchId) { vals.push(query.batchId); wheres.push(`rr.batch_id = $${vals.length}`); }
    if (query.departmentId) { vals.push(query.departmentId); wheres.push(`a.department_id = $${vals.length}`); }
    if (query.semesterId) { vals.push(query.semesterId); wheres.push(`rr.semester_id = $${vals.length}`); }
    if (query.academicYearId) { vals.push(query.academicYearId); wheres.push(`rr.academic_year_id = $${vals.length}`); }
    if (query.onlyBacklogs === 'true') wheres.push('rr.is_backlog = true');
    if (query.onlyWithheld === 'true') wheres.push('rr.withheld = true');
    if (query.onlyAbsent === 'true') wheres.push('rr.is_absent = true');

    const { rows } = await db.query<{
      id: string;
      assignment_id: string;
      assignment_title: string;
      student_id: string;
      subject_code: string | null;
      subject_name: string | null;
      batch_name: string | null;
      semester_label: string | null;
      department_name: string | null;
      internal_marks: string;
      final_marks: string;
      total_marks: string;
      max_marks: string;
      percent: string;
      letter_grade: string | null;
      grade_point: string;
      credits: string;
      passed: boolean;
      is_absent: boolean;
      is_backlog: boolean;
      withheld: boolean;
      withheld_reason: string | null;
      rank_in_cohort: number | null;
      percentile: string | null;
      version: number;
      published_at: string | null;
    }>(
      `select rr.id, rr.assignment_id, a.title as assignment_title, rr.student_id,
              s.code as subject_code, s.name as subject_name,
              b.name as batch_name, sem.label as semester_label, d.name as department_name,
              rr.internal_marks, rr.final_marks, rr.total_marks, rr.max_marks,
              rr.percent, rr.letter_grade, rr.grade_point, rr.credits,
              rr.passed, rr.is_absent, rr.is_backlog, rr.withheld, rr.withheld_reason,
              rr.rank_in_cohort, rr.percentile, rr.version, rr.published_at
         from campus.result_records rr
         join campus.assignments a on a.id = rr.assignment_id and a.org_id = rr.org_id
         left join campus.subjects s on s.id = rr.subject_id and s.org_id = rr.org_id
         left join campus.batches b on b.id = rr.batch_id and b.org_id = rr.org_id
         left join campus.semesters sem on sem.id = rr.semester_id and sem.org_id = rr.org_id
         left join campus.departments d on d.id = a.department_id and d.org_id = rr.org_id
        where ${wheres.join(' and ')}
        order by rr.updated_at desc, rr.rank_in_cohort asc nulls last
        limit 500`,
      vals
    );
    return rows;
  });

  const people = await peopleMap(orgId, rows.map((r) => r.student_id));
  const needle = query.search?.toLowerCase();
  const mapped = rows
    .map((r) => {
      const p = people.get(r.student_id);
      return {
        id: r.id,
        assignmentId: r.assignment_id,
        assignmentTitle: r.assignment_title,
        studentId: r.student_id,
        studentName: p?.name ?? p?.email ?? r.student_id,
        rollNumber: p?.rollNumber ?? null,
        subjectCode: r.subject_code,
        subjectName: r.subject_name,
        batchName: r.batch_name,
        semesterLabel: r.semester_label,
        departmentName: r.department_name,
        internalMarks: Number(r.internal_marks),
        finalMarks: Number(r.final_marks),
        totalMarks: Number(r.total_marks),
        maxMarks: Number(r.max_marks),
        percent: Number(r.percent),
        letterGrade: r.letter_grade,
        gradePoint: Number(r.grade_point),
        credits: Number(r.credits),
        passed: r.passed,
        isAbsent: r.is_absent,
        isBacklog: r.is_backlog,
        withheld: r.withheld,
        withheldReason: r.withheld_reason,
        rankInCohort: r.rank_in_cohort,
        percentile: r.percentile !== null ? Number(r.percentile) : null,
        version: r.version,
        publishedAt: r.published_at,
      };
    })
    .filter((r) => !needle || [r.studentName, r.rollNumber, r.assignmentTitle, r.subjectCode, r.subjectName]
      .some((v) => (v ?? '').toLowerCase().includes(needle)));

  res.json(mapped);
});

// ── Semester Summaries: SGPA & CGPA (H3.04-H3.07) ──────────────────────────

resultsRouter.post('/semester-summaries/compute', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdParam(req);
  await requireAnyPermission(userId, orgId, [...GRADE_PERMS]);
  const body = computeSemesterSchema.parse(req.body ?? {});

  const result = await asSystem(async (db) => {
    const sem = (await db.query<{ id: string; academic_year_id: string; number: number; starts_on: string; label: string }>(
      `select id, academic_year_id, number, starts_on, label
         from campus.semesters where id = $1 and org_id = $2`,
      [body.semesterId, orgId]
    )).rows[0];
    if (!sem) throw notFound('Semester not found in this college.');

    // Identify target students from result_records in this semester (filtered optionally by batchId / studentIds)
    const wheres = ['rr.org_id = $1', 'rr.semester_id = $2'];
    const vals: unknown[] = [orgId, body.semesterId];
    if (body.batchId) { vals.push(body.batchId); wheres.push(`rr.batch_id = $${vals.length}`); }
    if (body.studentIds?.length) { vals.push(body.studentIds); wheres.push(`rr.student_id = any($${vals.length}::uuid[])`); }

    const semRecords = (await db.query<{
      student_id: string;
      assignment_id: string;
      subject_id: string | null;
      credits: string;
      grade_point: string;
      passed: boolean;
      is_absent: boolean;
      is_backlog: boolean;
      withheld: boolean;
      updated_at: string;
    }>(
      `select rr.student_id, rr.assignment_id, rr.subject_id, rr.credits, rr.grade_point,
              rr.passed, rr.is_absent, rr.is_backlog, rr.withheld, rr.updated_at
         from campus.result_records rr
        where ${wheres.join(' and ')}
        order by rr.updated_at desc`,
      vals
    )).rows;

    const studentIds = [...new Set([
      ...semRecords.map((r) => r.student_id),
      ...(body.studentIds ?? []),
    ])];

    if (studentIds.length === 0) return { semesterId: sem.id, semesterLabel: sem.label, count: 0, summaries: [] };

    // Load all records up to and including target semester (for CGPA)
    const allRecords = (await db.query<{
      student_id: string;
      semester_id: string;
      assignment_id: string;
      subject_id: string | null;
      credits: string;
      grade_point: string;
      passed: boolean;
      is_absent: boolean;
      withheld: boolean;
      sem_starts_on: string | null;
      sem_number: number | null;
      updated_at: string;
    }>(
      `select rr.student_id, rr.semester_id, rr.assignment_id, rr.subject_id, rr.credits,
              rr.grade_point, rr.passed, rr.is_absent, rr.withheld,
              s.starts_on as sem_starts_on, s.number as sem_number, rr.updated_at
         from campus.result_records rr
         left join campus.semesters s on s.id = rr.semester_id and s.org_id = rr.org_id
        where rr.org_id = $1 and rr.student_id = any($2::uuid[])
          and (rr.semester_id = $3 or (s.starts_on <= $4::date))
        order by s.starts_on asc nulls last, s.number asc nulls last, rr.updated_at asc`,
      [orgId, studentIds, body.semesterId, sem.starts_on]
    )).rows;

    const summaries = [];
    for (const studentId of studentIds) {
      const stuSem = semRecords.filter((r) => r.student_id === studentId);
      // Deduplicate by subject_id (latest wins) while preserving unlinked assignments
      const dedupSem = new Map<string, (typeof stuSem)[number]>();
      for (const r of stuSem) {
        const key = r.subject_id ? `sub:${r.subject_id}` : `asg:${r.assignment_id}`;
        if (!dedupSem.has(key)) dedupSem.set(key, r); // semRecords ordered updated_at DESC
      }
      const semCourses = [...dedupSem.values()];
      const anyWithheld = semCourses.some((r) => r.withheld);
      const totalCredits = round2(semCourses.reduce((s, r) => s + Number(r.credits), 0));
      const earnedCredits = round2(
        semCourses.filter((r) => r.passed && !r.is_absent && !r.withheld).reduce((s, r) => s + Number(r.credits), 0)
      );
      const weightedPts = semCourses.reduce((s, r) => s + Number(r.credits) * Number(r.grade_point), 0);
      const sgpa = !anyWithheld && totalCredits > 0 ? round2(weightedPts / totalCredits) : null;
      const backlogs = semCourses.filter((r) => r.is_backlog).length;
      const status: 'pass' | 'backlog' | 'withheld' | 'pending' = anyWithheld
        ? 'withheld'
        : semCourses.length === 0
          ? 'pending'
          : backlogs > 0
            ? 'backlog'
            : 'pass';

      // Cumulative CGPA deduplicating repeated subjects (latest non-withheld attempt wins)
      const stuAll = allRecords.filter((r) => r.student_id === studentId && !r.withheld);
      const dedupAll = new Map<string, (typeof stuAll)[number]>();
      for (const r of stuAll) {
        const key = r.subject_id ? `sub:${r.subject_id}` : `asg:${r.assignment_id}`;
        dedupAll.set(key, r); // ordered chronologically ASC so latest overwrites
      }
      const allCourses = [...dedupAll.values()];
      const cumCredits = allCourses.reduce((s, r) => s + Number(r.credits), 0);
      const cumWeighted = allCourses.reduce((s, r) => s + Number(r.credits) * Number(r.grade_point), 0);
      const cgpa = !anyWithheld && cumCredits > 0 ? round2(cumWeighted / cumCredits) : null;

      const { rows } = await db.query(
        `insert into campus.semester_summaries (
           org_id, student_id, academic_year_id, semester_id,
           total_credits, earned_credits, sgpa, cgpa, backlogs, status, computed_at
         ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now())
         on conflict (org_id, student_id, semester_id) do update set
           academic_year_id = excluded.academic_year_id,
           total_credits    = excluded.total_credits,
           earned_credits   = excluded.earned_credits,
           sgpa             = excluded.sgpa,
           cgpa             = excluded.cgpa,
           backlogs         = excluded.backlogs,
           status           = excluded.status,
           computed_at      = now()
         returning id, student_id as "studentId", semester_id as "semesterId",
                   academic_year_id as "academicYearId",
                   total_credits::float as "totalCredits", earned_credits::float as "earnedCredits",
                   sgpa::float as sgpa, cgpa::float as cgpa, backlogs, status, computed_at as "computedAt"`,
        [orgId, studentId, body.academicYearId ?? sem.academic_year_id, sem.id, totalCredits, earnedCredits, sgpa, cgpa, backlogs, status]
      );
      summaries.push(rows[0]);
    }

    return { semesterId: sem.id, semesterLabel: sem.label, count: summaries.length, summaries };
  });

  res.json(result);
});

resultsRouter.get('/semester-summaries', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdParam(req);
  await requireAnyPermission(userId, orgId, [...READ_PERMS]);

  const query = z.object({
    semesterId: uuid.optional(),
    academicYearId: uuid.optional(),
    studentId: uuid.optional(),
    status: z.enum(['pass', 'backlog', 'withheld', 'pending']).optional(),
  }).parse(req.query);

  const rows = await asUser(userId, async (db) => {
    const wheres = ['ss.org_id = $1'];
    const vals: unknown[] = [orgId];
    if (query.semesterId) { vals.push(query.semesterId); wheres.push(`ss.semester_id = $${vals.length}`); }
    if (query.academicYearId) { vals.push(query.academicYearId); wheres.push(`ss.academic_year_id = $${vals.length}`); }
    if (query.studentId) { vals.push(query.studentId); wheres.push(`ss.student_id = $${vals.length}`); }
    if (query.status) { vals.push(query.status); wheres.push(`ss.status = $${vals.length}`); }

    return (await db.query<{
      id: string;
      student_id: string;
      semester_id: string;
      semester_label: string;
      academic_year_id: string | null;
      academic_year_name: string | null;
      total_credits: string;
      earned_credits: string;
      sgpa: string | null;
      cgpa: string | null;
      backlogs: number;
      status: string;
      computed_at: string;
    }>(
      `select ss.id, ss.student_id, ss.semester_id, s.label as semester_label,
              ss.academic_year_id, ay.name as academic_year_name,
              ss.total_credits, ss.earned_credits, ss.sgpa, ss.cgpa, ss.backlogs, ss.status, ss.computed_at
         from campus.semester_summaries ss
         join campus.semesters s on s.id = ss.semester_id and s.org_id = ss.org_id
         left join campus.academic_years ay on ay.id = ss.academic_year_id and ay.org_id = ss.org_id
        where ${wheres.join(' and ')}
        order by s.starts_on desc, ss.sgpa desc nulls last
        limit 500`,
      vals
    )).rows;
  });

  const people = await peopleMap(orgId, rows.map((r) => r.student_id));
  res.json(rows.map((r) => {
    const p = people.get(r.student_id);
    return {
      id: r.id,
      studentId: r.student_id,
      studentName: p?.name ?? p?.email ?? r.student_id,
      rollNumber: p?.rollNumber ?? null,
      semesterId: r.semester_id,
      semesterLabel: r.semester_label,
      academicYearId: r.academic_year_id,
      academicYearName: r.academic_year_name,
      totalCredits: Number(r.total_credits),
      earnedCredits: Number(r.earned_credits),
      sgpa: r.sgpa !== null ? Number(r.sgpa) : null,
      cgpa: r.cgpa !== null ? Number(r.cgpa) : null,
      backlogs: r.backlogs,
      status: r.status,
      computedAt: r.computed_at,
    };
  }));
});

// ── Withhold / Publish Schedule / History (H3.12-H3.14) ────────────────────

resultsRouter.post('/records/:id/withhold', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdParam(req);
  const recordId = uuid.parse(req.params.id);
  await requireAnyPermission(userId, orgId, [...GRADE_PERMS]);
  const body = withholdSchema.parse(req.body ?? {});

  const updated = await asUser(userId, async (db) => {
    const existing = (await db.query<{ id: string; assignment_id: string }>(
      `select id, assignment_id from campus.result_records where id = $1 and org_id = $2`,
      [recordId, orgId]
    )).rows[0];
    if (!existing) throw notFound('Result record not found.');
    await assertGradesNotLocked(orgId, existing.assignment_id);

    const { rows } = await db.query<{
      id: string;
      assignment_id: string;
      student_id: string;
      version: number;
      semester_id: string | null;
      withheld: boolean;
      withheld_reason: string | null;
    }>(
      `update campus.result_records
          set withheld = $3,
              withheld_reason = $4,
              version = version + 1
        where id = $1 and org_id = $2
        returning id, assignment_id, student_id, version, semester_id, withheld, withheld_reason`,
      [recordId, orgId, body.withheld, body.withheld ? body.reason : null]
    );
    if (!rows[0]) throw notFound('Result record not found.');

    await db.query(
      `insert into campus.result_history (
         org_id, result_record_id, assignment_id, student_id, version, event_type, snapshot, reason, actor_id
       ) values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)`,
      [
        orgId,
        rows[0].id,
        rows[0].assignment_id,
        rows[0].student_id,
        rows[0].version,
        body.withheld ? 'withhold' : 'release_withhold',
        JSON.stringify({ withheld: body.withheld, withheldReason: body.withheld ? body.reason : null }),
        body.reason,
        userId,
      ]
    );

    return rows[0];
  });

  if (updated.semester_id) {
    await asSystem((db) => recomputeStudentSemesterSummariesFrom(db, orgId, updated.student_id, updated.semester_id!));
  }

  res.json({
    id: updated.id,
    assignmentId: updated.assignment_id,
    studentId: updated.student_id,
    withheld: updated.withheld,
    withheldReason: updated.withheld_reason,
    version: updated.version,
  });
});

resultsRouter.post('/assignments/:assignmentId/publish-schedule', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdParam(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...PUBLISH_PERMS]);
  const body = publishScheduleSchema.parse(req.body ?? {});

  if (body.action === 'schedule' && !body.scheduledFor) {
    throw badRequest('scheduledFor timestamp is required when scheduling publication.');
  }

  const meta = await asUser(userId, (db) => loadAssignmentMeta(db, orgId, assignmentId));
  if (!meta) throw notFound('Assignment not found in this college.');
  await assertGradesNotLocked(orgId, assignmentId);

  const statusMap = {
    draft: 'draft',
    schedule: 'scheduled',
    publish_now: 'published',
    revoke: 'revoked',
  } as const;
  const nextStatus = statusMap[body.action];

  const pub = await asSystem(async (db) => {
    const publishedAt = body.action === 'publish_now' ? new Date().toISOString() : null;
    const scheduledFor = body.action === 'schedule' ? body.scheduledFor! : null;

    const { rows } = await db.query(
      `insert into campus.result_publications (
         org_id, assignment_id, scheduled_for, published_at, published_by, status, visibility_note
       ) values ($1, $2, $3, $4, $5, $6, $7)
       on conflict (org_id, assignment_id) do update set
         scheduled_for   = excluded.scheduled_for,
         published_at    = case when excluded.status = 'published' then coalesce(excluded.published_at, now()) else null end,
         published_by    = case when excluded.status = 'published' then excluded.published_by else campus.result_publications.published_by end,
         status          = excluded.status,
         visibility_note = excluded.visibility_note
       returning id, org_id as "orgId", assignment_id as "assignmentId",
                 scheduled_for as "scheduledFor", published_at as "publishedAt",
                 published_by as "publishedBy", status, visibility_note as "visibilityNote",
                 updated_at as "updatedAt"`,
      [orgId, assignmentId, scheduledFor, publishedAt, userId, nextStatus, body.visibilityNote ?? null]
    );

    if (body.action === 'publish_now') {
      await publishResultRecords(db, {
        orgId, assignmentId, actorId: userId, reason: body.reason ?? 'Results published', visibilityNote: body.visibilityNote ?? null,
      });
    } else if (body.action === 'revoke' || body.action === 'draft') {
      // Pulling a publication back (revoke or back to draft) hides it again.
      const updatedRecords = (await db.query<{ id: string; student_id: string; version: number }>(
        `update campus.result_records
            set published_at = null, version = version + 1
          where org_id = $1 and assignment_id = $2 and published_at is not null
          returning id, student_id, version`,
        [orgId, assignmentId]
      )).rows;
      for (const r of updatedRecords) {
        await db.query(
          `insert into campus.result_history (
             org_id, result_record_id, assignment_id, student_id, version, event_type, snapshot, reason, actor_id
           ) values ($1, $2, $3, $4, $5, 'revoke_publish', $6::jsonb, $7, $8)`,
          [orgId, r.id, assignmentId, r.student_id, r.version, JSON.stringify({ status: 'revoked' }), body.reason ?? 'Publication revoked', userId]
        );
      }
      await db.query(
        `update campus.assignments set results_released_at = null where id = $1 and org_id = $2`,
        [assignmentId, orgId]
      );
    }

    return rows[0];
  });

  res.json(pub);
});

resultsRouter.get('/assignments/:assignmentId/history', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdParam(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...READ_PERMS]);

  const rows = await asUser(userId, async (db) => (await db.query<{
    id: string;
    result_record_id: string | null;
    student_id: string;
    version: number;
    event_type: string;
    snapshot: Record<string, unknown>;
    reason: string | null;
    actor_id: string | null;
    created_at: string;
  }>(
    `select id, result_record_id, student_id, version, event_type, snapshot, reason, actor_id, created_at
       from campus.result_history
      where org_id = $1 and assignment_id = $2
      order by created_at desc
      limit 300`,
    [orgId, assignmentId]
  )).rows);

  const people = await peopleMap(orgId, rows.flatMap((r) => [r.student_id, r.actor_id ?? '']));
  res.json(rows.map((r) => ({
    id: r.id,
    resultRecordId: r.result_record_id,
    studentId: r.student_id,
    studentName: people.get(r.student_id)?.name ?? people.get(r.student_id)?.email ?? r.student_id,
    studentRoll: people.get(r.student_id)?.rollNumber ?? null,
    version: r.version,
    eventType: r.event_type,
    snapshot: r.snapshot,
    reason: r.reason,
    actorId: r.actor_id,
    actorName: r.actor_id ? (people.get(r.actor_id)?.name ?? people.get(r.actor_id)?.email ?? r.actor_id) : 'System',
    createdAt: r.created_at,
  })));
});

// ── Exports & Marksheets (H3.15, H3.16, M1.02) ─────────────────────────────

resultsRouter.get('/assignments/:assignmentId/export', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdParam(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requirePermission(userId, orgId, 'reports.export');
  const format = z.enum(['csv', 'xls', 'json']).default('csv').parse(req.query.format);

  const meta = await asUser(userId, (db) => loadAssignmentMeta(db, orgId, assignmentId));
  if (!meta) throw notFound('Assignment not found in this college.');

  const rows = await asUser(userId, async (db) => (await db.query<{
    student_id: string;
    internal_marks: string;
    final_marks: string;
    total_marks: string;
    max_marks: string;
    percent: string;
    letter_grade: string | null;
    grade_point: string;
    credits: string;
    passed: boolean;
    is_absent: boolean;
    is_backlog: boolean;
    withheld: boolean;
    withheld_reason: string | null;
    rank_in_cohort: number | null;
    percentile: string | null;
    version: number;
    published_at: string | null;
  }>(
    `select student_id, internal_marks, final_marks, total_marks, max_marks,
            percent, letter_grade, grade_point, credits, passed, is_absent,
            is_backlog, withheld, withheld_reason, rank_in_cohort, percentile, version, published_at
       from campus.result_records
      where org_id = $1 and assignment_id = $2
      order by rank_in_cohort asc nulls last, percent desc`,
    [orgId, assignmentId]
  )).rows);

  const people = await peopleMap(orgId, rows.map((r) => r.student_id));
  await logExport(orgId, userId, `results_${format}`, `Exported ${rows.length} result rows (${format.toUpperCase()}): ${meta.title}`);

  const headers = [
    'Roll Number', 'Name', 'Email', 'Internal Marks', 'Final Marks', 'Total Marks', 'Max Marks',
    'Percent', 'Letter Grade', 'Grade Point', 'Credits', 'Status', 'Rank', 'Percentile', 'Version', 'Withheld Reason',
  ];
  const dataRows = rows.map((r) => {
    const p = people.get(r.student_id);
    const status = r.withheld ? 'Withheld' : r.is_absent ? 'Absent' : r.passed ? 'Pass' : 'Backlog';
    return [
      p?.rollNumber ?? '',
      p?.name ?? '',
      p?.email ?? '',
      Number(r.internal_marks),
      Number(r.final_marks),
      Number(r.total_marks),
      Number(r.max_marks),
      Number(r.percent),
      r.letter_grade ?? '',
      Number(r.grade_point),
      Number(r.credits),
      status,
      r.rank_in_cohort ?? '',
      r.percentile !== null ? Number(r.percentile) : '',
      r.version,
      r.withheld_reason ?? '',
    ];
  });

  if (format === 'json') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename(`${meta.title}-results`, 'json')}"`);
    return res.send(JSON.stringify({
      assignment: { id: meta.id, title: meta.title, subjectCode: meta.subject_code, semesterLabel: meta.semester_label },
      exportedAt: new Date().toISOString(),
      rows: rows.map((r) => {
        const p = people.get(r.student_id);
        return {
          studentId: r.student_id,
          rollNumber: p?.rollNumber ?? null,
          name: p?.name ?? null,
          email: p?.email ?? null,
          internalMarks: Number(r.internal_marks),
          finalMarks: Number(r.final_marks),
          totalMarks: Number(r.total_marks),
          maxMarks: Number(r.max_marks),
          percent: Number(r.percent),
          letterGrade: r.letter_grade,
          gradePoint: Number(r.grade_point),
          credits: Number(r.credits),
          passed: r.passed,
          isAbsent: r.is_absent,
          isBacklog: r.is_backlog,
          withheld: r.withheld,
          withheldReason: r.withheld_reason,
          rankInCohort: r.rank_in_cohort,
          percentile: r.percentile !== null ? Number(r.percentile) : null,
          version: r.version,
          publishedAt: r.published_at,
        };
      }),
    }, null, 2));
  }

  if (format === 'xls') {
    res.setHeader('Content-Type', 'application/vnd.ms-excel; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename(`${meta.title}-results`, 'xls')}"`);
    return res.send(buildSpreadsheetXml(meta.title, headers, dataRows));
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safeFilename(`${meta.title}-results`, 'csv')}"`);
  return res.send('\uFEFF' + toCsv(headers, dataRows));
});

resultsRouter.get('/marksheet/:studentId/:semesterId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdParam(req);
  const studentId = uuid.parse(req.params.studentId);
  const semesterId = uuid.parse(req.params.semesterId);
  await requireAnyPermission(userId, orgId, [...READ_PERMS]);
  const format = z.enum(['json', 'pdf']).default('json').parse(req.query.format);
  if (format === 'pdf') {
    await requirePermission(userId, orgId, 'reports.export');
  }

  const marksheet = await buildMarksheetData(orgId, studentId, semesterId, false);
  if (format === 'pdf') {
    await logExport(orgId, userId, 'marksheet_pdf', `Downloaded marksheet PDF for ${marksheet.student.rollNumber || marksheet.student.name} (${marksheet.semester.label})`);
    const pdfBytes = buildMarksheetPdf({
      orgName: marksheet.orgName,
      studentName: marksheet.student.name,
      email: marksheet.student.email,
      rollNumber: marksheet.student.rollNumber,
      registrationNumber: marksheet.student.registrationNumber,
      departmentName: marksheet.student.departmentName,
      academicYearLabel: marksheet.semester.academicYearName,
      semesterLabel: marksheet.semester.label,
      issuedAt: marksheet.issuedAt,
      verificationCode: marksheet.verificationCode,
      summary: marksheet.summary,
      records: marksheet.records,
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename(`${marksheet.student.rollNumber || 'student'}-${marksheet.semester.label}`, 'pdf')}"`);
    return res.send(pdfBytes);
  }

  return res.json(marksheet);
});

// ── Answer Keys & Immutable Amendments (H4.01-H4.03, H4.07) ────────────────

resultsRouter.get('/assignments/:assignmentId/keys', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdParam(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...READ_PERMS]);

  const meta = await asUser(userId, (db) => loadAssignmentMeta(db, orgId, assignmentId));
  if (!meta) throw notFound('Assignment not found in this college.');

  const data = await asUser(userId, async (db) => {
    const releases = (await db.query(
      `select id, kind, released_at as "releasedAt", released_by as "releasedBy",
              objection_deadline as "objectionDeadline", notes, created_at as "createdAt"
         from campus.answer_key_releases
        where org_id = $1 and assignment_id = $2
        order by released_at asc`,
      [orgId, assignmentId]
    )).rows;

    const amendments = (await db.query(
      `select id, question_id as "questionId", action, amended_key as "amendedKey",
              reason, approved_by as "approvedBy", created_at as "createdAt"
         from campus.answer_key_amendments
        where org_id = $1 and assignment_id = $2
        order by created_at asc, id asc`,
      [orgId, assignmentId]
    )).rows;

    return { releases, amendments };
  });

  const questions = await asSystem(async (db) => (await db.query(
    `select q.id, q.question_type as type, q.body, q.options,
            q.correct_options as "correctOptions", q.nat_answer::float as "natAnswer",
            q.nat_tolerance::float as "natTolerance", q.text_answers as "textAnswers",
            coalesce(tq.marks_override, q.marks)::float as marks,
            q.negative_marks::float as "negativeMarks", tq.sort_order as "sortOrder"
       from public.test_questions tq
       join public.testseries_questions q on q.id = tq.question_id
      where tq.test_id = $1
      order by tq.sort_order asc`,
    [meta.test_id]
  )).rows);

  const actors = await peopleMap(orgId, [
    ...data.releases.map((r) => r.releasedBy as string).filter(Boolean),
    ...data.amendments.map((a) => a.approvedBy as string).filter(Boolean),
  ]);

  res.json({
    releases: data.releases.map((r) => ({ ...r, releasedByName: r.releasedBy ? actors.get(r.releasedBy)?.name ?? null : null })),
    amendments: data.amendments.map((a) => ({ ...a, approvedByName: a.approvedBy ? actors.get(a.approvedBy)?.name ?? null : null })),
    questions,
  });
});

resultsRouter.post('/assignments/:assignmentId/keys/release', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdParam(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...GRADE_PERMS]);
  const body = releaseKeySchema.parse(req.body ?? {});

  const meta = await asUser(userId, (db) => loadAssignmentMeta(db, orgId, assignmentId));
  if (!meta) throw notFound('Assignment not found in this college.');

  const row = await asUser(userId, async (db) => {
    const { rows } = await db.query(
      `insert into campus.answer_key_releases (
         org_id, assignment_id, kind, released_at, released_by, objection_deadline, notes
       ) values ($1, $2, $3, coalesce($4::timestamptz, now()), $5, $6::timestamptz, $7)
       on conflict (org_id, assignment_id, kind) do update set
         released_at        = excluded.released_at,
         released_by        = excluded.released_by,
         objection_deadline = excluded.objection_deadline,
         notes              = excluded.notes
       returning id, org_id as "orgId", assignment_id as "assignmentId", kind,
                 released_at as "releasedAt", released_by as "releasedBy",
                 objection_deadline as "objectionDeadline", notes, created_at as "createdAt"`,
      [orgId, assignmentId, body.kind, body.releasedAt ?? null, userId, body.objectionDeadline ?? null, body.notes ?? null]
    );
    return rows[0];
  });

  res.status(201).json(row);
});

resultsRouter.post('/assignments/:assignmentId/keys/amend', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdParam(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...GRADE_PERMS]);
  const body = amendKeySchema.parse(req.body ?? {});

  if (body.action === 'bonus_marks' && !body.amendedKey.bonus) {
    throw badRequest('amendedKey.bonus (> 0) is required for bonus_marks amendments.');
  }
  if (
    body.action === 'correct_key' &&
    !body.amendedKey.correct_options &&
    body.amendedKey.nat_answer === undefined &&
    !body.amendedKey.text_answers
  ) {
    throw badRequest('Provide correct_options, nat_answer, or text_answers for correct_key amendments.');
  }

  const meta = await asUser(userId, (db) => loadAssignmentMeta(db, orgId, assignmentId));
  if (!meta) throw notFound('Assignment not found in this college.');

  const belongs = await asSystem(async (db) => {
    const { rows } = await db.query<{ ok: boolean }>(
      `select exists (
         select 1 from public.test_questions where test_id = $1 and question_id = $2
       ) or exists (
         select 1 from public.test_attempt_questions taq
           join public.test_attempts ta on ta.id = taq.attempt_id
          where ta.assignment_id = $3 and ta.org_id = $4 and taq.question_id = $2
       ) as ok`,
      [meta.test_id, body.questionId, assignmentId, orgId]
    );
    return rows[0]?.ok === true;
  });
  if (!belongs) throw badRequest('Question does not belong to this assignment.');

  const row = await asUser(userId, async (db) => {
    const { rows } = await db.query(
      `insert into campus.answer_key_amendments (
         org_id, assignment_id, question_id, action, amended_key, reason, approved_by
       ) values ($1, $2, $3, $4, $5::jsonb, $6, $7)
       returning id, org_id as "orgId", assignment_id as "assignmentId", question_id as "questionId",
                 action, amended_key as "amendedKey", reason, approved_by as "approvedBy", created_at as "createdAt"`,
      [orgId, assignmentId, body.questionId, body.action, JSON.stringify(body.amendedKey), body.reason, userId]
    );
    return rows[0];
  });

  res.status(201).json(row);
});

resultsRouter.post('/assignments/:assignmentId/rescore-with-amendments', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdParam(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...GRADE_PERMS]);
  const body = computeResultsSchema.parse(req.body ?? {});

  const result = await computeAssignmentResults({
    orgId,
    actorId: userId,
    assignmentId,
    eventType: 'rescore_amendment',
    gradeScaleId: body.gradeScaleId,
    internalMaxMarks: body.internalMaxMarks,
    internalMarksByStudent: body.internalMarksByStudent,
    credits: body.credits,
    reason: body.reason,
  });

  res.json(result);
});

// ── Objections & Re-evaluations (H4.06-H4.08, H2.11) ───────────────────────

resultsRouter.get('/assignments/:assignmentId/objections', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdParam(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...READ_PERMS]);

  const meta = await asUser(userId, (db) => loadAssignmentMeta(db, orgId, assignmentId));
  if (!meta) throw notFound('Assignment not found in this college.');

  const rows = await asUser(userId, async (db) => (await db.query<{
    id: string;
    assignment_id: string;
    attempt_id: string | null;
    question_id: string;
    student_id: string;
    claim_text: string;
    evidence_url: string | null;
    status: string;
    reviewer_note: string | null;
    committee_decision: string | null;
    reviewed_by: string | null;
    decided_at: string | null;
    created_at: string;
    updated_at: string;
  }>(
    `select id, assignment_id, attempt_id, question_id, student_id, claim_text, evidence_url,
            status, reviewer_note, committee_decision, reviewed_by, decided_at, created_at, updated_at
       from campus.question_objections
      where org_id = $1 and assignment_id = $2
      order by created_at desc`,
    [orgId, assignmentId]
  )).rows);

  const qBodies = rows.length === 0 ? new Map<string, string>() : await asSystem(async (db) =>
    new Map((await db.query<{ id: string; body: string }>(
      `select q.id, q.body
         from public.testseries_questions q
        where q.id = any($1::uuid[])
          and (
            exists (select 1 from public.test_questions tq where tq.test_id = $2 and tq.question_id = q.id)
            or exists (
              select 1 from public.test_attempt_questions taq
                join public.test_attempts ta on ta.id = taq.attempt_id
               where ta.assignment_id = $3 and ta.org_id = $4 and taq.question_id = q.id
            )
          )`,
      [[...new Set(rows.map((r) => r.question_id))], meta.test_id, assignmentId, orgId]
    )).rows.map((q) => [q.id, q.body])));

  const people = await peopleMap(orgId, rows.flatMap((r) => [r.student_id, r.reviewed_by ?? '']));

  res.json(rows.map((r) => ({
    id: r.id,
    assignmentId: r.assignment_id,
    attemptId: r.attempt_id,
    questionId: r.question_id,
    questionBody: (qBodies.get(r.question_id) ?? '').slice(0, 240),
    studentId: r.student_id,
    studentName: people.get(r.student_id)?.name ?? people.get(r.student_id)?.email ?? r.student_id,
    studentRoll: people.get(r.student_id)?.rollNumber ?? null,
    claimText: r.claim_text,
    evidenceUrl: r.evidence_url,
    status: r.status,
    reviewerNote: r.reviewer_note,
    committeeDecision: r.committee_decision,
    reviewedBy: r.reviewed_by,
    reviewedByName: r.reviewed_by ? people.get(r.reviewed_by)?.name ?? null : null,
    decidedAt: r.decided_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  })));
});

// Dual-mount POST /assignments/:assignmentId/objections:
//   * /orgs/:orgId/results/assignments/:assignmentId/objections -> staff log objection
//   * /my/assignments/:assignmentId/objections                  -> student self-service submit
resultsRouter.post('/assignments/:assignmentId/objections', async (req, res) => {
  const userId = userOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  const body = objectionCreateSchema.parse(req.body ?? {});

  const staffOrgId = optionalOrgIdParam(req);
  if (staffOrgId) {
    // Staff path
    const orgId = staffOrgId;
    await requireAnyPermission(userId, orgId, [...GRADE_PERMS]);
    const meta = await asUser(userId, (db) => loadAssignmentMeta(db, orgId, assignmentId));
    if (!meta) throw notFound('Assignment not found in this college.');
    const targetStudentId = body.studentId ?? userId;
    if (body.attemptId) {
      const attOk = await asSystem(async (db) => (await db.query<{ user_id: string }>(
        `select user_id from public.test_attempts where id = $1 and org_id = $2 and assignment_id = $3`,
        [body.attemptId, orgId, assignmentId]
      )).rows[0]);
      if (!attOk) throw notFound('Attempt not found for this assignment.');
      if (body.studentId && attOk.user_id !== body.studentId) {
        throw badRequest('studentId does not match the attempt owner.');
      }
    }
    const belongs = await questionBelongsToAssignment(orgId, assignmentId, meta.test_id, body.questionId, body.attemptId ?? null);
    if (!belongs) throw badRequest('Question does not belong to this assignment.');
    const row = await asUser(userId, async (db) => {
      const { rows } = await db.query(
        `insert into campus.question_objections (
           org_id, assignment_id, attempt_id, question_id, student_id, claim_text, evidence_url
         ) values ($1, $2, $3, $4, $5, $6, $7)
         returning id, assignment_id as "assignmentId", attempt_id as "attemptId", question_id as "questionId",
                   student_id as "studentId", claim_text as "claimText", evidence_url as "evidenceUrl",
                   status, created_at as "createdAt"`,
        [orgId, assignmentId, body.attemptId ?? null, body.questionId, targetStudentId, body.claimText, body.evidenceUrl ?? null]
      );
      return rows[0];
    });
    return res.status(201).json(row);
  }

  // Student self-service path (/my/assignments/:assignmentId/objections)
  const access = await asUser(userId, async (db) => {
    const asg = (await db.query<{ id: string; org_id: string; test_id: string }>(
      `select id, org_id, test_id from campus.assignments
        where id = $1 and status = 'published' and campus.is_assignment_target(id)`,
      [assignmentId]
    )).rows[0];
    if (!asg) return null;

    const releases = (await db.query<{ kind: string; objection_deadline: string | null; released_at: string }>(
      `select kind, objection_deadline, released_at
         from campus.answer_key_releases
        where org_id = $1 and assignment_id = $2 and released_at <= now()
        order by released_at desc`,
      [asg.org_id, assignmentId]
    )).rows;

    const myAttempt = body.attemptId
      ? (await db.query<{ id: string }>(
          `select id from public.test_attempts where id = $1 and user_id = $2 and assignment_id = $3 and status = 'completed'`,
          [body.attemptId, userId, assignmentId]
        )).rows[0]
      : (await db.query<{ id: string }>(
          `select id from public.test_attempts where user_id = $1 and assignment_id = $2 and status = 'completed'
            order by submitted_at desc nulls last limit 1`,
          [userId, assignmentId]
        )).rows[0];

    return { orgId: asg.org_id, testId: asg.test_id, releases, attemptId: myAttempt?.id ?? null };
  });

  if (!access) throw notFound('Assignment not found.');
  await assertOrgResultsActive(access.orgId);
  if (access.releases.length === 0) {
    throw forbidden('Objections open only after the provisional answer key is released.');
  }
  const latestRelease = access.releases[0];
  const openWindow = !latestRelease.objection_deadline || new Date(latestRelease.objection_deadline) >= new Date();
  if (!openWindow) {
    throw badRequest('The objection submission deadline has closed for this exam.');
  }
  const belongs = await questionBelongsToAssignment(access.orgId, assignmentId, access.testId, body.questionId, access.attemptId);
  if (!belongs) throw badRequest('Question does not belong to this assignment.');

  const inserted = await asUser(userId, async (db) => {
    const { rows } = await db.query(
      `insert into campus.question_objections (
         org_id, assignment_id, attempt_id, question_id, student_id, claim_text, evidence_url
       ) values ($1, $2, $3, $4, $5, $6, $7)
       returning id, assignment_id as "assignmentId", attempt_id as "attemptId", question_id as "questionId",
                 claim_text as "claimText", evidence_url as "evidenceUrl", status, created_at as "createdAt"`,
      [access.orgId, assignmentId, access.attemptId, body.questionId, userId, body.claimText, body.evidenceUrl ?? null]
    );
    return rows[0];
  });

  return res.status(201).json(inserted);
});

resultsRouter.patch('/objections/:id/review', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdParam(req);
  const id = uuid.parse(req.params.id);
  await requireAnyPermission(userId, orgId, [...GRADE_PERMS]);
  const body = objectionReviewSchema.parse(req.body ?? {});

  const isDecision = body.status === 'accepted' || body.status === 'rejected' || body.status === 'resolved';
  const row = await asUser(userId, async (db) => {
    const { rows } = await db.query(
      `update campus.question_objections
          set status = $3,
              reviewer_note = coalesce($4, reviewer_note),
              committee_decision = coalesce($5, committee_decision),
              reviewed_by = $6,
              decided_at = case when $7 then now() else decided_at end
        where id = $1 and org_id = $2
        returning id, assignment_id as "assignmentId", question_id as "questionId",
                  student_id as "studentId", status, reviewer_note as "reviewerNote",
                  committee_decision as "committeeDecision", reviewed_by as "reviewedBy",
                  decided_at as "decidedAt", updated_at as "updatedAt"`,
      [id, orgId, body.status, body.reviewerNote ?? null, body.committeeDecision ?? null, userId, isDecision]
    );
    if (!rows[0]) throw notFound('Objection not found.');
    return rows[0];
  });

  res.json(row);
});

resultsRouter.get('/assignments/:assignmentId/reevaluations', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdParam(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...READ_PERMS]);

  const rows = await asUser(userId, async (db) => (await db.query<{
    id: string;
    assignment_id: string;
    attempt_id: string;
    student_id: string;
    question_id: string | null;
    reason: string;
    status: string;
    old_marks: string | null;
    new_marks: string | null;
    decision_note: string | null;
    handled_by: string | null;
    created_at: string;
    resolved_at: string | null;
  }>(
    `select id, assignment_id, attempt_id, student_id, question_id, reason, status,
            old_marks, new_marks, decision_note, handled_by, created_at, resolved_at
       from campus.reevaluation_requests
      where org_id = $1 and assignment_id = $2
      order by created_at desc`,
    [orgId, assignmentId]
  )).rows);

  const people = await peopleMap(orgId, rows.flatMap((r) => [r.student_id, r.handled_by ?? '']));
  res.json(rows.map((r) => ({
    id: r.id,
    assignmentId: r.assignment_id,
    attemptId: r.attempt_id,
    studentId: r.student_id,
    studentName: people.get(r.student_id)?.name ?? people.get(r.student_id)?.email ?? r.student_id,
    studentRoll: people.get(r.student_id)?.rollNumber ?? null,
    questionId: r.question_id,
    reason: r.reason,
    status: r.status,
    oldMarks: r.old_marks !== null ? Number(r.old_marks) : null,
    newMarks: r.new_marks !== null ? Number(r.new_marks) : null,
    decisionNote: r.decision_note,
    handledBy: r.handled_by,
    handledByName: r.handled_by ? people.get(r.handled_by)?.name ?? null : null,
    createdAt: r.created_at,
    resolvedAt: r.resolved_at,
  })));
});

// Dual-mount POST /assignments/:assignmentId/reevaluations:
//   * /orgs/:orgId/results/assignments/:assignmentId/reevaluations -> staff create
//   * /my/assignments/:assignmentId/reevaluations                  -> student self-service request
resultsRouter.post('/assignments/:assignmentId/reevaluations', async (req, res) => {
  const userId = userOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  const body = reevalCreateSchema.parse(req.body ?? {});

  const staffOrgId = optionalOrgIdParam(req);
  if (staffOrgId) {
    const orgId = staffOrgId;
    await requireAnyPermission(userId, orgId, [...GRADE_PERMS]);

    const att = await asSystem(async (db) => (await db.query<{ user_id: string; score: string | null; test_id: string }>(
      `select user_id, score, test_id from public.test_attempts where id = $1 and org_id = $2 and assignment_id = $3`,
      [body.attemptId, orgId, assignmentId]
    )).rows[0]);
    if (!att) throw notFound('Attempt not found for this assignment.');
    if (body.studentId && body.studentId !== att.user_id) {
      throw badRequest('studentId does not match the attempt owner.');
    }
    if (body.questionId) {
      const qOk = await questionBelongsToAssignment(orgId, assignmentId, att.test_id, body.questionId, body.attemptId);
      if (!qOk) throw badRequest('Question does not belong to this assignment.');
    }

    const row = await asUser(userId, async (db) => {
      const { rows } = await db.query(
        `insert into campus.reevaluation_requests (
           org_id, assignment_id, attempt_id, student_id, question_id, reason, old_marks
         ) values ($1, $2, $3, $4, $5, $6, $7)
         returning id, assignment_id as "assignmentId", attempt_id as "attemptId",
                   student_id as "studentId", question_id as "questionId", reason, status,
                   old_marks::float as "oldMarks", created_at as "createdAt"`,
        [orgId, assignmentId, body.attemptId, att.user_id, body.questionId ?? null, body.reason, body.questionId ? null : (att.score !== null ? Number(att.score) : null)]
      );
      return rows[0];
    });
    return res.status(201).json(row);
  }

  // Student self-service path (/my/assignments/:assignmentId/reevaluations)
  const access = await asUser(userId, async (db) => {
    const att = (await db.query<{ id: string; org_id: string; score: string | null }>(
      `select id, org_id, score from public.test_attempts
        where id = $1 and user_id = $2 and assignment_id = $3 and status = 'completed'`,
      [body.attemptId, userId, assignmentId]
    )).rows[0];
    return att ?? null;
  });
  if (!access) throw notFound('Completed attempt not found.');
  await assertOrgResultsActive(access.org_id);
  if (!(await releasedAssignmentIds(userId, [assignmentId])).has(assignmentId)) {
    throw forbidden('You can ask for a re-evaluation once your results are released.');
  }

  const row = await asUser(userId, async (db) => {
    const { rows } = await db.query(
      `insert into campus.reevaluation_requests (
         org_id, assignment_id, attempt_id, student_id, question_id, reason, old_marks
       ) values ($1, $2, $3, $4, $5, $6, $7)
       returning id, assignment_id as "assignmentId", attempt_id as "attemptId",
                 question_id as "questionId", reason, status, old_marks::float as "oldMarks", created_at as "createdAt"`,
      [access.org_id, assignmentId, body.attemptId, userId, body.questionId ?? null, body.reason, body.questionId ? null : (access.score !== null ? Number(access.score) : null)]
    );
    return rows[0];
  });

  return res.status(201).json(row);
});

/** Which of these assignments currently show this student marks. Pass only ids they already have rows for. */
async function releasedAssignmentIds(studentId: string, assignmentIds: string[]): Promise<Set<string>> {
  return asSystem(async (db) => {
    const { rows } = await db.query<ReleaseFields>(
      `select id, result_release, closes_at, results_released_at from campus.assignments where id = any($1::uuid[])`,
      [assignmentIds]
    );
    return releasedToStudent(db, studentId, rows);
  });
}

resultsRouter.patch('/reevaluations/:id/resolve', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdParam(req);
  const id = uuid.parse(req.params.id);
  await requireAnyPermission(userId, orgId, [...GRADE_PERMS]);
  const body = reevalResolveSchema.parse(req.body ?? {});

  const resolved = body.status === 'completed' || body.status === 'rejected';
  const row = await asUser(userId, async (db) => {
    const existing = (await db.query<{
      id: string;
      assignment_id: string;
      attempt_id: string;
      question_id: string | null;
      student_id: string;
      old_marks: string | null;
    }>(
      `select id, assignment_id, attempt_id, question_id, student_id, old_marks
         from campus.reevaluation_requests
        where id = $1 and org_id = $2`,
      [id, orgId]
    )).rows[0];
    if (!existing) throw notFound('Re-evaluation request not found.');
    await assertGradesNotLocked(orgId, existing.assignment_id);

    if (body.newMarks !== undefined && body.newMarks !== null) {
      const bounds = await asSystem(async (sys) => {
        if (existing.question_id) {
          const snapQ = (await sys.query<{ marks: string; negative_marks: string }>(
            `select marks, negative_marks from public.test_attempt_questions
              where attempt_id = $1 and question_id = $2`,
            [existing.attempt_id, existing.question_id]
          )).rows[0];
          const baseQ = snapQ ?? (await sys.query<{ marks: string; negative_marks: string }>(
            `select coalesce(tq.marks_override, q.marks) as marks, q.negative_marks
               from public.test_attempts ta
               join public.test_questions tq on tq.test_id = ta.test_id
               join public.testseries_questions q on q.id = tq.question_id
              where ta.id = $1 and ta.org_id = $2 and tq.question_id = $3`,
            [existing.attempt_id, orgId, existing.question_id]
          )).rows[0];
          const bonusRow = (await sys.query<{ bonus: string }>(
            `select coalesce(sum((amended_key->>'bonus')::numeric), 0) as bonus
               from campus.answer_key_amendments
              where org_id = $1 and assignment_id = $2 and question_id = $3 and action = 'bonus_marks'`,
            [orgId, existing.assignment_id, existing.question_id]
          )).rows[0];
          const maxM = Number(baseQ?.marks ?? 0) + Math.max(0, Number(bonusRow?.bonus ?? 0));
          const minM = -Math.abs(Number(baseQ?.negative_marks ?? 0));
          return { minM, maxM, found: Boolean(baseQ) };
        }
        const snapAll = (await sys.query<{ marks: string; negative_marks: string }>(
          `select marks, negative_marks from public.test_attempt_questions where attempt_id = $1`,
          [existing.attempt_id]
        )).rows;
        const attRow = (await sys.query<{ total_marks: string }>(
          `select total_marks from public.test_attempts where id = $1 and org_id = $2`,
          [existing.attempt_id, orgId]
        )).rows[0];
        const bonusRow = (await sys.query<{ bonus: string }>(
          `select coalesce(sum((amended_key->>'bonus')::numeric), 0) as bonus
             from campus.answer_key_amendments
            where org_id = $1 and assignment_id = $2 and action = 'bonus_marks'`,
          [orgId, existing.assignment_id]
        )).rows[0];
        const maxBase = snapAll.length > 0
          ? snapAll.reduce((s, q) => s + (Number(q.marks) || 0), 0)
          : Number(attRow?.total_marks ?? 0);
        const minM = snapAll.length > 0
          ? -snapAll.reduce((s, q) => s + Math.abs(Number(q.negative_marks) || 0), 0)
          : 0;
        return { minM, maxM: maxBase + Math.max(0, Number(bonusRow?.bonus ?? 0)), found: Boolean(attRow) };
      });
      if (!bounds.found || body.newMarks < bounds.minM - 1e-9 || body.newMarks > bounds.maxM + 1e-9) {
        throw badRequest(`newMarks must be within [${round2(bounds.minM)}, ${round2(bounds.maxM)}].`);
      }
    }

    const { rows } = await db.query(
      `update campus.reevaluation_requests
          set status = $3,
              new_marks = $4,
              decision_note = coalesce($5, decision_note),
              handled_by = $6,
              resolved_at = case when $7 then now() else resolved_at end
        where id = $1 and org_id = $2
        returning id, assignment_id as "assignmentId", attempt_id as "attemptId",
                  student_id as "studentId", question_id as "questionId", status,
                  old_marks::float as "oldMarks", new_marks::float as "newMarks",
                  decision_note as "decisionNote", handled_by as "handledBy",
                  resolved_at as "resolvedAt"`,
      [id, orgId, body.status, body.newMarks ?? null, body.decisionNote ?? null, userId, resolved]
    );

    if (body.status === 'completed') {
      const rec = (await db.query<{ id: string; version: number }>(
        `select id, version from campus.result_records
          where org_id = $1 and assignment_id = $2 and student_id = $3
          for update`,
        [orgId, existing.assignment_id, existing.student_id]
      )).rows[0];
      if (rec) {
        await db.query(
          `insert into campus.result_history (
             org_id, result_record_id, assignment_id, student_id, version, event_type, snapshot, reason, actor_id
           ) values ($1, $2, $3, $4, $5, 'reevaluation', $6::jsonb, $7, $8)`,
          [
            orgId,
            rec.id,
            existing.assignment_id,
            existing.student_id,
            rec.version,
            JSON.stringify({ reevaluationId: id, oldMarks: existing.old_marks, newMarks: body.newMarks ?? null }),
            body.decisionNote ?? 'Re-evaluation resolved',
            userId,
          ]
        );
      }
    }

    return rows[0];
  });

  res.json(row);
});

// ===========================================================================
// STUDENT SELF-SERVICE ROUTES (mounted at /campus/v1/my)
// ===========================================================================

resultsRouter.get('/results-overview', async (req, res) => {
  const userId = userOf(req);

  const data = await asUser(userId, async (db) => {
    const [records, summaries, objections, reevaluations, keyReleases] = await Promise.all([
      db.query(
        `select rr.id, rr.org_id as "orgId", o.name as "orgName", rr.assignment_id as "assignmentId",
                a.title as "assignmentTitle", rr.attempt_id as "attemptId",
                rr.semester_id as "semesterId", sem.label as "semesterLabel",
                s.code as "subjectCode", s.name as "subjectName",
                rr.internal_marks::float as "internalMarks", rr.final_marks::float as "finalMarks",
                rr.total_marks::float as "totalMarks", rr.max_marks::float as "maxMarks",
                rr.percent::float as percent, rr.letter_grade as "letterGrade",
                rr.grade_point::float as "gradePoint", rr.credits::float as credits,
                rr.passed, rr.is_absent as "isAbsent", rr.is_backlog as "isBacklog",
                rr.rank_in_cohort as "rankInCohort", rr.percentile::float as percentile,
                rr.published_at as "publishedAt"
           from campus.result_records rr
           join campus.organizations o on o.id = rr.org_id
           join campus.assignments a on a.id = rr.assignment_id and a.org_id = rr.org_id
           left join campus.semesters sem on sem.id = rr.semester_id and sem.org_id = rr.org_id
           left join campus.subjects s on s.id = rr.subject_id and s.org_id = rr.org_id
          where rr.student_id = $1 and rr.published_at is not null and not rr.withheld
          order by rr.published_at desc`,
        [userId]
      ),
      db.query(
        `select ss.id, ss.org_id as "orgId", o.name as "orgName", ss.semester_id as "semesterId",
                sem.label as "semesterLabel", ay.name as "academicYearName",
                ss.total_credits::float as "totalCredits", ss.earned_credits::float as "earnedCredits",
                ss.sgpa::float as sgpa, ss.cgpa::float as cgpa, ss.backlogs, ss.status, ss.computed_at as "computedAt"
           from campus.semester_summaries ss
           join campus.organizations o on o.id = ss.org_id
           join campus.semesters sem on sem.id = ss.semester_id and sem.org_id = ss.org_id
           left join campus.academic_years ay on ay.id = ss.academic_year_id and ay.org_id = ss.org_id
          where ss.student_id = $1 and ss.status <> 'withheld'
            and exists (
              select 1 from campus.result_records rr
               where rr.org_id = ss.org_id and rr.student_id = ss.student_id and rr.semester_id = ss.semester_id
                 and rr.published_at is not null and not rr.withheld
            )
            and not exists (
              select 1 from campus.result_records rr2
               where rr2.org_id = ss.org_id and rr2.student_id = ss.student_id and rr2.semester_id = ss.semester_id
                 and (rr2.published_at is null or rr2.withheld)
            )
          order by sem.starts_on desc`,
        [userId]
      ),
      db.query(
        `select qo.id, qo.org_id as "orgId", qo.assignment_id as "assignmentId", a.title as "assignmentTitle",
                qo.question_id as "questionId", qo.claim_text as "claimText", qo.evidence_url as "evidenceUrl",
                qo.status, qo.reviewer_note as "reviewerNote", qo.committee_decision as "committeeDecision",
                qo.decided_at as "decidedAt", qo.created_at as "createdAt"
           from campus.question_objections qo
           join campus.assignments a on a.id = qo.assignment_id and a.org_id = qo.org_id
          where qo.student_id = $1
          order by qo.created_at desc`,
        [userId]
      ),
      db.query(
        `select rr.id, rr.org_id as "orgId", rr.assignment_id as "assignmentId", a.title as "assignmentTitle",
                rr.attempt_id as "attemptId", rr.question_id as "questionId", rr.reason, rr.status,
                rr.old_marks::float as "oldMarks", rr.new_marks::float as "newMarks",
                rr.decision_note as "decisionNote", rr.created_at as "createdAt", rr.resolved_at as "resolvedAt"
           from campus.reevaluation_requests rr
           join campus.assignments a on a.id = rr.assignment_id and a.org_id = rr.org_id
          where rr.student_id = $1
          order by rr.created_at desc`,
        [userId]
      ),
      db.query(
        `select r.org_id as "orgId", r.assignment_id as "assignmentId", a.title as "assignmentTitle", r.kind,
                r.released_at as "releasedAt", r.objection_deadline as "objectionDeadline", r.notes
           from campus.answer_key_releases r
           join campus.assignments a on a.id = r.assignment_id and a.org_id = r.org_id
          where r.released_at <= now() and campus.is_assignment_target(r.assignment_id)
          order by r.released_at desc`,
        []
      ),
    ]);

    return {
      records: records.rows,
      semesterSummaries: summaries.rows,
      objections: objections.rows,
      reevaluations: reevaluations.rows,
      releasedAnswerKeys: keyReleases.rows,
    };
  });

  const orgIds = new Set<string>([
    ...data.records.map((r) => String(r.orgId)),
    ...data.semesterSummaries.map((r) => String(r.orgId)),
    ...data.objections.map((r) => String(r.orgId)),
    ...data.reevaluations.map((r) => String(r.orgId)),
    ...data.releasedAnswerKeys.map((r) => String(r.orgId)),
  ]);
  const enabledOrgs = new Set<string>();
  await Promise.all(
    [...orgIds].map(async (oid) => {
      if (await isOrgResultsActive(oid)) enabledOrgs.add(oid);
    })
  );

  res.json({
    records: data.records.filter((r) => enabledOrgs.has(String(r.orgId))),
    semesterSummaries: data.semesterSummaries.filter((r) => enabledOrgs.has(String(r.orgId))),
    objections: data.objections.filter((r) => enabledOrgs.has(String(r.orgId))),
    reevaluations: data.reevaluations.filter((r) => enabledOrgs.has(String(r.orgId))),
    releasedAnswerKeys: data.releasedAnswerKeys.filter((r) => enabledOrgs.has(String(r.orgId))),
  });
});

resultsRouter.get('/assignments/:assignmentId/response-sheet', async (req, res) => {
  const userId = userOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);

  const ctx = await asUser(userId, async (db) => {
    const asg = (await db.query<{ id: string; org_id: string; title: string }>(
      `select id, org_id, title from campus.assignments
        where id = $1 and status = 'published' and campus.is_assignment_target(id)`,
      [assignmentId]
    )).rows[0];
    if (!asg) return null;

    const releases = (await db.query<{ kind: string; released_at: string; objection_deadline: string | null; notes: string | null }>(
      `select kind, released_at, objection_deadline, notes
         from campus.answer_key_releases
        where org_id = $1 and assignment_id = $2 and released_at <= now()
        order by released_at desc`,
      [asg.org_id, assignmentId]
    )).rows;

    const attempt = (await db.query<{ id: string; submitted_at: string | null; answers: AnswerState[]; score: string | null; total_marks: string }>(
      `select id, submitted_at, answers, score, total_marks
         from public.test_attempts
        where assignment_id = $1 and user_id = $2 and status = 'completed'
        order by submitted_at desc nulls last limit 1`,
      [assignmentId, userId]
    )).rows[0];

    const amendments = releases.length === 0 ? [] : (await db.query<AmendmentRow>(
      `select id, question_id, action, amended_key, reason, approved_by, created_at
         from campus.answer_key_amendments
        where org_id = $1 and assignment_id = $2
        order by created_at asc, id asc`,
      [asg.org_id, assignmentId]
    )).rows;

    return { asg, releases, attempt: attempt ?? null, amendments };
  });

  if (!ctx) throw notFound('Assignment not found.');
  await assertOrgResultsActive(ctx.asg.org_id);
  if (ctx.releases.length === 0) {
    throw forbidden('The answer key for this exam has not been released yet.');
  }
  if (!ctx.attempt) {
    throw notFound('No completed attempt found for this exam.');
  }

  const isWithheld = await asSystem(async (db) =>
    (await db.query<{ withheld: boolean }>(
      `select withheld from campus.result_records where org_id = $1 and assignment_id = $2 and student_id = $3`,
      [ctx.asg.org_id, assignmentId, userId]
    )).rows[0]?.withheld === true
  );

  // Only AFTER asUser verified target membership + released key + owned completed attempt:
  const snapshot = await asSystem(async (db) => (await db.query<SnapshotQuestionRow>(
    `select question_id, question_type, body, options, correct_options,
            nat_answer, nat_tolerance, marks, negative_marks, text_answers, judge_config,
            sort_order, section_name
       from public.test_attempt_questions
      where attempt_id = $1
      order by sort_order asc`,
    [ctx.attempt!.id]
  )).rows);

  const answers: AnswerState[] = Array.isArray(ctx.attempt.answers) ? ctx.attempt.answers : [];
  const answerMap = new Map(answers.map((a) => [a.question_id, a]));
  const scored = scoreSnapshotWithAmendments(snapshot, answers, ctx.amendments);
  const canObject = !ctx.releases[0].objection_deadline || new Date(ctx.releases[0].objection_deadline) >= new Date();

  res.json({
    assignmentId: ctx.asg.id,
    assignmentTitle: ctx.asg.title,
    attemptId: ctx.attempt.id,
    submittedAt: ctx.attempt.submitted_at,
    releaseKind: ctx.releases[0].kind,
    releasedAt: ctx.releases[0].released_at,
    objectionDeadline: ctx.releases[0].objection_deadline,
    canSubmitObjection: canObject,
    withheld: isWithheld,
    effectiveScore: isWithheld ? null : scored.finalMarks,
    effectiveMaxMarks: isWithheld ? null : scored.maxMarks,
    items: snapshot.map((q, idx) => {
      const a = answerMap.get(q.question_id);
      const pq = scored.perQuestion[idx];
      return {
        number: idx + 1,
        questionId: q.question_id,
        sectionName: q.section_name,
        questionType: q.question_type,
        body: q.body,
        options: q.options,
        maxMarks: Number(q.marks),
        studentAnswer: a ? {
          status: a.status,
          selectedOptions: a.selected_options ?? null,
          natValue: a.nat_value ?? null,
          textValue: a.text_value ?? null,
        } : null,
        officialKey: pq.effectiveKey,
        marksAwarded: isWithheld ? null : pq.marksAwarded,
        isCorrect: isWithheld ? null : pq.isCorrect,
        dropped: pq.dropped,
        amendmentActions: pq.amendmentActions,
      };
    }),
  });
});

resultsRouter.get('/marksheet/:semesterId', async (req, res) => {
  const userId = userOf(req);
  const semesterId = uuid.parse(req.params.semesterId);
  const format = z.enum(['json', 'pdf']).default('json').parse(req.query.format);

  // Prove membership & org_id via asUser (RLS checks semester is released & non-withheld)
  const owned = await asUser(userId, async (db) => (await db.query<{ org_id: string }>(
    `select rr.org_id
       from campus.result_records rr
      where rr.student_id = $1 and rr.semester_id = $2
        and rr.published_at is not null and not rr.withheld
      limit 1`,
    [userId, semesterId]
  )).rows[0]);
  if (!owned) throw notFound('No published marksheet found for this semester.');
  await assertOrgResultsActive(owned.org_id);

  const marksheet = await buildMarksheetData(owned.org_id, userId, semesterId, true);
  if (format === 'pdf') {
    const pdfBytes = buildMarksheetPdf({
      orgName: marksheet.orgName,
      studentName: marksheet.student.name,
      email: marksheet.student.email,
      rollNumber: marksheet.student.rollNumber,
      registrationNumber: marksheet.student.registrationNumber,
      departmentName: marksheet.student.departmentName,
      academicYearLabel: marksheet.semester.academicYearName,
      semesterLabel: marksheet.semester.label,
      issuedAt: marksheet.issuedAt,
      verificationCode: marksheet.verificationCode,
      summary: marksheet.summary,
      records: marksheet.records,
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename(`marksheet-${marksheet.semester.label}`, 'pdf')}"`);
    return res.send(pdfBytes);
  }

  return res.json(marksheet);
});
