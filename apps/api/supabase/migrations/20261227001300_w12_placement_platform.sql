-- =============================================================================
-- W12 — Placement Templates (Original Content Only), Drives v2, Interviews,
--       Immutable Placement History, Readiness Profiles & History
-- Migration: 20261227001300_w12_placement_platform.sql
--
-- Checklist IDs:
--   A3.01-A3.08, K1.01-K1.08, K2.01-K2.05, K2.07-K2.09, K2.11, K2.12,
--   K3.01-K3.09, K3.11, K4.01-K4.09
--
-- Original-content & honesty invariants:
--   * All platform blueprints are 100% original Forge patterns with
--     is_official = false (enforced via CHECK constraint) and an explicit
--     "Original Forge blueprint — NOT official company material" disclaimer.
--   * Never fabricate placement rates, official endorsements, or unmeasured
--     readiness scores (null means "not yet measured").
--   * Strict RLS (to authenticated, (select auth.uid())), FK indexes,
--     composite same-org FKs & triggers, immutable ledgers via
--     campus.block_mutation(), audit logging via campus.audit_row().
--   * DO NOT apply to any live/Supabase DB without explicit approval.
-- =============================================================================

-- ── 1. Placement Templates (8 original platform blueprints + org custom) ─────
create table if not exists campus.placement_templates (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid references campus.organizations(id) on delete cascade,
  slug             text not null check (slug ~ '^[a-z0-9][a-z0-9-]{1,79}$'),
  name             text not null check (length(btrim(name)) between 1 and 140),
  style_family     text not null check (style_family in (
                     'tcs_nqt_style',
                     'infosys_style',
                     'wipro_style',
                     'cognizant_style',
                     'accenture_style',
                     'product_company',
                     'service_company',
                     'custom_employer'
                   )),
  is_official      boolean not null default false check (is_official = false),
  sections         jsonb not null default '[]'::jsonb check (jsonb_typeof(sections) = 'array'),
  duration_minutes integer not null check (duration_minutes between 10 and 600),
  disclaimer       text not null default 'Original Forge blueprint — NOT official company material'
                   check (
                     length(btrim(disclaimer)) between 10 and 500
                     and position('NOT official' in disclaimer) > 0
                   ),
  description      text check (description is null or length(description) <= 2000),
  created_by       uuid references public.users(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create unique index if not exists uq_placement_templates_platform_slug
  on campus.placement_templates (slug)
  where org_id is null;

create unique index if not exists uq_placement_templates_org_slug
  on campus.placement_templates (org_id, slug)
  where org_id is not null;

create index if not exists idx_placement_templates_org
  on campus.placement_templates (org_id, created_at desc)
  where org_id is not null;

create index if not exists idx_placement_templates_style
  on campus.placement_templates (style_family);

create index if not exists idx_placement_templates_created_by
  on campus.placement_templates (created_by)
  where created_by is not null;

drop trigger if exists trg_placement_templates_updated_at on campus.placement_templates;
create trigger trg_placement_templates_updated_at
  before update on campus.placement_templates
  for each row execute function public.update_updated_at();

drop trigger if exists audit_row on campus.placement_templates;
create trigger audit_row
  after insert or update or delete on campus.placement_templates
  for each row execute function campus.audit_row();

alter table campus.placement_templates enable row level security;
alter table campus.placement_templates force row level security;

revoke all on campus.placement_templates from public, anon, authenticated;
grant select, insert, update, delete on campus.placement_templates to authenticated;
grant all on campus.placement_templates to service_role;

drop policy if exists placement_templates_select on campus.placement_templates;
create policy placement_templates_select on campus.placement_templates
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      org_id is null
      or campus.has_org_permission(org_id, 'placements.manage')
      or campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'reports.view')
    )
  );

drop policy if exists placement_templates_insert on campus.placement_templates;
create policy placement_templates_insert on campus.placement_templates
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and org_id is not null
    and (
      campus.has_org_permission(org_id, 'placements.manage')
      or campus.has_org_permission(org_id, 'assessments.create')
    )
  );

drop policy if exists placement_templates_update on campus.placement_templates;
create policy placement_templates_update on campus.placement_templates
  for update to authenticated
  using (
    (select auth.uid()) is not null
    and org_id is not null
    and (
      campus.has_org_permission(org_id, 'placements.manage')
      or campus.has_org_permission(org_id, 'assessments.create')
    )
  )
  with check (
    (select auth.uid()) is not null
    and org_id is not null
    and (
      campus.has_org_permission(org_id, 'placements.manage')
      or campus.has_org_permission(org_id, 'assessments.create')
    )
  );

