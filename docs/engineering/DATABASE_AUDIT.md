# Database audit

Audited 2027-01-01, working tree of `feat/assessment-platform`.

**Method.** A disposable local Postgres 17 cluster (stopped afterwards). `apps/api/scripts/test-db.sh` was run: every SQL suite and the replay suites passed, with all migrations including the six uncommitted ones. Catalogue queries and an anon-role write test were run on the `--prepare-only` database (live-schema snapshot plus migrations from `20261008`). No Supabase or other remote database was contacted, so **whether any of this is applied to live is unknown**. The stubs grant new objects to `anon`/`authenticated` by default, as Supabase does.

Severity P0-P3. **Confirmed** = reproduced or read directly. **Suspected** = inferred.
`mig/` = `apps/api/supabase/migrations/`.

## 1. Schema overview

About 121 tables in `public` and 120 in `campus`, 432 RLS policies. `public` holds the Forge product; `campus` holds the college product and is meant to stay out of PostgREST's exposed schemas.

```mermaid
erDiagram
  users ||--o{ user_chapter_progress : has
  courses ||--o{ chapters : contains
  chapters ||--o{ steps : contains
  learning_routes ||--o{ courses : orders
  learning_routes ||--o{ learning_route_projects : links
  apprenticeship_programs ||--o{ learning_route_projects : in
  apprenticeship_programs ||--o{ build_stages : has
  apprenticeship_programs ||--o{ build_enrollments : enrolls
  build_enrollments ||--o{ build_stage_results : records
  build_stages ||--o{ chapters : "project_stage_id"
  learning_routes ||--o{ learning_route_nodes : maps
  learning_routes ||--o{ learning_route_banners : shows
  learning_route_nodes ||--o{ user_route_node_progress : tracks
  spellbook_cards ||--o{ user_spellbook_unlocks : unlocked
  users ||--o{ build_enrollments : owns
```

```mermaid
erDiagram
  organizations ||--o{ org_memberships : has
  organizations ||--o{ departments : has
  organizations ||--o{ batches : has
  batches ||--o{ batch_members : has
  organizations ||--o{ assignments : issues
  tests ||--o{ assignments : used_by
  assignments ||--o{ test_attempts : produces
```

## 2. The uncommitted migrations

| File | Does |
|---|---|
| `20261230000100` | routes, spellbook, versioning and progress columns, Build Haven columns, drops client write policies, redefines `update_streak`, adds `consume_skip_token` |
| `20261230000101` | allows `editor` in `apprenticeship_programs.default_mode` |
| `20261231000100` | route presentation columns, `learning_route_projects`, backfill |
| `20261231000200` | banners, nodes, node progress, seeds |
| `20261231000300` | `cms_pages`, settings and page seeds |
| `20261231000400` | data rewrites of CMS and settings |

**Ordering:** applies cleanly in filename order. **Rerun:** all six succeeded a second time on the same database. Caveats below (D3, D6, D9).

### D1 (P0, confirmed): four new tables have no RLS

`mig/20261231000100_forge_route_customization_and_projects.sql:17` (`learning_route_projects`), `mig/20261231000200_forge_route_nodes_and_banners.sql:5,25,56` (`learning_route_banners`, `learning_route_nodes`, `user_route_node_progress`). No `ENABLE ROW LEVEL SECURITY` or `REVOKE` anywhere.

They are the only tables in `public`/`campus` without RLS. `anon` and `authenticated` hold SELECT, INSERT, UPDATE, DELETE. Reproduced: as role `anon`, a banner with `cta_action_type='url'` and an arbitrary `cta_target` was inserted. With the public anon key, anyone could deface the route page, plant links, delete curricula and read or forge every learner's node progress. If these migrations are already on live, treat as an active incident.

Fix: new migration (or edit before first apply) enabling RLS on all four and revoking writes from `anon, authenticated`; SELECT only where needed (the API uses the owner connection). Add a suite check that no `public` table lacks RLS: the current suites passed with this hole.

### D2 (P1, confirmed): Pattern Card content is publicly readable

