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

-- Banner and node content is seeded by public.seed_forge_backend_route_map()
-- (20270101000100). Inserting it here failed with a foreign key violation when the
-- 'backend' route existed without the course and chapters the nodes link to.
