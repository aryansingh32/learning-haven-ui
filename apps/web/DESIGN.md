---
name: Forge Web
description: Skill development, assessment, and employability workspace for learners and partner college students.
colors:
  primary: "hsl(217 91% 60%)"
  primary-deep: "hsl(221 83% 53%)"
  primary-foreground: "hsl(0 0% 100%)"
  reward: "hsl(32 100% 50%)"
  reward-deep: "hsl(28 95% 45%)"
  reward-foreground: "hsl(0 0% 100%)"
  success: "hsl(142 71% 45%)"
  destructive: "hsl(0 72% 51%)"
  bg-light: "hsl(210 40% 98%)"
  surface-light: "hsl(0 0% 100%)"
  sidebar-light: "hsl(210 40% 96%)"
  secondary-light: "hsl(214 32% 91%)"
  border-light: "hsl(214 32% 88%)"
  fg-light: "hsl(222 47% 11%)"
  secondary-fg-light: "hsl(215 25% 27%)"
  muted-fg-light: "hsl(215 16% 40%)"
  neutral-secondary-light: "hsl(215 16% 47%)"
  bg-dark: "hsl(222 47% 5%)"
  surface-dark: "hsl(222 47% 7%)"
  sidebar-dark: "hsl(222 47% 6%)"
  secondary-dark: "hsl(222 47% 12%)"
  border-dark: "hsl(222 47% 14%)"
  fg-dark: "hsl(210 40% 98%)"
  muted-fg-dark: "hsl(215 20% 65%)"
typography:
  page-title:
    fontFamily: "Space Grotesk, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  section-title:
    fontFamily: "Space Grotesk, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.3
  card-title:
    fontFamily: "Space Grotesk, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "Inter, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.5
  meta:
    fontFamily: "Inter, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.4
  caption:
    fontFamily: "Inter, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.4
rounded:
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  2xl: "24px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  sidebar: "260px"
  topbar: "64px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  button-reward:
    backgroundColor: "{colors.reward}"
    textColor: "{colors.reward-foreground}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  button-secondary:
    backgroundColor: "{colors.secondary-light}"
    textColor: "{colors.secondary-fg-light}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  card-default:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.fg-light}"
    rounded: "{rounded.lg}"
    padding: "24px"
  card-glass:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.fg-light}"
    rounded: "{rounded.2xl}"
    padding: "20px"
  input-default:
    backgroundColor: "{colors.bg-light}"
    textColor: "{colors.fg-light}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
    height: "40px"
  badge-default:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  badge-pro:
    backgroundColor: "{colors.reward}"
    textColor: "{colors.reward-deep}"
    rounded: "{rounded.sm}"
    padding: "2px 8px"
---

# Design System: Forge Web

## Overview

**Creative North Star: "The Placement Foundry"**

Forge Web is a dual-theme (airy slate light / deep navy dark) engineering workshop where quiet structural surfaces do 80% of the work so learning signals, readiness data, and earned milestones read immediately. The visual grammar separates **progress from reward**: Signal Blue marks learning, coding, assessments, navigation, and primary actions, while Molten Ember orange is strictly reserved for momentum and recognition — XP, streaks, missions, resume actions, and PRO badges.

Built for Indian students working across desktop laptops and modest phones or tablets, the system balances calm readability inside structured study and college-exam workflows with focused full-screen workspaces for coding problems, Build Haven projects, CBT tests, and proctored college exams. Rather than replacing incumbent components or splitting new employability modules into separate visual languages, upcoming capabilities (readiness index, company-specific tracks, remediation plans, mock interviews, software-engineering simulations, and Skill Passports) compose directly from these tokens, shells, and primitives while preserving every existing learner and college workflow.

*Note on qualitative language:* Because the user delegated qualitative naming to `/impeccable`, the North Star, descriptive color names, and named rules below are synthesized directly from `apps/web/src/index.css` comments, incumbent components, and `apps/web/PRODUCT.md`.

