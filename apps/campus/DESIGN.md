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

There are key CSS keyframes included in `apps/campus/src/index.css` (plus `@media (prefers-reduced-motion: reduce)` handling), no decorative illustration system, and restrained display typography. Visual authority comes strictly from `apps/campus/src/index.css` (`@theme` hex CSS custom properties), `src/components/Layout.tsx`, `src/components/common.tsx`, `src/components/charts.tsx`, and `src/components/ui/*` primitives (`Badge` with `success` & `warning` variants, `Dialog`, `Tabs`, `Table`, `Switch`, `Select`, `Input`, `Textarea`, `Button`).

**Key Characteristics:**
- Cool slate paper canvas (`#EEF0F6`) with pure white hairline-bordered containers (`#FFFFFF`), Deep Ink typography (`#171A35`), and muted slate dividers (`#C5CADB`).
- Single dynamic white-label brand accent (`--brand` overriding `--color-primary` and `--color-ring`, defaulting to `#2A63BC` cobalt) with WCAG-computed foreground contrast via `getBrandForeground()` (`#FFFFFF` or `#171A35`).
- Typography pairs **Bricolage Grotesque** for headings (`h1`–`h4`) with **Instrument Sans** for body, controls, and tabular figures (`.tabular` / `tabular-nums`), plus system monospace for identifiers, CSV diffs, and code.
- High-contrast semantic status tokens: Verified Green (`#1F7A55`), Warning Amber Ink (`#8C5200` on light surfaces, `#F2C14E` on dark surfaces — >5.2:1 contrast), and Alert Crimson (`#B3362F`).
- Single-series, dependency-free SVG/HTML charts paired with keyboard-focusable tooltips and accessible table toggles (`>=28px` hit targets).

## Colors

The palette uses Forge Light Slate neutrals plus one swappable college brand accent and three accessible operational status hues. Light tokens live in `:root` (plus `.dark` support) inside `src/index.css`.

### Primary
- **Default Forge Blue (`#2A63BC`)**: Fallback `--primary` for `--color-primary` and `--color-ring` when a college has not configured a custom `brandColor`. Replaced at runtime via `useBrandColor()` in `CampusContext.tsx` whenever `membership.brandColor` or `hostCollege.brandColor` matches `/^#[0-9a-fA-F]{6}$/`.
- **Computed Accent Foreground**: `getBrandForeground()` picks `#ffffff` or `#171A35` dynamically so custom institution colours preserve contrast on primary buttons, checked states, and monograms.

### Neutral
- **Canvas Slate (`#EEF0F6`)**: `--bg` (`--color-background`), global page canvas behind panels and modal backdrops.
- **Pure Sheet White (`#FFFFFF`)**: `--surface` (`--color-card`, `--color-popover`), resting surface for sidebar, sticky top bar, metric strips, tables, and drawers.
- **Deep Ink (`#171A35`)**: `--text` (`--color-foreground`), headings, body copy, and primary cell numerals (`>14:1` on canvas).
- **Subtle Slate (`#E2E5F0`)**: `--surface-subtle` (`--color-secondary`, `--color-muted`, `--color-accent`), segmented tab tracks, subtle pills, and hover states.
- **Muted Slate Ink (`#5A5F7A`)**: `--text-muted` (`--color-muted-foreground`), metadata labels, uppercased table headers, empty-state copy (`>5.5:1` on white).
- **Hairline Rule (`#C5CADB`)** & **Field Stroke (`#7C829E`)**: `--border` and `--border-input`.

### Semantic Status
- **Alert Crimson (`#B3362F`)**: `--error` (`--color-destructive`), paired with white foreground text (`--error-fg: #FFFFFF`).
- **Verified Green (`#1F7A55`)**: `--success` (`--color-success`), used for live status badges, setup checkmarks, and passing states.
- **Warning Ink (`#8C5200`)**: `--warning-ink` (`--color-warning` in light mode; `#F2C14E` in `.dark`), preserving >5:1 contrast on white cards and translucent warning banners (`bg-warning/15 text-warning`). Forge stage dot hues (`--learn: #F2C14E`, `--practise: #E8954A`, `--build: #6B3FA0`, `--test: #2A63BC`, `--career: #A9D3EF`) remain untouched as accents.

