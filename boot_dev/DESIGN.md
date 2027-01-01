---
name: Boot.dev Reference Design System
description: Dark stone-and-gold interactive coding workspace and RPG progression UI observed on www.boot.dev (study reference for Forge UX ergonomics).
colors:
  gold-primary: "#e5ae3c"
  gold-hover: "#dca336"
  gold-ink: "#d69e02"
  gold-dark: "#905a0a"
  gold-edge: "#cf9f3a"
  gold-border: "#b79652"
  blue-active: "#5466a0"
  blue-orb-pending: "#6c7cb2"
  blue-info: "#8794c0"
  blue-deep: "#465586"
  surface-body: "#252936"
  surface-bg: "#202330"
  surface-card: "#1c1e29"
  surface-inset: "#181b26"
  surface-deep: "#121620"
  surface-muted: "#323845"
  border-strong: "#4e5564"
  border-subtle: "#3c424f"
  input-border: "#606877"
  text-strong: "#e8ecf1"
  text-primary: "#d7dee6"
  text-muted: "#a3b3c7"
  success-mint: "#b4f8ca"
  destructive-rose: "#f58f91"
  red-deep: "#2e0405"
typography:
  display:
    fontFamily: "Arcuata-Bold, Georgia, serif"
    fontSize: "2rem"
    fontWeight: 700
    lineHeight: 1.18
    letterSpacing: "-0.01em"
  section-heading:
    fontFamily: "Arcuata-Bold, Georgia, serif"
    fontSize: "1.375rem"
    fontWeight: 700
    lineHeight: 1.25
  body:
    fontFamily: "DMSans, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
  meta:
    fontFamily: "DMSans, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.4
  code:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  sm: "4px"
  md: "8px"
  lg: "12px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary-gold:
    backgroundColor: "{colors.gold-primary}"
    textColor: "{colors.surface-inset}"
    rounded: "{rounded.full}"
    padding: "8px 20px"
    height: "40px"
  button-primary-gold-hover:
    backgroundColor: "{colors.gold-hover}"
    textColor: "{colors.surface-inset}"
    rounded: "{rounded.full}"
    padding: "8px 20px"
    height: "40px"
  button-secondary-slate:
    backgroundColor: "{colors.surface-card}"
    textColor: "{colors.text-strong}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  card-chapter-slate:
    backgroundColor: "{colors.surface-card}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.md}"
    padding: "14px 16px"
  tab-knowledge-dock:
    backgroundColor: "{colors.surface-muted}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.full}"
    padding: "6px 14px"
---

# Design System: Boot.dev Reference Design System

## Overview

**Creative North Star: "Arcane Slate & Starlight Workbench"**

Boot.dev builds a dark-mode, tabletop-inspired engineering workbench across recessed indigo-charcoal stone surfaces (`--surface-body` through `--surface-deep`) subtly layered with tactile noise textures (`maptexture2.webp`). Rather than sterile SaaS white boxes or bright developer neons, it relies on cool slate contrast paired with sparse, high-chroma **Arcane Gold** (`--gold-primary`) reserved strictly for primary commitment actions (`Upgrade`, `Submit`, `Continue Learning`, `-> Next` once solved, and active XP/streak meters).

Across both Dashboard and Split Lesson Workspace surfaces, information hierarchy is driven by sharp value separation between recessed inset wells (code editor, SQL/console output, progress tracks) and card slate containers bordered by crisp `1px` cool-gray hairlines (`--border-subtle` / `--border-strong`). For Forge (`learning-haven-ui`), Boot.dev validates the spatial grammar (chapter orb tracks, left-brief + right-editor/console split, docked Spellbook/Mentor/Notes reference drawer, and red/green solution diff) while Forge preserves its own lighter neutral editorial aesthetic (`Calm Open Workshop`).

**Key Characteristics:**
- Dark-first layered slate hierarchy (`#121620` -> `#181b26` -> `#1c1e29` -> `#202330` -> `#252936`) with cool misty blue-gray text (`#d7dee6`, `#a3b3c7`).
- Crisp carved fantasy display headers (`Arcuata-Bold`) juxtaposed against clean geometric prose (`DMSans`) and VS Code dark-plus syntax hues.
- Glowing gold and sapphire jewel Progress Orbs acting as constant micro-wayfinding along chapter tracks.
- Tightly coupled utility clusters (Run / Submit / Solution below code; Boots / Spellbook / Notes docked cleanly beneath instructions).

## Colors

Cool midnight stone neutrals carry ~90% of every viewport, reserving warm burnished gold and soft jewel accents strictly for forward motion and status verification.

