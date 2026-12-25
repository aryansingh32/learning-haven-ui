---
name: Forge Admin
description: Dark-native internal operations control plane for the Learning Haven / Forge employability platform.
colors:
  electric-indigo: "hsl(234 89% 63%)"
  pure-white: "hsl(0 0% 100%)"
  royal-violet: "hsl(258 90% 66%)"
  signal-crimson: "hsl(0 63% 31%)"
  success-emerald: "hsl(142 76% 36%)"
  success-teal: "hsl(160 84% 39%)"
  warning-amber: "hsl(38 92% 50%)"
  warning-orange: "hsl(25 95% 53%)"
  danger-scarlet: "hsl(0 84% 60%)"
  danger-rose: "hsl(340 82% 52%)"
  abyss-midnight: "hsl(224 71% 4%)"
  deep-slate-panel: "hsl(225 45% 8%)"
  navy-secondary: "hsl(222 47% 11%)"
  navy-muted: "hsl(223 47% 11%)"
  steel-accent: "hsl(216 34% 17%)"
  slate-muted-ink: "hsl(218 11% 55%)"
  frost-white: "hsl(213 31% 91%)"
typography:
  display:
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.025em"
  title:
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.56
    letterSpacing: "-0.025em"
  body:
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
    letterSpacing: "0em"
  label:
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.33
    letterSpacing: "0.05em"
  rail-micro:
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif"
    fontSize: "9px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "0em"
  mono-code:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.33
    letterSpacing: "0em"
rounded:
  sm: "0.25rem"
  md: "0.375rem"
  lg: "0.5rem"
  xl: "0.75rem"
  2xl: "1rem"
  full: "9999px"
spacing:
  unit: "0.25rem"
  xs: "0.5rem"
  sm: "0.75rem"
  md: "1rem"
  lg: "1.5rem"
  xl: "2rem"
components:
  button-primary:
    backgroundColor: "{colors.electric-indigo}"
    textColor: "{colors.pure-white}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  button-primary-hover:
    backgroundColor: "hsl(234 89% 63% / 0.9)"
  button-primary-sm:
    backgroundColor: "{colors.electric-indigo}"
    textColor: "{colors.pure-white}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "36px"
  button-primary-lg:
    backgroundColor: "{colors.electric-indigo}"
    textColor: "{colors.pure-white}"
    rounded: "{rounded.md}"
    padding: "0 32px"
    height: "44px"
  button-secondary:
    backgroundColor: "{colors.navy-secondary}"
    textColor: "{colors.frost-white}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  button-outline:
    backgroundColor: "{colors.abyss-midnight}"
    textColor: "{colors.frost-white}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.frost-white}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  button-destructive:
    backgroundColor: "{colors.signal-crimson}"
    textColor: "{colors.pure-white}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  button-link:
    backgroundColor: "transparent"
    textColor: "{colors.electric-indigo}"
    padding: "0"
  input-default:
    backgroundColor: "{colors.abyss-midnight}"
    textColor: "{colors.frost-white}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
    height: "40px"
  card-default:
    backgroundColor: "{colors.deep-slate-panel}"
    textColor: "{colors.frost-white}"
    rounded: "{rounded.lg}"
    padding: "24px"
  badge-default:
    backgroundColor: "{colors.electric-indigo}"
    textColor: "{colors.pure-white}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  badge-secondary:
    backgroundColor: "{colors.navy-secondary}"
    textColor: "{colors.frost-white}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  badge-destructive:
    backgroundColor: "{colors.signal-crimson}"
    textColor: "{colors.pure-white}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  badge-outline:
    backgroundColor: "transparent"
    textColor: "{colors.frost-white}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  nav-rail-active:
    backgroundColor: "{colors.electric-indigo}"
    textColor: "{colors.pure-white}"
    typography: "{typography.rail-micro}"
    rounded: "{rounded.xl}"
    padding: "8px"
  switch-control:
    backgroundColor: "{colors.steel-accent}"
    rounded: "{rounded.full}"
    height: "24px"
    width: "44px"
  table-header:
    textColor: "{colors.slate-muted-ink}"
    typography: "{typography.body}"
    padding: "0 16px"
    height: "48px"
---

# Design System: Forge Admin

## Overview

**Creative North Star: "The Midnight Control Room"**

Forge Admin is an always-dark internal operations console built on React 19, Vite 7, Tailwind CSS v4, and shadcn/Radix UI primitives. The interface prioritizes rapid scanning, low eye fatigue during extended curation and governance sessions, and unambiguous separation between live controls, status readouts, and high-blast-radius actions. Rather than decorating operational surfaces with editorial or marketing flourishes, it anchors every route inside a locked viewport shell pairing deep navy structural planes, hairline slate dividers, electric-indigo active indicators, and crisp tabular numerals.

