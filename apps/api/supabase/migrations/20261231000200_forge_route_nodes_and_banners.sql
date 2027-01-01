-- Interactive Duolingo + roadmap.sh Route Nodes, Route Banners, and Per-User Topic Progress
-- Makes all stepping-path elements, topic nodes, banners, links, and view defaults 100% database-driven
-- and editable via Admin Panel.

CREATE TABLE IF NOT EXISTS public.learning_route_banners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  route_id UUID NOT NULL REFERENCES public.learning_routes(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT,
  badge_label TEXT,
  tone TEXT NOT NULL DEFAULT 'info' CHECK (tone IN ('info', 'reward', 'success', 'warning')),
  placement TEXT NOT NULL DEFAULT 'top' CHECK (placement IN ('top', 'between_sections', 'before_projects')),
  cta_label TEXT,
  cta_action_type TEXT NOT NULL DEFAULT 'none' CHECK (cta_action_type IN ('none', 'course', 'chapter', 'project', 'roadmap_node', 'tab_projects', 'url')),
  cta_target TEXT,
  order_index INT NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_learning_route_banners_route
  ON public.learning_route_banners (route_id, order_index);

CREATE TABLE IF NOT EXISTS public.learning_route_nodes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  route_id UUID NOT NULL REFERENCES public.learning_routes(id) ON DELETE CASCADE,
  parent_node_id UUID REFERENCES public.learning_route_nodes(id) ON DELETE SET NULL,
  unit_label TEXT,
  node_kind TEXT NOT NULL DEFAULT 'roadmap_topic' CHECK (
    node_kind IN ('chapter', 'course', 'project', 'roadmap_topic', 'banner', 'custom')
  ),
  title TEXT NOT NULL,
  subtitle TEXT,
  description_md TEXT,
  icon_name TEXT NOT NULL DEFAULT 'sparkles',
  accent_tone TEXT NOT NULL DEFAULT 'primary',
  layout_lane TEXT NOT NULL DEFAULT 'auto' CHECK (layout_lane IN ('auto', 'left', 'center', 'right')),
  order_index INT NOT NULL DEFAULT 1,
  linked_course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  linked_chapter_id UUID REFERENCES public.chapters(id) ON DELETE SET NULL,
  linked_program_id UUID REFERENCES public.apprenticeship_programs(id) ON DELETE SET NULL,
  linked_stage_number INT,
  custom_url TEXT,
  click_behavior TEXT NOT NULL DEFAULT 'inspector' CHECK (click_behavior IN ('inspector', 'navigate')),
  resources_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_published BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_learning_route_nodes_route_order
  ON public.learning_route_nodes (route_id, order_index);

CREATE TABLE IF NOT EXISTS public.user_route_node_progress (
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  node_id UUID NOT NULL REFERENCES public.learning_route_nodes(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'completed')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, node_id)
);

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