### Primary
- **Arcane Gold** (`gold-primary`): Reserved for high-intent primary CTAs (`Upgrade`, `Submit`, `Continue Learning`), active XP bar fill, completed Progress Orbs, and the pulsing `Next ->` button immediately upon passing a test suite.
- **Burnished Gold Hover** (`gold-hover`) & **Deep Amber Edge** (`gold-edge`, `gold-dark`): Bottom bevel rim highlights, gold pill hover states, and warm halo glow.

### Secondary
- **Sapphire Active** (`blue-active`, `blue-orb-pending`, `blue-info`): Current active lesson node pulsing along the progress orb chain, active track indicators, and informational callout borders.

### Neutral
- **Charcoal Slate Stack** (`surface-deep`, `surface-inset`, `surface-card`, `surface-bg`, `surface-body`, `surface-muted`): Five distinct lightness steps separating deep editor wells and progress tracks (`surface-deep`, `surface-inset`) from chapter/mission cards (`surface-card`), global chrome (`surface-bg`), main canvas (`surface-body`), and elevated active pills (`surface-muted`).
- **Stone Hairlines** (`border-subtle`, `border-strong`, `input-border`): Thin `1px` crisp structural dividers separating resizable panes, chapter tiles, and filter inputs.
- **Cool Starlight Ink** (`text-strong`, `text-primary`, `text-muted`): High-legibility pale cool inks preventing halation on dark slate.

### Semantic Accents
- **Mint Success** (`success-mint`): Passing test badges and green side-by-side solution diff highlights.
- **Rose Failure** (`destructive-rose`): Failed assertions, traceback alerts, and red user-code diff lines (never harsh saturated neon red).

### Named Rules
**The Earned Gold Rule.** Gold accents never decorate inactive chrome; they light up strictly around active momentum—earned XP, completed orbs, the next step arrow after passing, and primary submission CTAs.

## Typography

**Display Font:** `Arcuata-Bold` (with `Georgia, serif` fallback)
**Body Font:** `DMSans` (with `sans-serif` fallback)
**Code Font:** System monospace stack (VS Code Dark+ palette inside CodeMirror 6)

**Character:** Carving serif headings lend tabletop narrative warmth to abstract systems concepts without degrading technical legibility in body instructions, SQL tables, or console logs.

### Hierarchy
- **Display / Lesson Title** (`700`, `2rem`, `1.18`): Page titles, lesson headers (`"What Is Code?"`), and Assignment section headings.
- **Section Heading** (`700`, `1.375rem`, `1.25`): Course chapter titles (`"Learn Python for Beginners"`), track headings, and modal titles.
- **Body** (`400`, `1rem`, `1.6`): Markdown lesson copy and author callouts, constrained to narrow reading columns inside the left split pane.
- **Meta / Controls** (`500`, `0.875rem`, `1.4`): Nav items, dropdown selectors (`CH1: Introduction`, `L4: What Is Code?`), tab toggles, and chapter progress counters (`3 / 11`).
- **Code / Output** (`400`, `0.875rem`, `1.5`): Tabular mono for CodeMirror 6 buffers, terminal stdout/stderr, and inline highlighted literals (`print()`, `42`).

### Named Rules
**The Narrative-vs-Code Split Rule.** Display serif owns section framing and lesson headings; prose and UI controls never use serif, keeping instruction scanning fast and distraction-free.

## Layout

Global navigation occupies a clean `~56px` horizontal top bar (`surface-bg`) linking brand, `Upgrade`, core destinations (`Dashboard`, `Courses`, `Practice`, `Pricing`, `Leaderboard`, `Community`), utility drawers (Settings, Chest Shop, Notifications), and live XP/Level bar. On lesson screens, a compact secondary HUD strip aligns 6 RPG status slots left, interactive Progress Orbs center, and Chapter/Lesson dropdowns + Prev/Next step buttons right.

Below the HUD, the workspace fills `100vh` minus chrome with an adjustable **`multipane-resizer` 50/50 split**:
- **Left column**: Vertically split between scrollable Concept/Assignment prose (top) and the tabbed **Knowledge Dock** (`Boots` | `Spellbook` | `Notes`, bottom), separated by a crisp utility bar (`Find similar`, `Bookmark`, `Share`, `Layout`, `Report`, `Reset`).
- **Right column**: Horizontally/vertically docked multi-file CodeMirror tabs on top (with locked read-only indicators `🔒 main_test.py`), primary action toolbar (`Submit`, `Run`, `Solution`, `History`, `Format`) in the middle, and raw terminal/test output console in the deep inset well below.