The lone atmospheric surface is the unauthenticated sign-in screen, which layers radial indigo and violet glows behind a frosted slate card. Inside the authenticated workspace, brand identity stays understated in a single gradient brand tile on the primary icon rail so tables, editors, rule builders, and monitoring panels dominate the viewport. All color primitives in `src/index.css` are authored in `hsl(...)` under Tailwind v4 `@theme` and serve as the single normative source of truth; light-theme variants are not implemented.

**Key Characteristics:**
- Always-dark midnight navy palette anchored on `abyss-midnight` (`hsl(224 71% 4%)`) and `deep-slate-panel` (`hsl(225 45% 8%)`).
- Dual-rail persistent navigation (`72px` category icon rail + `240px` collapsible contextual submenu) with a mobile slide-over drawer below `768px`.
- Compact shadcn/Radix primitives styled via `@theme` custom properties and paired with `Inter` plus system monospace for code, JSON, prompts, IPs, and device identifiers.
- Tonal layering backed by translucent blurred chrome (`backdrop-blur-xl` / `backdrop-blur-sm`) and hairline `steel-accent` borders, reserving soft shadows and subtle indigo glow strictly for cards, overlays, and KPI hover lift.
- Single-axis utility gradients limited to brand tiles, KPI icon wells, and the primary login button.

## Colors

The palette is a cool, high-contrast midnight-navy dark theme led by a saturated electric-indigo accent, extended with violet and four semantic gradient pairs defined directly in `src/index.css`.

### Primary
- **Electric Indigo** (`hsl(234 89% 63%)`): Primary brand accent, focus ring (`--color-ring`), active dual-rail icon tile, active submenu left indicator bar, primary buttons, checked switches/checkboxes, progress indicators, and the start stop of `gradient-primary`. Contrast against `pure-white` text is **4.99:1** (passes AA normal text). Against `abyss-midnight` it is **4.04:1** and against `deep-slate-panel` **3.81:1** (large text / UI graphics only; use with care for small body links).
- **Pure White** (`hsl(0 0% 100%)`): High-contrast label ink on `electric-indigo` (`--color-primary-foreground`) and `signal-crimson` (`--color-destructive-foreground`, **9.87:1**), plus white glyph icons inside KPI gradient wells.

### Secondary
- **Royal Violet** (`hsl(258 90% 66%)`): End stop of `gradient-primary` (`linear-gradient(135deg, hsl(234 89% 63%), hsl(258 90% 66%))`) and secondary ambient radial glow on `Login.tsx`. Never used alone as a solid form or text token.

### Tertiary
- **Signal Crimson** (`hsl(0 63% 31%)`): Destructive action surface (`--color-destructive`), ban/suspend/delete buttons, kill-switch off banners, and notification dot in the top header.
- **Success Emerald** (`hsl(142 76% 36%)`) & **Success Teal** (`hsl(160 84% 39%)`): Start and end stops of `.gradient-success`, used on revenue KPI icon wells (`Dashboard.tsx`).
- **Warning Amber** (`hsl(38 92% 50%)`) & **Warning Orange** (`hsl(25 95% 53%)`): Start and end stops of `.gradient-warning`, used on active-today KPI icon wells (`Dashboard.tsx`).
- **Danger Scarlet** (`hsl(0 84% 60%)`) & **Danger Rose** (`hsl(340 82% 52%)`): Start and end stops of `.gradient-destructive`, reserved for critical alert icon wells.

### Neutral
- **Abyss Midnight** (`hsl(224 71% 4%)`): Root page canvas (`--color-background`), outline button background, input/select/textarea surface, and active tab pill fill.
- **Deep Slate Panel** (`hsl(225 45% 8%)`): Card, popover, dropdown, tooltip, header (`50%` alpha + blur), primary sidebar (`80%` alpha + blur), and secondary sidebar (`40%` alpha + blur) surface (`--color-card`, `--color-popover`).
- **Navy Secondary** (`hsl(222 47% 11%)`): Secondary button, secondary badge, and progress-bar track fill (`--color-secondary`).
- **Navy Muted** (`hsl(223 47% 11%)`): Muted containers, tabs list track, table footer/hover wash, and `.skeleton` shimmer base (`--color-muted`). Differs from `navy-secondary` by only `1°` of hue in `src/index.css`.
- **Steel Accent** (`hsl(216 34% 17%)`): Triple-duty structural token covering `--color-accent`, `--color-border`, and `--color-input`, plus unchecked switch tracks and global `* { border-color: var(--color-border); }` hairlines.
- **Slate Muted Ink** (`hsl(218 11% 55%)`): Secondary labels, timestamps, table headers, placeholder text, and inactive nav links (`--color-muted-foreground`). Contrast is **5.70:1** on `abyss-midnight`, **5.37:1** on `deep-slate-panel`, and **4.18:1** on `steel-accent` (dipping slightly below 4.5:1 on hovered accent rows).
- **Frost White** (`hsl(213 31% 91%)`): Primary ink across `--color-foreground`, `--color-card-foreground`, `--color-popover-foreground`, `--color-secondary-foreground`, and `--color-accent-foreground`. Contrast is **16.24:1** on `abyss-midnight` and **15.30:1** on `deep-slate-panel`.

