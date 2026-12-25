-- =============================================
-- Build Haven: Security & Review Status Fixes
-- Additive, idempotent migration (do not apply blindly without review).
-- =============================================

-- 1. Restrict direct PostgREST reads on build_stages so test_command,
--    docker_test_image, expected_exit_code, success_criteria,
--    randomization_config, and non-public acceptance_contract journeys/steps
--    are only accessible via service_role / backend API projections (and admins).
drop policy if exists "build stages public read" on public.build_stages;
drop policy if exists "Anyone can read active build stages" on public.build_stages;

-- 2. Allow 'pending_review' status on build_stage_results so vibe-mode
--    github_push submissions awaiting manual review are persisted accurately
--    instead of being coerced to 'failed'.
alter table public.build_stage_results
  drop constraint if exists build_stage_results_status_check;

alter table public.build_stage_results
  add constraint build_stage_results_status_check
  check (status in ('pending', 'running', 'passed', 'failed', 'pending_review'));