drop policy if exists placement_templates_delete on campus.placement_templates;
create policy placement_templates_delete on campus.placement_templates
  for delete to authenticated
  using (
    (select auth.uid()) is not null
    and org_id is not null
    and (
      campus.has_org_permission(org_id, 'placements.manage')
      or campus.has_org_permission(org_id, 'assessments.create')
    )
  );

-- Seed 8 ORIGINAL Forge blueprints (org_id is null, is_official = false)
insert into campus.placement_templates (org_id, slug, name, style_family, is_official, duration_minutes, disclaimer, description, sections)
values
  (
    null,
    'forge-tcs-nqt-style',
    'National Qualifier Style Assessment (Original)',
    'tcs_nqt_style',
    false,
    180,
    'Original Forge blueprint — NOT official company material',
    'Original multi-section aptitude, programming fundamentals, and coding readiness blueprint modeled after broad national hiring patterns.',
    '[
      {"key":"numerical","label":"Quantitative Aptitude","category":"quantitative","durationMinutes":25,"questionCount":20,"marksPerQuestion":1,"negativeMarks":0,"description":"Number systems, percentages, ratios, probability, and combinatorics."},
      {"key":"verbal","label":"Verbal Ability","category":"verbal","durationMinutes":25,"questionCount":25,"marksPerQuestion":1,"negativeMarks":0,"description":"Reading comprehension, grammar precision, and contextual usage."},
      {"key":"reasoning","label":"Logical Reasoning","category":"logical","durationMinutes":25,"questionCount":20,"marksPerQuestion":1,"negativeMarks":0,"description":"Arrangements, syllogisms, deduction, and visual-pattern logic."},
      {"key":"data_interp","label":"Data Interpretation","category":"data_interpretation","durationMinutes":20,"questionCount":10,"marksPerQuestion":2,"negativeMarks":0,"description":"Tables, charts, and comparative growth calculations."},
      {"key":"prog_fund","label":"Programming Fundamentals","category":"programming_fundamentals","durationMinutes":25,"questionCount":15,"marksPerQuestion":1,"negativeMarks":0,"description":"Dry runs, recursion basics, complexity, and memory concepts."},
      {"key":"dsa_coding","label":"DSA Coding Challenge","category":"dsa_coding","durationMinutes":60,"questionCount":2,"marksPerQuestion":20,"negativeMarks":0,"description":"Two original algorithmic coding problems covering arrays, strings, and hash maps."}
    ]'::jsonb
  ),
  (
    null,
    'forge-infosys-style',
    'Systems Engineer Style Assessment (Original)',
    'infosys_style',
    false,
    140,
    'Original Forge blueprint — NOT official company material',
    'Original reasoning, technical fundamentals, SQL, and coding practice blueprint for generalist software engineering campus drives.',
    '[
      {"key":"logical","label":"Logical Reasoning","category":"logical","durationMinutes":25,"questionCount":15,"marksPerQuestion":1,"negativeMarks":0,"description":"Deductive puzzles, seating logic, and critical inference."},
      {"key":"quantitative","label":"Quantitative Aptitude","category":"quantitative","durationMinutes":30,"questionCount":15,"marksPerQuestion":1,"negativeMarks":0,"description":"Time-speed-distance, mixtures, permutations, and basic calculus intuition."},
      {"key":"verbal","label":"Verbal Ability","category":"verbal","durationMinutes":20,"questionCount":20,"marksPerQuestion":1,"negativeMarks":0,"description":"Passage synthesis, sentence correction, and tone identification."},
      {"key":"sql_theory","label":"SQL & Relational Theory","category":"sql_theory","durationMinutes":15,"questionCount":10,"marksPerQuestion":1,"negativeMarks":0,"description":"Joins, grouping, normalization, indexing, and transaction properties."},
      {"key":"dsa_coding","label":"Coding Round","category":"dsa_coding","durationMinutes":50,"questionCount":2,"marksPerQuestion":15,"negativeMarks":0,"description":"Two original structured coding tasks emphasizing edge-case handling."}
    ]'::jsonb
  ),
  (
    null,
    'forge-wipro-style',
    'Project Engineer Style Assessment (Original)',
    'wipro_style',
    false,
    130,
    'Original Forge blueprint — NOT official company material',
    'Original blended aptitude, written essay, communication, and foundational coding assessment structure.',
    '[
      {"key":"quantitative","label":"Quantitative Aptitude","category":"quantitative","durationMinutes":20,"questionCount":16,"marksPerQuestion":1,"negativeMarks":0,"description":"Arithmetic fluency, probability, and algebraic problem solving."},
      {"key":"logical","label":"Logical Reasoning","category":"logical","durationMinutes":20,"questionCount":14,"marksPerQuestion":1,"negativeMarks":0,"description":"Coding-decoding, sequences, blood relations, and data sufficiency."},
      {"key":"verbal","label":"Verbal Ability","category":"verbal","durationMinutes":20,"questionCount":20,"marksPerQuestion":1,"negativeMarks":0,"description":"Vocabulary in context, error spotting, and summary evaluation."},
      {"key":"essay","label":"Written Essay","category":"essay","durationMinutes":20,"questionCount":1,"marksPerQuestion":10,"negativeMarks":0,"description":"One concise structured argument or technology reflection prompt."},
      {"key":"dsa_coding","label":"Programming Practice","category":"dsa_coding","durationMinutes":50,"questionCount":2,"marksPerQuestion":15,"negativeMarks":0,"description":"Two original implementation problems using standard data structures."}
    ]'::jsonb
  ),
  (
    null,
    'forge-cognizant-style',
    'GenC Style Technical Assessment (Original)',
    'cognizant_style',
    false,
    145,
    'Original Forge blueprint — NOT official company material',
    'Original balanced blueprint combining quantitative logic, technical MCQs, SQL concepts, communication, and coding.',
    '[
      {"key":"quantitative","label":"Quantitative Aptitude","category":"quantitative","durationMinutes":25,"questionCount":20,"marksPerQuestion":1,"negativeMarks":0,"description":"Ratios, interest, geometry basics, and quantitative comparisons."},
      {"key":"logical","label":"Logical Reasoning","category":"logical","durationMinutes":20,"questionCount":15,"marksPerQuestion":1,"negativeMarks":0,"description":"Flowchart logic, pattern matrices, and statement conclusions."},
      {"key":"technical_mcq","label":"Technical MCQs","category":"technical_mcq","durationMinutes":20,"questionCount":20,"marksPerQuestion":1,"negativeMarks":0,"description":"Core OOP, web fundamentals, HTTP, and debugging scenarios."},
      {"key":"sql_theory","label":"SQL & DBMS","category":"sql_theory","durationMinutes":15,"questionCount":10,"marksPerQuestion":1,"negativeMarks":0,"description":"Queries, window functions, constraints, and schema design basics."},
      {"key":"communication","label":"Communication Readiness","category":"communication","durationMinutes":20,"questionCount":10,"marksPerQuestion":1,"negativeMarks":0,"description":"Workplace clarity, email tone, and concise spoken-response rubrics."},
      {"key":"dsa_coding","label":"Applied Coding","category":"dsa_coding","durationMinutes":45,"questionCount":2,"marksPerQuestion":15,"negativeMarks":0,"description":"Two original hands-on problems in the candidate''s chosen language."}
    ]'::jsonb
  ),
  (
    null,
    'forge-accenture-style',
    'Cognitive & Technical Style Assessment (Original)',
    'accenture_style',
    false,
    135,
    'Original Forge blueprint — NOT official company material',
    'Original cognitive reasoning, core CS fundamentals, technical MCQ, communication, and coding blueprint.',
    '[
      {"key":"verbal","label":"Verbal Ability","category":"verbal","durationMinutes":15,"questionCount":15,"marksPerQuestion":1,"negativeMarks":0,"description":"Reading logic, coherence, and precise business phrasing."},
      {"key":"logical","label":"Logical Reasoning","category":"logical","durationMinutes":20,"questionCount":15,"marksPerQuestion":1,"negativeMarks":0,"description":"Abstract sequences, scheduling puzzles, and rule deduction."},
      {"key":"cs_fundamentals","label":"CS Fundamentals","category":"cs_fundamentals","durationMinutes":20,"questionCount":20,"marksPerQuestion":1,"negativeMarks":0,"description":"Operating systems, networking, memory hierarchy, and cloud basics."},
      {"key":"technical_mcq","label":"Pseudocode & Technical MCQ","category":"technical_mcq","durationMinutes":20,"questionCount":18,"marksPerQuestion":1,"negativeMarks":0,"description":"Pseudocode tracing, bitwise logic, and modular design choices."},
      {"key":"communication","label":"Communication Evaluation","category":"communication","durationMinutes":15,"questionCount":6,"marksPerQuestion":2,"negativeMarks":0,"description":"Structured response prompts assessing articulation and structure."},
      {"key":"dsa_coding","label":"Coding Round","category":"dsa_coding","durationMinutes":45,"questionCount":2,"marksPerQuestion":15,"negativeMarks":0,"description":"Two original algorithmic tasks rated on correctness and complexity."}
    ]'::jsonb
  ),
  (
    null,
    'forge-product-company',
    'Product Engineering Loop Blueprint (Original)',
    'product_company',
    false,
    180,
    'Original Forge blueprint — NOT official company material',
    'Original problem-solving blueprint focused on algorithmic depth, computer science internals, SQL, and technical interview evaluation.',
    '[
      {"key":"cs_fundamentals","label":"CS Fundamentals","category":"cs_fundamentals","durationMinutes":25,"questionCount":20,"marksPerQuestion":1,"negativeMarks":0.25,"description":"Concurrency, virtual memory, TCP/HTTP, indexing, and distributed basics."},
      {"key":"sql_theory","label":"SQL & Data Modeling","category":"sql_theory","durationMinutes":20,"questionCount":10,"marksPerQuestion":2,"negativeMarks":0,"description":"Complex joins, CTEs, query plans, and isolation levels."},
      {"key":"dsa_coding","label":"DSA Coding (Medium-Hard)","category":"dsa_coding","durationMinutes":90,"questionCount":3,"marksPerQuestion":25,"negativeMarks":0,"description":"Three original problems covering graphs, dynamic programming, and greedy proofs."},
      {"key":"technical_interview","label":"Technical Interview Rubric","category":"technical_interview","durationMinutes":45,"questionCount":4,"marksPerQuestion":10,"negativeMarks":0,"description":"Structured rubric for problem decomposition, trade-offs, and debugging."}
    ]'::jsonb
  ),
  (
    null,
    'forge-service-company',
    'IT Services Campus Blueprint (Original)',
    'service_company',
    false,
    120,
    'Original Forge blueprint — NOT official company material',
    'Original foundational placement readiness template covering aptitude, data interpretation, programming basics, and written clarity.',
    '[
      {"key":"quantitative","label":"Quantitative Aptitude","category":"quantitative","durationMinutes":25,"questionCount":20,"marksPerQuestion":1,"negativeMarks":0,"description":"Core arithmetic, percentages, profit-loss, and probability."},
      {"key":"logical","label":"Logical Reasoning","category":"logical","durationMinutes":20,"questionCount":15,"marksPerQuestion":1,"negativeMarks":0,"description":"Series, analogies, direction sense, and seating logic."},
      {"key":"data_interpretation","label":"Data Interpretation","category":"data_interpretation","durationMinutes":15,"questionCount":10,"marksPerQuestion":1,"negativeMarks":0,"description":"Bar charts, pie breakdowns, and comparative ratios."},
      {"key":"verbal","label":"Verbal Ability","category":"verbal","durationMinutes":15,"questionCount":15,"marksPerQuestion":1,"negativeMarks":0,"description":"Comprehension and grammar precision."},
      {"key":"programming_fundamentals","label":"Programming Fundamentals","category":"programming_fundamentals","durationMinutes":25,"questionCount":15,"marksPerQuestion":1,"negativeMarks":0,"description":"Control flow, arrays, functions, and basic OOP."},
      {"key":"essay","label":"Short Written Response","category":"essay","durationMinutes":20,"questionCount":1,"marksPerQuestion":10,"negativeMarks":0,"description":"One concise problem-analysis essay prompt."}
    ]'::jsonb
  ),
  (
    null,
    'forge-custom-employer',
    'Custom Employer Blueprint Starter (Original)',
    'custom_employer',
    false,
    120,
    'Original Forge blueprint — NOT official company material',
    'Original flexible starter blueprint for colleges tailoring a drive to a visiting employer''s syllabus and interview rubric.',
    '[
      {"key":"quantitative","label":"Aptitude & Quantitative","category":"quantitative","durationMinutes":20,"questionCount":15,"marksPerQuestion":1,"negativeMarks":0,"description":"Customizable quantitative and analytical screen."},
      {"key":"technical_mcq","label":"Role Technical MCQ","category":"technical_mcq","durationMinutes":25,"questionCount":20,"marksPerQuestion":1,"negativeMarks":0,"description":"Domain-specific multiple-choice screening questions."},
      {"key":"dsa_coding","label":"Practical Coding","category":"dsa_coding","durationMinutes":45,"questionCount":2,"marksPerQuestion":20,"negativeMarks":0,"description":"Original hands-on coding tasks scoped to the role."},
      {"key":"technical_interview","label":"Structured Interview","category":"technical_interview","durationMinutes":30,"questionCount":3,"marksPerQuestion":10,"negativeMarks":0,"description":"Panel scoring rubric across fundamentals, communication, and ownership."}
    ]'::jsonb
  )