Dashboard screens use a wide hero spotlight card combining Daily Streak flame telemetry (left third) with the active Career Path Progress Orb rail + metallic gold `Continue Learning` CTA (right two thirds), above a clean multi-column chapter progress grid.

## Elevation & Depth

Boot.dev conveys depth primarily through **Recessed Dark-on-Dark Tonal Value** rather than heavy drop shadows. Progress tracks, editor canvases, code blocks, and console panes step darker (`surface-deep` / `surface-inset`) while clickable chapter cards, action pills, and dropdowns step slightly lighter (`surface-card` / `surface-muted`) with `1px` crisp stone borders (`border-subtle`). Focused or completed jewel elements—such as the sapphire current orb and gold completed orbs—introduce tight localized halos (`box-shadow`) to draw the eye without washing out adjacent text.

## Shapes

Sharp-edged utility blocks (`4px` to `8px` corners) establish a sturdy, blueprint-like structure for cards, code wells, inputs, and secondary buttons. Pill geometry (`9999px`) is strictly preserved for Progress Orbs, active XP bars, rounded `->` step arrows, Knowledge Dock pill switches (`Boots | Spellbook | Notes`), and primary `Upgrade` / `Continue Learning` / `Submit` commitment buttons, creating immediate visual distinction between clickable progression controls and static content containers.

## Components

Every component pairs cool slate structure with explicit state signaling and zero visual clutter.

### Primary Action Button (`Submit` / `Continue Learning` / `Upgrade`)
- **Shape:** Full pill or tight rounded pill (`8px` on action bar `Submit`, `9999px` on top nav `Upgrade` / dashboard `Continue Learning`)
- **Primary:** Warm gold fill (`{colors.gold-primary}`), dark inset ink (`{colors.surface-inset}`), subtle warm bottom edge shadow (`#b79652`)
- **Hover / Focus:** Shifts to burnished gold (`{colors.gold-hover}`) with bright focus ring (`#ffffff`)

### Secondary Action Button (`Run`, `Solution`, `Filter`)
- **Shape:** Medium rounded (`8px`)
- **Style:** Dark card fill (`{colors.surface-card}`), crisp `1px` border (`{colors.border-strong}`), strong starlight ink (`{colors.text-strong}`)

### Progress Orb Strip
- **Character:** Signature horizontal mini-chain of interactive lesson beads linked by horizontal track segments.
- **States:** Completed orbs glow metallic gold (`{colors.gold-primary}`) with gold connecting track; current active orb enlarges slightly in cool sapphire (`{colors.blue-active}`) with soft halo; upcoming orbs sit recessed on dark slate (`{colors.surface-deep}`).

### Knowledge Dock Tabs (`Boots | Spellbook | Notes`)
- **Style:** Segmented capsule rail inside `--surface-inset`; active tab highlights in `--surface-muted` with crisp `--text-strong`, preserving instantaneous switch between AI Socratic mentor, unlocked lesson Spellbook summaries, and personal notes without leaving the code pane.

### Chapter Tile Card
- **Corner Style:** Medium rounded (`8px`)
- **Background:** Slate card (`{colors.surface-card}`) with `1px` border (`{colors.border-subtle}`), subtle reset/replay icon, fractional completion counter (`3 / 11`), and thin inset horizontal fill bar (`{colors.surface-deep}` track).

### Split Editor & Diff Console
- **Style:** File tabs cleanly separate editable files from read-only test suites (`🔒`), placing `Submit`, `Run`, `Solution` directly above output so compile results and edit-distance feedback stay in the same foveal field as the user's cursor.

## Do's and Don'ts

### Do:
- **Do** keep `Run` (non-penalized scratch/public tests) clearly adjacent to `Submit` (graded check) right between editor and console.
- **Do** show locked read-only test files and unlocked Spellbook knowledge so learners build mental models from real tests rather than guessing in the dark.
- **Do** highlight completed progress nodes clearly and light up the forward navigation control once passed.
- **Do** constrain Forge (`learning-haven-ui`) adaptations to mechanics and layout ergonomics while keeping Forge's own neutral color tokens and fonts.

### Don'ts / Don't:
- **Don't** copy Boot.dev's fantasy copy, RPG item names (`Baked Salmon`, `Seer Stone`, `Boots`), stone background textures, or `Arcuata-Bold` font into Forge.
- **Don't** scatter saturated primary gold across decorative borders, passive icons, or unselected cards—its scarcity preserves hierarchy.
- **Don't** hide essential instructions or failure reasons behind ambiguous status dots; pair concise natural-language nudges with exact `Sent / Expected / Actual` diffs.
- **Don't** overload 1024px+ workspaces with outer chrome that squeezes code + prose split panes below comfortable reading/editing widths.