### Observed Palette Drift (Incumbent Audit Notes)
- **Light-mode badges on dark canvas:** `47` occurrences of light pastel utilities (`bg-green-100 text-green-800`, `bg-blue-100 text-blue-800`, `bg-amber-100`, `bg-red-100`, `bg-yellow-100`, `bg-purple-100`, `bg-gray-100`) appear across `Problems.tsx`, `ControlCentre.tsx`, `AuditLogs.tsx`, `ContentImport.tsx`, `Feedback.tsx`, `Withdrawals.tsx`, `UserDetail.tsx`, and `SystemHealth.tsx`. By contrast, `CollegesPage.tsx` uses dark-safe translucent tints (`bg-emerald-500/15 text-emerald-600 border-emerald-500/30`, `bg-amber-500/15 text-amber-600 border-amber-500/30`; `15` total `bg-*-500/` usages exist).
- **Broken `dark:` assumption:** `10` `dark:` utility classes appear (e.g., `Users.tsx` `PLAN_COLORS`, `BuildChallengesPage.tsx`), but Tailwind v4 compiles `dark:` against `@media (prefers-color-scheme: dark)` rather than a `.dark` class, while `src/index.css` sets dark colors unconditionally. On light-mode operating systems those `dark:` overrides never fire.
- **Unnormalized inline gradients & chart hexes:** `Dashboard.tsx` adds five inline `bg-gradient-to-br from-{purple,blue,teal,indigo,pink}-500 to-*-700` icon tiles outside `src/index.css`; `SystemHealth.tsx` hardcodes light-theme chart colors (`#e5e7eb` grid, `#6b7280` axes, `#3b82f6`, `#10b981`, `#8b5cf6`). `ProjectFeedbackTab.tsx` uses `#05050f` and `#6366f1`.

### Named Rules
**The Single HSL Source Rule.** Define and reference normative theme tokens in `hsl(...)` inside `src/index.css` `@theme`; do not introduce duplicate hex definitions or un-tokenized light-mode swatches in page components.

**The Translucent Status Tint Rule.** On dark cards and tables, express semantic status pills using low-opacity tinted fills with matching borders (`bg-*-500/15 border-*-500/30`, matching `CollegesPage.tsx`) or `Badge` variants — never opaque `bg-*-100` pastel chips.

**The Rare Primary Rule.** Reserve `electric-indigo` for active navigation states, primary CTAs, focus rings, checked controls, and progress fills; neutral slate planes carry the surrounding workspace.

## Typography

**Display Font:** `Inter` (loaded from Google Fonts weights `300`–`900`, falling back to `system-ui, -apple-system, sans-serif`).
**Body Font:** `Inter` (same stack as display; no secondary serif face exists anywhere in `apps/admin`).
**Label/Mono Font:** Tailwind v4 default `--font-mono`: `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace`.

**Character:** Utilitarian, geometric neo-grotesque pairing tuned for tight headings, tabular telemetry alignment, and dense JSON/prompt/device-ID inspection without typographic distraction.

### Hierarchy
- **Display** (`700`, `1.875rem` / `30px`, line-height `1.2`, tracking `-0.025em`): Page-level `<h2>` headings inside the scrollable canvas (`Mission Control`, `Users`, `Colleges`, `Problems`, `Control Centre`, `AI Configuration`, `Audit Logs`, `System Health`).
- **Headline** (`600`–`700`, `1.5rem` / `24px`, line-height `1`, tracking `-0.025em`): Default `CardTitle` (`600`), KPI numeric values (`700` with `tabular-nums`), and the `Login.tsx` brand heading (`700`).
- **Title** (`600`, `1.125rem` / `18px`, line-height `1.56`, tracking `-0.025em`): Top header bar `<h1>` (`DashboardLayout.tsx`), `DialogTitle`, and `UserDetail.tsx` tab-panel headings.
- **Body** (`400`–`500`, `0.875rem` / `14px`, line-height `1.43`, tracking `0em`): Tables, form controls, buttons, card descriptions, dropdown menu items, and `MarkdownPreview` prose (`leading-relaxed` on markdown paragraphs).
- **Label** (`500`–`600`, `0.75rem` / `12px`, line-height `1.33`, tracking `0.05em` when uppercase): KPI uppercase labels, `Badge` pills, helper captions, table metadata, timestamps, and form labels.
- **Rail Micro** (`600`, `9px`, line-height `1`): Compact uppercase-feel labels beneath icons inside the `72px` primary category rail (`Sidebar.tsx`). Known legibility edge case — do not replicate `9px` text inside content cards or forms.
- **Mono Code** (`400`, `0.75rem` / `12px`, line-height `1.33`): System prompts, raw JSON editors, acceptance contracts (`AIConfig.tsx`, `Settings.tsx`, `ProblemEditor.tsx`, `BuildChallengesPage.tsx`, `Chapters.tsx`), feature-flag keys (`ControlCentre.tsx`), IP addresses, and truncated device IDs (`Security.tsx`, `UserDevices.tsx`).

