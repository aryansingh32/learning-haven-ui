-- =====================================================================
-- Forge routes: security fixes and a repeatable route map seed.
-- Follow-up to 20261230000100 and 20261231000100/200. Safe to rerun, and correct
-- whether or not those were already applied. Apply in the same run as them.
-- =====================================================================

-- 1. These four tables were created without RLS, so the public anon key could read
--    and write them. Only the API (owner connection) uses them: no client policies.
ALTER TABLE public.learning_route_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_route_banners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_route_nodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_route_node_progress ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.learning_route_projects, public.learning_route_banners,
  public.learning_route_nodes, public.user_route_node_progress FROM anon, authenticated;

-- 2. Pattern Card text is gated by the API (unlocks and the Pro plan); the public
--    read policy bypassed that through PostgREST.
DROP POLICY IF EXISTS "spellbook cards public read" ON public.spellbook_cards;
REVOKE ALL ON public.spellbook_cards FROM anon, authenticated;

-- 3. update_streak is SECURITY DEFINER and takes any user id: server only.
REVOKE ALL ON FUNCTION public.update_streak(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_streak(UUID) TO service_role;

-- 4. Route map content. It depends on rows created by
--    scripts/db/seed-forge-payments-route.mjs, so it lives in a function that can be
--    run again after seeding: SELECT public.seed_forge_backend_route_map();
--    Returns false, changing no banners or nodes, while any linked row is missing.
CREATE OR REPLACE FUNCTION public.seed_forge_backend_route_map()
RETURNS BOOLEAN
LANGUAGE plpgsql
SET search_path = public
AS $seed$
BEGIN
-- Backfill existing 1:1 project_program_id into the multi-project junction table
INSERT INTO public.learning_route_projects (route_id, program_id, order_index, is_primary, recommended_after_course_order)
SELECT id, project_program_id, 1, true, 1
FROM public.learning_routes
WHERE project_program_id IS NOT NULL
ON CONFLICT (route_id, program_id) DO NOTHING;

-- Populate admin-editable metadata on the V1 Backend route where unconfigured
UPDATE public.learning_routes
SET
  badge_label = COALESCE(badge_label, 'Active Route'),
  overview_heading = COALESCE(overview_heading, 'Backend Engineering Curriculum'),
  overview_summary = COALESCE(
    overview_summary,
    'Learn each concept by writing TypeScript and SQL first, complete checkpoint quizzes, apply each stage to your own service, then harden your project against real failures under load.'
  ),
  projects_heading = COALESCE(projects_heading, 'Projects in This Route'),
  projects_summary = COALESCE(
    projects_summary,
    'Explore every hands-on build project attached to this route, inspect the full API contract, or launch its container IDE once you are ready to build.'
  ),
  primary_cta_label = COALESCE(primary_cta_label, 'Start Learning'),
  continue_cta_label = COALESCE(continue_cta_label, 'Continue Learning'),
  projects_cta_label = COALESCE(projects_cta_label, 'Browse Projects'),
  safety_disclaimer = COALESCE(safety_disclaimer, 'Simulation sandbox · No real money, UPI, or bank integrations'),
  ui_config = CASE
    WHEN ui_config IS NULL OR ui_config = '{}'::jsonb THEN jsonb_build_object(
      'auto_expand_challenge', true,
      'default_route_tab', 'curriculum',
      'show_contract_tab', true,
      'show_step_orbs', true,
      'guest_badge_label', 'Free Chapter 1 preview',
      'pipeline_labels', jsonb_build_array(
        jsonb_build_object('id', 'not_started', 'label', 'Learn'),
        jsonb_build_object('id', 'learning', 'label', 'Project stages'),
        jsonb_build_object('id', 'version_1', 'label', 'Version 1'),
        jsonb_build_object('id', 'breaking', 'label', 'Break'),
        jsonb_build_object('id', 'fixed', 'label', 'Fix & Explain')
      )
    )
    ELSE ui_config
  END
WHERE slug = 'backend';

-- Baseline defaults for any other routes so frontend never invents fallback strings
UPDATE public.learning_routes
SET
  badge_label = COALESCE(badge_label, CASE WHEN status = 'active' THEN 'Active Route' ELSE 'Coming soon' END),
  overview_heading = COALESCE(overview_heading, title || ' Curriculum'),
  projects_heading = COALESCE(projects_heading, 'Projects in This Route'),
  primary_cta_label = COALESCE(primary_cta_label, 'Start Learning'),
  continue_cta_label = COALESCE(continue_cta_label, 'Continue Learning'),
  projects_cta_label = COALESCE(projects_cta_label, 'Browse Projects')
WHERE badge_label IS NULL
   OR overview_heading IS NULL
   OR projects_heading IS NULL
   OR primary_cta_label IS NULL
   OR continue_cta_label IS NULL
   OR projects_cta_label IS NULL;

  IF NOT EXISTS (SELECT 1 FROM public.learning_routes WHERE slug = 'backend')
     OR NOT EXISTS (SELECT 1 FROM public.courses WHERE id = '30000000-0000-4000-8000-000000000301')
     OR (SELECT count(*) FROM public.chapters WHERE id IN (
           '31000000-0000-4000-8000-000000000001',
           '31000000-0000-4000-8000-000000000002',
           '31000000-0000-4000-8000-000000000003')) < 3
     OR NOT EXISTS (
           SELECT 1 FROM public.learning_routes r
           JOIN public.apprenticeship_programs p
             ON p.id = COALESCE(r.project_program_id, '20000000-0000-4000-8000-000000000201')
           WHERE r.slug = 'backend')
  THEN
    RAISE NOTICE 'Backend route map not seeded: run scripts/db/seed-forge-payments-route.mjs, then SELECT public.seed_forge_backend_route_map();';
    RETURN false;
  END IF;

-- Update ui_config default on backend route with default_path_view = 'stepping'
UPDATE public.learning_routes
SET ui_config = COALESCE(ui_config, '{}'::jsonb) || jsonb_build_object('default_path_view', 'stepping')
WHERE slug = 'backend' AND NOT (COALESCE(ui_config, '{}'::jsonb) ? 'default_path_view');

-- Seed initial editable Banners for the active Backend Engineering route
INSERT INTO public.learning_route_banners (
  id, route_id, title, body, badge_label, tone, placement, cta_label, cta_action_type, cta_target, order_index, is_active
)
SELECT
  '40000000-0000-4000-8000-000000000001'::uuid,
  r.id,
  'Learn concepts first — then stress-test what you built',
  'Follow the stepping path from Chapter 1 or open any topic node in the Backend Roadmap. Move to the Projects tab whenever you are ready to run multi-container verification.',
  'Guided Path',
  'info',
  'top',
  'Try Chapter 1 Free',
  'chapter',
  '31000000-0000-4000-8000-000000000001',
  1,
  true
FROM public.learning_routes r
WHERE r.slug = 'backend'
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.learning_route_banners (
  id, route_id, title, body, badge_label, tone, placement, cta_label, cta_action_type, cta_target, order_index, is_active
)
SELECT
  '40000000-0000-4000-8000-000000000002'::uuid,
  r.id,
  'Simulated Payments Engineering Project & Break Rounds',
  'Once Chapters 1-3 click, inspect the full API contract and test your service against concurrent duplicate-charge attacks in Round 1.',
  'Hands-on Lab',
  'reward',
  'between_sections',
  'Explore Route Projects',
  'tab_projects',
  'simulated-payments',
  2,
  true
FROM public.learning_routes r
WHERE r.slug = 'backend'
ON CONFLICT (id) DO NOTHING;

-- Seed initial Interactive Stepping Path + roadmap.sh Trunk & Branch Nodes for Backend route
-- 1. Trunk: HTTP Foundations & Validation (links Ch 1)
INSERT INTO public.learning_route_nodes (
  id, route_id, parent_node_id, unit_label, node_kind, title, subtitle, description_md,
  icon_name, accent_tone, layout_lane, order_index, linked_course_id, linked_chapter_id,
  click_behavior, resources_json, is_published
)
SELECT
  '50000000-0000-4000-8000-000000000001'::uuid,
  r.id,
  NULL,
  'Unit 1 · HTTP Foundations',
  'chapter',
  'Talking HTTP & Validation',
  'Chapter 1 · Free preview',
  E'Master raw HTTP methods, status code semantics (`200`, `201`, `400`, `409`), request body validation, and clean error contracts before touching frameworks.\n\n- Understand why invalid payloads must fail fast with `400`.\n- Build `GET /health`, `POST /payments`, and `GET /payments/:id` in memory.',
  'server',
  'primary',
  'auto',
  10,
  '30000000-0000-4000-8000-000000000301'::uuid,
  '31000000-0000-4000-8000-000000000001'::uuid,
  'inspector',
  '[{"label":"MDN HTTP Status Codes","url":"https://developer.mozilla.org/en-US/docs/Web/HTTP/Status","kind":"doc"},{"label":"Open Chapter 1 Challenge","url":"/chapter/31000000-0000-4000-8000-000000000001","kind":"practice"}]'::jsonb,
  true
FROM public.learning_routes r
WHERE r.slug = 'backend'
ON CONFLICT (id) DO NOTHING;

-- Branch topic off node 1 (roadmap.sh side topic)
INSERT INTO public.learning_route_nodes (
  id, route_id, parent_node_id, unit_label, node_kind, title, subtitle, description_md,
  icon_name, accent_tone, layout_lane, order_index, linked_course_id, linked_chapter_id,
  click_behavior, resources_json, is_published
)
SELECT
  '50000000-0000-4000-8000-000000000002'::uuid,
  r.id,
  '50000000-0000-4000-8000-000000000001'::uuid,
  'Unit 1 · HTTP Foundations',
  'roadmap_topic',
  'Integer Paise Money Representation',
  'Core Skill Topic',
  E'Why production payment backends store amounts as integer minor units (`amountPaise`) rather than floating-point numbers (`0.1 + 0.2 !== 0.3`).\n\n- Always validate positive safe integers (`Number.isSafeInteger(n) && n > 0`).\n- Reject string or decimal amounts at API boundaries.',
  'shield',
  'learn',
  'auto',
  20,
  '30000000-0000-4000-8000-000000000301'::uuid,
  '31000000-0000-4000-8000-000000000001'::uuid,
  'inspector',
  '[{"label":"Practice in Talking HTTP","url":"/chapter/31000000-0000-4000-8000-000000000001","kind":"practice"}]'::jsonb,
  true
FROM public.learning_routes r
WHERE r.slug = 'backend'
ON CONFLICT (id) DO NOTHING;

-- 2. Trunk: Relational Durability (links Ch 2)
INSERT INTO public.learning_route_nodes (
  id, route_id, parent_node_id, unit_label, node_kind, title, subtitle, description_md,
  icon_name, accent_tone, layout_lane, order_index, linked_course_id, linked_chapter_id,
  click_behavior, resources_json, is_published
)
SELECT
  '50000000-0000-4000-8000-000000000003'::uuid,
  r.id,
  NULL,
  'Unit 2 · PostgreSQL Durability',
  'chapter',
  'Keeping Data Across Restarts',
  'Chapter 2 · Persistence',
  E'Move state out of process RAM into PostgreSQL so payments survive container crashes and deploys.\n\n- Parameterize SQL queries (`$1`, `$2`) to eliminate SQL injection.\n- Design clean schemas with constraints enforced by the database.',
  'database',
  'primary',
  'auto',
  30,
  '30000000-0000-4000-8000-000000000301'::uuid,
  '31000000-0000-4000-8000-000000000002'::uuid,
  'inspector',
  '[{"label":"PostgreSQL Constraints Docs","url":"https://www.postgresql.org/docs/current/ddl-constraints.html","kind":"doc"}]'::jsonb,
  true
FROM public.learning_routes r
WHERE r.slug = 'backend'
ON CONFLICT (id) DO NOTHING;

-- Branch topic off node 3
INSERT INTO public.learning_route_nodes (
  id, route_id, parent_node_id, unit_label, node_kind, title, subtitle, description_md,
  icon_name, accent_tone, layout_lane, order_index, linked_course_id, linked_chapter_id,
  click_behavior, resources_json, is_published
)
SELECT
  '50000000-0000-4000-8000-000000000004'::uuid,
  r.id,
  '50000000-0000-4000-8000-000000000003'::uuid,
  'Unit 2 · PostgreSQL Durability',
  'roadmap_topic',
  'Connection Pooling & Cursor Pagination',
  'Systems Architecture',
  E'Avoid opening per-request TCP connections or running slow `OFFSET` queries on 15k+ ledger rows.\n\n- Reuse a `pg.Pool` cleanly across requests.\n- Index `(created_at DESC, id DESC)` for constant-time keyset pagination.',
  'layers',
  'reward',
  'auto',
  40,
  '30000000-0000-4000-8000-000000000301'::uuid,
  '31000000-0000-4000-8000-000000000002'::uuid,
  'inspector',
  '[]'::jsonb,
  true
FROM public.learning_routes r
WHERE r.slug = 'backend'
ON CONFLICT (id) DO NOTHING;

-- 3. Trunk: Safe Retries & Concurrency (links Ch 3)
INSERT INTO public.learning_route_nodes (
  id, route_id, parent_node_id, unit_label, node_kind, title, subtitle, description_md,
  icon_name, accent_tone, layout_lane, order_index, linked_course_id, linked_chapter_id,
  click_behavior, resources_json, is_published
)
SELECT
  '50000000-0000-4000-8000-000000000005'::uuid,
  r.id,
  NULL,
  'Unit 3 · Concurrency & Defense',
  'chapter',
  'Safe Retries & Idempotency',
  'Chapter 3 · Distributed systems',
  E'Why check-then-insert races under parallel requests, and how database `UNIQUE` constraints + request digest comparison (`409` on mismatch) guarantee at-most-once settlement.',
  'zap',
  'primary',
  'auto',
  50,
  '30000000-0000-4000-8000-000000000301'::uuid,
  '31000000-0000-4000-8000-000000000003'::uuid,
  'inspector',
  '[{"label":"Stripe Idempotency Pattern","url":"https://stripe.com/docs/api/idempotent_requests","kind":"doc"}]'::jsonb,
  true
FROM public.learning_routes r
WHERE r.slug = 'backend'
ON CONFLICT (id) DO NOTHING;

-- 4. Inline Milestone Project Node: Simulated Payments Build + Break Round 1
INSERT INTO public.learning_route_nodes (
  id, route_id, parent_node_id, unit_label, node_kind, title, subtitle, description_md,
  icon_name, accent_tone, layout_lane, order_index, linked_program_id, linked_stage_number,
  click_behavior, resources_json, is_published
)
SELECT
  '50000000-0000-4000-8000-000000000006'::uuid,
  r.id,
  NULL,
  'Unit 3 · Concurrency & Defense',
  'project',
  'Defend Version 1 Against Double-Charge Attacks',
  'Break Round 1 · Free Sandbox Lab',
  E'Launch your isolated Node + PostgreSQL container lab, verify Version 1 against all baseline stage tests, then watch simultaneous concurrent requests expose read-then-insert race conditions — and fix it atomically.',
  'hammer',
  'success',
  'center',
  60,
  COALESCE(r.project_program_id, '20000000-0000-4000-8000-000000000201'::uuid),
  4,
  'inspector',
  '[]'::jsonb,
  true
FROM public.learning_routes r
WHERE r.slug = 'backend'
ON CONFLICT (id) DO NOTHING;

  RETURN true;
END;
$seed$;

REVOKE ALL ON FUNCTION public.seed_forge_backend_route_map() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.seed_forge_backend_route_map() TO service_role;

SELECT public.seed_forge_backend_route_map();
