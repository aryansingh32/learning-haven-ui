// Pure RFC-4180 CSV parser and validator for bulk grading uploads.

import { round2 } from './scoringV2';

export interface BulkGradeRow {
  line: number;
  attemptId: string | null;
  studentRef: string | null;
  questionId: string;
  marks: number;
  feedback: string | null;
  reason: string | null;
}

export interface BulkGradeIssue {
  line: number;
  field?: string;
  message: string;
}

export interface BulkGradesOptions {
  maxRows?: number;
  requireReason?: boolean;
  /** Optional map of questionId -> max marks for immediate bounds validation. */
  maxMarksByQuestion?: Record<string, number>;
}

export interface BulkGradesParseResult {
  headers: string[];
  rows: BulkGradeRow[];
  errors: BulkGradeIssue[];
  summary: {
    totalRows: number;
    validRows: number;
    errorRows: number;
    duplicateRows: number;
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseCsvRecords(input: string): Array<{ line: number; cells: string[] }> {
  const text = input.replace(/^\uFEFF/, '');
  const records: Array<{ line: number; cells: string[] }> = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  let line = 1;
  let rowStartLine = 1;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === '\n') line += 1;
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      row.push(cell);
      cell = '';
      if (row.some((c) => c.trim().length > 0)) {
        records.push({ line: rowStartLine, cells: row });
      }
      row = [];
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      line += 1;
      rowStartLine = line;
    } else {
      cell += ch;
    }
  }

  row.push(cell);
  if (row.some((c) => c.trim().length > 0)) {
    records.push({ line: rowStartLine, cells: row });
  }
  return records;
}

function normHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function stripLeadingFormulaQuote(v: string): string {
  // Reverses Excel formula-neutralizing leading apostrophe only if followed by formula trigger.
  if (v.startsWith("'") && /^[=+\-@\t\r]/.test(v.slice(1))) return v.slice(1);
  return v;
}

export function parseBulkGradesCsv(csv: string, options: BulkGradesOptions = {}): BulkGradesParseResult {
  const maxRows = options.maxRows ?? 5000;
  const records = parseCsvRecords(typeof csv === 'string' ? csv : '');
  const errors: BulkGradeIssue[] = [];

  if (records.length === 0) {
    return {
      headers: [],
      rows: [],
      errors: [{ line: 1, message: 'CSV file is empty.' }],
      summary: { totalRows: 0, validRows: 0, errorRows: 1, duplicateRows: 0 },
    };
  }

  const headers = records[0].cells.map(normHeader);
  const idx = (names: string[]) => headers.findIndex((h) => names.includes(h));

  const attemptCol = idx(['attempt_id', 'attemptid']);
  const studentCol = idx(['student_ref', 'studentref', 'student_email', 'email', 'roll_number', 'roll']);
  const questionCol = idx(['question_id', 'questionid', 'question']);
  const marksCol = idx(['marks', 'score', 'awarded_marks']);
  const feedbackCol = idx(['feedback', 'comment', 'comments']);
  const reasonCol = idx(['reason', 'adjustment_reason', 'note']);

  if (attemptCol === -1 && studentCol === -1) {
    errors.push({ line: records[0].line, message: 'Header must include attempt_id or student_ref (email/roll_number).' });
  }
  if (questionCol === -1) {
    errors.push({ line: records[0].line, field: 'question_id', message: 'Header must include question_id.' });
  }
  if (marksCol === -1) {
    errors.push({ line: records[0].line, field: 'marks', message: 'Header must include marks.' });
  }
  if (errors.length > 0) {
    return {
      headers,
      rows: [],
      errors,
      summary: { totalRows: Math.max(0, records.length - 1), validRows: 0, errorRows: errors.length, duplicateRows: 0 },
    };
  }

  const dataRecords = records.slice(1);
  if (dataRecords.length > maxRows) {
    errors.push({ line: records[0].line, message: `CSV exceeds maximum of ${maxRows} data rows.` });
    return {
      headers,
      rows: [],
      errors,
      summary: { totalRows: dataRecords.length, validRows: 0, errorRows: 1, duplicateRows: 0 },
    };
  }

  const seen = new Set<string>();
  const rows: BulkGradeRow[] = [];
  let duplicateRows = 0;
  let errorRows = 0;

  for (const rec of dataRecords) {
    const rowErrors: BulkGradeIssue[] = [];
    const get = (c: number) => (c >= 0 ? stripLeadingFormulaQuote((rec.cells[c] ?? '').trim()) : '');

    const rawAttempt = get(attemptCol);
    const rawStudent = get(studentCol);
    const rawQuestion = get(questionCol);
    const rawMarks = get(marksCol);
    const rawFeedback = get(feedbackCol);
    const rawReason = get(reasonCol);

    if (!rawAttempt && !rawStudent) {
      rowErrors.push({ line: rec.line, field: 'attempt_id', message: 'Provide either attempt_id or student_ref.' });
    }
    if (rawAttempt && !UUID_RE.test(rawAttempt)) {
      rowErrors.push({ line: rec.line, field: 'attempt_id', message: `Invalid attempt_id UUID "${rawAttempt}".` });
    }
    if (!rawQuestion || !UUID_RE.test(rawQuestion)) {
      rowErrors.push({ line: rec.line, field: 'question_id', message: `Invalid question_id UUID "${rawQuestion}".` });
    }

    const parsedMarks = rawMarks === '' ? Number.NaN : Number(rawMarks);
    if (!Number.isFinite(parsedMarks) || parsedMarks < 0) {
      rowErrors.push({ line: rec.line, field: 'marks', message: `Marks must be a finite non-negative number (got "${rawMarks}").` });
    } else if (options.maxMarksByQuestion && rawQuestion in options.maxMarksByQuestion) {
      const max = options.maxMarksByQuestion[rawQuestion];
      if (Number.isFinite(max) && parsedMarks > max) {
        rowErrors.push({ line: rec.line, field: 'marks', message: `Marks ${parsedMarks} exceeds question maximum ${max}.` });
      }
    }

    if (rawFeedback.length > 5000) {
      rowErrors.push({ line: rec.line, field: 'feedback', message: 'Feedback exceeds 5000 characters.' });
    }
    if (rawReason.length > 500) {
      rowErrors.push({ line: rec.line, field: 'reason', message: 'Reason exceeds 500 characters.' });
    }
    if (options.requireReason && rawReason.length < 3) {
      rowErrors.push({ line: rec.line, field: 'reason', message: 'Reason (at least 3 characters) is required.' });
    }

    const dedupeKey = `${(rawAttempt || rawStudent).toLowerCase()}::${rawQuestion.toLowerCase()}`;
    if (rowErrors.length === 0 && seen.has(dedupeKey)) {
      duplicateRows += 1;
      rowErrors.push({ line: rec.line, message: `Duplicate grade entry for ${rawAttempt || rawStudent} and question ${rawQuestion}.` });
    }
    seen.add(dedupeKey);

    if (rowErrors.length > 0) {
      errorRows += 1;
      errors.push(...rowErrors);
      continue;
    }

    rows.push({
      line: rec.line,
      attemptId: rawAttempt || null,
      studentRef: rawStudent || null,
      questionId: rawQuestion,
      marks: round2(parsedMarks),
      feedback: rawFeedback || null,
      reason: rawReason || null,
    });
  }

  return {
    headers,
    rows,
    errors,
    summary: {
      totalRows: dataRecords.length,
      validRows: rows.length,
      errorRows,
      duplicateRows,
    },
  };
}
