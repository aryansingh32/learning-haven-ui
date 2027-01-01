-- =====================================================================
-- Migration: Forge V1 Routes, Versioned Challenges, Spellbook & Break Runner
-- =====================================================================

-- 1. Learning Routes (e.g., Backend Engineering [active], Frontend/DevOps/AI [coming_soon])
CREATE TABLE IF NOT EXISTS public.learning_routes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  subtitle text,
  description text,
  status text NOT NULL DEFAULT 'coming_soon'
    CHECK (status IN ('active', 'coming_soon')),
  project_program_id uuid REFERENCES public.apprenticeship_programs(id) ON DELETE SET NULL,
  free_chapters_count integer NOT NULL DEFAULT 3,
  free_break_rounds integer NOT NULL DEFAULT 1,
  estimated_hours integer NOT NULL DEFAULT 12,
  order_index integer NOT NULL DEFAULT 0,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_learning_routes_order ON public.learning_routes(order_index);

ALTER TABLE public.learning_routes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "learning routes public read" ON public.learning_routes;
CREATE POLICY "learning routes public read"
  ON public.learning_routes FOR SELECT USING (true);

DROP TRIGGER IF EXISTS learning_routes_updated_at ON public.learning_routes;
CREATE TRIGGER learning_routes_updated_at
  BEFORE UPDATE ON public.learning_routes
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- 2. Link courses -> routes cleanly
ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS route_id uuid REFERENCES public.learning_routes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS track_order integer NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_courses_route ON public.courses(route_id, track_order);

-- 3. Content versioning on chapters & steps
ALTER TABLE public.chapters
  ADD COLUMN IF NOT EXISTS content_version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS project_stage_id uuid REFERENCES public.build_stages(id) ON DELETE SET NULL;

ALTER TABLE public.steps
  ADD COLUMN IF NOT EXISTS step_version integer NOT NULL DEFAULT 1;

-- 4. Progress extensions on user_chapter_progress
ALTER TABLE public.user_chapter_progress
  ADD COLUMN IF NOT EXISTS content_version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS challenge_draft jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS challenge_passed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS challenge_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_run_category text,
  ADD COLUMN IF NOT EXISTS explain_answers jsonb;

-- 5. Unlockable Spellbook reference cards
CREATE TABLE IF NOT EXISTS public.spellbook_cards (
  slug text PRIMARY KEY,
  course_id uuid REFERENCES public.courses(id) ON DELETE CASCADE,
  chapter_number integer NOT NULL DEFAULT 1,
  title text NOT NULL,
  category text NOT NULL,
  summary_md text NOT NULL,
  code_snippet text,
  language text NOT NULL DEFAULT 'typescript',
  order_index integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_spellbook_unlocks (
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  card_slug text NOT NULL REFERENCES public.spellbook_cards(slug) ON DELETE CASCADE,
  unlocked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, card_slug)
);

ALTER TABLE public.spellbook_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_spellbook_unlocks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "spellbook cards public read" ON public.spellbook_cards;
CREATE POLICY "spellbook cards public read"
  ON public.spellbook_cards FOR SELECT USING (true);

DROP POLICY IF EXISTS "users read own spellbook unlocks" ON public.user_spellbook_unlocks;
CREATE POLICY "users read own spellbook unlocks"
  ON public.user_spellbook_unlocks FOR SELECT USING (auth.uid() = user_id);

-- 6. Build Haven Stages: break rounds, versions, starter files, server-only solutions
ALTER TABLE public.build_stages
  ADD COLUMN IF NOT EXISTS stage_version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS stage_kind text NOT NULL DEFAULT 'project_stage'
    CHECK (stage_kind IN ('project_stage', 'break_round')),
  ADD COLUMN IF NOT EXISTS access_tier text NOT NULL DEFAULT 'free'
    CHECK (access_tier IN ('free', 'paid')),
  ADD COLUMN IF NOT EXISTS starter_files jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS contract_markdown text,
  ADD COLUMN IF NOT EXISTS break_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS solution_files jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 7. Build Enrollments: editor mode, project_state state machine, saved drafts
