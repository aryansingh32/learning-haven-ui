# Surface Briefs — Forge V1 Evolution (`/impeccable shape`)

## Design System Anchor
- Visual world: **Calm Open Workshop** (`apps/web/DESIGN.md`) — `Bricolage Grotesque` display/headings (`h1`, `h2`) + `Instrument Sans` body/controls/tabular telemetry (`400`, `600`, `700`; hard floor `13px`; sentence case only; zero uppercase pills).
- 90% Neutral canvas (`#EEF0F6`/`#FFFFFF` light, `#0B0D10`/`#13161B` dark) with purposeful stage accents (`#F2C14E` Learn, `#E8954A` Practise, `#6B3FA0` Build, `#2A63BC` Test, `#A9D3EF` Career).

## Home (`/dashboard`) — Mode: Operate
- **Job & audience:** Returning or new Indian developer opening Forge to immediately see their active Route (`Backend Engineering`), project phase (`Not started -> Learning -> Version 1 -> Breaking -> Fixed`), and single highest-leverage next step.
- **Primary composition:** Merged **Command Center Hero** (`MissionHero` + Active Project Phase spine + clickable Progress Orbs) above a clean hairline stat strip (`Streak`, `XP`, `Level`, `Solved`, `Skip tokens`), followed by a 2-column open ledger (`Daily Quests`, `Active Break/Project Status`, `Goals`, `Assessments`, `Activity`).
- **Boundaries:** Real numbers only; zero nested cards or invented metrics.

## Learn (`/courses`) & Route Overview (`/routes/:slug`) — Mode: Operate
- **Job & audience:** Learner picking a structured career track (`Backend Engineering` active in V1; `Fullstack Web`, `DevOps & Cloud`, `Data & AI Systems` non-clickable `Coming soon`) or continuing individual skill courses & build challenges.
- **One main action:** Continue `useNextStep()` OR launch `Backend Engineering -> Chapter 1 Free` without signing up.
- **Route transparency:** Clearly state what project is built (`Simulated Payments Backend`), explicit simulation disclaimer (no real money/UPI/banks), ordered chapters (`1..3`), Version 1 milestone, and `Free` (`Ch 1–3`, `Break Round 1`) vs `Pro` (`Break Rounds 2–3`) gates.

## Split Learning & Build Workspace (`/chapter/:chapterId`, `/projects/:slug/workspace`) — Mode: Operate / Read
- **Top HUD bar:** Progress Orbs, Chapter/Stage switcher dropdown, XP & streak pills, `Run` (quick feedback), `Submit` (server verification), `Stuck?` (opens `Tutorial` + progressive Hints without losing code), `Spellbook`, and `My Notes`.
- **Desktop (`>=1024px`) resizable split:** Left pane has accessible `tablist` (`Instructions`, `Contract`, `Hints`, `Tutorial`) integrating Docs formatting/highlights/notes cleanly inside `Instructions`; right top = multi-file Monaco editor with file tree & debounced auto-save; right bottom = `Output / Test Results / Logs` with classified failure pills (`Test failed`, `Compile error`, `Timed out`, `Out of memory`, `Platform error`) and `Sent / Expected / Actual` clarity.
- **Mobile (`<1024px`):** Stories, tutorials, and quizzes work full-bleed natively; coding steps present a single-row tab switcher (`Brief | Code | Output`) plus an honest note that coding exercises work best on a laptop or desktop.
- **Post-Version-1 Flow:** Plain `Version 1` banner (`"This is version 1. Next we will try to break it."`) + GitHub Export -> Break Round incident with real runner stats -> Fix -> 2-question Explain -> Side-by-side Compare diff.