### Named Rules
**The Tabular Numerals Rule.** Apply `tabular-nums` to all KPI figures, revenue readouts, counts, percentages, and live monitoring values so refreshes do not shift horizontal alignment.

**The Single-Family UI Rule.** Keep all interface chrome in `Inter` and restrict monospace strictly to code, JSON, prompts, feature-flag keys, IPs, device IDs, and hashes.

## Layout

Forge Admin uses a locked full-viewport shell (`h-screen`, `body { overflow: hidden; }`, `#root { height: 100vh; overflow: hidden; }`) so only the inner `<main>` pane and sidebar menus scroll independently.

- **Shell geometry (`DashboardLayout.tsx` + `Sidebar.tsx`):**
  - **Primary Icon Rail:** Fixed `72px` wide (`shrink-0`), vertically stacked icon-plus-label category tiles (`10` categories: `Dashboard`, `Learn`, `Practice`, `Build`, `Test Series`, `Careers`, `Colleges`, `Users`, `Commerce`, `Platform`), with brand mark at top and avatar + logout at bottom.
  - **Secondary Submenu Rail:** `240px` wide (`md:w-[312px]` combined when expanded, `md:w-[72px]` when collapsed via chevron button with a floating `24px` circular restore trigger at `left-[60px] top-4`). Below `768px`, both rails slide in together as a `312px` fixed drawer over a `bg-black/50` scrim.
  - **Top Header Bar:** `64px` (`h-16`) sticky flex header (`bg-card/50 backdrop-blur-xl border-b`) carrying mobile menu toggle, truncated route title + `"Welcome back, {full_name}"`, desktop search input (`200px`, hidden below `md`), notification bell with destructive dot, and `32px` circular avatar.
  - **Main Content Pane:** `flex-1 overflow-y-auto overflow-x-hidden p-4 md:p-6`, wrapping `<Outlet />` in `.page-enter`.
- **Inner page widths & rhythm:**
  - Full-width fluid pages (`Dashboard`, `Users`, `CollegesPage`, `Problems`, `AuditLogs`) let wide tables breathe across desktop monitors.
  - Reading/form-heavy governance pages cap line width intentionally: `AIConfig.tsx` (`max-w-4xl`), `ControlCentre.tsx` (`max-w-5xl`), `UserDetail.tsx` and `SystemHealth.tsx` (`max-w-6xl`).
  - Vertical rhythm follows `space-y-6` (`24px`) between page header, filter bars, KPI grids, and primary cards; internal card spacing uses `p-4` (`16px`) for compact stat/filter cards, `p-5` (`20px`) for KPI `StatCard`s, and `p-6` (`24px`) for default `CardHeader`/`CardContent`/`DialogContent`.
- **Observed grid patterns:**
  - KPI rows: `grid-cols-2 md:grid-cols-4 gap-3` (`Dashboard.tsx`) or `grid-cols-2 lg:grid-cols-4 gap-4` (`CollegesPage.tsx`, `CollegeDetailPage.tsx` uses `lg:grid-cols-5`).
  - Detail rows: `md:grid-cols-2 lg:grid-cols-3 gap-4` (`Dashboard.tsx`), `lg:grid-cols-3 gap-6` (`SystemHealth.tsx`), `md:grid-cols-2 gap-4` (`AIConfig.tsx`, `ControlCentre.tsx`).
  - Breakpoints follow Tailwind v4 defaults: `sm` (`640px`), `md` (`768px`), `lg` (`1024px`), `xl` (`1280px`), `2xl` (`1536px`).

### Named Rules
**The Locked-Shell Rule.** Keep viewport scrolling strictly inside `<main>` and sidebar `<nav>` regions; never re-introduce document-level scrolling that detaches the dual-rail shell or header bar.

**The Route-Header Parity Rule.** Every route registered in `Sidebar.tsx` and `App.tsx` must have a matching entry in `DashboardLayout.tsx` `pageNames`. (Audit gap: `14` of `47` sidebar hrefs currently fall back to `"Dashboard"` — including `/colleges`, `/build-challenges`, `/revenue`, `/bundles`, `/coupons`, `/permissions`, `/communications`, `/system-health`, `/experiments`, `/gamification`, `/roadmap-builder`, `/catalog-builder`, `/content-import`, and `/build-challenges/users`.)

