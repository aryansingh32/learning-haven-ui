## Audit Summary Counts (Part G + Part H: 93 items total)
- `[x]` Implemented: **22**
- `[~]` Partial / Limited: **22**
- `[ ]` Not Implemented: **49**
- `[?]` Unclear / Ambiguous: **0**
- `[!]` Broken / Critical Security or Integrity Defect: **0** *(note: key bugs/security flaws are called out inline under `[x]`/`[~]` items, especially G1.13, G1.14, G1.16, G2.03, G2.04, G2.15, G2.16, G2.17, H1.01, H1.17)*
- `[N/A]` Not Applicable: **0**

Double-check sum: G1 (18) + G2 (17) + G3 (10) + H1 (23) + H2 (11) + H3 (14) = 93.
Count breakdown:
- G1 (18): `[x]`=8 (G1.01, G1.02, G1.05, G1.06, G1.08, G1.12, G1.15, G1.17), `[~]`=7 (G1.03, G1.04, G1.11, G1.13, G1.14, G1.16, G1.18), `[ ]`=3 (G1.07, G1.09, G1.10)
- G2 (17): `[x]`=3 (G2.01, G2.02, G2.07), `[~]`=6 (G2.03, G2.04, G2.05, G2.06, G2.15, G2.17), `[ ]`=8 (G2.08, G2.09, G2.10, G2.11, G2.12, G2.13, G2.14, G2.16)
- G3 (10): `[x]`=0, `[~]`=1 (G3.05), `[ ]`=9 (G3.01, G3.02, G3.03, G3.04, G3.06, G3.07, G3.08, G3.09, G3.10)
- H1 (23): `[x]`=9 (H1.01, H1.03, H1.04, H1.05, H1.11, H1.15, H1.17, H1.19, H1.22), `[~]`=4 (H1.14, H1.18, H1.20, H1.21), `[ ]`=10 (H1.02, H1.06, H1.07, H1.08, H1.09, H1.10, H1.12, H1.13, H1.16, H1.23)
- H2 (11): `[x]`=0, `[~]`=2 (H2.09, H2.11), `[ ]`=9 (H2.01, H2.02, H2.03, H2.04, H2.05, H2.06, H2.07, H2.08, H2.10)
- H3 (14): `[x]`=2 (H3.02, H3.13), `[~]`=2 (H3.01, H3.03), `[ ]`=10 (H3.04, H3.05, H3.06, H3.07, H3.08, H3.09, H3.10, H3.11, H3.12, H3.14)
Wait — recount exact totals across sections:
- `[x]`: 8 + 3 + 0 + 9 + 0 + 2 = **22**
- `[~]`: 7 + 6 + 1 + 4 + 2 + 2 = **22**
- `[ ]`: 3 + 8 + 9 + 10 + 9 + 10 = **49**
Total = 22 + 22 + 49 = **93**.

---

## PART G — AUTOMATED EVALUATION AND GRADING

### G1. Automatic grading

**G1.01 — MCQ automatic grading — `[x]`**
- **Core:** `packages/assessment-core/src/scoring.ts:122-132` (`scoreQuestion` handles `'mcq'` and `'tf'`; deduplicates `selected_options` and `correct_options`, requires exact length 1 match, awards `round2(question.marks)` or `safeNeg(question.negative_marks)`).
- **API:** `apps/campus-api/src/services/attempts.ts:276-315` (`finalize` scores from DB-saved `answers` against `public.test_attempt_questions` snapshot via `loadAttemptQuestions`); `apps/api/src/modules/testseries/services/testseries.service.ts:21-31, 332-349` (maps `'tf'` to `'mcq'`, calls `scoreAttempt` against `test_attempt_questions` snapshot); `apps/api/src/modules/learning/services/chapterQuiz.ts:91-110` (`gradeQuiz`); `apps/api/src/modules/learning/services/mock-test.service.ts:104-179`.
- **DB/RLS:** `20260906000001_testseries_core.sql`, `20261019000001_campus_question_types.sql`, `20261226000002_s1_attempt_protection.sql:23-56` (`public.test_attempt_questions` server-only, FORCE RLS, revoked from `authenticated`/`anon`). Direct student writes to `public.test_attempts` revoked in `20261226000001_s0_security_containment.sql:251-254`.
- **UI:** `apps/web/src/pages/campus/CampusExamPage.tsx:271-306`, `apps/web/src/pages/testseries/CBTTestPage.tsx:290-300`, `apps/campus/src/pages/TestEditor.tsx:419-467`.
- **Tests:** `packages/assessment-core/src/__tests__/scoring.test.ts:44-76, 185-190`; `apps/api/src/modules/testseries/__tests__/testseries.service.test.ts:57-85`; `apps/campus-api/src/__tests__/campus.integration.test.ts:1041-1055`.
- **Missing/Bugs:** None major; note `testseries.service.ts:360-388` (`autosaveAnswer`) does **not** validate `selectedOptions` against the question's valid option IDs or enforce single-option selection for MCQ (unlike `campus-api/src/services/attempts.ts:881-886`), though `scoring.ts` rejects length != 1 safely.

**G1.02 — Multiple-answer grading — `[x]`**
- **Core:** `packages/assessment-core/src/scoring.ts:134-144` (`question_type === 'msq'`, deduplicates & sorts both sets, exact-set match, awards `round2(question.marks)` or `0`).
- **API:** `apps/campus-api/src/services/attempts.ts:276-315, 880-895` (validates option IDs against snapshot); `apps/api/src/modules/testseries/services/testseries.service.ts:21-31, 332-349`.
- **DB/RLS:** `20260906000001_testseries_core.sql:93-107`, `20261226000002_s1_attempt_protection.sql:23-56`.
- **UI:** `apps/web/src/pages/campus/CampusExamPage.tsx:271-306`, `apps/web/src/pages/testseries/CBTTestPage.tsx:302-312`, `apps/campus/src/pages/TestEditor.tsx:419-467`.
- **Tests:** `packages/assessment-core/src/__tests__/scoring.test.ts:78-100`.
- **Missing/Bugs:** Exact-match only (see G1.03/G1.04 for opt-in MSQ partial/negative deferred to S6a as noted in comments `scoring.ts:135`, `registry.ts:52-53`). Also `testseries.service.ts:360-388` lacks option-ID validation on autosave.

**G1.03 — Negative marking — `[~]`**
- **Core:** `packages/assessment-core/src/scoring.ts:73` (`safeNeg` clamps non-finite/negative inputs to `0` and returns `-(n)`). Applied to `'mcq'`, `'tf'`, `'fib'` (`scoring.ts:118, 130`). Hardcoded `0` for `'msq'`, `'nat'`, `'coding'`, `'descriptive'`.
- **API:** `apps/campus-api/src/routes/tests.ts:297` persists `negative_marks` only when `['mcq', 'tf', 'fib'].includes(q.type)`, forcing `0` otherwise. `apps/api/src/modules/admin/services/contentImport.service.ts` and `admin-testseries.service.ts:471` allow storing `negative_marks` on any type, though `scoring.ts` ignores it for MSQ/NAT/coding.
- **DB/RLS:** `20261226000002_s1_attempt_protection.sql:165-168` adds `check (negative_marks >= 0) not valid` on `testseries_questions` (and `>= 0` on `test_attempt_questions`).
- **UI:** `apps/campus/src/pages/TestEditor.tsx:20, 480-484` shows negative marks input only for `WITH_NEGATIVE = new Set(['mcq', 'tf', 'fib'])`. `apps/admin/src/pages/testseries/QuestionBankPage.tsx` exposes negative marks.
- **Tests:** `packages/assessment-core/src/__tests__/scoring.test.ts:49-53, 84-94, 112-115, 165-167, 185-199`.
- **Missing/Bugs:** Opt-in negative marking for MSQ and NAT is NOT implemented (`scoring.ts:135`, `registry.ts:52, 82` explicitly say "arrives in S6a"). Negative marking for `coding` or `descriptive` is unsupported. `campus-api/src/routes/tests.ts:206` accepts `negativeMarks: 0..100` without verifying `negativeMarks <= marks`. `testseries` CSV/admin also doesn't reject negative `negative_marks` in app validation (relying on DB `NOT VALID` check).

**G1.04 — Partial marking — `[~]`**
- **Core:** `packages/assessment-core/src/scoring.ts:146-162` gives proportional partial marks **only for `coding`**: `round2((question.marks * passed) / total)` (clamps `passed` to `[0, total]`). For `descriptive` and overridden `fib`/`mcq`/`msq`/`nat`/`tf`, partial marks exist only via manual `manual_marks` (`scoring.ts:103-108`).
- **API:** `apps/campus-api/src/services/attempts.ts:327-373` computes `tests_passed / tests_total`.
- **UI:** `apps/web/src/pages/campus/CampusResultPage.tsx:177-186` displays partial coding scores and `testsPassed/testsTotal`.
- **Tests:** `packages/assessment-core/src/__tests__/scoring.test.ts:157-159, 84-88, 211-222`; `apps/campus-api/src/__tests__/campus.integration.test.ts:453-459`.
- **Missing/Bugs:** **No automatic partial marking for MSQ** (`scoring.ts:135`: exact-set match only; comment defers to S6a). **No per-test-case weighted marks** for coding (all test cases including sample tests have equal weight — a student passing only sample tests gets partial marks!). No partial credit on multi-blank FIB or rubric-criteria sums.