**Key Characteristics:**
- **80/20 foundation:** Airy slate light mode and deep navy dark mode carry the interface; Signal Blue and Molten Ember stay high-signal and scarce.
- **Two-voice type pairing:** Geometric `Space Grotesk` anchors titles, brand wordmark, and numeric KPIs; neutral `Inter` handles dense UI prose, metadata, and forms.
- **Layered glass depth:** Subtle backdrop blur, hairline borders, and blue-tinted hover shadows elevate primary cards without heavy drop shadows.
- **Dual shell discipline:** Persistent 260px desktop sidebar + 64px top bar collapses below `1024px` into a compact top bar, slide-over drawer, and floating 5-slot bottom tab bar.
- **Dedicated focus chrome:** Coding workspaces, Build Haven labs, CBT exams, proctored college exams, and GST invoices drop app navigation chrome to maximize working area and integrity focus.

## Colors

The normative palette lives in `apps/web/src/index.css` as HSL custom properties for both `:root` (light mode) and `.dark` (dark mode), with CSS variable mappings in `tailwind.config.ts`. Light mode is the default stored in `localStorage` under `dsa-theme`.

### Primary
- **Signal Blue** (`primary`): Core learning and action color — active sidebar pill, primary buttons, focus rings, progress ring strokes, info indicators, and interactive links.
- **Deep Cobalt** (`primary-deep`): Deeper endpoint of `--gradient-primary` for primary gradient fills and display highlights.
- **Pure White** (`primary-foreground`): High-contrast ink on Signal Blue buttons, active nav pills, and badges.

### Secondary
- **Molten Ember** (`reward`): Momentum and reward color — XP readouts, streaks, active missions, `.btn-reward` CTAs, resume-exam buttons, readiness bars below 40, and warning states (currently also aliased to `--accent` and `--warning`).
- **Burnished Amber** (`reward-deep`): Gradient endpoint of `--gradient-golden`, hover darkening on `.btn-reward`, and accessible text hue on tinted PRO badges.
- **Pure White** (`reward-foreground`): Ink on solid Molten Ember CTAs and brand-gradient avatars.

### Tertiary
- **Verified Emerald** (`success`): Accepted code submissions, completed chapters/tests, positive readiness trends, and readiness bars at or above 70.
- **Alert Crimson** (`destructive`): Errors, missed college exams, destructive menu actions, and downward trends. In dark mode, `--destructive` darkens to `hsl(0 62.8% 30.6%)` with `hsl(210 40% 98%)` ink.

### Neutral
- **Airy Slate Canvas** (`bg-light`): Default light-mode page ground (`--background`), paired with subtle radial depth tints (3% ember top-left, 4% blue bottom-right) via `.bg-depth`.
- **Crisp White Surface** (`surface-light`): Card, popover, and glass base (`--card`, `--popover`, `--glass-bg` at 85% opacity).
- **Soft Slate Rail** (`sidebar-light`): Desktop sidebar background (`--sidebar-background`).
- **Cool Mist** (`secondary-light`): Secondary buttons, inactive progress ring tracks, subtle list chips, and muted containers (`--secondary`, `--muted`).
- **Mist Hairline** (`border-light`): Default 1px dividers, card strokes, and form control borders (`--border`, `--input`, `--sidebar-border`).
- **Deep Forge Navy** (`fg-light`): Primary text ink in light mode.
- **Slate Ink** (`secondary-fg-light`): Secondary button labels and sidebar navigation text in light mode.
- **Graphite Meta** (`muted-fg-light`): Helper copy, captions, placeholders, and inactive nav labels — tuned for WCAG 4.5:1 contrast on white.
- **Pewter Secondary** (`neutral-secondary-light`): De-emphasized secondary metadata (`--neutral-secondary`).
- **Midnight Navy Canvas** (`bg-dark`), **Obsidian Navy Surface** (`surface-dark`), **Abyssal Rail** (`sidebar-dark`), **Steel Navy** (`secondary-dark`), **Navy Hairline** (`border-dark`), **Frost White** (`fg-dark`), **Silver Slate Meta** (`muted-fg-dark`): Dark-mode counterparts preserving the same navy-hue foundation across `--layer-1` (75% opacity), `--layer-2` (88% opacity), and `--layer-3` (95% opacity).

