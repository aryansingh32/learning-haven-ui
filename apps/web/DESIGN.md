---
name: Forge Web
description: Skill development, assessment, and employability workspace for Indian CS learners and partner college students.
colors:
  bg-light: "#EEF0F6"
  surface-light: "#FFFFFF"
  text-light: "#171A35"
  text-muted-light: "#5A5F7A"
  border-light: "#C5CADB"
  border-input-light: "#7C829E"
  primary-light: "#2A63BC"
  bg-dark: "#101226"
  surface-dark: "#171A35"
  text-dark: "#EEF0F6"
  text-muted-dark: "#C9CDE4"
  border-dark: "#343A60"
  border-input-dark: "#6F76A3"
  primary-dark: "#8FB4F5"
  learn: "#F2C14E"
  practise: "#E8954A"
  build: "#6B3FA0"
  test: "#2A63BC"
  career: "#A9D3EF"
  success-light: "#1F7A55"
  success-text-light: "#155C40"
  reward-text-light: "#7A4A00"
  error-light: "#B3362F"
  success-dark: "#6FD3A8"
  error-dark: "#FF9A91"
typography:
  display:
    fontFamily: "Bricolage Grotesque, sans-serif"
    fontSize: "clamp(2.5rem, 5vw, 5.5rem)"
    fontWeight: 800
    lineHeight: 0.94
    letterSpacing: "-0.025em"
  page-title:
    fontFamily: "Bricolage Grotesque, sans-serif"
    fontSize: "2rem"
    fontWeight: 700
    lineHeight: 1.1875
    letterSpacing: "-0.02em"
  page-title-mobile:
    fontFamily: "Bricolage Grotesque, sans-serif"
    fontSize: "1.625rem"
    fontWeight: 700
    lineHeight: 1.23
    letterSpacing: "-0.02em"
  section-title:
    fontFamily: "Bricolage Grotesque, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 600
    lineHeight: 1.27
    letterSpacing: "-0.015em"
  item-title:
    fontFamily: "Instrument Sans, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.5
  body:
    fontFamily: "Instrument Sans, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.625
  meta:
    fontFamily: "Instrument Sans, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  caption:
    fontFamily: "Instrument Sans, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
    lineHeight: 1.3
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
    backgroundColor: "{colors.text-light}"
    textColor: "{colors.surface-light}"
    rounded: "{rounded.full}"
    padding: "10px 24px"
    height: "44px"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.text-light}"
    rounded: "{rounded.full}"
    padding: "10px 20px"
    height: "44px"
  highlight-block:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.text-light}"
    rounded: "{rounded.lg}"
    padding: "24px"
  input-default:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.text-light}"
    rounded: "{rounded.md}"
    padding: "10px 14px"
    height: "44px"
---

# Design System: Forge Web

## Overview

**Creative North Star: "Calm Open Workshop"**

Forge Web uses an open, editorial ink-and-paper canvas (`#EEF0F6` / `#FFFFFF` in light; `#101226` / `#171A35` in dark) where **~90% of every screen stays neutral**. Space, clear headings, and thin hairline dividers (`1px solid var(--border)`) organize content instead of boxes everywhere.

The landing page (`/`) is the only **Persuade** surface and the sole home for Overdrive interaction and the animated heat spectrum bar. Ordinary app screens are **Operate** surfaces: calm, flat, predictable, and focused on one clear next step.

---

## When to Use a Card

1. **Default is NO card:** Render open sections directly on the canvas, separated by vertical rhythm (`space-y-8` / `space-y-10`), section headings (`22/28` semibold), and `border-b border-border` rules.
2. **Repeated items are lists or tables:** Courses in progress, problems, quests, weekly missions, milestones, badges, stats, referrals, orders, settings rows, and activity items use `divide-y divide-border` rows or open `dl` hairline strips — never one rounded box per row.
3. **Timelines and learning paths** follow the `ChaptersOverviewPage` spine layout (vertical progress line, dot nodes, clear active/completed/locked/Pro states).
4. **Use a card only for:**
   - A **single selectable object with its own action** (a course card in the Learn catalog, a build challenge card in Challenges, a job card in Opportunities).
   - The **single filled highlight block** on a screen (e.g., Next Step on Home, Problem of the Day on Practice, Current Plan on Billing, Referral Code on Referrals, Latest Certificate on Certificates, Public Status on Portfolio).
5. **Never nest a card inside a card.** Never stack competing shadows, glows, or full-bleed colored banners.

---

## Typography

**Two-voice rule (strict):**
- **`Bricolage Grotesque`** — page titles (`h1`) and section titles (`h2`) only. (Landing hero display uses weight `800`.)
- **`Instrument Sans`** — item titles (`h3`), prose, labels, buttons, badges, inputs, tables, and numeric KPIs (`tabular-nums`).
- Code / verification codes / referral URLs use system monospace.

**App Type Scale (weights `400`, `600`, `700` only; nothing below `13px`; sentence case; no all-caps labels):**

