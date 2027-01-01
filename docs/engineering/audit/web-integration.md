# Learner app integration audit: `apps/web` to `apps/api`

Scope: the working tree of `feat/assessment-platform`, including uncommitted and untracked files. No source was changed. No remote service was contacted. The `apps/web/src/pages/campus` and community flows talk to `apps/campus-api` and are covered in `campus-integration.md`, not here.

## How this was checked

| Check | Result |
|---|---|
| Static comparison of client URLs with mounted routes (scripts parse both sides with the TypeScript AST) | 464 route registrations, 213 client calls. Two real misses: `/notes/:id` (`NotesModal`) and `/payments/orders` (dead hook `useOrders`). The third unresolved entry is the generic `useApiQuery` wrapper. |
| `jest forgeRoutesAndSandbox cms.test` (database and Redis mocked) | 27/27 pass |
| `vitest` `RouteAndWorkspace`, `CmsAndShell` | 16/16 pass |
| Web `tsc` with the project TypeScript | Real errors include `NotesModal.tsx:44` (TS2554). Most others are the known React typing noise. |
| Local probe of `runDeclarativeChallengeSandbox` with a harmless canary file | Learner code read a host file from Python, from Node, and through an escape from `vm` |

No end-to-end browser or database run was done. A passing mock test is not treated as verification, so no row below is marked "Working and verified".

## Matrix

Statuses: **Partially** = partially connected or has a defect listed below. **Blocked** = the chain looks wired on reading, but verification needs a running stack. **Broken**, **Missing**, **N/A** as named.