## Elevation & Depth

Forge Admin uses a **hybrid tonal-and-hairline elevation system** supplemented by soft Tailwind shadows on cards, popovers, dialogs, and KPI hover states. At rest, separation comes primarily from shifting surface lightness (`abyss-midnight` → `deep-slate-panel` → `navy-muted` / `steel-accent`) and `1px` `steel-accent` borders rather than heavy drop shadows.

- **Translucent Chrome:** The top header (`bg-card/50 backdrop-blur-xl`), primary rail (`bg-card/80 backdrop-blur-xl`), secondary rail (`bg-card/40 backdrop-blur-sm`), and `Login.tsx` card (`hsl(225 45% 8% / 0.8)` + `blur(20px)`) create depth via optical blur over the navy canvas. (`src/index.css` also defines `.glass` and `.glass-strong` utilities, though `0` components currently consume them directly.)
- **Motion & Transitions:** `src/index.css` ships keyframes `fade-in` (`0.4s ease-out`), `slide-in-left` (`0.3s ease-out`), `scale-in` (`0.2s ease-out`), `shimmer` (`1.5s infinite`), and `count-up` (`0.5s ease-out`), plus `.page-enter` (`fade-in 0.3s`) and `.stat-card` hover lift (`translateY(-2px)` over `0.3s cubic-bezier(0.4, 0, 0.2, 1)`). Radix primitives reference `animate-in`/`animate-out`/`animate-collapsible-up`, but **no animation plugin is installed**, so those classes compile to nothing in `dist/`.

### Shadow Vocabulary
- **Subtle Card (`shadow-sm`):** `0 1px 3px 0 rgba(0,0,0,0.10), 0 1px 2px -1px rgba(0,0,0,0.10)` — default `Card`, compact KPI stat strips, active `TabsTrigger`.
- **Raised Surface (`shadow-md`):** `0 4px 6px -1px rgba(0,0,0,0.10), 0 2px 4px -2px rgba(0,0,0,0.10)` — data cards, `SelectContent`, `DropdownMenuContent`, `TooltipContent`, active rail tile (`shadow-primary/20`).
- **Elevated Panel (`shadow-lg`):** `0 10px 15px -3px rgba(0,0,0,0.10), 0 4px 6px -4px rgba(0,0,0,0.10)` — `DialogContent`, `DropdownMenuSubContent`, `Dashboard.tsx` KPI cards and icon wells, `Toaster`, `Switch` thumb.
- **Modal Auth (`shadow-2xl`):** `0 25px 50px -12px rgba(0,0,0,0.25)` — `Login.tsx` sign-in card only.
- **KPI Hover Glow (`.stat-card:hover`):** `0 8px 25px -5px color-mix(in srgb, var(--color-primary) 15%, transparent)` paired with `translateY(-2px)`.

### Named Rules
**The Tonal-Before-Shadow Rule.** Build hierarchy through `abyss-midnight` vs. `deep-slate-panel` tonal steps and `1px` `steel-accent` borders first; keep shadows dark and subtle except for `.stat-card:hover`'s restrained indigo glow.

**The Motion Honesty Rule.** Do not rely on `tailwindcss-animate` utility classes (`animate-in`, `zoom-in-95`, `animate-collapsible-up`) until an animation plugin is installed; use the CSS keyframes in `src/index.css` or explicit CSS transitions instead.

## Shapes

The system follows a **tight, geometric rounded-rectangle language** scaled cleanly across Tailwind v4's radius tokens (`sm` `0.25rem` / `4px` through `full` `9999px`). Note that `src/index.css` declares `--radius: 0.75rem`, which Tailwind v4 does **not** automatically map onto `rounded-sm`/`md`/`lg`; only `.skeleton` reads `var(--radius)` directly, while components inherit Tailwind v4's built-in `--radius-*` scale.

- **Micro (`0.25rem` / `4px`):** `Checkbox`, `DropdownMenuItem`, `SelectItem`, `TabsTrigger`, `Dialog` close hit target.
- **Controls (`0.375rem` / `6px`):** `Button` (all sizes), `Input`, `Textarea`, `SelectTrigger`, `TabsList`, `DropdownMenuContent`, `TooltipContent`, bordered table wrappers (`Users.tsx`, `Problems.tsx`).
- **Containers (`0.5rem` / `8px`):** `Card`, `DialogContent` (`sm:rounded-lg`), secondary sidebar links, `MarkdownPreview` code blocks, device cards.
- **Featured Tiles (`0.75rem` / `12px`):** Primary rail brand tile, category icon buttons, avatar square, KPI gradient icon wells (`w-10 h-10 rounded-xl`), rule cards (`AIConfig.tsx`), `.skeleton` shimmer blocks.
- **Auth Emblem (`1rem` / `16px`):** `Login.tsx` `56px` logo mark only (`rounded-2xl`).
- **Pills & Indicators (`9999px`):** `Badge`, `Switch` track and thumb, `Progress` bar and seat-utilization bars, header avatar, status dots, custom `6px` scrollbar thumb, sidebar collapse button, active left indicator bar (`rounded-r-full`).

