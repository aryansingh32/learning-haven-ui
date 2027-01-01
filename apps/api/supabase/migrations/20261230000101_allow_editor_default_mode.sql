-- Allow 'editor' as default_mode on apprenticeship_programs alongside traditional and vibe
ALTER TABLE public.apprenticeship_programs
  DROP CONSTRAINT IF EXISTS apprenticeship_programs_default_mode_check;

ALTER TABLE public.apprenticeship_programs
  ADD CONSTRAINT apprenticeship_programs_default_mode_check
  CHECK (default_mode IN ('traditional', 'vibe', 'editor'));