**G1.05 — Numerical tolerance — `[x]`**
- **Core:** `packages/assessment-core/src/scoring.ts:75, 164-177` (`Math.abs(value - question.nat_answer) <= tolerance + FP_EPS`, `FP_EPS = 1e-9`; guards non-finite `nat_answer` and clamps negative tolerance to `0`).
- **API:** `apps/campus-api/src/routes/tests.ts:201-202, 296`; `apps/api/src/modules/testseries/services/testseries.service.ts:26-27`.
- **DB/RLS:** `20260906000001_testseries_core.sql:98-99`, `20261226000002_s1_attempt_protection.sql:169-172` (`check (nat_tolerance >= 0) not valid`).
- **UI:** `apps/campus/src/pages/TestEditor.tsx:473-476` ("Allowed error (±)"), `apps/admin/src/pages/testseries/QuestionBankPage.tsx:136-140`, `apps/web/src/pages/campus/CampusExamPage.tsx:329-344`, `apps/web/src/pages/testseries/CBTTestPage.tsx:314-319`.
- **Tests:** `packages/assessment-core/src/__tests__/scoring.test.ts:102-128`.
- **Missing/Bugs:** Minor: `apps/web/src/pages/testseries/CBTTestPage.tsx:246` converts `Number(natInput)` without checking `Number.isFinite`, and `testseries.service.ts:360-388` doesn't check `Number.isFinite` beyond Zod `z.number()`. No asymmetric `[min, max]` range tolerance or percentage tolerance, only `±tolerance`.

**G1.06 — Case-insensitive matching — `[x]`**
- **Core:** `packages/assessment-core/src/scoring.ts:87-96` (`normalizeTextAnswer`: `NFKC`, `trim()`, collapse whitespace `\s+`, strip trailing `[.。]+`, `.toLowerCase()` unless `caseSensitive = true`; `textAnswerMatches`).
- **API:** `apps/campus-api/src/routes/tests.ts:212, 282` (`judgeConfig = { caseSensitive: true }` when requested), `apps/campus-api/src/services/attempts.ts:127` (`case_sensitive: q.judge_config?.caseSensitive === true`).
- **UI:** `apps/campus/src/pages/TestEditor.tsx:439-443` ("Capital letters matter (e.g. chemical formulas)").
- **Tests:** `packages/assessment-core/src/__tests__/scoring.test.ts:192-215`.
- **Missing/Bugs:** `apps/api/src/modules/learning/services/chapterQuiz.ts:44` also trims & lowercases string answers for chapter quizzes. `packages/assessment-core/src/judging.ts:76-81` (`scalar`) lowercases `true`/`false`/`null`/`none` for coding output compare, while regular strings in coding remain case-sensitive. No `caseSensitive` toggle in CSV import (`apps/campus-api/src/routes/tests.ts:471-484` omits `judge_config` for imported FIB rows).

**G1.07 — Keyword-based evaluation — `[ ]`**
- **Evidence:** Searched `packages/assessment-core/src`, `apps/campus-api/src`, `apps/api/src`. Only hit is `packages/assessment-core/src/questionSheet.ts:48` where `keywords` is merely a CSV header alias for `tags`.
- **Missing:** No keyword extraction, synonym list, must-include/forbidden keyword scoring, or regex matching for descriptive/short-answer questions.

**G1.08 — Fill-in-the-blank grading — `[x]`**
- **Core:** `packages/assessment-core/src/scoring.ts:116-120` (`question_type === 'fib'`, calls `textAnswerMatches`, supports multiple accepted answers in `text_answers[]`, `case_sensitive`, and negative marking).
- **API:** `apps/campus-api/src/routes/tests.ts:211-212, 240-243, 299`; `apps/campus-api/src/services/attempts.ts:844-863` (500-char limit), `647-695` (`marking` exposes `autoCorrect` so evaluators can override near misses).
- **DB/RLS:** `20261019000001_campus_question_types.sql:29, 36-39` (`text_answers jsonb`, length 1..20 check).
- **UI:** `apps/campus/src/pages/TestEditor.tsx:435-443`, `apps/web/src/pages/campus/CampusExamPage.tsx:308-314`, `apps/campus/src/pages/Marking.tsx:100-104, 130-135`.
- **Tests:** `packages/assessment-core/src/__tests__/scoring.test.ts:192-215`; `apps/campus-api/src/__tests__/campus.integration.test.ts:1013-1064`.
- **Missing/Bugs:** Single blank per question only (no multi-blank template `___ ... ___` with per-blank scoring). Blocked in practice Test Series (`apps/campus-api/src/routes/tests.ts:266-271`, `registry.ts:101`).

**G1.09 — SQL query evaluation — `[ ]`**
- **Evidence:** Searched `packages/assessment-core/src`, `packages/judge/src`, `apps/campus-api/src`, `apps/api/src`. Only mention is dependency note `packages/assessment-core/src/modules.ts:204` (`'sql/git/linux sandboxes (B3.05-B3.10)'`).
- **Missing:** No SQL question type, schema fixture runner, or query-result comparator anywhere in code or migrations.

**G1.10 — File validation — `[ ]`**
- **Evidence:** Only file validation in assessment code is roster/question CSV/XLSX parsing (`apps/campus/src/lib/sheets.ts`, `apps/campus-api/src/routes/org.ts`, `tests.ts`) and webcam JPEG magic-byte/size check (`apps/campus-api/src/services/attempts.ts:1002-1010`).
- **Missing:** No student file-upload question type, no submission file type/MIME/magic-byte/size/virus validation or automated file evaluator.

**G1.11 — Programming evaluation — `[~]`**
- **Core:** `packages/judge/src/judge.ts:1-135`, `harness.ts`, `cpp.ts`, `java.ts`, `runner.ts`; `packages/assessment-core/src/judging.ts` (`exact`, `unordered`, `unordered_deep` output comparison, `NUMBER_TOLERANCE = 1e-6`). Supports 4 languages (`javascript`, `python`, `java`, `cpp`).
- **API:** `apps/campus-api/src/services/attempts.ts:327-373, 916-951` (sample run + full hidden-test grading on submit); `apps/api/src/modules/learning/controllers/judge.controller.ts:30-140` (practice problems); `apps/api/src/modules/execution/services/javaExecutor.ts` & `judge0.service.ts`.
- **DB/RLS:** `20261010000001_problem_judging.sql`, `20261011000001_campus_coding_questions.sql` (`question_test_cases` RLS restricted to `campus.can_author_question`).
- **UI:** `apps/campus/src/pages/TestEditor.tsx:222-279`, `apps/campus/src/pages/content/ProblemEditor.tsx`, `apps/web/src/features/campus/CodingQuestion.tsx` (in campus folder).
- **Tests:** `packages/judge/src/__tests__/judge.test.ts:1-326`; `apps/campus-api/src/__tests__/campus.integration.test.ts:420-500`.
- **Missing/Bugs:**
  1. Only function-signature/Solution-class problems (no stdin/stdout mode for JS/Python/C++; C++ rejects `main()` at `judge.ts:55-57`; Java `wrapJavaCode` has `hasMain` branch at `java.ts:36-40`, but `judgeJava` at `judge.ts:88-90` rejects any code without `class Solution {`).
  2. **Legacy security/bug gap in `apps/api/src/modules/execution/services/javaExecutor.ts:343` & `judge0.service.ts:144`:** Those older Java paths still send `${tc.input}||${tc.output}` on stdin to the student's program (unlike `packages/judge/src/judge.ts:93-95` which fixed this by passing `output: ''`).
  3. **Java `wrapJavaCode` (`packages/judge/src/java.ts:62-70`):** Calls the *first* declared public method via reflection, ignoring `hint` (so if a student adds a helper public method before the target method, it invokes the wrong one).
  4. **C++ harness (`packages/judge/src/cpp.ts:25-37`):** Rejects `pair`, `map`, `set`, `unordered_map`, `ListNode`, `TreeNode`, etc.
  5. **Practice `judge.ts`:** No `compareOutputs` string-vs-number fuzz issues? Actually `parseLoose` parses `"[eat, tea]"` leniently; JS/Python harnesses inject `code` verbatim into the same process/global scope as the harness (random `marker` mitigates stdout spoofing in `parseMarked`, though `javascriptHarness` does sloppy-mode `Function.caller` — test at `judge.test.ts:254-266` shows duplicate-marker detection catches spoofing, **however** if user code prints the marker *and calls `process.exit(0)`* before the harness runs, or overrides `console.log`/`print`/`JSON.stringify`, wait: overriding `JSON.stringify` could alter serialized outputs, and `sys.stdout` redirect affects the harness in Python; C++ captures `cout` per test but `printf` still goes directly to stdout!).
  6. **All tests run in a single process** (`runner.ts`, `judge.ts`), so a crash/OOM/infinite loop on test 1 kills all subsequent tests (no per-test isolation).
  7. **No `judge_config` validation of `memory_limit` / `time_limit`** (see G1.13/G1.14).
  8. **Local runner has zero OS/container/network/filesystem isolation** (`runner.ts:1-5, 118-151` explicitly warns dev-only; spawns raw host processes with `HOME=os.tmpdir()` and `PATH`, though refused when `environment === 'production'`).

**G1.12 — Hidden test-case evaluation — `[x]`**
- **Core:** `packages/judge/src/judge.ts:28-32` (`verdictFor` returns only `{ index, passed, isSample: false }` plus generic error string for hidden tests). `packages/judge/src/judge.ts:93-95` passes `output: ''` to Java harness so expected outputs never enter the student process or `Main.java` source.
- **API:** `apps/campus-api/src/services/attempts.ts:575-580, 600-605` sends only `is_sample` cases in `getAttemptView`; `runSamples` (`attempts.ts:916-951`) filters `is_sample`; `gradeCodingAnswers` (`attempts.ts:327-373`) runs all cases from `test_attempt_questions` snapshot.
- **DB/RLS:** `20261011000001_campus_coding_questions.sql:48-68`, `20261010000001_problem_judging.sql:23`, `20261226000001_s0_security_containment.sql:151-171` (redacts hidden test inputs from `campus.audit_log`), `20261226000002_s1_attempt_protection.sql:23-56` (`test_attempt_questions` server-only).
- **Tests:** `packages/judge/src/__tests__/judge.test.ts:43-50, 276-310, 319-325`; `apps/campus-api/src/__tests__/campus.integration.test.ts:427-429`; `apps/api/supabase/tests/s0_security_containment.sql:87-91`.
- **Missing/Bugs:** Minor: `apps/api/src/modules/execution/services/judge0.service.ts:144` and `javaExecutor.ts:343` (legacy Forge API Java endpoint, not `@repo/judge`) still leak expected outputs on stdin.