*Partner College Accent:* On `/college` surfaces, `CollegeBadge` honors the partner institution's `brandColor` from Campus membership data when no logo image is uploaded, falling back to `primary`.

*Incumbent Drift to Reconcile (do not propagate):* `LandingPage.tsx` currently hard-codes white/slate surfaces and orange-amber primary CTAs instead of `primary`, `ReadinessCard.tsx` uses ad-hoc purple/indigo accents (`purple-500`, `indigo-500`), and `ChaptersOverviewPage` uses a bespoke dark space-map theme (`url('/space-bg.png')`, `.chapter-card-active`, `.chapter-card-locked`). Also note that binding `--accent` to Molten Ember causes shadcn `outline`/`ghost` buttons to flash orange on hover — reconcile to Cool Mist / Steel Navy over time rather than copying that drift into new screens.

### Named Rules
**The Ember Scarcity Rule.** Molten Ember (`reward`) is reserved strictly for rewards, XP, streaks, missions, PRO locks, and warning states. Use Signal Blue (`primary`) for learning flows, navigation, readiness controls, and default CTAs.

**The Tokenized Theme Rule.** Every new learner or college view must draw surfaces, ink, and borders from `:root` and `.dark` CSS variables so both light and dark modes stay legible without page-local color hard-coding.

**The No New Hue Families Rule.** Do not introduce ad-hoc accent hues (such as purple or violet) for new employability widgets like Readiness, Skill Gaps, or Mock Interviews; communicate tiers with `success`, `primary`, `reward`, and `destructive`.

## Typography

**Display Font:** `Space Grotesk` (fallback: `sans-serif`, weights 400, 500, 600, 700)
**Body Font:** `Inter` (fallback: `sans-serif`, weights 300–800)
**Code Font:** Monaco editor defaults (independent theme registry in `editorThemes.ts` with 10 themes led by `forge-dark` `#09090b` and `light`).

**Character:** `Space Grotesk` lends crisp technical geometry to headings, the `FORGE` wordmark, and numeric scores (readiness `score/100`, KPI counters, XP), while `Inter` keeps dense curricula, problem descriptions, and tabular status metadata highly scannable on small Android screens.

### Hierarchy
- **Page Title** (700, `1.875rem` / 30px, line-height 1.2, tracking `-0.025em`): Main page headings and hero numerals.
- **Section Title** (700, `1.25rem` / 20px, line-height 1.3): Dashboard widget headings, stat tile numbers, and section headers.
- **Card Title** (600, `1rem` / 16px, line-height 1.4): Course cards, readiness modules, and assignment headers.
- **Body** (400, `0.9375rem` / 15px, line-height 1.5): Lesson prose, problem statements, and dialog content. Keep long-form reading around 65–75ch using `@tailwindcss/typography`.
- **Meta** (400–600, `0.8125rem` / 13px, line-height 1.4): Subtitles, timestamps, author metadata, and stat labels.
- **Caption** (500–700, `0.75rem` / 12px, line-height 1.4): Sidebar section headers (uppercase, wide tracking), status pills, and compact badges. Avoid dipping below 11px for readable labels (some legacy micro-labels use `10px`–`11px`).

### Named Rules
**The Two-Voice Type Rule.** All headings (`h1`–`h6`), KPI numbers, and brand wordmarks use `Space Grotesk`; prose, labels, controls, and table/meta copy stay in `Inter`.

## Layout

Forge Web is built around two intentional shell modes and a single responsive breakpoint switch:

- **App shell (`AppLayout.tsx`):** Fixed desktop sidebar (`260px` wide) plus fixed desktop top bar (`64px` high) containing theme toggle, `NotificationBell`, and account dropdown. Main content sits inside `ml-[260px] pt-16 px-6 lg:px-8 pb-24` with an inline `AnnouncementBar` at the top of the content column (never overlapping the sidebar).
- **Compact shell (`< 1024px`, `SHELL_BREAKPOINT = 1024`):** Tablets and phones switch together to a `56px` (`h-14`) glass top bar (drawer toggle, `FORGE` wordmark, theme toggle, notifications), slide-over navigation drawer (`256px` wide), and floating 5-slot bottom tab bar (`Home`, `Learn`, `Practice`, `Tests`, `More`) padded with `env(safe-area-inset-bottom)`. Main content uses `pt-14 pb-36 px-4` to clear the floating nav safely.
- **Full-screen focus shell:** Coding problem workspace (`/problems/:slug`), Build Haven workspace (`/projects/:slug/workspace`), CBT test-series exam (`/test-series/tests/:testId`), proctored college exam (`/college/tests/:assignmentId`), and printable invoice (`/billing/invoices/:paymentId`) bypass `AppLayout` completely.
- **Container & grid:** Tailwind container centers up to `1400px` (`2xl`) with `2rem` padding. Catalog and dashboard grids expand cleanly from 1 column on phones to multi-column rows on desktop while avoiding horizontal overflow at `390px`.
- **Spacing rhythm:** Built on a 4px grid (`4 / 8 / 16 / 24 / 32px`), typically `16px`–`20px` padding on compact tiles/list rows and `24px` on primary cards and dialogs.

## Elevation & Depth

Forge Web uses a **hybrid flat-plus-frosted-glass hierarchy**. At rest, surfaces separate primarily through subtle contrast between canvas (`bg-light` / `bg-dark`), card fill (`surface-light` / `surface-dark`), and 1px hairline borders (`border-light` / `border-dark`). Elevation rises through layered translucency (`--layer-1` through `--layer-3`), backdrop blur (`20px`–`30px` with `saturate(1.4–1.6)`), and blue-tinted hover shadows rather than heavy charcoal drop shadows.

### Shadow Vocabulary
- **Card Rest (light):** `0 2px 12px -2px hsl(222 47% 11% / 0.06)` — Gentle grounding on `.card-layer-2` and stat pills.
- **Card Hover (light):** `0 8px 24px -4px hsl(217 91% 60% / 0.12)` — Soft blue lift on `.card-hover:hover` paired with `translateY(-3px)`.
- **Ambient Glow (light):** `0 0 40px -8px hsl(217 91% 60% / 0.12)` — Subtle halo on stacked `.card-layer-2` / `.card-layer-3` panels.
- **Card Rest / Hover / Glow (dark):** `0 2px 16px -2px hsl(0 0% 0% / 0.35)`, `0 8px 30px -4px hsl(217 91% 60% / 0.15)`, `0 0 50px -10px hsl(217 91% 60% / 0.18)` — Stronger black grounding plus faint cobalt bloom.
- **Reward Glow:** `0 0 20px hsl(32 100% 50% / 0.3)` (hover `28px / 0.4`; button variant `12px / 0.25`) — Reserved exclusively for `.btn-reward` / `reward` buttons.
- **Floating Bottom Nav:** `0 -4px 30px -4px hsl(0 0% 0% / 0.1)` (dark: subtle amber tint `hsl(38 92% 50% / 0.08)`).

### Named Rules
**The Quiet Rest, Clear Lift Rule.** Standard cards rest nearly flat with a 1px hairline border. Stronger shadows and `translateY(-3px)` lift respond to interaction or elevated overlays (drawers, modals, floating mobile nav).

## Shapes

The base radius token is `--radius: 1rem` (`16px`), producing a notably softer geometry than stock shadcn (`0.5rem`):

- **Compact controls (`sm` 8px, `md` 12px):** Tabs triggers (`8px`), buttons and inputs (`12px`), and nested nav chips.
- **Standard cards & dialogs (`lg` 16px):** Base shadcn `Card`, `Dialog`, and `Course` containers.
- **App chrome & feature tiles (`xl` 20px, `2xl` 24px):** Sidebar nav items, icon tiles (`40px` square `rounded-xl`), `StatCard`, `ReadinessCard`, `AssignmentCard`, and floating glass panels (`rounded-2xl`).
- **Status pills & progress (`full` 9999px):** `Badge`, readiness progress bars (`6px` height), weak-topic tags, and status indicators.