| Feature | Frontend | API client | Backend | Business logic | Database | Admin | Tests | Status |
|---|---|---|---|---|---|---|---|---|
| Sign in, sign up, reset, verify | `pages/auth/*` | `auth.service.ts` | `/auth` | Not re-reviewed | Supabase | Users | `auth`, `account` jest (not run) | Blocked |
| Routes catalog and route page | `RouteOverviewPage` | `routes.service.ts` | `/routes` | Stale progress (D14) | `learning_routes`, nodes, banners | `/admin/routes*`, called from admin | 27 jest, vitest pass | Partially |
| Chapter reading, guest chapter 1 | `LearnChapterPage` | `data/chapters.ts` | `/chapters/:id`, `/guest` | Order lock not enforced on writes (D9) | `steps`, `user_chapter_progress` | Chapters editor | jest | Partially |
| Quiz | `QuizSection` | `/quiz/submit` | same | Graded on server | `quiz_score` | Chapters editor | `chapterQuiz` (not run) | Blocked |
| Chapter coding challenge and task | `ChallengeSplitWorkspace` | `routes.service.ts` | `/challenge/{draft,run,submit,solution}` | **Host code execution (D1)**, no rate limit (D7), text-only task passes (D17) | progress, xp ledger | Modular challenge builder | jest runs real host code | **Broken (security)** |
| Project stage inside chapter | `ProjectStageStep` | `build-haven.service.ts` | `/v1/build` | Retry loop (D8), step can be self-completed (D6) | `build_enrollments` | Build challenges | vitest | Partially |
| Build workspace and break rounds | `BuildWorkspacePage` | same | `/v1/build` | Solution IDOR (D4), draft overwrite (D10) | `build_*` | Build challenges | jest | Partially |
| Apprenticeship buy, enroll, start project | `ApprenticeshipProgramPage`, `WorkspacePage` | `apprenticeship.service.ts` | `/v1/apprenticeship` | 428 on every call (D2), order not bound (D3) | `payments`, enrollments | Programs | none found | **Broken** |
| Forge Folio (cards, notes, highlights, PDF) | `NotebookPage`, `SpellbookDrawer` | `data/notebook.ts` | `/folio`, `/notebook`, `/highlights` | Empty-note overwrite (D11), gate fails open (D16) | `chapter_notes`, `spellbook_cards` | `/admin/spellbook`, `/admin/folio/access` | jest, vitest | Partially |
| Problem notes from Practice list | `NotesModal` | `/notes/:id` | none | none | none | N/A | none | **Broken / Missing** (D5) |
| Practice list, judge, runs, editorials | `TopicsPage`, `ProblemPage` | `practice.service.ts` | `/problems` | Not re-reviewed in depth | submissions | Problem editor | practice jest (not run) | Blocked |
| Course mock test | `MockTestPage` | `data/mockTest.ts` | `/mock-test` | Submit guarded against duplicates; attempt quota consumed before the start succeeds | `mock_test_attempts` | N/A | none run | Blocked |
| Test series (CBT) | `pages/testseries` | `data/testSeries.ts` | `/test-series` | Submit is idempotent | `test_attempts` | Question bank | testseries jest (not run) | Blocked |
| Plan, course, bundle checkout | `CheckoutProvider`, `razorpay.ts` | `/v2/payments` | same | Order ownership, row lock and idempotent verify present | `payments` | Plans | `payments.v2` (not run) | Blocked |
| Subscription, invoices, billing profile | `SubscriptionPage`, `InvoicePage` | `billing.service.ts` | `/v2/payments`, `/subscriptions` | Not re-reviewed | `payments` | Plans | `invoice` (not run) | Blocked |
| Referrals and withdrawal | `ReferralsPage` | `/referrals/*` | same | **Withdrawal race (D12)** | `users.wallet_balance`, `withdrawals` | Referrals | `cms.test` covers the minimum only | Partially |
| Resume builder | `ResumePage` | `/user-resume`, `/resume/improve` | same | **Overwrite and cross-account leak (D13)** | `user_resumes` | N/A | none | Partially |
| AI coach and assistant | `AICoachPage`, `GlobalAIAssistant` | raw `fetch` | `/ai/chat` | No token refresh, generic errors (D18) | history | AI config | none run | Partially |
| Jobs and bookmarks | `JobsPage` | `/jobs`, `/user-jobs` | same | Optimistic update with rollback | `job_bookmarks` | Jobs | none | Blocked |
| Certificates and verification | `CertificatesPage`, verify pages | `/certificates` | same | No learner "generate" call from web | certificates | Templates | renderer jest (not run) | Blocked |
| Dashboard, profile, achievements, settings | `Index`, `ProfilePage`, `settings/*` | various | `/users/me/*` | Not re-reviewed | various | Settings | insights jest (not run) | Blocked |
| CMS-driven copy and navigation | `usePageCms` | `/cms/pages` | `cms.routes.ts` | Fetch errors fall back to built-in defaults by design | CMS tables | `PageCMSStudio` | cms jest, vitest | Blocked |
| Analytics and tracking | `lib/analytics.ts`, `lib/tracker.ts` | axios and `fetch` | `/analytics/track`, `/v1/apprenticeship/track` | Hardcoded origin (D19) | events | N/A | none | Partially |

## Defects

Evidence is static reading unless marked **reproduced**.

### P0

**D1. Learner code runs directly on the API host. Reproduced.**
`apps/api/src/modules/build-haven/sandboxRunner.ts:1056-1116` (`runLocalSandboxCmd`), `:1266` onward (`runDeclarativeChallengeSandbox`).
Python, Node, Java and Go are spawned on the host with no container, filesystem or network isolation. `vm.createContext` (`:1615`) is not a boundary. Any signed-in user can reach it through `POST /api/chapters/:id/challenge/run` (`chapters.ts:294`) or the build editor submit when the step has an `evaluation` spec; course content under `data/courses/` uses such specs. The probe read a host file from Python, from Node and from inside the `vm` harness. The code could read `.env` files and reach the database. The trimmed child environment does not prevent this. `docs/security/SANDBOX_ISOLATION_RISKS.md` describes only the Docker path.
Fix: do not ship this path. Route declarative evaluation through Judge0 (already in `packages/judge`) or the same hardened `--network none` container used by `runChapterChallengeSandbox`, and fail closed when no runner is configured. The file is untracked, so this should be fixed before it is committed or deployed.