**G1.13 — Time-limit evaluation — `[~]`**
- **Core:** `packages/judge/src/runner.ts:53` hardcodes Judge0 `LIMITS = { cpu_time_limit: 5, wall_time_limit: 10, memory_limit: 256_000 }`. Local runner hardcodes `LOCAL_TIMEOUT_MS = 10_000` (`runner.ts:106`). `judge0.service.ts:32-36` similarly hardcodes `5s / 10s`.
- **API:** No per-problem or per-question `time_limit_ms` field read or passed to Judge0 anywhere in `packages/judge/src/*`, `apps/campus-api/src/services/judge.ts`, or `apps/api/src/modules/learning/controllers/judge.controller.ts`.
- **Classification:** `runner.ts:81-83` maps Judge0 `status.id === 5` (`TIME_LIMIT`) to `'time_limit'`, returning `'Time Limit Exceeded'` (`judge.ts:40, 68, 98`).
- **Tests:** No unit test asserting TLE classification in `packages/judge/src/__tests__/judge.test.ts`.
- **Missing/Bugs:**
  1. **No configurable per-question time limit** (global hardcoded 5s CPU / 10s wall for ALL tests combined, not per test!).
  2. **Status mapping gap:** Judge0 `timeoutMs` poll deadline (`runner.ts:75`) throws an `Error('Judge0 did not finish in time')`, which `judge.ts:127-133` catches and converts to `JudgeUnavailableError` (leaving exam `pending`) instead of TLE.
  3. **Local runner `exec` (`runner.ts:138`):** Kills only the direct child PID (`child.kill('SIGKILL')`), not a process group — subprocesses spawned by user code can survive timeout.
  4. **One slow test fails ALL tests** (0/N marks) because all tests share a single execution (`judge.ts:40, 68, 98`).

**G1.14 — Memory-limit evaluation — `[~]`**
- **Core:** `packages/judge/src/runner.ts:53` hardcodes Judge0 `memory_limit: 256_000` KB. Local runner passes `-Xmx256m` only to Java (`runner.ts:159, 163`) and **NO memory limit at all** for JS, Python, or C++ (`runner.ts:166-176`)! Peak memory is only *sampled* on Linux via `/proc/${pid}/status` `VmHWM` every 2ms (`runner.ts:126-133`).
- **Judge0 status classification bug (`packages/judge/src/runner.ts:52, 81-83`):** `STATUS` only defines `IN_QUEUE: 1, PROCESSING: 2, TIME_LIMIT: 5, COMPILATION_ERROR: 6`. There is **NO Memory Limit Exceeded (MLE) verdict** in `Verdict` union (`harness.ts:15`). Judge0 MLE (typically status 11/SIGSEGV, 13/SIGXFSZ, or 17/internal depending on Judge0 config/exit) falls into `sub.status.id >= 7` → `'runtime_error'` → `'Runtime Error'`. Similarly `judge.ts:12-18` has no `Memory Limit Exceeded` verdict, and `Output Limit Exceeded` is also absent.
- **Missing/Bugs:**
  1. No per-question/per-problem `memory_limit_kb` configuration.
  2. No MLE verdict/classification in `packages/judge`.
  3. No OS/rlimit memory enforcement in local runner for Python/JS/C++.
  4. In local runner, `VmHWM` misses fast exits (<2ms) and child processes.
  5. `memoryKb` is reported in `JudgeResult` and saved in practice `SubmissionHistoryService.record`, but **never compared against any threshold** and **never persisted in Campus `test_attempts`**.
  6. Note `packages/judge/src/__tests__/memory.test.ts` exists (not read completely, check runner helpers).

**G1.15 — Code compilation error handling — `[x]`**
- **Core:** `packages/judge/src/runner.ts:81, 160, 168` (`outcome: 'compile_error'` for Judge0 `status.id === 6`, local `javac`/`g++` non-zero exit). `judge.ts:43-44` detects JS/Python `SyntaxError|IndentationError`. `judge.ts:67, 79-82, 97` returns `verdict: 'Compilation Error'`, strips generated `main.cpp` path, slices message to 4000 chars.
- **API:** Surfaces `verdict`, `message`, `passed: 0` cleanly in `runSamples` and practice `judge`/`run`. In exams, `gradeCodingAnswers` (`attempts.ts:355-356`) marks `grading: 'judged', tests_passed: 0, tests_total: cases.length`.
- **Tests:** `packages/judge/src/__tests__/judge.test.ts:61-63, 84-85, 136-139, 198-212`.
- **Missing/Bugs:** Minor: `judge.ts:43-44` checks `run.stderr` only for `/SyntaxError|IndentationError/` (so other Python compile-time errors or JS non-syntax top-level failures get classified as Runtime Error). Note `apps/campus-api/src/services/attempts.ts:355-356` does **not** store the verdict/compiler message on `test_attempts.answers` so students/faculty cannot see *why* a submitted coding answer scored 0.

**G1.16 — Automatic regrading — `[~]`**
- **API:** `apps/campus-api/src/routes/assignments.ts:253-279` exposes `POST /orgs/:orgId/assignments/:assignmentId/regrade` with `{ rejudge: boolean = false }`. Default (`rejudge: false`) re-runs only `grading === 'pending'` answers; `rejudge: true` re-runs all coding answers. Requires `assessments.grade` AND `reports.view`.
- **Core/Service:** `apps/campus-api/src/services/attempts.ts:327-373` (`gradeCodingAnswers`) scores against `loadAttemptQuestions` snapshot (`test_attempt_questions.test_cases` when present, falling back to live `question_test_cases` only for legacy pre-S1 attempts).
- **UI:** `apps/campus/src/pages/AssignmentResults.tsx:36-44, 102-106` shows **"Grade now" button ONLY when `summary.gradingPending > 0`** and hardcodes empty body `{}` (`rejudge: false`).
- **Tests:** `apps/campus-api/src/__tests__/campus.integration.test.ts:461-478`.
- **Missing/Bugs:**
  1. **NO automatic background retry/worker** for pending coding answers when Judge0 comes back up (`runScheduler` in `notify.ts` does NOT call `gradeCodingAnswers`).
  2. **NO regrade for MCQ/MSQ/NAT/TF/FIB** after an answer-key correction! `regrade` only touches `question_type === 'coding'` (`attempts.ts:346`).
  3. **Comment vs behavior contradiction (`assignments.ts:257-259` vs `attempts.ts:331-334`):** The route comment claims `rejudge` re-runs "e.g. after fixing a question's test cases", **but** S1 snapshots freeze `test_cases` inside `public.test_attempt_questions` with an immutable trigger, so `rejudge: true` re-runs against the *old* frozen test cases (not updated ones) for all post-S1 attempts!
  4. **No UI for `rejudge: true`** in `AssignmentResults.tsx` (only pending button).
  5. **No audit log row** written to `campus.attempt_adjustments` or `campus.audit_log` when staff trigger `/regrade`!
  6. **Permission bug for evaluators:** `evaluator` role only has `assessments.grade` (not `reports.view`, see `20261008000002_campus_tenancy.sql:138`), so evaluators get 403 on `/regrade` (`assignments.ts:265`).
  7. **Bug in pending query (`assignments.ts:271`):** Checks `x->>'grading' = 'pending'` without checking `code` is non-empty, so it pulls in attempts that only have pending *descriptive* answers (unnecessarily iterating them).
  8. **Sequential synchronous loop** inside HTTP request (`assignments.ts:274-278`) — large classes can time out the HTTP request with no queue/job tracking.

**G1.17 — Score recalculation — `[x]`**
- **Core:** `packages/assessment-core/src/scoring.ts:185-192` (`scoreAttempt` is pure and deterministic over `(questions, answers)`).
- **API:** `apps/campus-api/src/services/attempts.ts:268-270` (`rescore`) is called inside `finalize`, `gradeCodingAnswers`, and `markAnswer` (`attempts.ts:1107-1110`), updating `score`, `correct_count`, `total_marks` atomically inside `FOR UPDATE` row lock (for `markAnswer`).
- **Tests:** `packages/assessment-core/src/__tests__/scoring.test.ts:130-150`, `apps/campus-api/src/__tests__/campus.integration.test.ts:474-478, 1068-1078`.
- **Missing/Bugs:**
  1. **No standalone "Recalculate all attempts for assignment" endpoint** for non-coding answer-key revisions.
  2. **Race in `gradeCodingAnswers` (`attempts.ts:327-373`):** Reads `attempt` without `FOR UPDATE`, runs async Judge0 calls, then overwrites the entire `answers` JSONB column (`attempts.ts:369-372`). If an evaluator simultaneously marks a descriptive answer (`markAnswer`) while Judge0 is running, `gradeCodingAnswers` **silently overwrites and loses** the evaluator's `manual_marks` and `feedback`!

**G1.18 — Graceful grading failure recovery — `[~]`**
- **Core:** `packages/judge/src/judge.ts:127-133` wraps any Judge0 network/HTTP/timeout error in `JudgeUnavailableError`.
- **API:** `apps/campus-api/src/services/attempts.ts:304-312` closes the attempt first, sets coding answers to `grading: 'pending'` (scored 0 via `scoring.ts:149-151`), and catches errors from `gradeCodingAnswers` so submission still succeeds safely (`attempts.ts:310-313`). Inside `gradeCodingAnswers` (`attempts.ts:358-365`), if Judge0 errors once, `judgeDown = true` circuit-breaks remaining coding answers in that attempt to `'pending'`. `runSamples` returns HTTP 503 with clear message (`attempts.ts:948-950`).
- **UI:** `apps/campus/src/pages/AssignmentResults.tsx:96-107` shows pending warning banner + "Grade now" button; `apps/web/src/pages/campus/CampusResultPage.tsx:194-198` tells student their code is waiting for faculty grading.
- **Tests:** `packages/judge/src/__tests__/judge.test.ts:131-134`; `apps/campus-api/src/__tests__/campus.integration.test.ts:461-478`.
- **Missing/Bugs:**
  1. **No automatic background retry/dead-letter queue** — requires manual click on "Grade now".
  2. **`judgeDown` is local to a single attempt**, so `POST /regrade` across 50 attempts still retries Judge0 on every attempt when Judge0 is down (`assignments.ts:274-278`).
  3. **Legacy `apps/api/src/modules/execution/services/judge0.service.ts:171-174` swallows Judge0 failures and returns `'Runtime Error'`** ("Code runner is unavailable") instead of throwing `JudgeUnavailableError`.
  4. **No error logging/alerting/failure reason saved** on `test_attempts.answers` when coding fails to grade.