*Motion grammar:* Framer Motion powers the spring active-nav pill (`stiffness: 350, damping: 30`), mobile tab bar indicator (`stiffness: 400, damping: 30`), drawer slide, and subtle route enter (`opacity` + `y: 10 → 0`, `250ms easeOut`). Theme transitions run `0.4s cubic-bezier(0.4, 0, 0.2, 1)`. Progress rings animate stroke offset over `700ms ease-out`. Respect reduced-motion preferences in future updates.

## Components

Every component below exists in `apps/web/src/`. Future employability modules (Placement Readiness Index, Skill Gap Analysis, Company-Specific Prep, Adaptive Remediation, AI Mock Interviews, 30-day Build Haven simulations, Verified Skill Passport) must compose from these primitives before adding new ones.

### Buttons (`src/components/ui/button.tsx` + `.btn-reward`)
- **Shape:** Gently rounded rectangle (`12px` radius for `md`, `40px` default height, `36px` `sm`, `44px` `lg`, `40×40px` `icon`).
- **Primary (`default`):** Signal Blue fill (`primary`), white ink, `16px` horizontal padding, subtle opacity darken on hover, 2px `ring` focus-visible outline with 2px offset.
- **Reward (`reward` / `.btn-reward`):** Molten Ember fill (`reward`), white ink, ambient ember glow; reserved for XP/streak/mission rewards and resuming active exams.
- **Secondary / Outline / Ghost / Link:** Cool Mist / Steel Navy (`secondary`), hairline `input` border (`outline`), transparent hover (`ghost`), underlined `primary` text (`link`). Prefer neutral hover fills on `outline`/`ghost` rather than orange `--accent`.

### Cards / Containers (`card.tsx`, `StatCard.tsx`, `ReadinessCard.tsx`)
- **Standard Card:** `surface-light`/`surface-dark`, `1px` hairline border, `16px` radius, `24px` padding (`CardHeader`, `CardContent`, `CardFooter`).
- **Glass Stat Tile:** `.card-glass` with `24px` radius (`rounded-2xl`), `16px–20px` padding, `40×40px` rounded icon tile (`12px` radius), uppercase tracked meta label, and `Space Grotesk` bold value. *Reuse one `StatCard` primitive instead of cloning local `StatTile` / inline `StatCard` variants.*
- **Compact Course Card (`.course-card-compact`):** Fixed `180px` height, `20px` radius (`rounded-xl`), hairline border shifting to `primary/40` on hover.
- **Course Map Cards (legacy surface-specific):** `ChaptersOverviewPage` retains `.chapter-card-completed` (white glass), `.chapter-card-active` (ember gradient), and `.chapter-card-locked` (dark glass) on its `/space-bg.png` map; keep scoped to that page only.

### Inputs / Fields (`src/components/ui/input.tsx`)
- **Style:** `40px` height, `12px` radius, `1px` `border-light`/`border-dark` stroke, `bg-light`/`bg-dark` background, `8px 12px` padding, high-contrast `muted-fg` placeholder (`opacity: 1`).
- **Focus:** 2px Signal Blue ring (`--ring`) with 2px offset. Disabled state drops opacity to `0.5`.

### Chips & Badges (`badge.tsx`, `PremiumLockBadge.tsx`, status tones)
- **Pill Badge (`Badge`):** Full pill (`9999px`), `2px 10px` padding, `12px` semibold. Variants: `default` (`primary`), `secondary`, `destructive`, `outline`.
- **College Status Tone Map (`MyCollegePage.tsx`):** `primary` (open/default), `warning` (`reward` tint), `success` (completed/passed), `muted` (`secondary`), `danger` (missed/error). Reuse this exact 5-tone map for eligibility, readiness tiers, and company-prep states.
- **PRO Lock Badge (`PremiumLockBadge`):** `8px` radius, uppercase `10px` bold wide-tracked label with `Lock` + `Crown` icons, subtle ember-amber tint and border.