on conflict (slug) where org_id is null do nothing;

-- ── 2. Drive Rounds v2 (K2.01-K2.05) ─────────────────────────────────────────
create table if not exists campus.drive_rounds_v2 (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references campus.organizations(id) on delete cascade,
  drive_id       uuid not null,
  round_number   integer not null check (round_number between 1 and 50),
  name           text not null check (length(btrim(name)) between 1 and 120),
  kind           text not null check (kind in (
                   'pre_screen', 'aptitude', 'coding', 'technical', 'communication', 'hr', 'interview'
                 )),
  assignment_id  uuid,
  cutoff_percent numeric(5,2) check (cutoff_percent is null or (cutoff_percent >= 0 and cutoff_percent <= 100)),
  scheduled_at   timestamptz,
  created_at     timestamptz not null default now(),
  unique (id, org_id),
  unique (id, org_id, drive_id),
  unique (drive_id, round_number),
  foreign key (drive_id, org_id) references campus.placement_drives(id, org_id) on delete cascade,
  foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete set null (assignment_id)
);

create index if not exists idx_drive_rounds_v2_org_drive
  on campus.drive_rounds_v2 (org_id, drive_id, round_number);

create index if not exists idx_drive_rounds_v2_assignment
  on campus.drive_rounds_v2 (assignment_id, org_id)
  where assignment_id is not null;

