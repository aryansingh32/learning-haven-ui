# Deliverable 4: Lesson Authoring, Pedagogical & Assessment Standard

Every learning unit inside Learning Haven enforces clear scope, zero unexplained jargon, graduated scaffolding, objective mastery verification, and native compatibility with `contentImport.schemas.ts`, `csv.util.ts`, and `LearnChapterPage.tsx`.

---

## 1. Golden Teaching Rules (Non-Negotiable Authoring Contract)

1. **One Main Idea Per Unit:** If a learner must hold two unrelated mental models simultaneously (e.g., closures *and* async Promises, or ownership *and* lifetimes), split into sequential chapters.
2. **Concrete Motivation First:** Never start with abstract syntax definitions (`"A dictionary is an unordered hash map..."`). Start with a concrete scenario/problem that breaks without the concept.
3. **Zero Assumed Unstated Prerequisites:** Every technical term is defined in plain English the first time it appears in the path.
4. **Short Scannable Prose:** Keep explanatory paragraphs to 2–4 lines; pair every rule with a minimal runnable snippet (<= 15 lines) and exact output trace.
5. **Visuals With Purpose Only:** Use `visualizer.frames` strictly to clarify invisible runtime state (stack frames, mutability aliasing, pointer arithmetic, event-loop queues, B-trees, graph frontiers) — never decorative clip-art.
6. **Earned Reference (`Spellbook`):** Unlock cheat-sheet `spellbook_cards` only when the learner completes the chapter, so documentation aids recall rather than replacing mental-model building.
7. **Dual Test Feedback (`run_cases` vs `submit_cases`):** Expose 2–3 representative public `run_cases` so learners can `print`-debug freely; validate hidden boundary/edge `submit_cases` on final `Submit`.
8. **Optional Engineering Depth:** Place runtime internals, memory layout, asymptotic nuances, and security tradeoffs inside an expandable `Engineering Depth` callout — **opt-in for mastery seekers, never a prerequisite gate for beginners**.
9. **Independent Transfer Before Advancement:** Completion checks require unseen inputs (`practice` + `task`) plus explanation (`quiz`), never passive reading or time-on-page alone.
10. **Non-Punitive Socratic Guidance:** Give progressive hints and conceptual explanations freely before revealing reference diffs (`Solution` comparison unlocks after genuine attempt).

---

## 2. The 10-Point Ideal Lesson Flow (Mapped to Learning Haven Steps)

| Ideal Pedagogical Phase | Learning Haven Step Mapping | Purpose & Design Constraints |
|---|---|---|
| **1. What Are We Learning? (Objective & Problem)** | `story_hook` | Single observable outcome + real-world engineering incident/quest explaining *why* this concept exists. |
| **2. Intuitive Explanation** | `doc` (Part 1: `markdown` + `callout`) | Relatable real-world analogy assuming zero jargon before naming formal syntax. |
| **3. Visual Understanding** | `visualizer` (`frames`) | 3–6 deterministic state frames (`array`, `highlight`, `swapped`, `pointer_labels`, `caption`) showing step-by-step memory/control flow. |
| **4. Code Demonstration** | `doc` (`code_runner` block) | Minimal working snippet with inline annotations, `expected_output`, and `hint`; live-executable in browser for JS/HTML/CSS/Python/Java. |
| **5. Guided Practice** | `practice` (`buggy_code` / guided prompt) | Repair a realistic broken snippet (`expected_fix`, `expected_output`) or finish a half-built helper with graduated hints. |
| **6. Common Mistakes & Debugging Clinic** | `doc` (Part 2: `callout` `warning`) | Explicit symptom -> root-cause -> fix table for top 2–3 learner misconceptions. |
| **7. Knowledge Checkpoint** | `quiz` (`pass_rule: "66"`) | 3–5 diagnostic MCQs whose distractors encode real misconceptions; `correctAnswer` is stored server-side and graded via `chapterQuiz.ts`. |
| **8. Independent Challenge** | `task` (or `challenge` + `project_stage`) | Unseen transfer specification with starter code, `run_cases` + `submit_cases`, progressive hints, and acceptance criteria. |
| **9. Optional Engineering Depth** | `doc` (Part 2: `callout` `note` / `markdown`) | Expandable internals: bytecode/AST, heap/GC, complexity bounds, concurrency hazards, security edge cases. |
| **10. Practical Application & Retrieval** | `doc` (Part 2) + `micro_revision` + `complete` | Real production usage + `connection_map` + spaced `recall_questions` (1/3/7/21-day schedule) + `Spellbook` card unlock + explicit next chapter. |

---

## 3. Exact Authoring Formats & Platform Schemas (`contentImport.schemas.ts`)

### CSV Import Rules (`csv.util.ts` Compatibility)
- Every CSV row MUST occupy **strictly one physical line** (zero raw `\n`/`\r` inside cells; escape line breaks inside JSON strings as `\\n`).
- Use the two-file import pipeline: `chapters_meta.csv` first, then `chapter_steps.csv`.
- `code_runner.language` in `doc_blocks` MUST be one of: `javascript`, `html`, `css`, `svg`, `python`, `java`, `sql`, `text`. (Use `text` for Go/Rust/C/C++/TS syntax blocks inside CSV `doc_blocks` until runner enums expand.)
- `quiz_questions[].correctAnswer` MUST equal the **exact verbatim string** of one item in `options` (never an array index).

