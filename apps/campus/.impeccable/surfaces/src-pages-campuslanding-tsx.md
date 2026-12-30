---
version: 1
slug: "src-pages-campuslanding-tsx"
primary_target: "src/pages/CampusLanding.tsx"
related_targets: []
---

# CampusLanding surface brief

- **Scope & visitor mode:** Bare apex portal landing page for Forge Campus (`apps/campus/src/pages/CampusLanding.tsx` when `hostSlug === null`). Mode: **Persuade** (institutional buyers, college owners, faculty, controllers, TPOs arriving at `localhost:5175` or bare `CAMPUS_BASE_DOMAIN`).
- **Audience & primary task:** Verify or look up their college's dedicated subdomain (`<slug>.localhost:5175` / `<slug>.<CAMPUS_BASE_DOMAIN>`) and open their isolated workspace, or understand Forge Campus capabilities and jump to Forge Admin onboarding.
- **Constraints:** Inherits Forge's light editorial world (`#EEF0F6` / `#F6F7FB` ground, `#171A35` ink, `#2A63BC` primary, `#F2C14E`/`#E8954A`/`#6B3FA0`/`#A9D3EF` Forge module spectrum, `Bricolage Grotesque` + `Instrument Sans`), matching `apps/web/src/pages/LandingPage.tsx`. Strict tenant isolation: zero college workspace data or sign-in exposed on bare domain; zero fabricated college logos or metrics; isolated CSS (`.fc-landing-root`) never affects authenticated staff screens.

## Direction contract
- **THESIS:** Forge's light spectrum pendulum-and-ledger aesthetic adapted to institutional B2B onboarding—anchoring each college behind a verified subdomain portal launcher right inside the first viewport instead of dropping visitors onto a bare sign-in box.
- **OWN-WORLD:** Frosted `#F6F7FB` hero/close wash with subtle interactive particle backdrop, `#EEF0F6` body, `#FFFFFF` inset workpieces, `#171A35` ink and command-band canvas, `Bricolage Grotesque` 800 display + `Instrument Sans` body, and the 5-color Forge spectrum rail.
- **STORY:** Visitor arrives at `localhost:5175`, immediately understands each college runs in its own isolated subdomain portal, tests or enters their college slug (`vit` -> `vit.localhost:5175`), explores interactive institutional workpieces (academic units, SQL/coding judge, SEB/lockdown signals, blind grading palette, placements), and launches their college portal or Forge Admin.
- **FIRST VIEWPORT:** Top Forge Campus bar (`F Forge Campus`, Capabilities/Security/Workflow anchors, Forge Admin link); frosted hero pairing `"Your college's campus. Built for outcomes."` + rotating institutional goal line on the left with the working College Subdomain Launcher card (`<slug>.localhost:5175` validated against `/public/colleges/:slug`) on the right and an ecosystem strip at the bottom.
- **FORM:** Code-led implementation matching `apps/web/src/pages/LandingPage.tsx` per owner direction (`seed:ea95a893094a6642`; code-led fallback).
- **FINISH:** unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
