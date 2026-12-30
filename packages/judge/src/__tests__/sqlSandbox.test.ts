import { evaluateSqlSubmission } from '../sqlSandbox';

describe('sqlSandbox (isolated sqlite3 in-memory evaluator)', () => {
  const setupSql = `
    CREATE TABLE students (id INTEGER PRIMARY KEY, name TEXT NOT NULL, dept TEXT NOT NULL, score INTEGER NOT NULL);
    INSERT INTO students VALUES (1, 'Aarav', 'CSE', 92), (2, 'Diya', 'ECE', 85), (3, 'Rohan', 'CSE', 78);
  `;

  it('evaluates matching SELECT queries regardless of row order when orderSensitive=false', async () => {
    const res = await evaluateSqlSubmission({
      mode: 'sql_query',
      setupSql,
      studentSql: `SELECT name, score FROM students WHERE dept = 'CSE';`,
      testCases: [
        {
          id: 'c1',
          label: 'CSE students',
          expectedColumns: ['name', 'score'],
          expectedRows: [['Rohan', 78], ['Aarav', 92]],
          orderSensitive: false,
        },
      ],
    });
    expect(res.ok).toBe(true);
    expect(res.passed).toBe(1);
    expect(res.cases[0].passed).toBe(true);
  });

  it('detects wrong order when orderSensitive=true and mismatched columns', async () => {
    const res = await evaluateSqlSubmission({
      mode: 'sql_query',
      setupSql,
      studentSql: `SELECT name, score FROM students WHERE dept = 'CSE' ORDER BY score ASC`,
      testCases: [
        {
          id: 'ord',
          expectedColumns: ['name', 'score'],
          expectedRows: [['Aarav', 92], ['Rohan', 78]],
          orderSensitive: true,
        },
      ],
    });
    expect(res.ok).toBe(true);
    expect(res.passed).toBe(0);
    expect(res.cases[0].error).toMatch(/did not match/i);
  });

  it('blocks DDL/DML writes, ATTACH, and multi-statement SQL injection in sql_query mode', async () => {
    const dropRes = await evaluateSqlSubmission({
      mode: 'sql_query',
      setupSql,
      studentSql: 'DROP TABLE students',
      testCases: [{ id: 'drop', expectedRows: [] }],
    });
    expect(dropRes.passed).toBe(0);
    expect(dropRes.cases[0].error).toMatch(/disallowed/i);

    const attachRes = await evaluateSqlSubmission({
      mode: 'sql_query',
      setupSql,
      studentSql: `ATTACH DATABASE '/etc/passwd' AS p`,
      testCases: [{ id: 'att', expectedRows: [] }],
    });
    expect(attachRes.passed).toBe(0);
    expect(attachRes.cases[0].error).toMatch(/disallowed/i);

    const multiRes = await evaluateSqlSubmission({
      mode: 'sql_query',
      setupSql,
      studentSql: `SELECT 1; DROP TABLE students`,
      testCases: [{ id: 'multi', expectedRows: [[1]] }],
    });
    expect(multiRes.passed).toBe(0);
    expect(multiRes.cases[0].error).toMatch(/single/i);
  });

  it('aborts runaway recursive CTEs via progress handler limit', async () => {
    const res = await evaluateSqlSubmission({
      mode: 'sql_query',
      setupSql: '',
      studentSql: `WITH RECURSIVE inf(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM inf) SELECT count(*) FROM inf`,
      testCases: [{ id: 'cte', expectedRows: [[0]] }],
      maxOps: 20_000,
    });
    expect(res.ok).toBe(true);
    expect(res.passed).toBe(0);
    expect(res.cases[0].error).toMatch(/limit|interrupted|timed out/i);
  });

  it('evaluates DDL schema design tasks with foreign keys and verifySql', async () => {
    const res = await evaluateSqlSubmission({
      mode: 'sql_schema',
      setupSql: '',
      studentSql: `
        CREATE TABLE courses (code TEXT PRIMARY KEY, title TEXT NOT NULL, credits INTEGER NOT NULL CHECK (credits > 0));
        CREATE TABLE enrollments (student_id INTEGER NOT NULL, course_code TEXT NOT NULL REFERENCES courses(code), PRIMARY KEY (student_id, course_code));
      `,
      testCases: [
        {
          id: 'schema1',
          seedSql: `INSERT INTO courses VALUES ('CS301', 'DSA', 4); INSERT INTO enrollments VALUES (1, 'CS301');`,
          verifySql: `SELECT c.code, count(e.student_id) FROM courses c JOIN enrollments e ON e.course_code = c.code GROUP BY c.code`,
          expectedRows: [['CS301', 1]],
        },
      ],
    });
    expect(res.ok).toBe(true);
    expect(res.passed).toBe(1);
  });

  it('allows semicolons inside string literals while blocking multiple statements', async () => {
    const semiLiteral = await evaluateSqlSubmission({
      mode: 'sql_query',
      setupSql,
      studentSql: `SELECT ';' AS sep, count(*) FROM students;`,
      testCases: [{ id: 'semi', expectedRows: [[';', 3]] }],
    });
    expect(semiLiteral.ok).toBe(true);
    expect(semiLiteral.passed).toBe(1);
  });
});