### White-Label Runtime Mechanism
- **Subdomain resolution (`src/lib/collegeHost.ts`):** When accessed at `<slug>.<CAMPUS_BASE_DOMAIN>` (excluding reserved labels `www`, `app`, `api`, `admin`, `campus`), `CampusContext.tsx` fetches public branding (`fetchPublicCollege(slug)`) before sign-in.
- **Color injection (`useBrandColor`):** Applies `document.documentElement.style.setProperty('--brand', color)` only when `color` matches `/^#[0-9a-fA-F]{6}$/`, removing it on unmount or when unset. Because both `--color-primary` and `--color-ring` read `var(--brand, hsl(243 75% 59%))`, all branded surfaces, chart series, progress tracks, and focus rings re-theme instantaneously.
- **Logo & title swap:** `Login.tsx` shows `hostCollege.logoUrl` (`36px` square, `8px` radius, `object-contain`) or falls back to a `GraduationCap` icon on `--color-primary`, and sets `document.title` to `<college.name> · Forge Campus`. `Layout.tsx` shows `membership.logoUrl` (`36px` square, `6px` radius, `object-contain`) or falls back to a 2-letter uppercase monogram of `membership.orgName` on `--color-primary`.

### Named Rules
**The Single-Ink Rule.** One chromatic accent (`--color-primary`, dynamically set to the college's `--brand`) drives actions, active navigation, progress bars, focus rings, and chart series. Never introduce a second decorative brand accent; semantic hues (`--color-success`, `--color-warning`, `--color-destructive`) are reserved strictly for live state, risk, and integrity evidence.

**The Brand-Safe Contrast Rule.** Dynamic college colors replace `--brand` directly with `--color-primary-foreground` fixed at white (`hsl(0 0% 100%)`); until automatic contrast clamping exists, settings guidance and preview swatches must verify readable foreground contrast against every college color.

## Typography

**Heading Font (`--font-display`):** `'Bricolage Grotesque', system-ui, -apple-system, sans-serif` (applied to `h1`–`h4` with `-0.02em` tracking).
**Body Font (`--font-sans`):** `'Instrument Sans', system-ui, -apple-system, sans-serif` (loaded via `index.html`, antialiased across controls, body copy, and tables).
**Mono Font:** System monospace stack (`ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace`) via Tailwind `font-mono` for device ID prefixes, IP addresses, CSV import line numbers, code starter templates, and test case inputs/outputs.

**Character:** Calm institutional precision paired with approachable clarity across dense `12px–14px` roster, marking, analytics, and exam-builder consoles.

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

Forge Campus uses a **grouped collapsible sidebar rail + sticky top context bar + ledger workspace shell** (`src/components/Layout.tsx`):

- **Desktop shell (`>= 768px`, `md`):** Flex row, `min-h-screen`. Left `<aside>` is sticky (`top-0 h-screen`), `256px` expanded (`w-64`) or `72px` compact icon-rail toggle (`w-[72px]`), `border-r`, `bg-card`, containing three cleanly bounded vertical zones:
  1. **College identity & module search header** (`shrink-0 border-b`): `36px` logo/monogram + org name + role label, desktop rail collapse toggle (`>=36px`), optional multi-college `<select>` switcher when `staffOrgs.length > 1`, and live module filter input (`Find a module…`).
  2. **Scrollable grouped `<nav aria-label="Main">`** (`fc-nav-scroll flex-1 min-h-0 overflow-y-auto px-2.5 py-3`): 7 institutional workflow groups (`Workspace`, `Academic & People`, `Question Bank & Content`, `Exams & Invigilation`, `Evaluation & Integrity`, `Insights & Placements`, `Governance & Platform`), collapsible per section, dynamically gated by module flags (`orgModules`) and `can(permission)` — covering every module including `/o/:orgId/guide` (Guide & Docs).
  3. **Pinned account footer** (`shrink-0 border-t bg-card`): Email, college subdomain chip, and always-visible `Sign out` button.
- **Sticky top context bar (desktop & mobile):** Displays mobile drawer button (`>=40px`), current section breadcrumb (`Group / Page — summary`), **Docs** link (`../guide`), and **Student portal** external link (`/college`).
- **Mobile shell (`< 768px`):** Fixed slide-over drawer (`w-72`, `bg-card shadow-xl`) above a `bg-black/35` scrim (`z-40`).
- **Main workspace:** `<main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 md:px-8 md:py-8">` (`1280px` max width). Centered single-column sign-in and gate screens use `max-w-sm` (`384px`, `Login.tsx`) and `max-w-lg` (`512px`, `App.tsx`).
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