drop trigger if exists audit_row on campus.drive_rounds_v2;
create trigger audit_row
  after insert or update or delete on campus.drive_rounds_v2
  for each row execute function campus.audit_row();

alter table campus.drive_rounds_v2 enable row level security;
alter table campus.drive_rounds_v2 force row level security;

revoke all on campus.drive_rounds_v2 from public, anon, authenticated;
grant select, insert, update, delete on campus.drive_rounds_v2 to authenticated;
grant all on campus.drive_rounds_v2 to service_role;

drop policy if exists drive_rounds_v2_staff_select on campus.drive_rounds_v2;
create policy drive_rounds_v2_staff_select on campus.drive_rounds_v2
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'placements.manage')
      or campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'assessments.grade')
    )
  );

drop policy if exists drive_rounds_v2_student_select on campus.drive_rounds_v2;
create policy drive_rounds_v2_student_select on campus.drive_rounds_v2
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and exists (
      select 1 from campus.placement_drives d
       where d.id = drive_rounds_v2.drive_id
         and d.org_id = drive_rounds_v2.org_id
         and d.status in ('open', 'closed')
         and campus.is_drive_eligible(d.id)
    )
  );

drop policy if exists drive_rounds_v2_write on campus.drive_rounds_v2;
create policy drive_rounds_v2_write on campus.drive_rounds_v2
  for all to authenticated
  using (
    (select auth.uid()) is not null
    and campus.has_org_permission(org_id, 'placements.manage')
  )
  with check (
    (select auth.uid()) is not null
    and campus.has_org_permission(org_id, 'placements.manage')
  );