Borders are strictly `1px` solid `steel-accent` (with `50%` alpha on frosted chrome and `30%`–`40%` alpha on semantic status banners). Decorative clipping or angled polygons are never used.

### Named Rules
**The Radius-By-Role Rule.** Keep form inputs and buttons at `6px` (`rounded-md`), cards and modals at `8px` (`rounded-lg`), rail/KPI icon tiles at `12px` (`rounded-xl`), and badges/toggles/progress tracks fully pill-rounded (`9999px`).

## Components

Every component inherits `Inter`, `steel-accent` hairlines, and `electric-indigo` focus rings (`focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2` with `ring-offset-background`). Extend these existing primitives in `src/components/ui/*` rather than inventing parallel button, card, table, or modal systems.

### Buttons
Compact, predictable action triggers (`src/components/ui/button.tsx`, CVA variants + `asChild` via Radix `Slot`).
- **Shape:** Gently rounded rectangle (`6px` / `rounded-md`).
- **Primary (`default`):** `electric-indigo` fill, `pure-white` text, `40px` height (`h-10`), `8px 16px` padding; `sm` (`36px` / `px-3`), `lg` (`44px` / `px-8`), `icon` (`40×40px`).
- **Hover / Focus:** `90%` opacity primary hover, `2px` `electric-indigo` focus-visible ring with `2px` offset, `50%` opacity + `pointer-events-none` disabled state.
- **Secondary / Outline / Ghost / Destructive / Link:** `secondary` (`navy-secondary` fill, `frost-white` text, `80%` hover); `outline` (`abyss-midnight` fill, `steel-accent` border, `steel-accent` hover fill); `ghost` (transparent, `steel-accent` hover fill); `destructive` (`signal-crimson` fill, `pure-white` text, `90%` hover); `link` (`electric-indigo` text, underline on hover).

### Chips / Badges
Compact inline status and metadata pills (`src/components/ui/badge.tsx`).
- **Style:** Pill-shaped (`9999px`), `1px` border, `2px 10px` padding, `12px` semibold (`font-semibold`).
- **Variants:** `default` (`electric-indigo` fill / `pure-white` text), `secondary` (`navy-secondary` fill / `frost-white` text), `destructive` (`signal-crimson` fill / `pure-white` text), `outline` (transparent fill / `steel-accent` border / `frost-white` text).
- **Semantic Convention:** For tenant status, validation gates, review states, and plans, follow `CollegesPage.tsx` translucent tint overrides (`bg-emerald-500/15`, `bg-amber-500/15`, `bg-destructive/10`) rather than light pastel `bg-*-100` classes.

### Cards / Containers
Structured dark-slate surfaces for KPIs, forms, tables, and governance panels (`src/components/ui/card.tsx`).
- **Corner Style:** Soft rectangle (`8px` / `rounded-lg`).
- **Background:** `deep-slate-panel` (`--color-card`) with `frost-white` text.
- **Shadow Strategy:** `shadow-sm` at rest on primitive `Card`; pages elevate primary cards with `border-0 shadow-md` or KPI cards with `border-0 shadow-lg`.
- **Border:** `1px` `steel-accent` by default (`border-0` when relying on shadow lift; `border-destructive` on active maintenance alert card in `ControlCentre.tsx`).
- **Internal Padding:** `CardHeader` `24px`, `CardTitle` `24px` semibold, `CardDescription` `14px` `slate-muted-ink`, `CardContent` `24px` (`pt-0`), `CardFooter` `24px` (`pt-0`). Compact strips override to `p-4` or `p-5`.

### Inputs / Fields & Controls
Accessible form controls built for dense authoring, filters, and system toggles.
- **Text Input / Textarea / SelectTrigger (`input.tsx`, `textarea.tsx`, `select.tsx`):** `abyss-midnight` fill, `1px` `steel-accent` border, `6px` radius, `14px` text, `slate-muted-ink` placeholder, `40px` height (`min-h-[80px]` on `Textarea`). Note: `15+` native `<select>` elements still exist across pages (`ControlCentre.tsx`, `CollegesPage.tsx`, `AIConfig.tsx`, etc.) styled to match `h-9`/`h-10 rounded-md border bg-background px-3 text-sm`.
- **Masked Secret Pattern (`AIConfig.tsx`):** Credential fields use `type="password"`, `autoComplete="off"`, `"Saved"`/`"Not set"` placeholder, and a `12px` helper line displaying masked server hint + source (`admin` vs. `server environment`).
- **Prompt / Schema Pattern (`AIConfig.tsx`, `ProblemEditor.tsx`, `BuildChallengesPage.tsx`):** `font-mono text-xs`, `spellCheck={false}` for raw JSON, paired with character count footer, inline error icon/text, and reset-to-built-in action.
- **Switch / Checkbox / Progress (`switch.tsx`, `checkbox.tsx`, `progress.tsx`):** `Switch` is `44×24px` pill (`steel-accent` off, `electric-indigo` on, `20px` `abyss-midnight` thumb); `Checkbox` is `16×16px` `4px`-radius `electric-indigo` border; `Progress` is `16px` tall pill track (pages also use slim `6px` `h-1.5` seat bars in `CollegesPage.tsx`).
- **Focus / Disabled:** `2px` `electric-indigo` focus ring with `2px` offset; `50%` opacity and `cursor-not-allowed` when disabled.

