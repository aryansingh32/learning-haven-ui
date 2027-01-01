-- Forge Dynamic Route Presentation, UI Behavior Config, and Multi-Project Mapping
-- Ensures zero hardcoded route copy, disclaimers, CTA labels, or project assignments on the frontend;
-- everything is persisted in Postgres and manageable via the Admin Panel.

ALTER TABLE public.learning_routes
  ADD COLUMN IF NOT EXISTS badge_label TEXT,
  ADD COLUMN IF NOT EXISTS overview_heading TEXT,
  ADD COLUMN IF NOT EXISTS overview_summary TEXT,
  ADD COLUMN IF NOT EXISTS projects_heading TEXT,
  ADD COLUMN IF NOT EXISTS projects_summary TEXT,
  ADD COLUMN IF NOT EXISTS primary_cta_label TEXT,
  ADD COLUMN IF NOT EXISTS continue_cta_label TEXT,
  ADD COLUMN IF NOT EXISTS projects_cta_label TEXT,
  ADD COLUMN IF NOT EXISTS safety_disclaimer TEXT,
  ADD COLUMN IF NOT EXISTS ui_config JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS public.learning_route_projects (
  route_id UUID NOT NULL REFERENCES public.learning_routes(id) ON DELETE CASCADE,
  program_id UUID NOT NULL REFERENCES public.apprenticeship_programs(id) ON DELETE CASCADE,
  order_index INT NOT NULL DEFAULT 1,
  is_primary BOOLEAN NOT NULL DEFAULT false,
  recommended_after_course_order INT,
  custom_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (route_id, program_id)
);

CREATE INDEX IF NOT EXISTS idx_learning_route_projects_order
  ON public.learning_route_projects (route_id, order_index);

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
