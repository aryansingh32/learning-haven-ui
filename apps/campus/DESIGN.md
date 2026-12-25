---
name: Forge Campus
description: Light, white-label institutional workspace for college admins, faculty, placement officers, and invigilators.
colors:
  primary: "hsl(243 75% 59%)"
  primary-foreground: "hsl(0 0% 100%)"
  ring: "hsl(243 75% 59%)"
  background: "hsl(220 20% 98%)"
  foreground: "hsl(222 47% 11%)"
  card: "hsl(0 0% 100%)"
  card-foreground: "hsl(222 47% 11%)"
  popover: "hsl(0 0% 100%)"
  popover-foreground: "hsl(222 47% 11%)"
  secondary: "hsl(220 14% 95%)"
  secondary-foreground: "hsl(222 47% 11%)"
  muted: "hsl(220 14% 95%)"
  muted-foreground: "hsl(220 9% 40%)"
  accent: "hsl(220 14% 93%)"
  accent-foreground: "hsl(222 47% 11%)"
  border: "hsl(220 13% 89%)"
  input: "hsl(220 13% 85%)"
  destructive: "hsl(0 72% 45%)"
  destructive-foreground: "hsl(0 0% 100%)"
  success: "hsl(152 60% 32%)"
  warning: "hsl(32 90% 40%)"
typography:
  headline:
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.333
    letterSpacing: "-0.025em"
  stat-value:
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.333
    fontFeature: '"tnum"'
  subhead:
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "0em"
  title:
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.025em"
  section-title:
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: "0em"
  body:
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.429
    letterSpacing: "0em"
  body-medium:
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.429
    letterSpacing: "0em"
  label:
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.333
    letterSpacing: "0.025em"
  micro:
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif"
    fontSize: "0.625rem"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "0em"
  mono:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, \"Liberation Mono\", \"Courier New\", monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.333
    letterSpacing: "0em"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  base: "16px"
  lg: "24px"
  xl: "32px"
  sidebar: "240px"
  content-max: "1152px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    typography: "{typography.body-medium}"
    rounded: "{rounded.md}"
    height: "40px"
    padding: "8px 16px"
  button-secondary:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.secondary-foreground}"
    typography: "{typography.body-medium}"
    rounded: "{rounded.md}"
    height: "40px"
    padding: "8px 16px"
  button-outline:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    typography: "{typography.body-medium}"
    rounded: "{rounded.md}"
    height: "40px"
    padding: "8px 16px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    typography: "{typography.body-medium}"
    rounded: "{rounded.md}"
    height: "40px"
    padding: "8px 16px"
  button-destructive:
    backgroundColor: "{colors.destructive}"
    textColor: "{colors.destructive-foreground}"
    typography: "{typography.body-medium}"
    rounded: "{rounded.md}"
    height: "40px"
    padding: "8px 16px"
  button-link:
    backgroundColor: "transparent"
    textColor: "{colors.primary}"
    typography: "{typography.body-medium}"
    rounded: "{rounded.md}"
    height: "40px"
    padding: "8px 16px"
  button-sm:
    typography: "{typography.body-medium}"
    rounded: "{rounded.md}"
    height: "36px"
    padding: "0px 12px"
  button-lg:
    typography: "{typography.body-medium}"
    rounded: "{rounded.md}"
    height: "44px"
    padding: "0px 32px"
  badge-default:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  badge-secondary:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.secondary-foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  badge-destructive:
    backgroundColor: "{colors.destructive}"
    textColor: "{colors.destructive-foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  badge-outline:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  input:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    height: "40px"
    padding: "8px 12px"
  textarea:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  stat-card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    typography: "{typography.stat-value}"
    rounded: "{rounded.lg}"
    padding: "16px"
  nav-item:
    backgroundColor: "transparent"
    textColor: "{colors.muted-foreground}"
    typography: "{typography.body-medium}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  nav-item-active:
    backgroundColor: "hsl(243 75% 59% / 0.1)"
    textColor: "{colors.primary}"
    typography: "{typography.body-medium}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  empty-state:
    backgroundColor: "{colors.card}"
    textColor: "{colors.muted-foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "48px 24px"
  error-note:
    backgroundColor: "hsl(0 72% 45% / 0.05)"
    textColor: "{colors.destructive}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "12px"
  dialog-surface:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "24px"
  data-table-header:
    backgroundColor: "transparent"
    textColor: "{colors.muted-foreground}"
    typography: "{typography.label}"
    padding: "10px 16px"
---

# Design System: Forge Campus

## Overview