### Tables
Primary dense data display (`src/components/ui/table.tsx`).
- **Container:** Responsive `overflow-auto` wrapper, often framed inside `border rounded-md` (`Users.tsx`, `Problems.tsx`) or flush inside a `Card` (`AuditLogs.tsx`, `CollegesPage.tsx`).
- **Header & Rows:** `48px` (`h-12`) `TableHead` in `slate-muted-ink` (`14px` medium); `16px` (`p-4`) `TableCell`; `1px` `steel-accent` row dividers; `hover:bg-muted/50` and `data-[state=selected]:bg-muted`. Empty, loading (`Loader2`), and error (`role="alert"` + retry button) states render in a full-span centered row (`h-24`).

### Navigation
Dual-rail persistent category-and-context shell (`src/components/Sidebar.tsx`, `src/layouts/DashboardLayout.tsx`).
- **Primary Rail (`72px`):** `deep-slate-panel/80` + `backdrop-blur-xl`, `1px` right border. Active category uses `electric-indigo` fill, `pure-white` icon, `9px` label, and `shadow-md shadow-primary/20`; inactive tiles use `slate-muted-ink` with `steel-accent` hover fill. Tooltips open to the right (`delayDuration={0}`).
- **Secondary Rail (`240px`):** `deep-slate-panel/40` + `backdrop-blur-sm`, `56px` (`h-14`) uppercase category header, `13px` medium nav links (`rounded-lg px-3 py-2.5`). Active item renders `bg-primary/10 text-primary` with a `4×16px` pill-right `electric-indigo` left bar.
- **Mobile Drawer:** Fixed `312px` slide-in panel over `bg-black/50` scrim below `768px`, dismissed via backdrop click, close `X` icon, or link selection.

### Overlays, Tabs, Collapsibles & Markdown Preview
- **Dialog (`dialog.tsx`):** Centered `max-w-lg` `abyss-midnight` sheet over `bg-black/80` backdrop, `24px` padding, `8px` radius on `>=640px`, `shadow-lg`, top-right close button.
- **Dropdown Menu (`dropdown-menu.tsx`):** `deep-slate-panel` popover, `min-w-[8rem]`, `6px` radius, `shadow-md`, `4px`-radius menu items with `steel-accent` focus highlight.
- **Tabs (`tabs.tsx`):** `40px` `navy-muted` track (`rounded-md p-1`), active trigger flips to `abyss-midnight` fill, `frost-white` ink, `shadow-sm`. Used for multi-view detail records (`UserDetail.tsx`) and import pipelines (`ContentImport.tsx`).
- **Collapsible & MarkdownPreview (`collapsible.tsx`, `MarkdownPreview.tsx`):** Expandable review rows and GFM markdown renderer using `frost-white`/`slate-muted-ink` hierarchy and `navy-muted/40` bordered code blocks.
- **Toasts (`sonner.tsx`):** Top-right `Toaster richColors` styled with `abyss-midnight` background, `steel-accent` border, `shadow-lg`, and `electric-indigo` action buttons.

### Signature Component: KPI Stat Card + Skeleton Shimmer
The recurring hero metric tile on `Dashboard.tsx` pairs a `12px` uppercase `slate-muted-ink` label, `24px` bold `tabular-nums` value, optional directional trend line (`ArrowUpRight`/`ArrowDownRight`), and a `40×40px` `12px`-radius gradient icon well inside `.stat-card` (`translateY(-2px)` + indigo glow on hover). While data loads, `SkeletonCard` mirrors the exact slot geometry using `.skeleton` (`navy-muted` gradient shimmer, `1.5s` loop, `var(--radius)`).