`mig/20261230000100_...sql:84-86` creates `FOR SELECT USING (true)` on `spellbook_cards`. The API hides `summary_md` and `code_snippet` until unlocked and for the Pro gate (`apps/api/src/modules/learning/services/routes.service.ts:490-505,590-599`), but PostgREST returns everything to the anon key. Fix: remove the policy.

### D3 (P1, confirmed): route map seed can abort the migration, or silently do nothing

`mig/20261231000200_...sql:112-277` inserts nodes with hard-coded course, chapter and program ids, guarded only by `WHERE r.slug='backend'`. No migration creates that route, those courses or chapters; `scripts/db/seed-forge-payments-route.mjs` does.
- Route exists but course absent: reproduced FK violation at line 137 (`learning_route_nodes_linked_course_id_fkey`).
- Route absent (fresh database, including CI): every seed is a no-op and is never retried, so running the seed script afterwards gives no nodes or banners. The same applies to the updates in `20261231000100:39-73`.

Fix: move content seeding into the seed script, or guard with `EXISTS` on each referenced row.

### D4 (P1, confirmed by code): step save is destructive if columns are missing, and never atomic

`apps/api/src/modules/admin/services/admin-chapters.service.ts:143` deletes all steps, then inserts with `step_version` (`:150`) in a separate client, no transaction. The delete-then-insert predates this change, but the new column makes the insert fail on any database without `20261230000100`. The `SELECT MAX(step_version)` before it would fail first on such a database through `pool.query`, so the delete is only reached if the column exists there but not in the PostgREST schema cache (suspected window right after migrating). Any other insert error (validation, constraint, network) still leaves the chapter empty (confirmed). Chapter create also now always sends `project_stage_id` and `content_version` (`:56-57`) and fails without the migration. Fix: one transaction; apply migrations before deploying.

### D5 (P2, confirmed): seeded catalogue does not match the reader

`mig/20261231000300_...sql:35-58` seeds `catalog_layout` with `heroSlides`, `sections.careers.cards` and `universities.visible`. The web app reads `sliderBanners`, `sections.careers.items` and `universities.active` (`apps/web/src/pages/CoursesCatalogPage.tsx:69-71,176,246`). On a database without the key, hero and careers render empty. `20261231000400:69-99` then adds `careers.items: []`. `ON CONFLICT DO NOTHING` means a live row is untouched.

### D6 (P2, confirmed): data rewrites in `20261231000400`

- `:9-37` removes `/apprenticeship` links from navigation and `:106-126`, `:51-104` overwrite admin-edited settings. Rerunning removes anything an admin later re-adds.
- `:83-90` writes partner names `["Google","IBM","Microsoft"]` when `names` is absent. The page pairs them with whatever logos exist (`CoursesCatalogPage.tsx:250-258`). Unless these partnerships are real, this publishes a false claim; the team earlier removed made-up public figures. Remove this block.
- `:128-133` replaces a thumbnail URL (harmless).

No `DROP TABLE`, `DROP COLUMN`, `TRUNCATE` or data `DELETE` in the six files. Dropped: constraints (re-added) and client write policies (intended).

### D7 (P2, confirmed): `update_streak` redefined without its REVOKE

`mig/20261230000100_...sql:141-187`. `CREATE OR REPLACE` keeps the existing ACL, so databases that ran `20260828000003` stay locked. A database that did not (the CI `--prepare-only` database) ends up with a `SECURITY DEFINER` function executable by `anon` for any user id: reproduced there. Add the `REVOKE`/`GRANT service_role` lines, as done for `consume_skip_token` at `:214-215`. The change also moves the day boundary from `CURRENT_DATE` to Asia/Kolkata, so around the switch a streak can count twice or reset (suspected).

### D8 (P2, confirmed): code vs schema

Columns referenced by `routes.service.ts`, `cms.service.ts` and `build-haven` exist after migration. Mismatches in behaviour:
- `routes.service.ts:152,340,378,390` swallow all errors as empty results, so a missing migration or permission error looks like "no content". `listRoutes` and the main queries have no such fallback and return 500 on an unmigrated database.
- `routes.service.ts:509-521` swallows spellbook unlock failures.
- `cms_pages` public policy ignores `is_enabled` (`20261231000300:24-27`) (P3).
- `project_program_id` and `learning_route_projects` hold the same fact twice; `adminDeleteRouteNode`/`Banner` are not scoped by route (admin only, P3).