**Creative North Star: "The Registrar's Ledger"**

Forge Campus is a light, classroom-friendly administrative ledger engineered for rapid scanning across rosters, timed exams, live invigilation boards, marking queues, integrity reports, and placement drives. Surfaces stay calm, matte, and white-or-cool-paper neutral so dense operational data, tabular figures, and status signals carry the hierarchy without decorative clutter.

Every institution receives its own white-label stamp inside the shared shell: a single dynamic brand color (`--brand`, applied to `--color-primary` and `--color-ring`), its square logo or two-letter monogram, and an optional dedicated subdomain (`<slug>.<CAMPUS_BASE_DOMAIN>`) that brands sign-in before authentication. Staff spend long desktop sessions completing bulk tasks — importing spreadsheets, reviewing human-judgment integrity anomalies, and monitoring live exams — so restraint, predictable placement, and legible hairline structure outrank expressive marketing flourish.

There is no dark mode, no decorative illustration system, no gradient treatment, and no display typography scale in the incumbent implementation. Visual authority comes strictly from `apps/campus/src/index.css` (`hsl(...)` tokens inside Tailwind v4 `@theme`), `src/components/Layout.tsx`, `src/components/common.tsx`, `src/components/charts.tsx`, and the local `src/components/ui/*` primitives (`packages/ui` exists in the monorepo but is not yet consumed).

**Key Characteristics:**
- Light, cool-neutral paper canvas with pure white hairline-bordered data containers and flat resting depth.
- Single dynamic white-label brand accent (`--brand` overriding `--color-primary` and `--color-ring`) defaulting to Forge indigo.
- Inter sans-serif UI hierarchy capped at `24px` (`1.5rem`) and weight `600` (`font-semibold`), paired with `.tabular` numeric alignment and system monospace for technical identifiers and code.
- Three restrained semantic status hues (`success`, `warning`, `destructive`) delivered as tinted pills, crisp text labels, and subtle row highlights for human review rather than punitive banners.
- Single-series, dependency-free SVG/HTML charts paired with keyboard-focusable tooltips and accessible table toggles.

## Colors

The palette is intentionally monochromatic and cool-tinted — one swappable college brand accent plus slate neutrals and three operational status hues. All normative values live in `src/index.css` as CSS Color 4 space-separated `hsl(...)` declarations. There are no Secondary or Tertiary brand accents.

### Primary
- **Default Institutional Indigo** (`hsl(243 75% 59%)`): Fallback value for `--color-primary` and `--color-ring` when a college has not configured a custom `brandColor`. Replaced at runtime via `useBrandColor()` in `CampusContext.tsx` whenever `membership.brandColor` (authenticated shell) or `hostCollege.brandColor` (subdomain sign-in) matches `/^#[0-9a-fA-F]{6}$/`. Drives primary buttons, active nav link text and `10%` tinted pill (`bg-primary/10`), progress bars, chart bars, checkbox/switch checked states, college monogram fallback blocks, link hovers, and keyboard focus outlines. Achieves `6.18:1` contrast with white foreground at default indigo. *(Observed discrepancy: `public/favicon.svg` and the `Settings.tsx` color-picker default state hardcode `#4f46e5`, which is close to but not identical to the compiled `hsl(243 75% 59%)` fallback `#5048e5`.)*
- **Chalk White** (`hsl(0 0% 100%)`): `--color-primary-foreground`, fixed text and icon color placed on solid primary buttons, default badges, checked checkboxes, and monogram fallbacks.

### Neutral
- **Cool Ledger Canvas** (`hsl(220 20% 98%)`): `--color-background`, global page canvas behind the sidebar shell, dialog body surface (`dialog.tsx`), and form control fill (`input`, `textarea`, outline button, sidebar college switcher).
- **Pure Sheet White** (`hsl(0 0% 100%)`): `--color-card` and `--color-popover`, resting surface for desktop sidebar, mobile header, `Stat` tiles, data-table containers, `EmptyState` blocks, `Card`, chart containers, tooltips, and dropdown/select menus.
- **Ledger Ink** (`hsl(222 47% 11%)`): `--color-foreground` (and aliased `--color-card-foreground`, `--color-popover-foreground`, `--color-secondary-foreground`, `--color-accent-foreground`), primary body text, headings, table cells, and active values (`17.08:1` contrast on canvas).
- **Soft Slate Track** (`hsl(220 14% 95%)`): `--color-secondary` and `--color-muted`, subtle fills for secondary buttons/badges, `TabsList` track, chart bar background tracks, progress tracks, `TableFooter`, integrity neutral signal chips, and row-header tinting in `Integrity.tsx` (`bg-muted/50`).
- **Hover Wash** (`hsl(220 14% 93%)`): `--color-accent`, interactive hover surface for nav links, ghost/outline buttons, list rows (`hover:bg-accent/50`, `hover:bg-accent/40`), filter tabs, and dropdown/select focused items.
- **Graphite Metadata** (`hsl(220 9% 40%)`): `--color-muted-foreground`, descriptions, secondary line metadata, uppercase table headers, `Stat` labels, empty/inactive nav items, placeholder text, and axis ticks (`5.76:1` on canvas, `6.04:1` on card).
- **Hairline Rule** (`hsl(220 13% 89%)`): `--color-border`, global default border color applied to `*` in `index.css`, card outlines, sidebar divider, row dividers (`divide-y`), and chart baseline/gridlines (`border-border/70`).
- **Field Stroke** (`hsl(220 13% 85%)`): `--color-input`, border stroke for form inputs, textareas, outline buttons, and unchecked switches.

