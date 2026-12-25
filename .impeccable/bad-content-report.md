# Bad / Unverified Live Content Report (DO NOT DELETE — Owner Decision Needed)

Audited on `2026-12-25` against live read-only APIs (`GET /api/courses`, `GET /api/v1/build/challenges`, `GET /api/plans`). No rows were deleted or mutated.

## 1. Courses (`GET /api/courses`)
| Course ID | Title / Slug | Issue | Recommended Action |
|---|---|---|---|
| `a26ebc77-ffe5-4ffd-909e-00a29943bd29` | `html-css-fundamentals` | Raw slug as title, empty description (`""`), no cover image. Likely duplicates `Html & CSS Mastery`. | Archive/unpublish or merge chapters into `Html & CSS Mastery`. |
| `d712432d-1d8d-4bd0-86f6-e9223730888b` | `Learn English A to Z` (`learn-english-a-to-z`) | Description reads `"English Sekthi 21 days me"` (typo/Hinglish placeholder). | Rewrite description in clear English or unpublish if off-positioning. |
| `c726e876-e836-4820-afa9-dbd2d5b594ee` | `Programming Foundations` | Missing cover image (`cover_image` empty; UI now renders bespoke SVG cover). | Upload branded cover artwork when ready. |
| `19c2a5f9-07a2-4338-b425-a052bc61a3ff` | `DSA Foundations` | Missing cover image; description claims `"60% of all interview questions"` (unverified stat). | Soften claim and upload cover artwork. |
| `b42fe454-8e74-43ee-bb49-e0b96590fe76` | `DSA Patterns Mastery` | Missing cover image; description mentions `"500 problems"`. | Verify count matches live problem bank and upload cover artwork. |

## 2. Build Challenges (`GET /api/v1/build/challenges`)
| Challenge | Slug | Issue | Recommended Action |
|---|---|---|---|
| `Build Your Own Calculator CLI` | `build-calculator-cli` | External hotlinked `pngtree.com` thumbnail (blocked/blank in many browsers); `testimonials_config` contains 3 unverified quotes (e.g. `"Automation Enginneer at Apple"` with typo). | Replace thumbnail with local/hosted image and remove or verify testimonials. |
| `Build a Habit Tracker App` | `build-habit-tracker-ap` | Truncated slug (`-ap`); external Unsplash URL. | Keep image local/reliable; confirm slug before sharing links. |
| Missing: Redis / Git / HTTP server | — | None of Redis, Git, or HTTP server exist in the live challenges list (`total: 2`). | UI copy on Landing & Challenges updated to reference Calculator CLI & Habit Tracker only. |

## 3. UI-Level Noise Removed Without Deleting Data
- **Meaningless `"Popular:"` tags** on Learn (`CatalogSearch`): derived from raw course title words (`Html`, `Programming`, `Foundations`, `Patterns`). Removed from UI.
- **Unverified salary band (`₹3–6 LPA`, `₹4–8 LPA`, `₹6–12 LPA`)** in `apps/api/src/modules/auth/services/gamification.service.ts:204`: hidden on Mentor and Global AI Assistant (API untouched per prompt). Consider removing from backend service in a future API change.

## 4. Plan Limits Discrepancy (`GET /api/plans` vs Billing UI)
- **Live server `/api/plans` (Free plan):** `features: { "ai_queries_per_day": 5, "challenges_per_account": 3 }`, `features_copy: ["3 build challenges", "5 AI queries/day", ...]`.
- **Root cause of `10` / `2` on Billing:** `apps/web/src/services/entitlement.service.tsx:77-79` had stale fallback defaults (`ai_queries_per_day: 10`, `projects_available: 2`), and line 146 hardcoded `projects_available: 2` for non-paid users even when `/entitlements/map` succeeded.
- **Fix applied:** Frontend now falls back to `5` AI queries/day and `3` build challenges (`challenges_per_account` from server when returned, matching `/plans`). Note: verify `/api/entitlements/map` returns `challenges_per_account` on the server so any future admin plan edits propagate automatically.