### Extending Existing Components for Upcoming Roadmap Surfaces
- **Content curation & review gates:** Extend `ContentImport.tsx` patterns (`Tabs` + `Collapsible` + `Table` + inline `EditableCell` + translucent row-status pills) inside the existing `Learn` / `Practice` / `Test Series` / `Build` rail categories — keeping live draft rows, validation states, and publish confirmations inside existing `Dialog` and `Table` primitives.
- **Placement Readiness, company-prep & lab authoring:** Reuse `ProblemEditor.tsx` / `BuildChallengesPage.tsx` split card layouts, `MarkdownPreview`, `font-mono` contract/JSON editors, and `Switch` visibility gates within the existing dual-rail categories instead of introducing standalone authoring shells.
- **Institutional SaaS lifecycle:** Reuse `CollegesPage.tsx` / `CollegeDetailPage.tsx` summary strip, `SeatBar` progress meter, translucent `STATUS_STYLE` pills, `Table`, and explicit `Dialog` confirmation sheets for destructive tenant transitions.
- **AI config & prompt controls:** Extend `AIConfig.tsx` mode switcher (`Parameters` / `Rules` / `JSON`), masked credential inputs, and character-counted system prompt editor.
- **Telemetry & monitoring:** Reuse `Dashboard.tsx` `StatCard`/`SkeletonCard` geometry, `UserDetail.tsx` real-signal readouts, and `SystemHealth.tsx` `recharts` containers — updating chart grid/axis strokes to match dark tokens.

## Do's and Don'ts

### Do:
- **Do** reuse `src/components/ui/*` primitives, the dual-rail `Sidebar` categories, and `src/index.css` `@theme` tokens (`hsl(...)`) when building new modules so existing features remain unified and intact.
- **Do** use dark-safe translucent status pills (`bg-emerald-500/15`, `bg-amber-500/15`, `bg-destructive/10` with matching `border-*/30`, following `CollegesPage.tsx`) for badges, review gates, and tenant states.
- **Do** apply `tabular-nums` to KPI readouts, seat ratios, currency values, percentages, and table timestamps, and show explicit empty/loading/error states (`SkeletonCard`, `Loader2`, `role="alert"` retry row) backed strictly by live API responses.
- **Do** register every new route in `DashboardLayout.tsx` `pageNames` alongside `Sidebar.tsx` and `App.tsx` so the top header always reflects the active surface.
- **Do** keep high-blast-radius controls (tenant suspension, kill switches, maintenance mode, bulk bans, role changes, publishing) explicit with `Dialog` confirmation sheets and `sonner` toast feedback when adding or updating flows.
- **Do** preserve masked password inputs (`type="password"`, `autoComplete="off"`, server-side hint caption) for AI keys/secrets and `font-mono text-xs` with character counts and inline validation for prompts and JSON schemas.
- **Do** use `Inter` across all UI chrome and keep inline chart strokes/tooltips aligned to `steel-accent`, `slate-muted-ink`, and `deep-slate-panel`.
- **Do** resolve brand-title drift intentionally when approved — currently `Login.tsx` reads `"Learning Haven"`, `index.html` `<title>` reads `admin`, and `PRODUCT.md` / `CollegesPage.tsx` / `ControlCentre.tsx` reference `Forge` / `Forge Admin` / `Forge Campus`.

### Don't:
- **Don't** introduce light-background pastel badges (`bg-green-100`, `bg-blue-100`, `bg-amber-100`, `bg-red-100`, `bg-gray-100` with `text-*-800`) on dark cards or tables.
- **Don't** rely on Tailwind `dark:` prefixes to theme dark surfaces — Tailwind v4 binds `dark:` to `prefers-color-scheme: dark`, while `src/index.css` renders dark mode unconditionally.
- **Don't** fabricate placeholder metrics, random scores, dummy chart series, or optimistic "healthy" readouts when backend data is missing or failing.
- **Don't** add parallel navigation shells, duplicate UI primitive folders, or new ad-hoc `bg-gradient-to-br from-*-500 to-*-700` rainbow icon tiles outside the existing `Dashboard.tsx` KPI set; stick to the four `src/index.css` gradient classes or semantic translucent wells.
- **Don't** use `electric-indigo` (`3.81:1` on `deep-slate-panel`, `4.04:1` on `abyss-midnight`) for small body copy or low-contrast links without ensuring adequate contrast or underline affordance.
- **Don't** replicate `9px` micro-text (`Sidebar.tsx` rail label) inside cards, tables, or forms, and don't leave `hide-scrollbar` or `animate-in` / `animate-out` classes assumed to work without defining/installing them.
- **Don't** use native browser `alert()`, `confirm()`, or `prompt()` in new authoring, import, or governance screens (replace legacy `32` occurrences incrementally with `Dialog` + `sonner`).
- **Don't** hardcode light-theme chart colors (`#e5e7eb`, `#6b7280`) or leave obsolete `tailwind.config.js` edits expecting Tailwind v4 to read them — `src/index.css` `@theme` is the active configuration.
- **Don't** strip or duplicate existing routes or modules when integrating new employability, curation, lab-authoring, or institutional capabilities.