---

### G2. Manual grading

**G2.01 — Faculty evaluation dashboard — `[x]`**
- **UI:** `apps/campus/src/pages/Marking.tsx:1-188` (dedicated route under `/o/:orgId/assignments/:assignmentId/marking`), linked from `AssignmentResults.tsx:73, 114` and `Assignments.tsx:61` (evaluators land directly on `/marking`). Shows pending badge per question, pending summary, word count, rubric panel, accepted answers panel, overall feedback tab, and "Next question to mark" jump link.
- **API:** `apps/campus-api/src/routes/assignments.ts:647-705` (`GET /:assignmentId/marking`), gated by `assessments.grade`.
- **DB/RLS:** `20261019000001_campus_question_types.sql:60-68` grants `assessments.grade` SELECT on `campus.assignments`, `public.test_attempts`, `campus.attempt_adjustments`.
- **Tests:** `apps/campus-api/src/__tests__/campus.integration.test.ts:1058-1081`.
- **Missing/Bugs:** There is NO cross-assignment global "My evaluation queue" dashboard (must open each assignment individually). Also evaluators (`assessments.grade` only) see `Assignments.tsx` and can jump to `/marking`, but cannot see `AssignmentResults.tsx` (`reports.view` required) or coding answers/submissions.

**G2.02 — Question-wise evaluation — `[x]`**
- **UI:** `apps/campus/src/pages/Marking.tsx:59-83, 86-114` groups answers by question (`Q{number} written / blank`), opens first question with pending answers, pins question stem + rubric/accepted answers in a sticky left sidebar while listing all student responses for that question on the right.
- **API:** `apps/campus-api/src/routes/assignments.ts:678-702` returns `questions[]` with `answers[]` per question in authored test order (`markingQuestions`, `attempts.ts:1138-1152`).
- **Tests:** `apps/campus-api/src/__tests__/campus.integration.test.ts:1058-1070`.
- **Missing/Bugs:** `markingQuestions` (`attempts.ts:1138-1152`) queries **live** `public.test_questions`/`testseries_questions` instead of `test_attempt_questions` snapshot! So rubric/body/marks/acceptedAnswers shown to evaluators could drift if a question was edited after attempts started (even though `markAnswer` validates against the snapshot). Also only includes `descriptive` and `fib` (`where x.type in ('descriptive', 'fib')`), excluding MCQ/MSQ/NAT/TF/coding overrides.

**G2.03 — Blind evaluation — `[~]`**
- **UI:** `apps/campus/src/pages/Marking.tsx:22-27, 51-53` has a **"Hide names" `<Switch>`** persisted in `localStorage` (`campus-blind-marking`).
- **API:** `apps/campus-api/src/routes/assignments.ts:655-692` accepts `?blind=1`, skips loading `public.users`, replaces `student` with `"Script ${i + 1}"`, sets `rollNumber: null`.
- **Tests:** `apps/campus-api/src/__tests__/campus.integration.test.ts:1058-1064`.
- **Missing/Bugs (CRITICAL BLIND-MARKING LEAKS!):**
  1. **Voluntary/client-toggled only** — no server-side org/assignment `enforceBlindMarking` policy (though `modules.ts:199` lists `defaultConfig: { enforceBlindMarking: false }`, nothing reads it). An evaluator simply toggles the switch off or omits `?blind=1` to see full names and roll numbers.
  2. **`attemptId` leak in `?blind=1` response (`assignments.ts:675, 684`):** Raw `attemptId` (real `public.test_attempts.id` UUID) is returned in both `scripts[]` and `questions[].answers[]`! Staff with `reports.view` or `assessments.invigilate` (e.g. faculty/admin) can immediately correlate `attemptId` to the student via `/live`, `/integrity`, or DB/URL. No opaque blind script token is generated.
  3. **Chronological order leak (`assignments.ts:662`):** `order by submitted_at` is deterministic, so `Script 1, Script 2...` exposes submission order (correlates with `AssignmentResults.tsx` `submittedAt` timestamps!). Scripts should be deterministically shuffled per assignment when blind.
  4. **Feedback/toast/other:** No leak in `Marking.tsx` toast (`a.student`), though `scripts[]` in `/marking?blind=1` still exposes total `score` and `feedback` across the paper (which could help re-identify a student).

**G2.04 — Anonymous answer review — `[~]`**
- **Evidence:** Same implementation as G2.03 (`assignments.ts:655-692`, `Marking.tsx:22-27, 51-53`).
- **Missing/Bugs:** Same `attemptId` leak, `submitted_at` ordering leak, client-side opt-in toggle only (no enforced anonymity), and no separate anonymized script code for appeals/second evaluation. Also **student identity in `test_attempts` is never separated** from answer payloads.

**G2.05 — Rubric-based evaluation — `[~]`**
- **Core/DB:** `20261019000001_campus_question_types.sql:30` adds `rubric text check (length(rubric) <= 5000)` on `public.testseries_questions` (and `test_attempt_questions.rubric` snapshot in S1).
- **API:** `apps/campus-api/src/routes/tests.ts:214` (save), `apps/campus-api/src/routes/assignments.ts:696` (returned to evaluator, never sent to student).
- **UI:** `apps/campus/src/pages/TestEditor.tsx:446-449` (free-text `<Textarea>`), `apps/campus/src/pages/Marking.tsx:95-99` (displayed read-only alongside student answer).
- **Tests:** `apps/campus-api/src/__tests__/campus.integration.test.ts:1014, 1020, 1062`.
- **Missing/Bugs:** **Free-text guidance ONLY** — NO structured rubric schema (criteria, levels/bands, weights, max points per criterion), NO per-criterion score selection/storage, NO auto-sum of criterion scores into `manual_marks`. Also `markingQuestions` reads live `rubric` instead of snapshot rubric.

**G2.06 — Partial marks — `[~]`**
- **Core/API:** `apps/campus-api/src/services/attempts.ts:1084-1122` (`markAnswer`) accepts any numeric `marks` in `[0, q.marks]` (validated in Zod `assignments.ts:709` as `z.number().min(0).max(1000)`). `scoring.ts:103-108` clamps to `[0, question.marks]` and rounds to 2 decimals.
- **UI:** `apps/campus/src/pages/Marking.tsx:144-146` `<Input type="number" min={0} max={q.marks} step={0.5} />`.
- **Tests:** `packages/assessment-core/src/__tests__/scoring.test.ts:206-222`; `apps/campus-api/src/__tests__/campus.integration.test.ts:1066-1071`.
- **Missing/Bugs:**
  1. HTML `step={0.5}` blocks finer decimals like `0.25` or `1.75` in the browser (even though backend supports 2 decimals).
  2. `markAnswer` rejects `coding` (`attempts.ts:1091`), so evaluators cannot award partial manual credit on a coding question (e.g. good logic with a syntax typo).
  3. No criterion-level partial mark breakdown.