| Role | Size / Line-height | Weight | Face | Notes |
|---|---|---|---|---|
| Page title (`h1`, desktop) | `32px / 38px` | `700` | Bricolage Grotesque | `-0.02em` tracking, `text-balance` |
| Page title (`h1`, mobile) | `26px / 32px` | `700` | Bricolage Grotesque | `-0.02em` tracking |
| Section title (`h2`) | `22px / 28px` | `600` | Bricolage Grotesque | `-0.015em` tracking, hairline rule below |
| Item title (`h3` / row title) | `16px / 24px` | `600` | Instrument Sans | Never truncate primary titles |
| Body | `16px / 26px` | `400` | Instrument Sans | `65–75ch` reading measure |
| Meta / helper / buttons | `14px / 20px` | `400` / `600` | Instrument Sans | `tabular-nums` for numbers |
| Compact pills / chart ticks | `13px / 16px` | `600` | Instrument Sans | Hard floor — never `10px`, `11px`, or `12px` |

---

## Colors & Contrast

**90% Neutral Rule.** Keep canvas, surfaces, dividers, and text neutral. Reserve stage hues strictly for the active nav indicator, progress bar fills, and small icons/dots. **Blue (`--primary`) always means interactive** (links, focus rings, active tab underlines).

### Palette (exact `:root` and `.dark` tokens in `apps/web/src/index.css`)
- **Light:** Canvas `#EEF0F6`, Surface `#FFFFFF`, Ink/Text `#171A35` (`14.9:1`), Muted `#5A5F7A` (`5.50:1` on canvas, `6.26:1` on card), Divider `#C5CADB`, Input border `#7C829E` (`3.79:1`), Primary `#2A63BC` (`5.82:1` white), Success fill `#1F7A55` (`5.29:1` white), Success text on tints `#155C40` (`8.0:1` white, `6.5:1` on `bg-success/15`), Reward text on light `#7A4A00` (`7.1:1` white, `6.2:1` on canvas), Error `#B3362F` (`6.03:1` white).
- **Dark:** Canvas `#101226`, Surface `#171A35`, Text `#EEF0F6` (`16.2:1`), Muted `#C9CDE4` (`10.79:1` on surface), Divider `#343A60`, Input border `#6F76A3` (`3.88:1`), Primary `#8FB4F5` (`8.11:1` ink), Success `#6FD3A8` (`9.36:1` ink), Error `#FF9A91` (`8.32:1` ink).

### Stage Hues (Small Accents & Progress Only)
- **Learn** `#F2C14E` (ink text `#171A35`; use `--reward-text` for text/icons on light backgrounds)
- **Practise** `#E8954A` (ink text `#171A35`)
- **Build** `#6B3FA0` (white text)
- **Test** `#2A63BC` (white text)
- **Career** `#A9D3EF` (ink text `#171A35`)

### Named Contrast Rules
1. **No yellow icons/text on white:** Never use `text-reward` on light surfaces (`1.68:1`). Always use `text-reward-text` (`7.1:1`).
2. **Dark-mode ink-on-tint:** On `--primary`, `--success`, and `--error` fills in dark mode, always use `#171A35` ink text (never `text-white`).
3. **No faded readable text:** Never wrap readable copy, empty states, or buttons in `opacity-60` / `opacity-30`. Use `--muted-foreground` instead.
4. **WCAG AA floor:** Every text pair meets **≥4.5:1** (`≥3:1` for large text and controls) in both light and dark modes.

---

## Layout, Interaction & Shared Components

- **Shell:** Fixed full-height ink sidebar (`260px`, `h-dvh`) + fixed `64px` top bar (`56px` mobile). Sticky sub-bars inside pages offset with `top-14 lg:top-16` so they never collide underneath the header.
- **Touch targets:** Every interactive control (buttons, links, tabs, inputs, selects, checkboxes, icon buttons) is at least **`44px` tall (`min-h-11`)** on mobile and desktop.
- **Shared primitives (`apps/web/src/components/shared/`):**
  - `PageHeader` — `26/32 → 32/38` bold `h1`, optional stage dot/icon, `16/26` description (`max-w-[70ch]`), action slot.
  - `SectionCard` — defaults to **`variant="open"`** (no box, hairline heading rule); use `variant="highlight"` only for the screen's single focal block.
  - `EmptyState` — open `border-y` neutral band with icon, plain message, and one `44px` action.
  - `ProgressBar` — accessible `role="progressbar"` fill bar with `<250ms` transition.
- **Motion:** Feedback only (`140–220ms` ease-out, compositor-only), respecting `prefers-reduced-motion`. Overdrive runs strictly on `/`.
- **Heat-rail rule:** The animated spectrum bar appears only on `/`, `/onboarding`, and completion/verification moments (certificates, phase completion).

---

## Do's and Don'ts

### Do:
- **Do** give each screen one primary filled button (`bg-ink text-ink-foreground rounded-full min-h-11`), with secondary actions outlined or blue text links.
- **Do** keep one source of truth (`useNextStep`) for the learner's next step across Home, Learn, and Mentor.
- **Do** use plain sentence-case labels, `lucide-react` icons, and `tabular-nums` in tables/stats.
- **Do** show real server limits (`5 AI queries/day`, `3 build challenges` on Free), real existing projects only, and honest completeness labels (never fabricated ATS scores, salaries, or testimonials).

### Don't:
- **Don't** wrap lists, stats, accordions, or right rails in bordered card boxes.
- **Don't** nest cards inside cards.
- **Don't** use `uppercase` labels, `<13px` text, font weights `500` or `800` inside app screens, or raw Tailwind color hues (`emerald-600`, `amber-600`, `cyan-500`, `slate-950`).
- **Don't** truncate primary titles, referral URLs, or portfolio URLs.
- **Don't** hide essential instructions (like UPI withdrawal minimums or badge unlock hints) solely behind hover tooltips.