**D2. Apprenticeship checkout, enrolment and project start always fail.**
`apps/api/src/modules/apprenticeship/routes.ts` requires `requireIdempotencyKey` on `payments/create-order`, `enroll` and `projects/:projectId/start`. `apps/web/src/features/apprenticeship/api/apprenticeship.service.ts:25,55,64` sends no `Idempotency-Key`, and no interceptor adds one, so `middleware/idempotency.ts` answers 428.
Fix: send the header, with one key per user intent (reuse it on retry). For `enroll`, derive it from the Razorpay payment id. Fix D3 in the same change, since repairing D2 makes D3 reachable from the UI.

**D3. A paid Razorpay signature for any order enrols in any programme.**
`apps/api/src/modules/apprenticeship/enrollment.controller.ts:152-216`. `enroll` checks the signature over `orderId|paymentId` only. It never loads the payment first to check `user_id`, `metadata.program_id`, amount or type, and the update at `:191` filters by order id alone. The result of that update is not checked either. A learner can pay for the cheapest item, then post the same triple with an expensive `programId` (adding the header by hand today), or reuse another order.
Fix: `select ... for update` the payment by order id and user, require `type='apprenticeship'`, a matching `program_id` and an unused status, then capture and enrol in one transaction. Put a unique constraint on enrolment `(user_id, program_id)`.

**D12. Referral withdrawal can pay out more than the wallet holds.**
`apps/api/src/modules/billing/services/referrals.service.ts` `requestWithdrawal` reads the balance, inserts the withdrawal, then writes `old - amount`. Parallel requests all pass the check and create several pending withdrawals. Neither the insert nor the update result is checked, so one can succeed without the other, and `withdrawals.insert` can fail while the wallet is still debited.
Fix: one SQL function or transaction with `update users set wallet_balance = wallet_balance - $2 where id = $1 and wallet_balance >= $2 returning ...`, then insert. Require an idempotency key.

### P1

**D4. Any paid or locked stage's reference solution can be read.**
`apps/api/src/modules/build-haven/service.ts` `unlockStageSolution` and `submitBreakExplain`. Neither checks `stage.program_id === enrollment.program_id` (or the paid tier). "Passed" is judged by `stage_number`, so passing stage 1 of a free challenge unlocks stage 1 of every other challenge. A break round with no questions returns `solution_files` at once.
Fix: require the same program match and access check as `submitEditorStage`.

**D5. The notes dialog on the Practice list does nothing.**
`apps/web/src/components/NotesModal.tsx:25,37-48`. `GET /notes/:id` does not exist. `useApiMutation(url, 'POST', options)` does not match the hook (`mutationFn, options`), so saving calls a string and the error callback is never registered. Anything typed is lost without a message.
Fix: add the endpoint and table, or point the dialog at the existing notes support (`POST /submissions/:id/notes` needs an idempotency key), or remove the button.

**D6. Project stages and other steps can be marked complete without doing them.**
`apps/api/src/modules/learning/routes/chapters.ts:154` and `chapters.service.ts` `updateStepProgress` accept any `step_id`, including one from another chapter or a `project_stage` step. `unlockChapter` trusts `steps_completed` for project stages, then awards XP.
Fix: verify the step belongs to the chapter, and refuse `challenge` and `project_stage` types here (only the server graders may add them).

**D7. Challenge run and submit have no rate or concurrency limit.**
`chapters.ts:294-334`. Each call starts compilers or containers; only the per-IP flood ceiling applies. Fix: `submissionRateLimit` plus a per-user in-flight lock or queue.

**D8. Opening a project step can loop forever.**
`apps/web/src/features/learning/components/ProjectStageStep.tsx:99-108`. The auto-start effect depends on `starting` and swallows errors, so a failing `startChallenge` (403 limit, 400 mode) is retried immediately and endlessly. The spinner never becomes an error. It also spins forever when the stage number does not exist.
Fix: use a mutation, attempt once per stage, and show the error with retry or upgrade.