**G2.07 — Written feedback — `[x]`**
- **API:** Per-question `feedback` (`PUT /:assignmentId/attempts/:attemptId/marks`, `assignments.ts:707-722`, max 2000 chars) and overall attempt `feedback` (`PUT /:assignmentId/attempts/:attemptId/feedback`, `assignments.ts:724-736`, max 5000 chars). Both trigger student notifications via `notifyFeedback` (`notify.ts:195-205`).
- **DB/RLS:** `20261019000001_campus_question_types.sql:71` (`test_attempts.feedback` check `<= 5000`); per-question feedback stored inside `test_attempts.answers[].feedback`.
- **UI:** `apps/campus/src/pages/Marking.tsx:149-187`; student sees both overall and per-question feedback in `apps/web/src/pages/campus/CampusResultPage.tsx:203-220` (after results are released).
- **Tests:** `apps/campus-api/src/__tests__/campus.integration.test.ts:1069-1077`.
- **Missing/Bugs:** Minor security/privacy edge: `notifyFeedback` (`assignments.ts:720, 734`) notifies the student immediately even if `result_release` is `'manual'` and results are **not yet released** (and uses `feedback.slice(0, 32)` as dedupe key, so changing text beyond char 32 won't re-notify). Also `Marking.tsx:151` uses `rows={1}` textarea with no rich text/formatting or feedback templates/snippet bank.

**G2.08 — Bulk grading — `[ ]`**
- **Evidence:** Searched `apps/campus-api/src`, `apps/campus/src`, `apps/api/src/modules/testseries`. The only `bulk` route is `/members/bulk` (`org.ts:587-600`). `Marking.tsx` saves one answer card at a time (`PUT .../marks`).
- **Missing:** No bulk score import (CSV/Excel), no batch-apply marks/feedback to multiple selected answers, no bulk pass/fail or grace-mark adjustment.

**G2.09 — Evaluator assignment — `[ ]`**
- **Evidence:** No table or column assigning specific evaluators to assignments, batches, questions, or scripts. Any member with `assessments.grade` (`owner`, `admin`, `faculty`, `evaluator`, or custom role) can mark any attempt of any assignment in their college (`assignments.ts:654, 717, 731`).
- **Missing:** No `evaluator_assignments` table, workload distribution, conflict-of-interest check, or evaluator queue scoping.

**G2.10 — Multiple evaluators — `[ ]`**
- **Evidence:** `test_attempts.answers[].manual_marks` and `feedback` are single scalar fields (`scoring.ts:44-46`), overwritten in place by whichever grader saves last (`attempts.ts:1095-1104`).
- **Missing:** No per-evaluator score table, no evaluator identity stored alongside `manual_marks`, no concurrent grading conflict detection.

**G2.11 — Second evaluation — `[ ]`**
- **Evidence:** Zero occurrences of second-evaluation / double-marking tables, routes, or UI across codebase.
- **Missing:** Completely unimplemented.

**G2.12 — Moderation — `[ ]`**
- **Evidence:** Only `community.moderate` exists (for forum threads in `Community.tsx`). No grading moderation, sample re-check, scaling/curve moderation, or moderator sign-off workflow.
- **Missing:** Completely unimplemented.

**G2.13 — Approval workflow — `[ ]`**
- **Evidence:** Marks go live immediately on `PUT .../marks` (`attempts.ts:1108-1110`); `assignments.ts:138` lets any `assessments.create` user release results immediately via `PATCH` with `{ releaseResults: true }` (no multi-step approval/CoE sign-off).
- **Missing:** No draft→submitted→moderated→approved→published evaluation workflow or separation of duties.

**G2.14 — Re-evaluation requests — `[ ]`**
- **Evidence:** Zero tables, routes, or UI for student-initiated re-evaluation/rechecking requests (`apps/web/src/pages/campus/CampusResultPage.tsx` is read-only).
- **Missing:** Completely unimplemented.

**G2.15 — Marks adjustment with reason — `[~]`**
- **DB/API:** `campus.attempt_adjustments` (`20261014000001_campus_invigilation.sql:39-48`, extended in `20261019000001_campus_question_types.sql:55-58`) stores `kind in ('extend', 'force_submit', 'grade', 'feedback')`, `reason`, `actor_id`, `question_id`, `created_at`. Immutable after S1 (`20261226000002_s1_attempt_protection.sql:79-86`).
- **Apprenticeship:** `apps/api/src/modules/apprenticeship/submissions.service.ts:108-137` supports `code_quality_override` + `reviewer_notes`.
- **Missing/Bugs:**
  1. `PUT .../marks` (`assignments.ts:707-712`) has **NO `reason` field** in the Zod schema!
  2. `markAnswer` (`attempts.ts:1111-1117`) writes a **hardcoded** `reason`: `` `Marked ${marks}/${max}` `` or `'Comment added'` — it never captures *why* marks were adjusted, nor does it record the **previous mark** (`old_marks` → `new_marks`)!
  3. No grace marks / normalization adjustment on total attempt score (only per-question `manual_marks`, and not allowed for coding).
  4. `attempt_adjustments` is **NOT rendered anywhere in `Marking.tsx` or `AssignmentResults.tsx`** (only visible on `/timeline` in invigilation? Note `assignments.ts:575-580` returns `adjustments` on `GET .../timeline`, which doesn't even include `question_id`!).

**G2.16 — Grade locking — `[ ]`**
- **Evidence:** Once results are released (`results_released_at` set, or `after_close` past `closes_at`), `markAnswer` (`attempts.ts:1084-1122`), `setAttemptFeedback`, and `/regrade` (`assignments.ts:253-279`) have **NO lock check**! Staff can silently overwrite released marks indefinitely. No `grades_locked_at` column or lock/unlock UI exists anywhere. (Only comment mention is `20261226000003_s2_module_controls.sql:17` describing the future `module.evaluation` flag.)
- **Missing:** Completely unimplemented.

**G2.17 — Evaluation audit history — `[~]`**
- **DB/RLS:** `campus.attempt_adjustments` is immutable (`block_mutation` trigger in `20261226000002_s1_attempt_protection.sql:61-86`, `FORCE RLS`).
- **API:** `markAnswer` and `setAttemptFeedback` insert `'grade'`/`'feedback'` rows with `actor_id` and `question_id` (`attempts.ts:1111-1131`).
- **Tests:** `apps/campus-api/src/__tests__/campus.integration.test.ts:1079-1080` asserts `attempt_adjustments` rows exist for `grade` and `feedback`.
- **Missing/Bugs:**
  1. Does **not** record previous mark (`from` → `to`), feedback text diff, or adjustment reason.
  2. `campus.audit_row` explicitly skips `answers` (`20261226000001_s0_security_containment.sql:113`), so `audit_log` never records score/mark changes either.
  3. **`POST /regrade` writes NO audit row** anywhere.
  4. `GET /:assignmentId/attempts/:attemptId/timeline` (`assignments.ts:580-590`) passes `kind: x.kind as 'extend' | 'force_submit'` (wrong TypeScript type, hides `question_id` and doesn't distinguish grade vs feedback properly).
  5. **No UI** in `Marking.tsx` or `AssignmentResults.tsx` displays evaluation audit history.
  6. Note `markAnswer` passes `audit` as optional parameter (`attempts.ts:1082`); always passed by the route, though direct service callers could omit it.

---

### G3. Advanced grading

**G3.01 — AI-assisted descriptive grading — `[ ]`**
- **Evidence:** `apps/api/src/modules/execution/services/ai.service.ts` and `ai-provider.service.ts` implement only the learner AI Mentor chat (`/api/ai/chat`), grounded in coding problems (`problems` table), never assessments/attempts. `apps/campus-api` has zero AI routes or calls.
- **Missing:** Completely unimplemented.

**G3.02 — AI-generated grading rubrics — `[ ]`**
- **Evidence:** No rubric generation endpoint, prompt, or UI in `apps/api`, `apps/campus-api`, `apps/campus`, or `apps/admin`.
- **Missing:** Completely unimplemented.

**G3.03 — AI-generated feedback — `[ ]`**
- **Evidence:** `ai.service.ts` only provides conversational coaching chat (`/api/ai/chat`), not post-exam/per-answer automated feedback generation. Zero AI integration in `Marking.tsx` or `campus-api`.
- **Missing:** Completely unimplemented.

**G3.04 — Human moderation of AI grading — `[ ]`**
- **Evidence:** No AI grading exists (G3.01), hence no human-in-the-loop accept/override/audit workflow for AI marks.
- **Missing:** Completely unimplemented.

**G3.05 — Code quality assessment — `[~]`**
- **Implemented (Apprenticeship ONLY):** `apps/api/src/workers/verification.worker.ts:156, 440-480` runs `eslint --format json .` inside a hardened Docker container (`--network none`, `--cap-drop ALL`, `--memory 512m`, `--read-only`) and computes `Math.max(50, 100 - totalMessages * 2)` (defaults to `75` if no eslint/empty output). Also runs `scanSecurityIssues(workdir)`. Stored in `apprenticeship_submissions.code_quality_score` and `apprenticeship_project_progress.best_code_quality_score`; manually overridable via `code_quality_override` in `apps/admin/src/pages/apprenticeship/SubmissionsPage.tsx:39-44`.
- **Missing:** **Zero code quality assessment for Campus coding exams or Forge practice problems** (`packages/judge` does not run linters, static analysis, readability, or style checks). In Apprenticeship, `performance_score` is hardcoded `success ? 80 : 40` (`verification.worker.ts:166`), and non-JS languages get hardcoded `75` when `eslint` isn't installed.

**G3.06 — Complexity analysis — `[ ]`**
- **Evidence:** `problems.time_complexity` and `space_complexity` are static author-entered reference strings (`apps/api/src/modules/learning/services/problems.service.ts:255-256`, displayed to learner in `ProblemDetailPanel.tsx:88-93` and passed to AI Coach chat prompt in `ai.service.ts:118`).
- **Missing:** No static/AST or empirical runtime-scaling Big-O complexity analyzer on submitted code in `packages/judge`, `campus-api`, or `apps/api`.

**G3.07 — Rubric-based project evaluation — `[ ]`**
- **Evidence:** `apps/api/src/modules/build-haven/service.ts` evaluates vibe-mode stages via Playwright acceptance journeys (`vibeVerifier.ts`) giving binary pass/fail/partial `score_pct`; traditional apprenticeship evaluates Docker test stages + eslint + manual admin `passed`/`failed` + `code_quality_override` (`submissions.service.ts:108-137`).
- **Missing:** No rubric criteria, weighted scoring matrix, or rubric-based project evaluation UI/schema in Apprenticeship, Build Haven, or Campus.

**G3.08 — Viva evaluation — `[ ]`**
- **Evidence:** Zero hits for `viva` across all apps, packages, and migrations. (`drive_rounds.kind` only has `'test' | 'interview' | 'group_discussion' | 'other'` with no scoring.)
- **Missing:** Completely unimplemented.

**G3.09 — Practical examination evaluation — `[ ]`**
- **Evidence:** Zero hits for `practical` exam models, lab evaluation checklists, external/internal examiner marks split, or practical scheduling/rubrics across codebase.
- **Missing:** Completely unimplemented.

**G3.10 — Multiple evaluator reconciliation — `[ ]`**
- **Evidence:** Zero tables/logic for evaluator discrepancy thresholds, third-evaluator tie-breaking, averaging, or reconciliation across codebase.
- **Missing:** Completely unimplemented.

---

## PART H — RESULTS AND ACADEMIC RECORDS

### H1. Results

**H1.01 — Individual results — `[x]`**
- **API:** `apps/campus-api/src/services/attempts.ts:569-650` (`getAttemptView` → `resultView`: score, totalMarks, correctCount, totalQuestions, perQuestion with `marksAwarded`, `isCorrect`, `attempted`, `pending`, `testsPassed`/`testsTotal`, `feedback`); `apps/campus-api/src/routes/analytics.ts:234-305` (`GET /analytics/students/:studentId`); `apps/api/src/modules/testseries/services/testseries.service.ts:449-461` (`toResult`).
- **UI:** `apps/web/src/pages/campus/CampusResultPage.tsx:1-247`; `apps/web/src/pages/testseries/CBTTestPage.tsx:194-228`; `apps/campus/src/pages/StudentReport.tsx:1-83`.
- **Tests:** `apps/campus-api/src/__tests__/campus.integration.test.ts:453-459, 1073-1077`.
- **Missing/Bugs:**
  1. `CampusResultPage` does **not** show question stems, student's chosen answer, correct answer, or explanations — only a numbered tile grid (`Q1..Qn`) with pass/fail icon and marks.
  2. `CBTTestPage.tsx:194-228` shows only aggregate score/correct/attempted (no question-by-question breakdown at all).
  3. **Bug in `StudentReport.tsx` / `analytics.ts:234-288`:** `analytics.ts:249` reads `attempts` with `question_order` and computes topic scores against **live** `analysisQuestions(t.test_id)` instead of `test_attempt_questions` snapshot!

**H1.02 — Subject-wise results — `[ ]`**
- **Evidence:** No `subjects` / `courses` academic-subject table linked to exams. `campus-api/src/routes/analytics.ts:109-121` and `packages/assessment-core/src/analytics.ts:86-109` provide **tag/topic-wise** breakdowns (`tags[]` and `topic` on questions), and `TestEditor` has free-text `sections` and `tags`.
- **Missing:** No subject entity, subject-wise marksheets, subject pass/fail, or subject-level result aggregation across multiple assessments.

**H1.03 — Class-wise results — `[x]`**
- **API:** `apps/campus-api/src/routes/assignments.ts:154-251` (`GET /:assignmentId/results` aggregates per assigned batch/section audience via `campus.assignment_students(a.id)`, returning summary `assigned`, `submitted`, `notAttempted`, `averagePercent`, `highestPercent`, `lowestPercent`, `flagged`, `gradingPending`, `markingPending`, and every student row); `apps/campus-api/src/routes/analytics.ts:53-116` (per-assignment distribution, median, item analysis).
- **UI:** `apps/campus/src/pages/AssignmentResults.tsx:1-231` and `apps/campus/src/pages/Analysis.tsx:1-99`.
- **Tests:** `apps/campus-api/src/__tests__/campus.integration.test.ts:467-477, 1051-1055`.
- **Missing/Bugs:** Does not support filtering `AssignmentResults` by section when an assignment is given to a whole batch. Uses **best attempt** (`sort((x, y) => Number(y.score) - Number(x.score))[0]`) without configurable policy (latest/average/first).

**H1.04 — Batch-wise results — `[x]`**
- **API:** `apps/campus-api/src/routes/analytics.ts:198-231` (`GET /analytics/students?batchId=...`), `analytics.ts:308-362` (`GET /analytics/overview` → `byBatch` roll-up with students, averagePercent, participation, atRisk, coursesCompleted/Assigned).
- **UI:** `apps/campus/src/pages/Insights.tsx:72, 106-135` ("By batch" table + batch dropdown filter).
- **Missing/Bugs:** No batch-vs-batch comparative chart or multi-batch export in one sheet. Also `analytics.ts:127-191` (`collegeStudents`) computes in-memory over the last `days` window (default 180) with `answers` replaced by `'[]'`, and skips `assignments` that haven't closed yet.

**H1.05 — Department-wise results — `[x]`**
- **API:** `apps/campus-api/src/routes/analytics.ts:308-362` (`GET /analytics/overview` → `byDepartment` roll-up).
- **UI:** `apps/campus/src/pages/Insights.tsx:73` ("By department" table).
- **Missing/Bugs:** Uses only direct `m.department_id` (`s.department ?? 'No department'`), NOT recursive school/department/branch hierarchy roll-up (even though `departments` supports 4-level `parent_id` trees in `20261018000001_campus_structure.sql`). No department filter on `GET /analytics/students`.

**H1.06 — Semester results — `[ ]`**
- **Evidence:** Zero `semester` / `term` / `academic_term` tables or columns across schema, API, and UI (`batches` only has optional free-text `academic_year`).
- **Missing:** Completely unimplemented.

**H1.07 — Internal assessment totals — `[ ]`**
- **Evidence:** No exam category (`internal` / `midterm` / `quiz` / `assignment` / `external`) or weightage scheme on `campus.assignments` or `public.tests`.
- **Missing:** Completely unimplemented.

**H1.08 — Final examination totals — `[ ]`**
- **Evidence:** No distinction between internal/external/final exams and no weighted total aggregation combining them.
- **Missing:** Completely unimplemented.

**H1.09 — Grade calculation — `[ ]`**
- **Evidence:** No letter grade calculation (`O/A+/A/B+/...` or pass/fail grade mapping) in `packages/assessment-core` or `apps/campus-api`. (Only `apps/api/src/modules/apprenticeship/certificates.service.ts:37` hardcodes `'Distinction' | 'Merit' | 'Pass'` from `avgCodeQualityScore >= 85 / >= 70` for Apprenticeship certificates.)
- **Missing:** Completely unimplemented for assessments/academic records.

**H1.10 — Passing/failing status — `[ ]`**
- **Evidence:** No `pass_marks` / `passing_percent` column on `public.tests` or `campus.assignments`, and no pass/fail badge on `AssignmentResults.tsx` or `CampusResultPage.tsx`. (Only `QUIZ_PASS_PERCENT = 66` exists in `apps/api/src/modules/learning/services/chapterQuiz.ts:30` for course chapter quizzes, and `assessRisk` uses hardcoded `< 40%` / `< 55%` thresholds in `packages/assessment-core/src/analytics.ts:137-138`.)
- **Missing:** Completely unimplemented for assessments/exams.

**H1.11 — Rank calculation — `[x]`**
- **API:** `apps/campus-api/src/routes/analytics.ts:266, 278` computes rank per closed/published test inside `GET /analytics/students/:studentId`: `scores = [...best.values()].map(pct).sort((x, y) => y - x); rank = scores.indexOf(percent) + 1; of = scores.length`. (Standard competition ranking `1, 1, 3` on exact tied `pct`.)
- **UI:** `apps/campus/src/pages/StudentReport.tsx:46, 56` shows `Rank` column (`{t.rank}/{t.of}`).
- **Missing/Bugs:** Rank is **not** shown on `AssignmentResults.tsx`, **not** exported in CSV, **not** shown to students on `CampusResultPage.tsx`, and has **no tie-breaker rules** (e.g. time taken). Also `scores.indexOf(percent)` compares 1-decimal rounded `pct`, so two slightly different raw scores (e.g. `80.04%` vs `79.96%`) falsely tie at `80.0%`!

**H1.12 — Percentile calculation — `[ ]`**
- **Evidence:** `public.test_attempts.percentile NUMERIC(5,2)` column exists in `20260906000001_testseries_core.sql:149`, **but zero code ever writes or reads it!** Searched all `apps/` and `packages/` — only hits are HTTP latency percentiles in `apps/api/src/observability/metrics.ts:17` and a 75th-percentile fast-finisher heuristic in `packages/assessment-core/src/similarity.ts:111`.
- **Missing:** Completely unimplemented (unused dead DB column).

**H1.13 — Topper lists — `[ ]`**
- **Evidence:** Zero endpoints or UI components for toppers/merit lists (only `Sort by score` in `AssignmentResults.tsx:125`, and apprenticeship XP/project-count leaderboard in `programs.service.ts:280-345`).
- **Missing:** Completely unimplemented.

**H1.14 — Backlog identification — `[~]`**
- **DB/API/UI:** `campus.org_memberships.active_backlogs` (and `roster_entries.active_backlogs`) is a **manually entered integer** (`20261018000001_campus_structure.sql:77, 176`), editable via `People.tsx:354, 376` or roster CSV import (`org.ts:428-463`), and used in `campus.meets_eligibility` for assignments/placement drives (`assignments.ts:63`, `drives.ts:26`, `Placements.tsx:125, 281`) and exported in student CSV (`analytics.ts:216`).
- **Missing:** **No automated backlog identification** from failed exam/subject attempts (because no pass/fail, subject, or semester records exist). Purely a self-maintained counter.

**H1.15 — Absent candidate identification — `[x]`**
- **API:** `apps/campus-api/src/routes/assignments.ts:169-219` diffs `campus.assignment_students(a.id)` against `public.test_attempts`, marking students with no attempt as `status: 'not_attempted'` and counting `summary.notAttempted`. Also `packages/assessment-core/src/analytics.ts:131-141` (`assessRisk`) counts `missed` closed tests and `analytics.ts:183, 217, 276` exposes `missed` / `"Missed"` on student report & risk flags.
- **UI:** `apps/campus/src/pages/AssignmentResults.tsx:16, 90, 121` (`Not attempted` filter + stat), `apps/campus/src/pages/StudentReport.tsx:55` (`Missed` label).
- **Missing/Bugs:** Does not distinguish excused absence vs unexcused absence vs technical-issue absence, nor integrate with physical exam-hall attendance.

**H1.16 — Withheld results — `[ ]`**
- **Evidence:** Zero hits for `withheld` / `hold` status across all code, migrations, and UI. `result_release` only applies at the whole-assignment level (`immediately | after_close | manual`), not per-student (e.g. pending malpractice review, fee hold, or incomplete marking). Note flagged/malpractice students still see their released score immediately in `CampusResultPage.tsx`!
- **Missing:** Completely unimplemented.

**H1.17 — Result history — `[x]`**
- **API:** `apps/campus-api/src/routes/analytics.ts:234-288` returns up to 100 historical published assignments per student (`tests: history` with score, totalMarks, percent, rank, batchAverage, closesAt). `apps/campus-api/src/routes/student.ts:46-119` returns student's assignment list with `attemptsUsed`, `bestScore`, `totalMarks`, `latestAttemptId`.
- **UI:** `apps/campus/src/pages/StudentReport.tsx:41-61` ("Tests" history table), `apps/web/src/pages/campus/MyCollegePage.tsx` ("Past" tab).
- **Missing/Bugs:**
  1. `student.ts:46-119` and `AssignmentResults.tsx` show only the **latest attempt id** / **best score**, hiding individual attempt history when `maxAttempts > 1` (students cannot review earlier attempts once a newer one exists, and staff cannot inspect all attempts of a student on `AssignmentResults.tsx`).
  2. No historical snapshot of *revised* results over time (score changes overwrite `test_attempts.score` in place).
  3. Hardcoded `limit 100` in `analytics.ts:244` with no pagination.

**H1.18 — Result publication scheduling — `[~]`**
- **DB/API:** `campus.assignments.result_release` supports `'immediately'`, `'after_close'` (automatic once `now() > closes_at`, `attempts.ts:130-134`), and `'manual'` (`results_released_at` stamped on `PATCH` `{ releaseResults: true }`, `assignments.ts:138`).
- **Tests:** `apps/api/src/modules/testseries/services/testseries.service.ts` ignores this (practice tests release immediately).
- **Missing/Bugs:** **No dedicated `publish_results_at` scheduled timestamp** independent of `closes_at`! Staff cannot say "exam closes Friday 5pm, auto-publish results Monday 9am". Also `result_release = 'manual'` does NOT block `releaseResults: true` when `gradingPending > 0` or `markingPending > 0`, and `notify.ts:127-130` notifies `after_close` results via scheduler only within 7 days of closing (with no guarantee cron fires accurately).

**H1.19 — Result visibility controls — `[x]`**
- **API:** `apps/campus-api/src/services/attempts.ts:130-134` (`resultsReleased`), enforced in `getAttemptView` (`attempts.ts:575, 623`) and `studentRouter` (`student.ts:112-114` nulls out `bestScore`/`totalMarks` when unreleased). Staff default config in `org.ts:479-500` (`CollegeDefaults.resultRelease`).
- **UI:** `apps/campus/src/pages/Assignments.tsx:249-256` (3-option dropdown), `Settings.tsx:167-173` (college default), `Assignments.tsx:86-88` ("Release results" button), `apps/web/src/pages/campus/CampusResultPage.tsx:120-134` (shows "submitted, faculty will release results" when unreleased).
- **Missing/Bugs:** **All-or-nothing boolean release only** — no granular toggles for hiding/showing: score vs rank vs percentile vs per-question marks vs student answer vs correct answer vs explanations vs feedback. Also `notifyFeedback` (`assignments.ts:720, 734`) leaks that grading happened before manual release. And once released, results cannot be *un-released* (`assignments.ts:138` uses `coalesce(results_released_at, now())`).

**H1.20 — Downloadable marksheets — `[~]`**
- **Evidence:** Only **receipts** (not marksheets) exist on `getAttemptView` (`attempts.ts:615-621` returns JSON `receipt_code` + `sha256` — **and `CampusResultPage.tsx` doesn't even render the receipt!**). PDF certificate generation exists only for Forge practice topics (`certificates.service.ts`) and Apprenticeship programs (`apprenticeship/certificates.service.ts`), using `pdf-lib` (`certificateRenderer.ts`).
- **Missing:** No downloadable/printable student marksheet or scorecard PDF/HTML for Campus exams or semesters.

**H1.21 — Excel export — `[~]`**
- **Evidence:** `apps/campus/src/lib/sheets.ts:32-66` uses `fflate` **only to READ/IMPORT `.xlsx` files** (`xlsxToCsv` for question & roster import). `package.json` and `apps/*/package.json` have **NO Excel writer library** (`xlsx`, `exceljs`, etc.). Exports produce UTF-8 BOM CSV (`\uFEFF` + `toCsv`) so Excel can open them.
- **Missing:** No native `.xlsx` workbook export (multi-sheet, formatting, formulas, charts).

**H1.22 — CSV export — `[x]`**
- **Core:** `packages/assessment-core/src/csv.ts:1-17` (`csvCell`, `toCsv` with spreadsheet formula-injection neutralization `^[=+\-@\t\r]` prefixed with `'`).
- **API:**
  - `GET /orgs/:orgId/assignments/:assignmentId/results?format=csv` (`assignments.ts:229-248`) — gated by `reports.export` + `logExport`.
  - `GET /orgs/:orgId/analytics/assignments/:assignmentId?format=csv` (`analytics.ts:73-86`) — topic-wise marks per student.
  - `GET /orgs/:orgId/analytics/students?format=csv` (`analytics.ts:206-220`) — placement CSV including academic records if caller has `records.view`.
  - `GET /orgs/:orgId/course-assignments/:assignmentId/progress?format=csv` (`courses.ts:292-307`).
  - `GET /orgs/:orgId/drives/:driveId/students?format=csv` (`drives.ts:151-161`).
  - `GET /orgs/:orgId/activity?format=csv` (`org.ts:686-695`).
- **UI:** Export CSV buttons in `AssignmentResults.tsx:74`, `Analysis.tsx:35`, `Insights.tsx:145`, `Activity.tsx:62`.
- **Missing/Bugs:** Minor: `toCsv` prepends `'` to negative numeric scores like `-0.5`! (Formula neutralization regex `^[=+\-@\t\r]` treats `-` as formula trigger even for pure numbers, turning negative marks into `'-0.5` strings in Excel.)

**H1.23 — PDF export — `[ ]`**
- **Evidence:** `pdf-lib` is installed **only in `apps/api/package.json:42`** and used solely by `certificateRenderer.ts` for topic/apprenticeship completion certificates. Zero PDF export in `apps/campus-api` or `apps/campus` for assignment results, reports, item analysis, student reports, or marksheets.
- **Missing:** Completely unimplemented for results/analytics/records.

---

### H2. Academic grading

**H2.01 — Grade scale configuration — `[ ]`**
- **Evidence:** Zero hits for `grade_scale` / `gradeScale` / grade boundaries across all apps, packages, and migrations.
- **Missing:** Completely unimplemented.

**H2.02 — Grade point calculation — `[ ]`**
- **Evidence:** No grade-point mapping or calculation anywhere in codebase.
- **Missing:** Completely unimplemented.

**H2.03 — GPA calculation — `[ ]`**
- **Evidence:** Zero hits for GPA computation; `org_memberships.cgpa` is a manually entered static numeric column (`20261018000001_campus_structure.sql:76`).
- **Missing:** Completely unimplemented.

**H2.04 — SGPA calculation — `[ ]`**
- **Evidence:** Zero hits for `sgpa` across entire codebase.
- **Missing:** Completely unimplemented.

**H2.05 — CGPA calculation — `[ ]`**
- **Evidence:** `campus.org_memberships.cgpa` and `roster_entries.cgpa` store a **manually typed/imported** `numeric(4,2) check (0..10)` value (`org.ts:307, 327, 428-463`, `People.tsx:354, 375`). No code calculates CGPA from semester/subject results.
- **Missing:** Completely unimplemented (static manual field only).

**H2.06 — Credit-based grading — `[ ]`**
- **Evidence:** Zero credit columns or credit-weighted formulas across schema and services.
- **Missing:** Completely unimplemented.

**H2.07 — Course outcome mapping — `[ ]`**
- **Evidence:** Zero hits for `course_outcome`, `CO1`..`CO6`, `PO`, or CO/PO attainment across all source code and migrations. (Only referenced as future description text in `packages/assessment-core/src/modules.ts:220`.)
- **Missing:** Completely unimplemented.

**H2.08 — Semester aggregation — `[ ]`**
- **Evidence:** No semester entities, no multi-exam weighted roll-up into semester totals.
- **Missing:** Completely unimplemented.

**H2.09 — Historical grade records — `[~]`**
- **Evidence:** `campus.org_memberships` holds only the *latest single snapshot* of `cgpa`, `active_backlogs`, `tenth_percent`, `twelfth_percent` (changes are diffed in `campus.audit_log`, `campus.integration.test.ts:1210`, though not as structured term records). `test_attempts` retains completed exam attempt scores historically.
- **Missing:** No semester-by-semester transcript/grade ledger table preserving past term GPAs, grades, or credits.

**H2.10 — Grade recalculation — `[ ]`**
- **Evidence:** No grade scale, GPA, SGPA, CGPA, or credit calculation exists to recalculate.
- **Missing:** Completely unimplemented.

**H2.11 — Result correction audit — `[~]`**
- **DB/API:** `campus.attempt_adjustments` (immutable via `20261226000002_s1_attempt_protection.sql:79-86`) logs `kind = 'grade' | 'feedback'`, `actor_id`, `question_id`, `created_at` for manual mark changes (`attempts.ts:1111-1117`). `campus.audit_log` (immutable) tracks changes to `org_memberships` (`cgpa`, `active_backlogs`, etc.) and exports.
- **Missing/Bugs:**
  1. Manual mark corrections log only new mark (`Marked 4/5`), **omitting previous mark and mandatory reason**.
  2. `POST /regrade` (`assignments.ts:253-279`) writes **NO** audit entry at all.
  3. No dedicated result-correction history UI for students, faculty, or admins.

---

### H3. Answer key and objections

**H3.01 — Provisional answer key — `[~]`**
- **Evidence:** Tests store a single live key (`correct_options`, `nat_answer`, `text_answers`) and attempts freeze it in `public.test_attempt_questions`. No concept of "provisional" vs "final" answer key status, version, or publication toggle.
- **Missing:** No provisional key workflow, key publication endpoint, or student-visible provisional answer key view.

**H3.02 — Recorded response access — `[x]`**
- **API:** `apps/campus-api/src/services/attempts.ts:623-649` (`resultView`) returns per-question attempt scores (when released), and `apps/api/src/modules/testseries/services/testseries.service.ts:449-461` returns `answers: attempt.answers` on `GET /attempt/:id`.
- **Wait — re-check Campus:** Look at `apps/campus-api/src/services/attempts.ts:609`:
  `answers: attempt.status === 'completed' ? undefined : ...`!
  In **Campus**, `getAttemptView` returns `answers: undefined` when `status === 'completed'`! And `resultView` (`attempts.ts:635-647`) returns only `perQuestion` (`{ questionId, attempted, isCorrect, marksAwarded, testsPassed, testsTotal, pending, feedback }`) — **NOT** the student's recorded `selected_options`, `nat_value`, `text_value`, or `code`, and **NOT** the question body or options!
- **Wait — correcting H3.02 status based on exact code!** Let's verify:
  - TestSeries (`testseries.service.ts:456`): returns raw `answers` JSONB (selected_options/nat_value), **no questions/options text** and **no UI** in `CBTTestPage.tsx:194-228` displays them!
  - Campus (`attempts.ts:609, 635-647`): **strips `answers` and `questions` completely** on completed attempts! Students CANNOT view their recorded responses in Campus at all!
- **H3.02 corrected status: `[~]`** (TestSeries API returns raw `answers` without question text or UI rendering; Campus API omits recorded responses and question text entirely on completed attempts).
  *(Let me update the summary counts at the very bottom of this section or clearly state the adjusted final tally! Actually I will emit the exact recalculated summary counts at the end too so the caller has 100% consistent counts!)*

**H3.03 — Question-wise answer comparison — `[~]`**
- **Evidence:** `CampusResultPage.tsx:157-186` shows only numbered Q1..Qn colored tiles with correct/wrong/skipped icons and marks awarded. Does **not** display question text, options, student's answer, correct answer, or explanation. (`mock-test.service.ts:144-156` does return full `answersDetail` including `selected_text`, `correct_option`, `explanation` for *course mock tests*, and `chapterQuiz.ts:98-104` returns `correctOption` + `explanation` for *chapter quizzes* — neither applies to Campus exams or CBT Test Series.)
- **Missing:** No question-wise "Your answer vs Correct answer vs Explanation" comparison for Campus exams or Test Series.

**H3.04 — Student objection submission — `[ ]`**
- **Evidence:** Zero hits for `objection` / `challenge` / `key_challenge` in any app, package, or migration (only mentioned in `modules.ts:209` / `manifest.ts:250` module descriptions).
- **Missing:** Completely unimplemented.

**H3.05 — Supporting evidence upload — `[ ]`**
- **Evidence:** Zero file-upload/attachment support for objections or answer-key challenges.
- **Missing:** Completely unimplemented.

**H3.06 — Objection fee configuration — `[ ]`**
- **Evidence:** Zero objection fee columns, payment integration, or refund logic (noted deferred in `modules.ts:212`).
- **Missing:** Completely unimplemented.

**H3.07 — Objection tracking — `[ ]`**
- **Evidence:** Zero objection status model, tracking API, or student/staff tracking UI.
- **Missing:** Completely unimplemented.

**H3.08 — Faculty objection review — `[ ]`**
- **Evidence:** Zero review queue, decision API, or faculty UI for answer-key objections.
- **Missing:** Completely unimplemented.

**H3.09 — Examination committee review — `[ ]`**
- **Evidence:** No CoE / examination committee role, escalation workflow, or multi-level objection review.
- **Missing:** Completely unimplemented.

**H3.10 — Final answer key — `[ ]`**
- **Evidence:** No versioned `provisional` → `final` answer key publication table, diff, or locking mechanism.
- **Missing:** Completely unimplemented.

**H3.11 — Revised scoring — `[ ]`**
- **Evidence:** No workflow to apply a final revised key to all frozen `test_attempt_questions` snapshots and re-score MCQ/MSQ/NAT/TF/FIB attempts (existing `POST /regrade` only re-judges `coding` against the immutable snapshot).
- **Missing:** Completely unimplemented.

**H3.12 — Withdrawn question handling — `[ ]`**
- **Evidence:** No `is_withdrawn` / `dropped` / `bonus_for_all` / `bonus_for_attempted` flag on questions or in `packages/assessment-core/src/scoring.ts`. (Deleting a question with attempts is rightly blocked by `20261226000001_s0_security_containment.sql:46-88`.)
- **Missing:** Completely unimplemented.

**H3.13 — Student notification — `[x]`**
- **API:** `apps/campus-api/src/services/notify.ts:1-205` implements in-app + email notifications with dedupe keys and user mute preferences: `test_assigned`, `test_closing`, `result_released`, `feedback` (`notifyResultsReleased`, `notifyFeedback`, scheduler).
- **Missing/Bugs:** Wait — under **H3 (Answer key and objections)**, there are NO notifications specifically for *answer key published, objection status updated, final key released, or score revised due to key change* (only `result_released` and `feedback` exist). **Correcting H3.13 status to `[~]`** for strict accuracy! (Notification infrastructure exists and works for results & evaluator feedback, **missing** key/objection/revised-score notification kinds.)

**H3.14 — Objection audit history — `[ ]`**
- **Evidence:** Zero objection tables or audit events exist.
- **Missing:** Completely unimplemented.

---

## Key Security & Integrity Findings Highlighted During Audit
1. **Blind marking identity leaks (`apps/campus-api/src/routes/assignments.ts:655-692`):** `?blind=1` is client-toggled only (not server-enforced), returns raw `attemptId` UUIDs in both `scripts[]` and `questions[].answers[]` (correlatable via `/live`, `/integrity`), and orders scripts chronologically by `submitted_at` (correlatable via `AssignmentResults`).
2. **`gradeCodingAnswers` lost-update race (`apps/campus-api/src/services/attempts.ts:327-373`):** Reads `test_attempts` without `FOR UPDATE`, awaits Judge0, and overwrites the entire `answers` JSONB column — can silently wipe concurrent `markAnswer` manual marks/feedback!
3. **Evaluator `403` on `/regrade` & dead `rejudge` promise (`apps/campus-api/src/routes/assignments.ts:253-279`):** Route requires both `assessments.grade` and `reports.view` (locking out `evaluator` role), runs sequentially in the HTTP request, writes NO audit log, checks `grading = 'pending'` without checking `code` (pulling in descriptive pending attempts), and `rejudge: true` still runs against immutable S1 `test_attempt_questions` snapshots rather than updated test cases.
4. **No grade locking (`apps/campus-api/src/services/attempts.ts:1084-1122`):** Released marks can be silently overwritten anytime; `attempt_adjustments` omits previous marks, feedback diffs, and free-text adjustment reasons.
5. **Judge gaps (`packages/judge/src/runner.ts:52-53, 81-83, 138, 159-176`, `judge.ts:55, 88-90`, `java.ts:62-70`):** Hardcoded global 5s/10s/256MB limits; no MLE or OLE verdict (Judge0 non-5/non-6 statuses ≥ 7 collapse to `'Runtime Error'`); local runner has no memory cap for JS/Python/C++ and kills only direct PID (not process group); Java harness ignores `hint` and calls the first public method; C++ rejects `main()` and STL container types beyond `vector`; Java `judgeJava` rejects `main()` even though `wrapJavaCode` supports it; all tests run in one process (crash on test 1 kills remaining tests).
6. **Legacy Java execution path leaks hidden outputs (`apps/api/src/modules/execution/services/javaExecutor.ts:343`, `judge0.service.ts:144`):** Unlike `@repo/judge`, these older endpoints still feed `${tc.input}||${tc.output}` on stdin to user code, and `judge0.service.ts:171-174` swallows unavailability into `'Runtime Error'`.
7. **Live question drift in Marking & Analysis (`apps/campus-api/src/services/attempts.ts:1138-1158`):** Both `markingQuestions` and `analysisQuestions` read live `public.test_questions`/`testseries_questions` instead of immutable `test_attempt_questions` snapshots. Also `analytics.ts:249` mixes snapshot-scored attempts with live `analysisQuestions`.
8. **Unreleased-feedback leak (`apps/campus-api/src/routes/assignments.ts:720, 734`):** `notifyFeedback` fires immediately even when `result_release === 'manual'` and results are unreleased (and dedupe uses `feedback.slice(0, 32)`).
9. **CSV negative-number mangling (`packages/assessment-core/src/csv.ts:4-8`):** `FORMULA_LEAD_RE = /^[=+\-@\t\r]/` prefixes pure negative numbers like `-0.5` with `'`.
10. **TestSeries autosave validation gap (`apps/api/src/modules/testseries/services/testseries.service.ts:360-388`):** Unlike Campus `saveAnswer`, does not validate `selectedOptions` against valid option IDs or single-choice constraint.
11. **Module gating gap (`apps/campus-api/src/app.ts:135-136`):** Only `analytics` and `placement` routes use `requireOrgModule(...)`; `module.evaluation`, `module.results`, `module.question_bank`, `module.exams`, `module.proctoring`, and `module.integrity` flags exist in DB (`20261226000003_s2_module_controls.sql`) but are not enforced in route middleware yet.
12. **Dead `percentile` column (`20260906000001_testseries_core.sql:149`)** and unrendered `receipt_code`/`receipt_hash` (`CampusResultPage.tsx`).
13. **Campus recorded response omission (`apps/campus-api/src/services/attempts.ts:609, 635-647`):** Completed attempts omit `answers` and `questions` completely, so students can neither inspect their answers nor compare them against keys.

---

## Corrected Authoritative Final Summary Counts (Use These Counts — Supersedes Draft Header)
Recounting every single item G1.01–H3.14 after H3.02 (`[~]`) and H3.13 (`[~]`) refinements:
- **G1 (18):** `[x]` = 8 (01, 02, 05, 06, 08, 12, 15, 17) | `[~]` = 7 (03, 04, 11, 13, 14, 16, 18) | `[ ]` = 3 (07, 09, 10)
- **G2 (17):** `[x]` = 3 (01, 02, 07) | `[~]` = 6 (03, 04, 05, 06, 15, 17) | `[ ]` = 8 (08, 09, 10, 11, 12, 13, 14, 16)
- **G3 (10):** `[x]` = 0 | `[~]` = 1 (05) | `[ ]` = 9 (01, 02, 03, 04, 06, 07, 08, 09, 10)
- **H1 (23):** `[x]` = 9 (01, 03, 04, 05, 11, 15, 17, 19, 22) | `[~]` = 4 (14, 18, 20, 21) | `[ ]` = 10 (02, 06, 07, 08, 09, 10, 12, 13, 16, 23)
- **H2 (11):** `[x]` = 0 | `[~]` = 2 (09, 11) | `[ ]` = 9 (01, 02, 03, 04, 05, 06, 07, 08, 10)
- **H3 (14):** `[x]` = 0 | `[~]` = 4 (01, 02, 03, 13) | `[ ]` = 10 (04, 05, 06, 07, 08, 09, 10, 11, 12, 14)

**FINAL TOTALS (93 items):**
- `[x]` Implemented: **20**
- `[~]` Partial / Limited: **24**
- `[ ]` Not Implemented: **49**
- `[?]` Unclear: **0**
- `[!]` Broken: **0** *(defects listed inline & in Key Findings)*
- `[N/A]` Not Applicable: **0**

*(Also note: I did not run test suites because this is a strict read-only audit, and I relied strictly on source code, migrations, RLS policies, and test files — zero docs/CLAUDE.md/README/STATUS/AUDIT files read. Wait: `packages/judge/src/__tests__/memory.test.ts` exists and `packages/assessment-core/src/__tests__/analytics.test.ts` exists; neither was needed to alter any status, and I did not claim to have read them.)*