ALTER TABLE public.build_enrollments
  DROP CONSTRAINT IF EXISTS build_enrollments_build_mode_check;

ALTER TABLE public.build_enrollments
  ADD CONSTRAINT build_enrollments_build_mode_check
  CHECK (build_mode IN ('traditional', 'vibe', 'editor'));

ALTER TABLE public.build_enrollments
  ADD COLUMN IF NOT EXISTS project_state text NOT NULL DEFAULT 'not_started'
    CHECK (project_state IN ('not_started', 'learning', 'version_1', 'breaking', 'fixed')),
  ADD COLUMN IF NOT EXISTS version_1_at timestamptz,
  ADD COLUMN IF NOT EXISTS fixed_at timestamptz,
  ADD COLUMN IF NOT EXISTS editor_draft jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS editor_draft_saved_at timestamptz;

-- Defense in depth: remove legacy client write RLS policies on build_enrollments & build_stage_results
DROP POLICY IF EXISTS "Users can insert own build enrollments" ON public.build_enrollments;
DROP POLICY IF EXISTS "users can insert own build enrollments" ON public.build_enrollments;
DROP POLICY IF EXISTS "Users can update own build enrollments" ON public.build_enrollments;
DROP POLICY IF EXISTS "users can update own build enrollments" ON public.build_enrollments;

-- 8. Build Stage Results: versioned attempts, failure categories, real runner metrics, explain/solution audit
ALTER TABLE public.build_stage_results
  ADD COLUMN IF NOT EXISTS stage_version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS is_quick_run boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS solution_viewed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS failure_category text
    CHECK (failure_category IS NULL OR failure_category IN ('test_failed', 'compile_error', 'timed_out', 'out_of_memory', 'platform_error')),
  ADD COLUMN IF NOT EXISTS run_metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS explain_answers jsonb,
  ADD COLUMN IF NOT EXISTS submitted_files jsonb;

DROP POLICY IF EXISTS "users can insert own build results" ON public.build_stage_results;
DROP POLICY IF EXISTS "users can update own build results" ON public.build_stage_results;

-- 9. Update atomic streak RPC to normalize on Asia/Kolkata timezone (matches IST XP caps)
CREATE OR REPLACE FUNCTION public.update_streak(p_user_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_last_active   DATE;
  v_streak        INTEGER;
  v_longest       INTEGER;
  v_today         DATE := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_diff_days     INTEGER;
  v_new_streak    INTEGER;
BEGIN
  SELECT last_active_date::date, GREATEST(COALESCE(streak, 0), COALESCE(streak_count, 0)), COALESCE(longest_streak, 0)
  INTO v_last_active, v_streak, v_longest
  FROM public.users
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  IF v_last_active IS NULL THEN
    v_new_streak := 1;
  ELSE
    v_diff_days := v_today - v_last_active;
    IF v_diff_days = 0 THEN
      v_new_streak := v_streak;
    ELSIF v_diff_days = 1 THEN
      v_new_streak := v_streak + 1;
    ELSE
      v_new_streak := 1;
    END IF;
  END IF;

  UPDATE public.users
  SET last_active_date = v_today,
      streak = v_new_streak,
      streak_count = v_new_streak,
      longest_streak = GREATEST(v_longest, v_new_streak)
  WHERE id = p_user_id;

  RETURN v_new_streak;
END;
$$;

-- 10. Atomic skip token decrement RPC (prevents race condition double-spend)
CREATE OR REPLACE FUNCTION public.consume_skip_token(p_user_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_remaining INTEGER;
BEGIN
  UPDATE public.users
  SET skip_tokens_remaining = skip_tokens_remaining - 1,
      updated_at = now()
  WHERE id = p_user_id
    AND COALESCE(skip_tokens_remaining, 0) > 0
  RETURNING skip_tokens_remaining INTO v_remaining;

  IF NOT FOUND THEN
    RETURN -1;
  END IF;

  RETURN v_remaining;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_skip_token(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_skip_token(UUID) TO service_role;