**D11. A failed notes load followed by Save erases the saved note.**
`SpellbookDrawer.tsx:84-102,~375` and `ChallengeSplitWorkspace.tsx:565-600,1090`. Save is enabled when the query failed or has not arrived, with an empty draft. Fix: disable editing until notes are loaded, show the error, and send `updated_at` for a conflict check.

**D13. Resume data can be overwritten, and can move between accounts.**
`apps/web/src/pages/ResumePage.tsx:46-160`. If `GET /user-resume` fails, the page treats it as loaded, takes the browser copy or profile defaults, and autosaves over the server copy. The browser key `dsa_os_resume_v2` is not per user and logout does not clear it, so the next account on that browser with no saved resume uploads the previous person's resume.
Fix: never autosave after a failed load; key storage by user id and clear it on logout. Challenge drafts and guest notes use similar unscoped keys.

**D10. Autosave replaces the whole editor draft.**
`build-haven/service.ts` `saveEditorDraft` without `lessonId` sets `editor_draft = files`, dropping `__lessons` and `__stage_passed` recorded for other stages. Lesson saves are also read-modify-write, so concurrent saves lose data. Fix: merge with `jsonb_set` or store drafts per stage and lesson.

### P2

- **D9.** `chapters.ts` write routes and `unlockChapter` enforce paywall, prerequisites and drip, but not sequential order: a `LOCKED` chapter can be completed by direct calls.
- **D14.** Chapter, quiz, challenge and unlock actions never invalidate `['forge-route', slug]` (used by the route page and dashboard) or `forge-folio`. Notes saved in one surface do not invalidate `['chapter-notes']` from `NotebookPage`.
- **D15.** `chapters.service.ts` `skipUnlockChapter` spends the token before checking anything, including whether the chapter is already complete, and the spend is not in the same transaction as the completion.
- **D16.** `spellbook.ts` `requireFolioAccess` calls `next()` on error, so a database fault opens a Pro gate. Also, `notebook.ts` replaced the `notebook_pdf_export` and `notebook_edit_access` entitlement checks with the global Folio mode (default free). Confirm this is intended, because plan configuration for those two keys no longer has any effect and admin "premium" mode hides learners' existing notes.
- **D17.** Tasks without a server sandbox report "passed" for any text (`LearnChapterPage.tsx` task case; `updateTaskProgress` accepts empty notes). The UI should say "saved", not "verified".
- **D18.** `AICoachPage.tsx:146` and `GlobalAIAssistant.tsx:182` use raw `fetch`: no token refresh or device headers, and quota, paywall and maintenance responses all show "check your connection".
- **D19.** `lib/tracker.ts` posts to `/api/v1/apprenticeship/track` and ignores `VITE_API_BASE_URL`, so events are lost when the API is on another origin.
- **D20.** `middleware/idempotency.ts` never stores a 5xx, leaving the key "still processing" for 24 hours. The build `start` client makes a new key per call, so it does not protect against double clicks.
- **D21.** `build-haven` `submitVibeStage` has no paid-tier check, unlike `submitEditorStage`. Editor submit does not enforce stage order.

### P3

- `xp_awarded` is returned even when `increment_xp` failed and the error was swallowed (`chapters.service.ts` `runOrSubmitChallenge`).
- Challenge, celebration and chapter routes return raw `err.message` on 500.
- Dead client code: `useOrders` (`/payments/orders` does not exist) and the retired v1 hooks in `services/commerce.service.ts`.
- A 100% apprenticeship coupon produces a ₹0 Razorpay order, which is likely to be rejected.
- `AICoachPage.handleClearChat` has no error handling.
- `ResumePage` silently ignores a "not found" save error under an outdated comment.

## Suggested order

1. D1, then D3 with D2, then D12.
2. D4, D6, D13, D11, D5, D8.
3. The rest, then a browser run on the local stack (`docs/campus/LOCAL_E2E.md`) to move "Blocked" rows to verified.