### Semantic Status
*(No `-foreground` tokens exist for `success` or `warning`; they are rendered as text or paired with translucent tint backgrounds `10%–20%` or `5%` row/panel washes.)*
- **Alert Crimson** (`hsl(0 72% 45%)`): `--color-destructive`, paired with **Chalk White** (`hsl(0 0% 100%)`, `5.81:1`) for destructive buttons/badges and used as tinted alert surfaces (`border-destructive/30 bg-destructive/5` in `ErrorNote`, `border-destructive/40 bg-destructive/5` in `Integrity.tsx` shared-device panel), serious integrity event chips (`bg-destructive/10 text-destructive`), device-change row highlight (`bg-destructive/5`), missed test scores, and `Malpractice` review labels.
- **Verified Forest** (`hsl(152 60% 32%)`): `--color-success`, used for live writing pills (`bg-success/15 text-success`), live indicator dot (`bg-success`), setup checklist completion icons, `No issue` review outcome, and correct-option/expected-output indicators (`4.75:1` on card).
- **Review Amber** (`hsl(32 90% 40%)`): `--color-warning`, used for offline status pills (`bg-warning/15 text-warning`), warning-tone `Stat` numerals, unreviewed violation row tint (`bg-warning/5`), similar-answer panel (`border-warning/40 bg-warning/5`), low-timer countdowns (`< 5 min`), item-analysis flags, and `Warning` review labels. *(Accessibility gap: `3.86:1` on pure white passes large numerals like `Stat` at `24px`, but falls below `4.5:1` AA for normal `12px–14px` text labels and pills.)*

### White-Label Runtime Mechanism
- **Subdomain resolution (`src/lib/collegeHost.ts`):** When accessed at `<slug>.<CAMPUS_BASE_DOMAIN>` (excluding reserved labels `www`, `app`, `api`, `admin`, `campus`), `CampusContext.tsx` fetches public branding (`fetchPublicCollege(slug)`) before sign-in.
- **Color injection (`useBrandColor`):** Applies `document.documentElement.style.setProperty('--brand', color)` only when `color` matches `/^#[0-9a-fA-F]{6}$/`, removing it on unmount or when unset. Because both `--color-primary` and `--color-ring` read `var(--brand, hsl(243 75% 59%))`, all branded surfaces, chart series, progress tracks, and focus rings re-theme instantaneously.
- **Logo & title swap:** `Login.tsx` shows `hostCollege.logoUrl` (`36px` square, `8px` radius, `object-contain`) or falls back to a `GraduationCap` icon on `--color-primary`, and sets `document.title` to `<college.name> · Forge Campus`. `Layout.tsx` shows `membership.logoUrl` (`36px` square, `6px` radius, `object-contain`) or falls back to a 2-letter uppercase monogram of `membership.orgName` on `--color-primary`.