-- ── 3. Drive Round Scores (K2.07-K2.09) ──────────────────────────────────────
create table if not exists campus.drive_round_scores (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references campus.organizations(id) on delete cascade,
  drive_id     uuid not null,
  round_id     uuid not null,
  student_id   uuid not null references public.users(id) on delete restrict,
  score        numeric(8,2) not null default 0 check (score >= 0),
  max_score    numeric(8,2) not null check (max_score > 0),
  percent      numeric(5,2) not null check (percent >= 0 and percent <= 100),
  outcome      text not null default 'pending' check (outcome in (
                 'pending', 'shortlisted', 'passed', 'rejected', 'absent', 'selected'
               )),
  notes        text check (notes is null or length(notes) <= 2000),
  evaluated_by uuid references public.users(id) on delete set null,
  updated_at   timestamptz not null default now(),
  check (score <= max_score),
  unique (round_id, student_id),
  foreign key (drive_id, org_id) references campus.placement_drives(id, org_id) on delete cascade,
  foreign key (round_id, org_id, drive_id) references campus.drive_rounds_v2(id, org_id, drive_id) on delete cascade,
  foreign key (org_id, student_id) references campus.org_memberships(org_id, user_id) on delete restrict
);

create index if not exists idx_drive_round_scores_org_drive
  on campus.drive_round_scores (org_id, drive_id, round_id);

create index if not exists idx_drive_round_scores_round_ref
  on campus.drive_round_scores (round_id, org_id, drive_id);

create index if not exists idx_drive_round_scores_student
  on campus.drive_round_scores (org_id, student_id);

create index if not exists idx_drive_round_scores_evaluator
  on campus.drive_round_scores (evaluated_by)
  where evaluated_by is not null;

create or replace function campus.compute_drive_round_score_percent()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.max_score is null or new.max_score <= 0 then
    raise exception 'max_score must be greater than zero' using errcode = 'check_violation';
  end if;
  if new.score > new.max_score then
    raise exception 'score cannot exceed max_score' using errcode = 'check_violation';
  end if;
  new.percent := least(100::numeric, greatest(0::numeric, round((new.score / new.max_score) * 100, 2)));
  new.updated_at := now();
  return new;
end $$;

revoke all on function campus.compute_drive_round_score_percent() from public, anon, authenticated;

drop trigger if exists trg_drive_round_scores_percent on campus.drive_round_scores;
create trigger trg_drive_round_scores_percent
  before insert or update on campus.drive_round_scores
  for each row execute function campus.compute_drive_round_score_percent();