### Navigation (`src/components/AppLayout.tsx`)
- **Desktop Sidebar:** `260px` wide, `sidebar-light`/`sidebar-dark` ground, `64px` header with `FORGE` wordmark (`text-gradient-golden`) and *"From zero to hired"* meta subtitle. Two groups: **Journey** (Home, conditionally **My College** and **Community** for college students, Learn, Practice, Test Series, Challenges, Mentor, Achievements, Profile) and **Career Center** (Resume, Jobs, Referrals, Certificates, Billing, Portfolio, Account), anchored by a bottom profile/XP card.
- **Active State:** Framer Motion `layoutId="sidebar-active"` Signal Blue pill with white ink on Journey items; neutral `secondary` fill on Career Center items.
- **Mobile Bottom Bar:** Floating rounded pill (`24px` radius) with 4 destinations + `More` drawer trigger and top Signal Blue active indicator bar.

### Signature Components
- **Readiness Card (`src/features/dashboard/ReadinessCard.tsx`):** Displays server-computed placement readiness (`score/100`), level label, weekly SVG trend polyline, per-part `6px` progress bars (`>= 70` `success`, `>= 40` `primary`, `< 40` `reward`), top 3 *"Raise it next"* action links with point-gain indicators, and weak-topic pills. Future **Placement Readiness Index** and **Skill Gap Analysis** views should evolve this component directly (switching its legacy purple header/border to `primary` tokens).
- **Progress Ring (`src/components/ProgressRing.tsx`):** SVG circular ring with `secondary` track, `primary` rounded-cap arc, guarded against `0/0` NaN, and centered `Space Grotesk` numeric readout.
- **Code Workspace (`src/modules/CodeExecutor`):** Full-screen Monaco split editor with 10 stable user-selectable editor themes (`forge-dark` default dark, `light` default light, plus Monokai, Dracula, Solarized, GitHub Light, and High Contrast), persisted across devices via `editor_preferences`.

## Do's and Don'ts

### Do:
- **Do** build every new employability feature (Placement Readiness Index, Company-Specific Prep, Adaptive Remediation, AI Mock Interviews, Build Haven simulations, Verified Skill Passport) inside `AppLayout` or the existing full-screen focus shell, keeping all existing routes, XP/gamification hooks, college tenancy, and checkout flows intact.
- **Do** follow **The Ember Scarcity Rule**: use Signal Blue (`primary`) for learning, navigation, and primary actions; reserve Molten Ember (`reward`) strictly for XP, streaks, missions, resume-exam urgency, PRO badges, and warning states.
- **Do** reuse the 5-tone status map (`primary`, `warning`/`reward`, `success`, `muted`, `danger`/`destructive`) across readiness bands, college assignments, eligibility tags, and skill-gap diagnostics.
- **Do** test light mode, dark mode, and `390px` phone width with zero horizontal overflow — and respect `SHELL_BREAKPOINT = 1024` so tablets keep the compact shell.
- **Do** keep editor themes (`EDITOR_THEMES`) decoupled from app shell theming, and honor partner college `brandColor` / logo inside `/college` identity badges.
- **Do** keep honest measurement copy inside scorecards and analytics (measured competencies and human-reviewed integrity signals — never fabricated job guarantees or placeholder metrics).

### Don't:
- **Don't** introduce un-tokenized accent hues (such as purple/indigo in `ReadinessCard.tsx`) or hard-coded white-only pages like `LandingPage.tsx` when building new app surfaces.
- **Don't** let orange (`--accent`) bleed onto generic hover states of `outline` or `ghost` buttons; use neutral `secondary` hover fills when updating primitives.
- **Don't** clone `StatCard` / `StatTile` ad-hoc inside individual pages — consolidate on a shared component.
- **Don't** expand the bespoke dark `/space-bg.png` map aesthetic from `ChaptersOverviewPage` into general dashboards, forms, or institutional tables.
- **Don't** add more than 5 slots to the mobile floating bottom nav bar; secondary destinations live in the slide-over drawer behind `More`.
- **Don't** remove or break existing learner, Build Haven, test-series, college (`/college`, `/community`), checkout, or proctored-exam workflows when integrating upcoming roadmap features.