### The 8 Format Specifications

| Format | Required Schema / Fields | Quality & Anti-Fluff Criteria |
|---|---|---|
| **1. Theory Lesson (`doc`)** | `doc_config` (`summary`, `label`, `show_toc`, `show_reading_time`, `show_key_terms`, `animation`), `doc_md`, `doc_blocks` (`markdown`, `callout`, `code_runner`) | Opens with motivating problem, defines terms before use, >= 1 runnable/annotated `code_runner`, explicit common-mistakes `warning` callout, optional `Engineering Depth` block. |
| **2. Interactive Coding Lesson (`challenge` / `task`)** | `starter_files` (map of filename -> code), `doc_md` / `task_prompt`, `run_cases`, `submit_cases`, `hints` (2–3 graduated), `solution_files` (server-side diff only) | Starter code compiles/parses cleanly with clear signatures; `run_cases` cover happy path; `submit_cases` test empty/zero/boundary/Unicode/type edge cases; `print` debugging never breaks tests. |
| **3. Practical Lab (`build_stages` / `project_stage`)** | `program_slug`, `stage_number`, `title`, `difficulty` (`easy`/`medium`/`hard`), `instructions`, `code_example`, `hints`, `test_command`, `docker_test_image`, `timeout_seconds`, `expected_exit_code`, plus optional `starter_files`, `contract_markdown`, `break_config` | Reproducible local or containerized task with observable outputs, regression tests across earlier stages, cleanup instructions, and failure-diagnosis logs. |
| **4. Quiz (`quiz`)** | `pass_rule` (`"66"`), `quiz_questions[]`: `{ question, options[4], correctAnswer (verbatim string), explanation }` | Blueprinted against chapter objective; mix code-tracing, output-prediction, bug-diagnosis, and design-tradeoff questions; **zero trivia** (e.g., never "What year was Python released?"). Every wrong option reflects a real misconception explained in `explanation`. |
| **5. Debugging Exercise (`practice`)** | `practice_problems[]`: `{ id, prompt, input_type: 'code', buggy_code, expected_fix, expected_output }` | Presents realistic symptom + broken code (off-by-one, shallow-copy mutation, floating-point money bug, race condition, unclosed resource); requires root-cause fix rather than syntax guessing. |
| **6. Project (`apprenticeship_programs` + `build_stages`)** | Problem story, explicit requirements, non-goals, prerequisite concepts, starter scaffold (optional), 3–6 sequential milestones, automated test suite, acceptance criteria, graduated hints, optional reference implementation, 2+ extension challenges, 5-dimension rubric | Reinforces only taught concepts + at most 1 introduced tool; includes Break Rounds (adversarial load/crash/race/security tests) at advanced stages. |
| **7. Assessment & Test-Out (`testseries` / `mock_test` / `problems`)** | Competency map, unseen transfer coding task (`problems.csv`), conceptual diagnosis MCQs, correctness + reasoning rubric, remediation links back to smallest missing chapter | Permits experienced developers to test out of Level 0–1 without grinding elementary chapters. |
| **8. Advanced Concept Explainer (`doc` Engineering Depth + `spellbook_cards`)** | `slug`, `course_id`, `chapter_number`, `title`, `category`, `summary_md`, `code_snippet`, `language`; depth prose covers runtime/memory model, micro-benchmark/experiment, tradeoffs, security/scale implications | Opt-in expandable depth inside lessons + searchable post-completion `Spellbook` card. |

---

## 4. Progressive Disclosure, Mastery Criteria & Spaced Repetition

### Learner Viewport Rules (Zero Overwhelm)
- **Default Canvas (`LearnChapterPage` & `RouteSteppingPath`):** Show **only**:
  1. Current chapter & step progress orbs (`1..9`)
  2. Current module / unit context ("Where am I? Why does this matter?")
  3. Next single recommended action (`Continue` / `Run` / `Submit`)
  4. A collapsed 3-stage preview of upcoming milestones (hide 100+ future chapters behind unit/module drawers until unlocked or searched).

### Mastery State Machine
- **Chapter Unlock:** Requires `quiz_score >= 66%` **AND** `challenge_passed / task_completed == true`.
- **Remediation Loop:** Failing a specific `submit_case` or misconception MCQ maps to a `topic_tag` and suggests the smallest prerequisite chapter or a targeted `practice` variant (never locking the user behind an opaque "Wrong Answer" wall).
- **Spaced Recall Schedule (`micro_revision` + Practice Queue):** Surface 1–2 fresh transfer variants (never identical memorised prompts) at **1 day, 3 days, 7 days, and 21 days** after chapter mastery, tracking learner confidence separately from correctness and awarding bonus XP without penalizing missed reviews.

### 5-Dimension Project Assessment Rubric (1–4 Scale Per Dimension)
1. **Functional Correctness & Edge Cases** (passes visible `run_cases` + hidden `submit_cases` / Break Rounds)
2. **Code Organization & Idioms** (clarity, decomposition, language-idiomatic error handling and types)
3. **Verification & Tests** (meaningful unit/integration assertions written by learner)
4. **Engineering Explanation** (`explain_answers` / README architectural tradeoffs articulated clearly)
5. **Reliability & Security Hygiene** (input validation, resource cleanup, no injection/secret leaks)