drop trigger if exists audit_row on campus.drive_round_scores;
create trigger audit_row
  after insert or update or delete on campus.drive_round_scores
  for each row execute function campus.audit_row();

alter table campus.drive_round_scores enable row level security;
alter table campus.drive_round_scores force row level security;

revoke all on campus.drive_round_scores from public, anon, authenticated;
grant select, insert, update, delete on campus.drive_round_scores to authenticated;
grant all on campus.drive_round_scores to service_role;

drop policy if exists drive_round_scores_staff_select on campus.drive_round_scores;
create policy drive_round_scores_staff_select on campus.drive_round_scores
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'placements.manage')
      or campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'assessments.grade')
    )
  );

drop policy if exists drive_round_scores_student_select on campus.drive_round_scores;
create policy drive_round_scores_student_select on campus.drive_round_scores
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and student_id = (select auth.uid())
  );

drop policy if exists drive_round_scores_insert on campus.drive_round_scores;
create policy drive_round_scores_insert on campus.drive_round_scores
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'placements.manage')
      or campus.has_org_permission(org_id, 'assessments.grade')
    )
  );

drop policy if exists drive_round_scores_update on campus.drive_round_scores;
create policy drive_round_scores_update on campus.drive_round_scores
  for update to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'placements.manage')
      or campus.has_org_permission(org_id, 'assessments.grade')
    )
  )
  with check (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'placements.manage')
      or campus.has_org_permission(org_id, 'assessments.grade')
    )
  );

drop policy if exists drive_round_scores_delete on campus.drive_round_scores;
create policy drive_round_scores_delete on campus.drive_round_scores
  for delete to authenticated
  using (
    (select auth.uid()) is not null
    and campus.has_org_permission(org_id, 'placements.manage')
  );

-- ── 4. Drive Interviews (K2.11, K2.12, K3.01-K3.04) ──────────────────────────
create table if not exists campus.drive_interviews (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references campus.organizations(id) on delete cascade,
  drive_id         uuid not null,
  round_id         uuid,
  student_id       uuid not null references public.users(id) on delete restrict,
  interviewer_id   uuid references public.users(id) on delete set null,
  scheduled_at     timestamptz not null,
  duration_minutes integer not null default 30 check (duration_minutes between 5 and 240),
  location_or_link text check (location_or_link is null or length(location_or_link) <= 500),
  outcome          text not null default 'scheduled' check (outcome in (
                     'scheduled', 'completed', 'no_show', 'selected', 'hold', 'rejected'
                   )),
  score            numeric(5,2) check (score is null or (score >= 0 and score <= 100)),
  feedback         text check (feedback is null or length(feedback) <= 4000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (drive_id, org_id) references campus.placement_drives(id, org_id) on delete cascade,
  foreign key (round_id, org_id, drive_id) references campus.drive_rounds_v2(id, org_id, drive_id) on delete set null (round_id),
  foreign key (org_id, student_id) references campus.org_memberships(org_id, user_id) on delete restrict
);

create index if not exists idx_drive_interviews_org_drive_sched
  on campus.drive_interviews (org_id, drive_id, scheduled_at);

create index if not exists idx_drive_interviews_round
  on campus.drive_interviews (round_id, org_id, drive_id)
  where round_id is not null;

create index if not exists idx_drive_interviews_student
  on campus.drive_interviews (org_id, student_id, scheduled_at desc);

create index if not exists idx_drive_interviews_interviewer
  on campus.drive_interviews (interviewer_id, org_id)
  where interviewer_id is not null;

create or replace function campus.check_drive_interview_interviewer_org()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.interviewer_id is not null and not exists (
    select 1 from campus.org_memberships m
     where m.org_id = new.org_id
       and m.user_id = new.interviewer_id
  ) then
    raise exception 'Interviewer must belong to the same organization'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

revoke all on function campus.check_drive_interview_interviewer_org() from public, anon, authenticated;

drop trigger if exists trg_drive_interviews_interviewer_org on campus.drive_interviews;
create trigger trg_drive_interviews_interviewer_org
  before insert or update of org_id, interviewer_id on campus.drive_interviews
  for each row execute function campus.check_drive_interview_interviewer_org();

drop trigger if exists trg_drive_interviews_updated_at on campus.drive_interviews;
create trigger trg_drive_interviews_updated_at
  before update on campus.drive_interviews
  for each row execute function public.update_updated_at();

drop trigger if exists audit_row on campus.drive_interviews;
create trigger audit_row
  after insert or update or delete on campus.drive_interviews
  for each row execute function campus.audit_row();

alter table campus.drive_interviews enable row level security;
alter table campus.drive_interviews force row level security;

revoke all on campus.drive_interviews from public, anon, authenticated;
grant select, insert, update, delete on campus.drive_interviews to authenticated;
grant all on campus.drive_interviews to service_role;

drop policy if exists drive_interviews_staff_select on campus.drive_interviews;
create policy drive_interviews_staff_select on campus.drive_interviews
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'placements.manage')
      or campus.has_org_permission(org_id, 'reports.view')
      or interviewer_id = (select auth.uid())
    )
  );