### D9 (P3, confirmed): schema hygiene

- `CREATE TABLE IF NOT EXISTS` and `ADD COLUMN IF NOT EXISTS ... CHECK` skip the checks when the object already exists in another shape.
- `user_spellbook_unlocks`, `learning_route_nodes.order_index`: no uniqueness on node order; `chapter_number`, `free_chapters_count`, `estimated_hours` have no range checks; `cms_pages.updated_by` has no FK; new `updated_at` columns on banners, nodes and `cms_pages` have no trigger.
- `learning_routes.free_chapters_count` is not what the access code uses (`routes.service.ts:284` hard-codes chapter 1).
- Foreign keys without a supporting index among new or touched tables: `chapters.project_stage_id`, `learning_routes.project_program_id`, `learning_route_nodes.(parent_node_id, linked_course_id, linked_chapter_id, linked_program_id)`, `learning_route_projects.program_id`, `user_route_node_progress.node_id`, `user_spellbook_unlocks.card_slug`, `spellbook_cards.course_id`.

## 3. RLS and privileges (rest of the schema)

- Apart from D1, every `public` and `campus` table has RLS. Tables with RLS and no policy are server-only by design.
- No `SECURITY DEFINER` function in `public`/`campus` lacks a fixed `search_path`.
- `build_stages` public read was removed (`20261223000001:10-11`), so the new `solution_files` column is not anon-readable. Admin-role policy remains.
- `anon` keeps table-level write grants on most older tables; RLS is the only barrier, so one forgotten `ENABLE` is a full exposure (D1). P2: add default-privilege revokes.
- The Forge API bypasses RLS everywhere (`apps/api/src/config/database.ts`), so its tenant and visibility filters are the only guard there.

## 4. Indexes, N+1 and unbounded queries

- Across the schema 63 `public` and 76 `campus` foreign keys have no index led by the FK column (catalogue count). P3 until measured; prioritise delete-cascade parents and high-volume children.
- N+1 / per-row round trips (confirmed loops; impact not measured), P2:
  - `apps/api/src/modules/communication/services/whatsapp.service.ts:137`
  - `apps/api/src/modules/billing/services/referrals.service.ts:110,336`
  - `apps/api/src/modules/testseries/services/testseries.service.ts:236`, `testseries/admin/admin-testseries.service.ts:458`
  - `apps/campus-api/src/routes/ops.ts:1206` (seating), `evaluation.ts:1858`, `results.ts:2410,2430`
  - `apps/campus-api/src/services/notify.ts:84`, `services/attempts.ts:724`
- Unbounded lists, P2: `GET /campus/v1/orgs/:orgId/members` (`apps/campus-api/src/routes/org.ts:271-300`, grows with college size); spellbook list and search with leading-wildcard `ILIKE`, public and unpaginated (`routes.service.ts:455-477`); route detail loads every course, chapter and step per request, uncached (`routes.service.ts:176-224`).
- The Forge pool sets `statement_timeout` through an unawaited query on connect (`config/database.ts`), so the first query on a connection may run without it (P3, suspected).

## 5. Migration safety

- Live has drifted before. `tests/fixtures/missing_on_live.txt` and the replay build cover the old gap; nothing records which of `20261107`-`20261231` are applied. Check with read-only queries before applying.
- There are no down migrations. The six new files are not wrapped in explicit transactions; whether a failure leaves partial state depends on the apply tool (D3).
- Constraint re-creation (`build_mode`, `default_mode`) only widens allowed values and takes a brief lock.
- The suite has no test for any of the new tables, policies or `consume_skip_token`. Add them before applying.

## 6. Order of work

1. D1 and D2 (and check live if already applied).
2. D3, D6 partner names, D7.
3. D4 transaction; apply migrations before deploying this API.
4. D5, indexes, pagination, tests.