### Named Rules
**The Single-Ink Rule.** One chromatic accent (`--color-primary`, dynamically set to the college's `--brand`) drives actions, active navigation, progress bars, focus rings, and chart series. Never introduce a second decorative brand accent; semantic hues (`--color-success`, `--color-warning`, `--color-destructive`) are reserved strictly for live state, risk, and integrity evidence.

**The Brand-Safe Contrast Rule.** Dynamic college colors replace `--brand` directly with `--color-primary-foreground` fixed at white (`hsl(0 0% 100%)`); until automatic contrast clamping exists, settings guidance and preview swatches must verify readable foreground contrast against every college color.

## Typography

**Display Font:** None (reuses Inter at `24px` max — Operate-mode dashboard has no display/hero scale).
**Body Font:** `'Inter', system-ui, -apple-system, sans-serif` (loaded via Google Fonts stylesheet in `src/index.css` at weights `400;500;600;700`, with `-webkit-font-smoothing: antialiased`).
**Label/Mono Font:** Inter for labels; system monospace stack (`ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace`) via Tailwind `font-mono` for device ID prefixes, IP addresses, CSV import line numbers, code starter templates, and test case inputs/outputs.

**Character:** Utilitarian, crisp, and neutral. Inter's tall x-height keeps dense `12px–14px` roster, marking, and analytics tables legible on standard college lab monitors without visual fatigue.

### Hierarchy
- **Headline** (`600`, `1.5rem` / `24px`, `1.333`, `-0.025em`): Primary page `h1` inside `PageHeader` (`common.tsx`) and `CardTitle` (`card.tsx`).
- **Stat Value** (`600`, `1.5rem` / `24px`, `1.333`, `font-variant-numeric: tabular-nums`): Key KPI numerals inside `Stat` cards (`common.tsx`).
- **Subhead** (`600`, `1.25rem` / `20px`, `1.4`): Unauthenticated `Login.tsx` `h1` and root access-error `h1` in `App.tsx`. *(Minor scale inconsistency relative to `24px` `PageHeader`.)*
- **Title** (`600`, `1.125rem` / `18px`, `1`, `-0.025em`): Modal `DialogTitle` headings (`dialog.tsx`).
- **Section Title** (`600`, `1rem` / `16px`, `1.5`): Page subsection `h2` headings (`Overview`, `Insights`, `StudentReport`, `Settings`, `Analysis`).
- **Body** (`400`, `0.875rem` / `14px`, `1.429`): Default prose, descriptions, table cells, inputs, form hints, and dialog content. Long descriptive text in `EmptyState` constrains to `max-w-md` (`448px`); form sections constrain to `max-w-xl` (`576px`).
- **Body Medium** (`500`, `0.875rem` / `14px`, `1.429`): Workhorse UI emphasis — buttons, navigation links, form labels, row primary titles, tab triggers, and inline status values (190 uses across `src/`).
- **Label** (`500`, `0.75rem` / `12px`, `1.333`, `0.025em`, uppercase in `Stat` labels and most table `thead` rows): KPI labels, table column headers, `Badge` pills (`600` semibold, sentence-case), metadata lines, timestamps, and chart tooltips.
- **Micro** (`400`, `0.625rem` / `10px`, `1.4`): Exclusively Y-axis and X-axis tick labels inside `ColumnChart` (`charts.tsx`).
- **Mono** (`400`, `0.75rem` / `12px`, `1.333`): Device hashes, IP addresses, inline `slug` code tags, CSV line numbers, coding starter templates, and judge test cases.

### Named Rules
**The Tabular Ledger Rule.** Every score, rank, count, CGPA, timestamp delta, roll number, and percentage column carries `.tabular` (`font-variant-numeric: tabular-nums`) and right alignment inside tables so vertical digits scan cleanly.

**The Neutral-Weight Ceiling Rule.** Visual hierarchy relies on size, uppercase micro-labels, and `500`/`600` weights (`font-medium` / `font-semibold`). Avoid `700` (`font-bold`) even though Inter 700 is requested by the font stylesheet — it is unused across the portal.

## Layout

Forge Campus uses a classic **sticky left-sidebar + fluid single-column ledger shell** (`src/components/Layout.tsx`):

- **Desktop shell (`>= 768px`, `md`):** Flex row, `min-h-screen`. Left `<aside>` is sticky (`top-0 h-screen`), fixed width `240px` (`w-60`), `border-r`, white `bg-card`, containing three vertically stacked zones:
  1. **College identity header** (`p-4 border-b`): `36px` logo/monogram + 2-line clamped org name + role label, plus optional multi-college `<select>` switcher when `staffOrgs.length > 1`.
  2. **Permission-gated `<nav aria-label="Main">`** (`flex-1 flex-col gap-1 p-3`): 12 routes filtered dynamically by `can(permission)`: Overview, Assignments, Insights, Placements, Courses, Content, Tests, Community, Batches, People, Activity, Settings.
  3. **Account footer** (`border-t p-3`): Truncated email + full-width `Sign out` button.
- **Mobile shell (`< 768px`):** Sticky top `<header>` (`px-4 py-3 border-b bg-card z-30`) with menu toggle button and truncated college name. Clicking opens a fixed slide-over drawer (`w-64`, `256px`, `bg-card shadow-xl`) above a `bg-black/30` scrim (`z-40`).
- **Main workspace:** `<main className="mx-auto w-full max-w-6xl px-4 py-6 md:px-8 md:py-8">` (`1152px` max width, `16px/24px` mobile padding, `32px` desktop padding). Centered single-column sign-in and gate screens use `max-w-sm` (`384px`, `Login.tsx`) and `max-w-lg` (`512px`, `App.tsx`).
- **Grid & rhythm patterns:**
  - `PageHeader` sits at the top with `mb-6` (`24px`), flex-wrap title/description left and action buttons right (`gap-4`, actions `gap-2`).
  - KPI rows use `grid-cols-2 gap-3 lg:grid-cols-4` (`Overview`, `Insights`, `Placements`, `Analysis`, `StudentReport`) or `md:grid-cols-5` (`LiveBoard`, `Integrity`).
  - Analytical splits use `grid gap-6 lg:grid-cols-2` (`Analysis`, `Insights`, `People` Roles) or asymmetric `lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]` (`StudentReport`).
  - Form stacks use `space-y-4` or `space-y-5`, two-column pairs `sm:grid-cols-2`, eligibility numeric rows `sm:grid-cols-4`, and Settings forms cap at `max-w-xl` (`576px`).
  - Content card grids (`Content.tsx`, `Courses.tsx`) use `grid gap-3 sm:grid-cols-2 lg:grid-cols-3`.
  - Breakpoints actively used in `src/`: `sm` (`640px`), `md` (`768px`), `lg` (`1024px`), and `xl` (`1280px`, single use in `Analysis.tsx` option text).

## Elevation & Depth

Forge Campus is **flat by default with hairline separation**. Cards, stat tiles, tables, empty states, sidebars, and headers sit directly against the cool neutral canvas separated only by `1px solid` `--color-border` lines. Shadows are withheld from resting structural panels and reserved strictly for floating overlays, popovers, sticky action toolbars, and drawer transitions.

### Shadow Vocabulary
*(Compiled Tailwind v4 shadow definitions observed in `dist/assets/*.css`.)*
- **Subtle Float (`shadow-sm`)** (`box-shadow: 0 1px 3px 0 rgba(0,0,0,0.1), 0 1px 2px -1px rgba(0,0,0,0.1)`): Active `TabsTrigger` pill (`tabs.tsx`), sticky bulk-actions toolbar (`People.tsx`), and unused `Card` primitive (`card.tsx`).
- **Popover Lift (`shadow-md`)** (`box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1), 0 2px 4px -2px rgba(0,0,0,0.1)`): Chart hover/focus tooltip (`charts.tsx`), `SelectContent`, `DropdownMenuContent`, and `TooltipContent`.
- **Overlay Lift (`shadow-lg`)** (`box-shadow: 0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -4px rgba(0,0,0,0.1)`): `DialogContent`, `DropdownMenuSubContent`, `Toaster` notifications (`sonner.tsx`), and `Switch` thumb.
- **Drawer Lift (`shadow-xl`)** (`box-shadow: 0 20px 25px -5px rgba(0,0,0,0.1), 0 8px 10px -6px rgba(0,0,0,0.1)`): Mobile navigation drawer (`Layout.tsx`).

### Motion & Transition Observations
- Micro-interactions rely on Tailwind default `150ms cubic-bezier(0.4, 0, 0.2, 1)` (`transition-colors`, `transition-opacity`, `transition-all`, `transition-transform`).
- Active keyframes in the compiled stylesheet are limited to `animate-spin` (`Loader2` loading spinners, `RefreshCw` regrade button) and `animate-pulse` (live indicator dot in `LiveBoard.tsx`).
- *(Real gap: `dialog.tsx`, `select.tsx`, `dropdown-menu.tsx`, and `tooltip.tsx` contain `animate-in`, `animate-out`, `fade-in-0`, `zoom-in-95`, and `slide-in-from-*` utility classes, but neither `tailwindcss-animate` nor `tw-animate-css` is installed in `package.json` or imported in `src/index.css`. Those overlays currently mount without enter/exit animation.)*

### Named Rules
**The Hairline-First Rule.** At-rest surfaces sit flat on `--color-background` separated by `1px` `--color-border` hairlines rather than drop shadows. Shadows appear only on floating layers (tooltips, popovers, dialogs, sticky bulk-action bars, and mobile drawer).

## Shapes

The portal uses a tight, disciplined **rounded-rectangle grammar** tuned for enterprise clarity — soft enough to feel classroom-friendly, sharp enough to keep dense data tables structured:

- **Micro (`4px`, `rounded-sm`):** Checkboxes, active `TabsTrigger` pill inside `TabsList`, dropdown/select menu items, and dialog close button.
- **Control (`6px`, `rounded-md` — 96 uses):** Buttons, inputs, textareas, native `<select>` fields, sidebar nav links, sidebar college logo/monogram, `ErrorNote` banners, chart tooltips, filter tab buttons, and integrity event chips (some integrity tags drop to `4px` `rounded`).
- **Container (`8px`, `rounded-lg` — 71 uses):** Stat tiles, data-table outer wrappers, `EmptyState` dashed panels, `Card`, `DialogContent` (`sm:rounded-lg`), `GettingStarted` setup box, section cards, and `Login.tsx` logo mark.
- **Pill (`9999px`, `rounded-full` — 12 uses):** `Badge`, `Switch` track/thumb, `Progress` track, live status pills in `LiveBoard.tsx`, thin inline progress bars (`h-1.5`), live pulse dot, and timeline nodes.
- **Border styles:** `1px solid` `--color-border` for containers/dividers; `1px dashed` `--color-border` exclusively for `EmptyState` and inline authoring drop/draft forms (`TestEditor.tsx`); translucent tinted borders (`border-primary/30`, `border-warning/40`, `border-destructive/30`, `border-destructive/40`) for callout/evidence banners.
- *(Real token drift: `src/index.css` declares `--radius: 0.625rem` (`10px`), a leftover shadcn/ui v3 variable. Tailwind v4 does not derive `--radius-sm`/`md`/`lg` from `--radius`, so `--radius` is completely unused; compiled CSS renders `4px` / `6px` / `8px`.)*

## Components

Component philosophy: **tactile enough to reassure busy staff, restrained enough to stay out of dense data's way.** Reuse existing `src/components/ui/*`, `common.tsx`, `charts.tsx`, and `Layout.tsx` primitives before adding custom markup.

*(Adoption audit: of 16 files in `src/components/ui/`, 7 currently have zero imports in `src/` — `card.tsx`, `checkbox.tsx`, `dropdown-menu.tsx`, `label.tsx`, `progress.tsx`, `select.tsx`, and `tooltip.tsx`. Pages currently rely on **42 native `<select>`**, **12 native checkboxes**, **6 native radios**, and **6 `window.confirm()`** calls instead of Radix primitives.)*

### Buttons (`src/components/ui/button.tsx`)
- **Shape:** Gently rounded rectangle (`6px` radius across all sizes; `sm` `36px` tall / `px-3`, `default` `40px` tall / `px-4 py-2`, `lg` `44px` tall / `px-8`, `icon` `40px × 40px`).
- **Primary:** Solid `--color-primary` fill with white `--color-primary-foreground`, `14px` weight `500`, `16px` icon spaced `8px` (`mr-2` or `mr-1.5`).
- **Hover / Focus:** Opacity tint shift (`90%` for primary/destructive, `80%` for secondary, `--color-accent` wash for outline/ghost, underline for link); `focus-visible` shows a `2px` `--color-ring` outline with `2px` offset. Disabled drops to `50%` opacity with `pointer-events-none`.
- **Secondary / Outline / Ghost / Destructive / Link:** Outline uses `border-input bg-background` (standard secondary action, CSV exports, draft save, Cancel); Ghost handles icon actions in `LiveBoard.tsx` rows and table toggles; Destructive (`--color-destructive` fill, white text) confirms irreversible actions like ending a live attempt.

### Badges & Status Chips (`src/components/ui/badge.tsx` + inline pills)
- **Style:** Pill (`9999px` radius), `12px` weight `600`, `2px 10px` padding (`px-2.5 py-0.5`), transparent border except `outline` which keeps `border-border`.
- **Variants:** `default` (primary — Open now, Open, Published, Selected), `secondary` (soft slate — Scheduled, Shortlisted, Active, On track), `destructive` (crimson — Suspended, At risk), `outline` (bordered neutral — Draft, Closed, Archived, Watch).
- **Live & Integrity chips (inconsistency):** Because `badge.tsx` lacks `success` and `warning` variants, `LiveBoard.tsx` and `Integrity.tsx` hand-roll tinted spans (`bg-success/15 text-success`, `bg-warning/15 text-warning`, `bg-destructive/10 text-destructive`). Consolidate into semantic badge variants rather than adding new ad-hoc spans.

### Cards, Stat Tiles & Containers (`common.tsx` + inline panels)
- **Corner Style:** Rounded rectangle (`8px` radius).
- **Background:** Pure white `--color-card` on `--color-background` canvas.
- **Shadow Strategy:** Flat at rest (`1px solid` `--color-border`); avoid `ui/card.tsx`'s `shadow-sm` + `p-6` unless intentionally lifting a standalone card.
- **Stat Tile (`Stat`):** `16px` padding (`p-4`), uppercase `12px` `500` `--color-muted-foreground` label (`tracking-wide`), `24px` `600` `.tabular` numeral (`mt-1`, optional `tone="warning"` coloring numeral `--color-warning`), and optional `12px` muted hint (`mt-0.5`).
- **Empty State (`EmptyState`):** Dashed `1px` border, white `--color-card`, `48px` vertical / `24px` horizontal padding, centered `font-medium` title, `max-w-md` muted description, optional CTA slot (`mt-4`).
- **Error Notice (`ErrorNote`):** `6px` radius, `border-destructive/30 bg-destructive/5`, `12px` padding, `16px` `AlertCircle` icon, `--color-destructive` `14px` text with `role="alert"`.

### Inputs, Fields & Selects (`ui/input.tsx`, `ui/textarea.tsx`, `ui/switch.tsx`, `common.tsx`)
- **Style:** `6px` radius, `1px solid` `--color-input`, `--color-background` fill, `14px` text, `40px` height (`Input`) or `min-h-[80px]` (`Textarea`). Wrapped by `Field` (`label` `14px` `500` + `space-y-1.5` + optional `12px` muted hint).
- **Focus:** `2px` `--color-ring` outline with `2px` offset (`ring-offset-background`).
- **Switch:** `44px × 24px` pill track (`--color-input` unchecked, `--color-primary` checked) with `20px` white shadowed thumb translating `20px`.
- **Inconsistency note:** Native `<select>` elements vary in height (`h-9` `36px` in `Content.tsx` vs `py-2` `~38px` in `Assignments.tsx` / `Placements.tsx` / `Settings.tsx` vs `py-1`/`py-1.5` in filter bars) and use `bg-card` in most pages vs `bg-background` in `Layout.tsx` and `Content.tsx`.

### Navigation & Tabs (`Layout.tsx`, `ui/tabs.tsx`, inline filter tabs)
- **Sidebar Nav:** Vertical list (`gap-1 p-3`), `6px` radius, `8px 12px` padding, `16px` Lucide outline icon (`gap-2.5`), `14px` `500`. Default uses `--color-muted-foreground` and `--color-accent` hover; active uses `bg-primary/10 text-primary`. Every link is strictly gated by `can(permission)`.
- **Dual Tab Patterns (inconsistency):**
  - Top-level page views (`People`, `Insights`, `Content`) use `ui/tabs.tsx` — a muted `40px` segmented track (`bg-muted p-1 rounded-md`) with a white `shadow-sm` `4px`-radius active tab.
  - Inline table filters (`LiveBoard`, `Insights` risk filter, `Placements` applicant filter) use unboxed `<button role="tab">` pills adopting the sidebar active style (`bg-primary/10 font-medium text-primary`).

### Data Tables (`ui/table.tsx` vs raw `<table>`)
- **Dominant raw table pattern:** Wrapped in `overflow-x-auto rounded-lg border bg-card`, `text-sm`, header `border-b text-left text-xs uppercase tracking-wide text-muted-foreground` with `px-4 py-2.5 font-medium`, rows separated by `divide-y` with `px-4 py-3` cells, right-aligned `.tabular` numeric columns, and optional `hover:bg-accent/40`.
- **Drift:** `People.tsx` alone uses `ui/table.tsx` (sentence-case `h-12` headers, `p-4` cells), and `Integrity.tsx` uses a tinted `bg-muted/50` sentence-case header with compact `p-2` cells.

### Signature Component: Accessible Single-Series Charts (`src/components/charts.tsx`)
- **ColumnChart:** Vertical single-series bars in `--color-primary` with `rounded-t` corners, `max-w-6` (`24px`) bar width, `2px` gaps, horizontal `border-border/70` midpoint/top gridlines, `10px` tabular axis ticks, hover/focus tooltip (`bg-card border rounded-md shadow-md`) dimming non-hovered bars to `60%` opacity, keyboard `tabIndex={0}` focusability, and an explicit `Show table` / `Show chart` toggle button (`aria-pressed`).
- **BarList:** Horizontal ranked bars (`grid-cols-[minmax(0,9rem)_1fr_3.5rem]`, `h-3` rounded-r track in `--color-secondary`, fill in `--color-primary`, right-aligned tabular value).

### Named Rules
**The White-Label Shell Rule.** Every institutional workflow — including future roadmap modules (Placement Readiness Index, Skill Gap Analysis, Company-Specific Prep, Digital Programming Labs, Remediation Plans, Faculty AI Assistant, Institutional Employability Reports, Recruiter Portal, Capstone/Hackathons) — mounts inside the existing permission-gated sidebar shell, `PageHeader`, `Stat`, `EmptyState`, `ErrorNote`, and dynamic `--color-primary` tokens without introducing parallel shells, hardcoded brand colors, or un-gated routes.

**The Human-Judgment Signal Rule.** Integrity anomalies, at-risk badges, and AI-drafted content visually inform review — never render punitive "cheater"/"blocked" red banners or automated accusation states, and pair every chart visualization with keyboard-accessible details or a `Show table` toggle.

## Do's and Don'ts

### Do:
- **Do** derive all brand-colored buttons, active nav states, progress tracks, chart series, check states, and focus rings from `--color-primary` / `--color-ring` so per-college `--brand` overrides re-theme the entire workspace automatically.
- **Do** build every new page and future roadmap module (Placement Readiness Index, Skill Gap Analysis, Company-Specific Prep, Digital Programming Labs, Remediation Plans, Faculty AI Assistant, Institutional Employability Reports, Recruiter Portal, Capstone/Hackathons) inside `Layout.tsx` using permission-gated `NAV` items, `PageHeader`, `Stat`, `EmptyState`, `ErrorNote`, `Field`, and `charts.tsx` while preserving all existing routes and features.
- **Do** apply `.tabular` (`font-variant-numeric: tabular-nums`) and right alignment to all numeric table columns, ranks, percentages, timers, counts, and KPI values.
- **Do** keep resting cards, tables, stat tiles, and empty states flat (`1px solid` `--color-border`, `8px` radius, `--color-card`) and reserve shadows (`shadow-sm` through `shadow-xl`) for active tabs, sticky toolbars, tooltips, popovers, dialogs, toasts, and the mobile drawer.
- **Do** pair every data visualization with keyboard-reachable values and a `Show table` fallback following `ColumnChart`, and keep `charts.tsx` single-series in `--color-primary` unless a genuinely comparative multi-series chart introduces an accessible, non-color-only legend.
- **Do** label AI-drafted outputs, integrity anomalies, and readiness/at-risk indicators as evidence for human review with explicit reason strings (e.g. `Why: …`, `Reviewed: No issue / Warning / Malpractice`).
- **Do** verify white-label foreground contrast against any custom `brandColor`, and standardize new warning pills/text at `>= 4.5:1` contrast (darkening `--color-warning` text for `12px–14px` copy when updating tokens).
- **Do** prefer existing `src/components/ui/*` primitives (`Dialog` instead of `window.confirm()`, semantic `Badge` variants instead of ad-hoc `<span>` pills, unified `Table` styling) as modules evolve.

### Don't:
- **Don't** hardcode indigo (`#4f46e5`, `#5048e5`) or any tenant color inside new UI components, charts, icons, or CSS — always use `--color-primary` / `bg-primary` / `text-primary`.
- **Don't** introduce a parallel layout shell, marketing hero, dark theme toggle, decorative gradient background, or display font size (`> 24px`) inside authenticated Campus staff screens.
- **Don't** use `font-bold` (`700`) for headings or table emphasis; stay within `400`, `500`, and `600` per the Neutral-Weight Ceiling Rule.
- **Don't** add un-gated navigation entries or bypass `useOrg(orgId).can(permission)` checks when integrating roadmap modules such as Recruiter Portal, Faculty AI Assistant, or Institutional Employability Reports.
- **Don't** rely on `--radius` (`0.625rem`) in Tailwind v4 classes — it is unused; use the actual compiled scale (`4px` `rounded-sm`, `6px` `rounded-md`, `8px` `rounded-lg`, `9999px` `rounded-full`).
- **Don't** assume `animate-in` / `fade-in-0` / `zoom-in-95` / `slide-in-from-*` utility classes animate — no animation plugin is installed in `apps/campus`.
- **Don't** mix raw `<span>` status pills, ad-hoc `<select>` heights, and inconsistent table headers inside the same workflow; pick the portal's dominant compact uppercase header (`px-4 py-2.5`) or migrate consistently across `ui/table.tsx`.
- **Don't** frame readiness metrics, skill gaps, or proctoring signals with punitive crimson accusation banners, unreviewed auto-penalties, or fabricated benchmark/placement figures.
