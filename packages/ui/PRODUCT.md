# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Frontend developers working on Forge Web (`apps/web`), Forge Campus (`apps/campus`), and Forge Admin (`apps/admin`), the three intended consumers of `@repo/ui`.

## Product Purpose

Give all three apps a common place to reuse React UI. The package succeeds when a component needed across apps can be maintained in one place and consumed by each app that needs it.

## Operating Context

Forge Web serves learners. Forge Campus serves college staff who manage learning, assessments, and placements. Forge Admin serves Forge staff who manage content and platform operations. Each app currently owns its own UI components, including buttons, dialogs, and inputs.

## Capabilities and Constraints

- `@repo/ui` is a private React workspace package. Its manifest points to an `index.ts` entry that has yet to be created, and none of the three apps declares it as a dependency.
- The first shared components, the boundary between shared and app-owned UI, theming, and any package-wide accessibility standard remain open decisions.
