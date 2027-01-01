# Forge learner site: UX and gamification audit (2027-01-01)

Tested in Chrome on `localhost:5173`, running the uncommitted working tree against the hosted **test** Supabase.
New free account, 1366×607 desktop window, light theme. Screenshots: `audit/screenshots/`.

## 1. Executive summary

The product has real depth (routes, lessons, a judge, missions, milestones), but a new learner **cannot finish the
first lesson**, and several screens contradict each other about what to do next and what is free.
**Not ready for real users.**

| Score | /10 |
|---|---|
| Overall experience | 4 |
| Ease of use | 5 |
| Technical quality | 4 |
| First-time friendliness | 4 |

**Five biggest problems:** B1, B2, U1, U2, U3.
**Five highest-impact fixes:** fix the chapter query; fix the progress bar; make one "next step" everywhere;
remove unproven partner logos; show one clear free-vs-paid rule.

## 2. Coverage (read this first)

- **Visited:** landing (text only), signup, sign-in, onboarding, dashboard, profile, achievements, practice, one
  problem, build challenges, test series, Learn (guest), Chapter 1 steps 1–2, Folio, AI Mentor, jobs, resume,
  certificates, referrals, billing, settings, backend route, pricing.
- **Not covered:** admin panel (needs the owner to sign in), campus portal, Chapter 1 steps 3–6, checkout, phone
  widths, dark mode, keyboard and screen-reader use, console and network logs, search, most buttons and modals.
- Several screenshots timed out, so some pages were judged from text only.
- **Data written to the test project:** onboarding answers, Chapter 1 step 1, one lesson run and submit, one
  practice submission.

## 3. Confirmed bugs

Each was seen in the browser. "Cause" is from reading the code where stated.

### B1 · Critical · A correct lesson solution cannot be submitted
- **Page:** `/chapter/31000000-…0001`, step 2.
- **Steps:** write a solution, press Submit.
- **Expected:** pass, XP, next step unlocks. **Actual:** "Platform error: COALESCE could not convert type uuid[] to text[]".
- **Cause:** `steps_completed` is `text[]`, but `apps/api/src/modules/learning/services/chapters.service.ts:391` casts
  `uuid[]`. The same pattern is at `build-haven/service.ts:1454` (not exercised). It predates tonight's fixes.
- **Impact:** nobody can complete Chapter 1; XP, milestones and the route stall. A raw database error is shown.
- **Fix:** use `text[]`, add a test against a real database, show a friendly error.

### B2 · Critical (this setup) · Practice judge unavailable
- **Page:** `/problems/check-starts-with-prefix`, Submit.
- **Actual:** result labelled **"Runtime Error"**, "The code judge is not available right now".
- **Cause:** tonight's security fix refuses to run learner code on the host without Judge0 or
  `FORGE_ALLOW_LOCAL_CODE_EXEC=true`. Neither is set.
- **Fix:** deploy Judge0. For local development only, the flag works, but the API listens on all interfaces, so
  anyone on your network with an account could then run code on your machine.
- **Also:** an outage must not be labelled "Runtime Error"; the learner will think their code is wrong.

### B3 · High · Progress bars draw as full when at 0%
- Dashboard "Path progress 0%": the fill measured 512 px of 512 px. Onboarding "Step 1 of 4" also looked full.
- The fill's inline `transform` was empty. `components/ui/progress.tsx` sets it, so something removes it
  (cause not established).

### B4 · High · Onboarding plan ignores the answers
- Chose 2nd Year, Get a Job, 1–2 hours, Python. Plan: "Backend Engineering", "Start at Phase 1, **Chapter 3**",
  "~5 weeks", focus areas Arrays, Trees, Graphs.
- `pages/Onboarding.tsx:179-192`: "2nd/3rd year" forces Chapter 3; the goal is not used.
- Chapter 3 is not free, and the dashboard then says "Open chapter 1".

### B5 · Medium · Path progress stays 0% after a completed step
Dashboard shows "1/6 steps" next to "Path progress 0%". It may be chapter-based; if so, the label misleads.

## 4. UX findings (judgement, not bugs)

