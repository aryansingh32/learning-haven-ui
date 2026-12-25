# Surface Briefs (Phase 0 — `/impeccable shape`)

## Home (`/dashboard`) — Mode: Operate
- **Job & audience:** Returning or first-time Indian CS learner opening Forge to know *immediately* what to do next in under 3 seconds.
- **One main action:** A single merged **Next Step** hero card powered by `useNextStep()` — combining the learner's active course/chapter (or mission fallback), progress bar, and one primary CTA (`Continue chapter` / `Start chapter 1`). Zero duplication between MissionHero, "Your first 3 steps", and Continue Learning.
- **Supporting density:** Compact 4-stat strip (`Streak`, `XP`, `Level`, `Solved` in stage colours) or concise 2-step quick jumps (`Practice`, `Build`) for brand-new learners without repeating chapter 1; below: Goals/Study, Assessment performance, Weekly missions, Today's quests, Readiness, Activity.
- **Boundaries:** No heat rail; crisp `<250ms` motion; keep all existing API calls and routes intact.

## Learn (`/courses`) — Mode: Operate
- **Job & audience:** Learner browsing guided courses, filtering by level/price, or resuming their active path.
- **One main action:** Continue the same canonical `useNextStep()` path shown on Home, then browse real courses cleanly.
- **Visual fix:** Remove meaningless `"Popular:"` title-word pills; replace lone-letter cover fallbacks (`H`, `PF`, `DF`, `DP`) with authored geometric/typographic SVG course covers using stage colours so cards feel bold and distinct; use Learn yellow (`#F2C14E`) as the section cue.
- **Boundaries:** Do not delete bad DB courses (`html-css-fundamentals`, `Learn English A to Z`); list them for owner review.

## Mentor (`/ai-coach`) — Mode: Operate
- **Job & audience:** Learner stuck on a concept or coding problem wanting quick, Socratic coaching grounded in their actual progress.
- **Layout:** **Chat first.** Full-height conversation column leads on the left/main area; `Topics to Review` + `Career Context` move into a collapsible/right-side panel (`lg:grid-cols-[1fr_320px]`), hidden cleanly behind a toggle button on mobile.
- **Trust & chrome:** Remove unverified `"₹3–6 LPA"` salary band display; align "Focused on" with `useNextStep()`; hide the floating AI button on `/ai-coach` (already guarded, verify visually!).
- **Boundaries:** Keep SSE chat, speech dictation, clear history, usage counter, and daily-limit upgrade CTA working identically.