drop policy if exists drive_interviews_student_select on campus.drive_interviews;
create policy drive_interviews_student_select on campus.drive_interviews
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and student_id = (select auth.uid())
  );

drop policy if exists drive_interviews_insert on campus.drive_interviews;
create policy drive_interviews_insert on campus.drive_interviews
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and campus.has_org_permission(org_id, 'placements.manage')
  );

drop policy if exists drive_interviews_update on campus.drive_interviews;
create policy drive_interviews_update on campus.drive_interviews
  for update to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'placements.manage')
      or interviewer_id = (select auth.uid())
    )
  )
  with check (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'placements.manage')
      or interviewer_id = (select auth.uid())
    )
  );

drop policy if exists drive_interviews_delete on campus.drive_interviews;
create policy drive_interviews_delete on campus.drive_interviews
  for delete to authenticated
  using (
    (select auth.uid()) is not null
    and campus.has_org_permission(org_id, 'placements.manage')
  );

-- ── 5. Immutable Placement History Ledger (K3.05-K3.09, K3.11) ───────────────
create table if not exists campus.placement_history (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references campus.organizations(id) on delete cascade,
  drive_id    uuid,
  student_id  uuid not null references public.users(id) on delete restrict,
  company     text not null check (length(btrim(company)) between 1 and 120),
  role_title  text not null check (length(btrim(role_title)) between 1 and 120),
  round_name  text check (round_name is null or length(round_name) <= 120),
  event_kind  text not null check (event_kind in (
                'applied', 'shortlisted', 'round_passed', 'round_rejected',
                'interview_scheduled', 'interview_outcome',
                'selected', 'rejected', 'offer_withdrawn'
              )),
  outcome     text not null check (length(btrim(outcome)) between 1 and 60),
  ctc         text check (ctc is null or length(ctc) <= 80),
  notes       text check (notes is null or length(notes) <= 2000),
  actor_id    uuid references public.users(id) on delete set null,
  recorded_at timestamptz not null default now(),
  foreign key (drive_id, org_id) references campus.placement_drives(id, org_id) on delete restrict,
  foreign key (org_id, student_id) references campus.org_memberships(org_id, user_id) on delete restrict
);

create index if not exists idx_placement_history_org_recorded
  on campus.placement_history (org_id, recorded_at desc);

create index if not exists idx_placement_history_org_student
  on campus.placement_history (org_id, student_id, recorded_at desc);

create index if not exists idx_placement_history_org_drive
  on campus.placement_history (org_id, drive_id, recorded_at desc)
  where drive_id is not null;

create index if not exists idx_placement_history_actor
  on campus.placement_history (actor_id)
  where actor_id is not null;

drop trigger if exists trg_placement_history_immutable on campus.placement_history;
create trigger trg_placement_history_immutable
  before update or delete on campus.placement_history
  for each row execute function campus.block_mutation();

drop trigger if exists audit_row on campus.placement_history;
create trigger audit_row
  after insert on campus.placement_history
  for each row execute function campus.audit_row();

alter table campus.placement_history enable row level security;
alter table campus.placement_history force row level security;

revoke all on campus.placement_history from public, anon, authenticated;
grant select, insert on campus.placement_history to authenticated;
grant all on campus.placement_history to service_role;

drop policy if exists placement_history_staff_select on campus.placement_history;
create policy placement_history_staff_select on campus.placement_history
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'placements.manage')
      or campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'audit.view')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

drop policy if exists placement_history_student_select on campus.placement_history;
create policy placement_history_student_select on campus.placement_history
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and student_id = (select auth.uid())
  );

drop policy if exists placement_history_insert on campus.placement_history;
create policy placement_history_insert on campus.placement_history
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'placements.manage')
      or campus.has_org_permission(org_id, 'assessments.grade')
    )
  );