| ID | Severity | Finding | Recommendation |
|---|---|---|---|
| U1 | High | `/courses` shows Google, IBM and Microsoft under "Learn from 350+ leading universities and companies". A migration seeds these names. | Remove unless the partnerships are real. |
| U2 | High | Three different next steps: plan says Chapter 3, dashboard says "Talking HTTP", AI Mentor says "Variables & Memory". | One recommendation source. |
| U3 | High | Pricing says "All 4 courses" free; Learn says "11 paths · 150 chapters"; elsewhere only Chapter 1 is free. | One plain rule, same numbers everywhere. |
| U4 | High | Practice tells a Python beginner to start with ":= & Types" (Go syntax). Problem of the day is "Go Generics", Medium. | Filter by chosen language and level. |
| U5 | Medium | The side menu is icons only. Names appear only on hover or expand. | Show labels by default. |
| U6 | Medium | Cryptic labels: "C1 C2 C3 B1", "Novice Coder", two coloured dots in the editor, "Ready 4%". | Use words; explain scores. |
| U7 | Medium | The lesson challenge has about 15 controls before any code is written. | Hide secondary tools behind one menu. |
| U8 | Medium | Lesson 1 opens with "Idempotency-Key", "integer paise", "201 vs 400 vs 404". | Define terms first; start smaller. |
| U9 | Medium | Test Series is sold on pricing and the landing page but is empty. | Hide it or publish a sample test. |
| U10 | Medium | `/build` sends a guest to sign-in although the landing page invites browsing. | Let guests browse. |
| U11 | Medium | Signup says "at least 6 characters"; Settings needs 8 with a letter and number. An all-digit password was accepted. | One rule, the stricter one. |
| U12 | Medium | The account shows "Email verified" at the moment of creation. Check whether Supabase email confirmation is off. | Require confirmation. |
| U13 | Low | Onboarding options all use the same icon. | Distinct icons. |
| U14 | Low | Referrals shows "Local preview URL: set VITE_PUBLIC_APP_URL". | Confirm it is hidden in production. |

## 5. Gamification

**What exists:** XP and levels, day streak, 3 daily quests with a bonus, 4 weekly missions, 10 milestones,
14 collection badges, a daily reward cap, a leaderboard, a solve heatmap.

**What works:** clear numeric goals, visible reset day, "+XP" shown before acting.

**Problems**
- The first reward moment never happens (B1, B2). For a new learner the system is all zeroes.
- After step 1 there was no visible celebration.
- Missions, badges and leaderboard sit under Profile → Achievements, not on the dashboard.
- Too many parallel systems (quests, missions, milestones, collections, readiness) for day one.
- The day streak is not shown on the dashboard.

**Recommendations:** show one goal and the streak on the dashboard; celebrate the first step and first solve;
reveal missions and collections after the first solve.

**Not tested:** XP award, streak increment, mission claiming, leaderboard, because B1 and B2 block them.

## 6. Child-level simplicity test

- Landing and onboarding: big buttons and one question per screen are good.
- After that, a non-reader gets lost: icon-only menu, many same-looking cards, no picture or sound for success.
- Pricing is the hardest screen: five plans, a toggle, a promo box, long lists.
- The lesson editor is not usable without reading and typing; that is expected for the audience.

## 7. Page inventory

| Page | State |
|---|---|
| `/signup`, `/onboarding` | Works; see B4, U11, U12 |
| `/dashboard` | Loads; B3, B5, U2, U6 |
| `/topics`, `/problems/:slug` | Loads; cannot be judged (B2), U4 |
| `/chapter/:id` | Step 1 and Run work; Submit fails (B1) |
| `/projects` | Lists 8 challenges; not started |
| `/test-series`, `/jobs`, `/certificates` | Empty states with a next action |
| `/profile` | Loads; holds gamification |
| `/ai-coach` | Loads; no question asked; U2 |
| `/folio` | Shows one locked note |
| `/resume`, `/referrals`, `/subscription`, `/settings` | Load; nothing submitted |
| `/routes/backend` | Loads; rich but busy |

## 8. Roadmap

1. **Now:** B1, B2 (Judge0), B3, U1.
2. **Next:** B4, U2, U3, U4, U12.
3. **Then:** dashboard gamification, U5–U10.
4. **Before launch:** audit phone widths, checkout, accessibility, admin and campus.

## 9. Unconfirmed

- The landing page produced no animation frames in 6 seconds while signup drew normally. The test browser was also
  slow on unrelated pages, so recheck by hand.

## 10. Retest after fixes (same day)

- **B1 fixed.** `text[]` replaces `uuid[]` in `chapters.service.ts` and `build-haven/service.ts`. The lesson submit now
  passes in the browser. The quiz passed 3/3. The build-haven query was checked in SQL only.
- **B2 resolved locally** with `FORGE_ALLOW_LOCAL_CODE_EXEC=true` in `apps/api/.env`. Production still needs Judge0.
- **XP and streak work for practice:** one solve gave a 1-day streak, 1/14 badges and XP.
- **B6 withdrawn.** The XP ledger shows the lesson challenge did pay 25 XP when it passed.
- **B7 · Medium · XP is shown stale and does not add up.** Profile showed 0 XP after the challenge had paid, then 42,
  then 67. The ledger holds 50 (challenge 25, first solve 25) while the account total is 67; 17 XP has no ledger row.
- **B8 · Medium · Heatmap says "0 solved · last year"** right after a solve, beside "Problems solved 1".
- **Not retested:** Chapter 1 steps 5-6 and completion XP, mission claiming, leaderboard, multi-day streaks.