-- ── 6. Readiness Profiles (K4.01-K4.09 — strictly measured, null when absent) ─
create table if not exists campus.readiness_profiles (
  org_id              uuid not null references campus.organizations(id) on delete cascade,
  student_id          uuid not null references public.users(id) on delete restrict,
  aptitude_score      numeric(5,2) check (aptitude_score is null or (aptitude_score >= 0 and aptitude_score <= 100)),
  coding_score        numeric(5,2) check (coding_score is null or (coding_score >= 0 and coding_score <= 100)),
  dsa_score           numeric(5,2) check (dsa_score is null or (dsa_score >= 0 and dsa_score <= 100)),
  technical_score     numeric(5,2) check (technical_score is null or (technical_score >= 0 and technical_score <= 100)),
  communication_score numeric(5,2) check (communication_score is null or (communication_score >= 0 and communication_score <= 100)),
  subject_score       numeric(5,2) check (subject_score is null or (subject_score >= 0 and subject_score <= 100)),
  overall_score       numeric(5,2) check (overall_score is null or (overall_score >= 0 and overall_score <= 100)),
  company_fit         jsonb not null default '[]'::jsonb check (jsonb_typeof(company_fit) = 'array'),
  evidence_summary    jsonb not null default '{}'::jsonb check (jsonb_typeof(evidence_summary) = 'object'),
  computed_at         timestamptz not null default now(),
  primary key (org_id, student_id),
  foreign key (org_id, student_id) references campus.org_memberships(org_id, user_id) on delete cascade
);

create index if not exists idx_readiness_profiles_org_overall
  on campus.readiness_profiles (org_id, overall_score desc nulls last);

create index if not exists idx_readiness_profiles_student
  on campus.readiness_profiles (student_id, org_id);

alter table campus.readiness_profiles enable row level security;
alter table campus.readiness_profiles force row level security;

revoke all on campus.readiness_profiles from public, anon, authenticated;
grant select, insert, update on campus.readiness_profiles to authenticated;
grant all on campus.readiness_profiles to service_role;

drop policy if exists readiness_profiles_staff_select on campus.readiness_profiles;
create policy readiness_profiles_staff_select on campus.readiness_profiles
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'placements.manage')
      or campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'assessments.grade')
    )
  );

drop policy if exists readiness_profiles_student_select on campus.readiness_profiles;
create policy readiness_profiles_student_select on campus.readiness_profiles
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and student_id = (select auth.uid())
  );

drop policy if exists readiness_profiles_write on campus.readiness_profiles;
create policy readiness_profiles_write on campus.readiness_profiles
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'placements.manage')
      or campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

drop policy if exists readiness_profiles_update on campus.readiness_profiles;
create policy readiness_profiles_update on campus.readiness_profiles
  for update to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'placements.manage')
      or campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  )
  with check (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'placements.manage')
      or campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

-- ── 7. Immutable Readiness History Snapshots ─────────────────────────────────
create table if not exists campus.readiness_history (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null references campus.organizations(id) on delete cascade,
  student_id          uuid not null references public.users(id) on delete restrict,
  aptitude_score      numeric(5,2) check (aptitude_score is null or (aptitude_score >= 0 and aptitude_score <= 100)),
  coding_score        numeric(5,2) check (coding_score is null or (coding_score >= 0 and coding_score <= 100)),
  dsa_score           numeric(5,2) check (dsa_score is null or (dsa_score >= 0 and dsa_score <= 100)),
  technical_score     numeric(5,2) check (technical_score is null or (technical_score >= 0 and technical_score <= 100)),
  communication_score numeric(5,2) check (communication_score is null or (communication_score >= 0 and communication_score <= 100)),
  subject_score       numeric(5,2) check (subject_score is null or (subject_score >= 0 and subject_score <= 100)),
  overall_score       numeric(5,2) check (overall_score is null or (overall_score >= 0 and overall_score <= 100)),
  company_fit         jsonb not null default '[]'::jsonb check (jsonb_typeof(company_fit) = 'array'),
  source_note         text check (source_note is null or length(source_note) <= 300),
  recorded_at         timestamptz not null default now(),
  foreign key (org_id, student_id) references campus.org_memberships(org_id, user_id) on delete cascade
);

create index if not exists idx_readiness_history_org_student
  on campus.readiness_history (org_id, student_id, recorded_at desc);

create index if not exists idx_readiness_history_student
  on campus.readiness_history (student_id, recorded_at desc);

drop trigger if exists trg_readiness_history_immutable on campus.readiness_history;
create trigger trg_readiness_history_immutable
  before update or delete on campus.readiness_history
  for each row execute function campus.block_mutation();

alter table campus.readiness_history enable row level security;
alter table campus.readiness_history force row level security;

revoke all on campus.readiness_history from public, anon, authenticated;
grant select, insert on campus.readiness_history to authenticated;
grant all on campus.readiness_history to service_role;

drop policy if exists readiness_history_staff_select on campus.readiness_history;
create policy readiness_history_staff_select on campus.readiness_history
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'placements.manage')
      or campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'assessments.grade')
    )
  );

drop policy if exists readiness_history_student_select on campus.readiness_history;
create policy readiness_history_student_select on campus.readiness_history
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and student_id = (select auth.uid())
  );

drop policy if exists readiness_history_insert on campus.readiness_history;
create policy readiness_history_insert on campus.readiness_history
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'placements.manage')
      or campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );
