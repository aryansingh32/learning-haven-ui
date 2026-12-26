-- =============================================================================
-- W9: Results, Grading Scales, SGPA/CGPA, Marksheets, Answer Keys & Objections
-- Migration range: 20261227001000..20261227001049
-- Covers: H2.11, H3.01-H3.16, H4.01-H4.03, H4.06-H4.08, H5.01-H5.04, M1.02
--
-- Security invariants:
--   * Every table has org_id FK to campus.organizations + composite tenant FKs.
--   * RLS enabled AND forced on every table, policies strictly TO authenticated
--     with (select auth.uid()) and campus.has_org_permission().
--   * Immutable ledgers (result_history, answer_key_amendments) block UPDATE
--     and DELETE via campus.block_mutation() AND grant SELECT, INSERT only.
--   * S1 public.test_attempt_questions snapshots are NEVER mutated; key
--     amendments live exclusively in campus.answer_key_amendments.
--   * Students see ONLY their own published, non-withheld results, semester
--     summaries containing published non-withheld records, released answer
--     keys/amendments (released_at <= now()), and their own objections/re-evals.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 0. Validation & RLS helper functions (SECURITY DEFINER, search_path = '')
-- ---------------------------------------------------------------------------

create or replace function campus.valid_grade_bands(p_bands jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_item jsonb;
  v_min numeric;
  v_max numeric;
  v_gp numeric;
begin
  if p_bands is null or jsonb_typeof(p_bands) <> 'array' or jsonb_array_length(p_bands) = 0 then
    return false;
  end if;

  if jsonb_array_length(p_bands) > 50 then
    return false;
  end if;

  for v_item in select jsonb_array_elements(p_bands)
  loop
    if jsonb_typeof(v_item) <> 'object' then
      return false;
    end if;

    if not (
      v_item ? 'grade'
      and v_item ? 'minPercent'
      and v_item ? 'maxPercent'
      and v_item ? 'gradePoint'
      and v_item ? 'pass'
    ) then
      return false;
    end if;

    if jsonb_typeof(v_item->'grade') <> 'string'
       or char_length(trim(v_item->>'grade')) not between 1 and 16 then
      return false;
    end if;

    if jsonb_typeof(v_item->'minPercent') <> 'number'
       or jsonb_typeof(v_item->'maxPercent') <> 'number'
       or jsonb_typeof(v_item->'gradePoint') <> 'number'
       or jsonb_typeof(v_item->'pass') <> 'boolean' then
      return false;
    end if;

    v_min := (v_item->>'minPercent')::numeric;
    v_max := (v_item->>'maxPercent')::numeric;
    v_gp  := (v_item->>'gradePoint')::numeric;

    if v_min < 0 or v_max > 100 or v_min > v_max then
      return false;
    end if;

    if v_gp < 0 or v_gp > 100 then
      return false;
    end if;
  end loop;

  return true;
end $$;

revoke all on function campus.valid_grade_bands(jsonb) from public, anon;
grant execute on function campus.valid_grade_bands(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 1. campus.grade_scales (H5.01, H5.02, H3.03)
-- ---------------------------------------------------------------------------

create table if not exists campus.grade_scales (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references campus.organizations(id) on delete cascade,
  name        text not null check (char_length(trim(name)) between 1 and 120),
  is_default  boolean not null default false,
  bands       jsonb not null check (campus.valid_grade_bands(bands)),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, org_id),
  unique (org_id, name)
);

create unique index if not exists uq_grade_scales_org_default
  on campus.grade_scales (org_id) where is_default;

create index if not exists idx_grade_scales_org
  on campus.grade_scales (org_id);

drop trigger if exists trg_grade_scales_updated_at on campus.grade_scales;
create trigger trg_grade_scales_updated_at
  before update on campus.grade_scales
  for each row execute function public.update_updated_at();

drop trigger if exists audit_row on campus.grade_scales;
create trigger audit_row
  after insert or update or delete on campus.grade_scales
  for each row execute function campus.audit_row();

-- ---------------------------------------------------------------------------
-- 2. campus.result_records (H3.01-H3.11, H3.14, H5.03, H5.04)
-- ---------------------------------------------------------------------------

create table if not exists campus.result_records (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references campus.organizations(id) on delete cascade,
  assignment_id     uuid not null,
  student_id        uuid not null references public.users(id) on delete cascade,
  academic_year_id  uuid,
  semester_id       uuid,
  subject_id        uuid,
  batch_id          uuid,
  attempt_id        uuid references public.test_attempts(id) on delete set null,
  grade_scale_id    uuid,
  internal_marks    numeric(8,2) not null default 0 check (internal_marks >= 0),
  final_marks       numeric(8,2) not null default 0,
  total_marks       numeric(8,2) not null default 0,
  max_marks         numeric(8,2) not null default 0 check (max_marks >= 0),
  percent           numeric(6,2) not null default 0,
  letter_grade      text check (letter_grade is null or char_length(trim(letter_grade)) between 1 and 16),
  grade_point       numeric(5,2) not null default 0 check (grade_point >= 0),
  credits           numeric(5,2) not null default 0 check (credits >= 0),
  passed            boolean not null default false,
  is_absent         boolean not null default false,
  is_backlog        boolean not null default false,
  withheld          boolean not null default false,
  withheld_reason   text check (withheld_reason is null or char_length(withheld_reason) <= 1000),
  rank_in_cohort    integer check (rank_in_cohort is null or rank_in_cohort >= 1),
  percentile        numeric(5,2) check (percentile is null or (percentile >= 0 and percentile <= 100)),
  version           integer not null default 1 check (version >= 1),
  published_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (id, org_id),
  unique (org_id, assignment_id, student_id),
  check (not withheld or (withheld_reason is not null and char_length(trim(withheld_reason)) >= 3)),
  foreign key (assignment_id, org_id)    references campus.assignments(id, org_id)    on delete restrict,
  foreign key (academic_year_id, org_id) references campus.academic_years(id, org_id) on delete restrict,
  foreign key (semester_id, org_id)      references campus.semesters(id, org_id)      on delete restrict,
  foreign key (subject_id, org_id)       references campus.subjects(id, org_id)       on delete restrict,
  foreign key (batch_id, org_id)         references campus.batches(id, org_id)        on delete restrict,
  foreign key (grade_scale_id, org_id)   references campus.grade_scales(id, org_id)   on delete restrict
);

create index if not exists idx_result_records_org_assignment
  on campus.result_records (org_id, assignment_id);
create index if not exists idx_result_records_org_student_sem
  on campus.result_records (org_id, student_id, semester_id);
create index if not exists idx_result_records_org_cohort
  on campus.result_records (org_id, academic_year_id, semester_id, batch_id, subject_id);
create index if not exists idx_result_records_student
  on campus.result_records (student_id);
create index if not exists idx_result_records_attempt
  on campus.result_records (attempt_id) where attempt_id is not null;
create index if not exists idx_result_records_grade_scale
  on campus.result_records (grade_scale_id) where grade_scale_id is not null;
create index if not exists idx_result_records_assignment_org
  on campus.result_records (assignment_id, org_id);
create index if not exists idx_result_records_year_org
  on campus.result_records (academic_year_id, org_id) where academic_year_id is not null;
create index if not exists idx_result_records_semester_org
  on campus.result_records (semester_id, org_id) where semester_id is not null;
create index if not exists idx_result_records_subject_org
  on campus.result_records (subject_id, org_id) where subject_id is not null;
create index if not exists idx_result_records_batch_org
  on campus.result_records (batch_id, org_id) where batch_id is not null;

drop trigger if exists trg_result_records_updated_at on campus.result_records;
create trigger trg_result_records_updated_at
  before update on campus.result_records
  for each row execute function public.update_updated_at();

drop trigger if exists audit_row on campus.result_records;
create trigger audit_row
  after insert or update or delete on campus.result_records
  for each row execute function campus.audit_row();

-- ---------------------------------------------------------------------------
-- 3. campus.result_history (immutable ledger via campus.block_mutation())
-- ---------------------------------------------------------------------------

create table if not exists campus.result_history (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references campus.organizations(id) on delete cascade,
  result_record_id  uuid,
  assignment_id     uuid not null,
  student_id        uuid not null references public.users(id) on delete cascade,
  version           integer not null check (version >= 1),
  event_type        text not null check (event_type in (
                      'compute', 'recompute', 'rescore_amendment',
                      'withhold', 'release_withhold',
                      'publish', 'schedule_publish', 'revoke_publish',
                      'manual_correction', 'reevaluation'
                    )),
  snapshot          jsonb not null default '{}'::jsonb,
  reason            text check (reason is null or char_length(reason) <= 2000),
  actor_id          uuid references public.users(id) on delete set null,
  created_at        timestamptz not null default now(),
  foreign key (result_record_id, org_id) references campus.result_records(id, org_id) on delete restrict,
  foreign key (assignment_id, org_id)    references campus.assignments(id, org_id)    on delete restrict
);

create index if not exists idx_result_history_org_assignment
  on campus.result_history (org_id, assignment_id, created_at desc);
create index if not exists idx_result_history_record
  on campus.result_history (result_record_id, org_id) where result_record_id is not null;
create index if not exists idx_result_history_student
  on campus.result_history (student_id);
create index if not exists idx_result_history_actor
  on campus.result_history (actor_id) where actor_id is not null;

drop trigger if exists trg_result_history_immutable on campus.result_history;
create trigger trg_result_history_immutable
  before update or delete on campus.result_history
  for each row execute function campus.block_mutation();

-- ---------------------------------------------------------------------------
-- 4. campus.semester_summaries (H3.04-H3.07)
-- ---------------------------------------------------------------------------

create table if not exists campus.semester_summaries (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references campus.organizations(id) on delete cascade,
  student_id        uuid not null references public.users(id) on delete cascade,
  academic_year_id  uuid,
  semester_id       uuid not null,
  total_credits     numeric(6,2) not null default 0 check (total_credits >= 0),
  earned_credits    numeric(6,2) not null default 0 check (earned_credits >= 0),
  sgpa              numeric(5,2) check (sgpa is null or sgpa >= 0),
  cgpa              numeric(5,2) check (cgpa is null or cgpa >= 0),
  backlogs          integer not null default 0 check (backlogs >= 0),
  status            text not null default 'pending' check (status in ('pass', 'backlog', 'withheld', 'pending')),
  computed_at       timestamptz not null default now(),
  unique (org_id, student_id, semester_id),
  foreign key (academic_year_id, org_id) references campus.academic_years(id, org_id) on delete restrict,
  foreign key (semester_id, org_id)      references campus.semesters(id, org_id)      on delete restrict
);

create index if not exists idx_semester_summaries_org_sem
  on campus.semester_summaries (org_id, semester_id);
create index if not exists idx_semester_summaries_student
  on campus.semester_summaries (student_id);
create index if not exists idx_semester_summaries_year_org
  on campus.semester_summaries (academic_year_id, org_id) where academic_year_id is not null;
create index if not exists idx_semester_summaries_semester_org
  on campus.semester_summaries (semester_id, org_id);

drop trigger if exists audit_row on campus.semester_summaries;
create trigger audit_row
  after insert or update or delete on campus.semester_summaries
  for each row execute function campus.audit_row();

-- ---------------------------------------------------------------------------
-- 5. campus.result_publications (H3.12-H3.14)
-- ---------------------------------------------------------------------------

create table if not exists campus.result_publications (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references campus.organizations(id) on delete cascade,
  assignment_id    uuid not null,
  scheduled_for    timestamptz,
  published_at     timestamptz,
  published_by     uuid references public.users(id) on delete set null,
  status           text not null default 'draft' check (status in ('draft', 'scheduled', 'published', 'revoked')),
  visibility_note  text check (visibility_note is null or char_length(visibility_note) <= 1000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (org_id, assignment_id),
  foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete restrict
);

create index if not exists idx_result_publications_assignment_org
  on campus.result_publications (assignment_id, org_id);
create index if not exists idx_result_publications_published_by
  on campus.result_publications (published_by) where published_by is not null;
create index if not exists idx_result_publications_scheduled
  on campus.result_publications (scheduled_for) where status = 'scheduled';

drop trigger if exists trg_result_publications_updated_at on campus.result_publications;
create trigger trg_result_publications_updated_at
  before update on campus.result_publications
  for each row execute function public.update_updated_at();

drop trigger if exists audit_row on campus.result_publications;
create trigger audit_row
  after insert or update or delete on campus.result_publications
  for each row execute function campus.audit_row();

-- ---------------------------------------------------------------------------
-- 6. campus.answer_key_releases (H4.01, H4.02)
-- ---------------------------------------------------------------------------

create table if not exists campus.answer_key_releases (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null references campus.organizations(id) on delete cascade,
  assignment_id       uuid not null,
  kind                text not null check (kind in ('provisional', 'final')),
  released_at         timestamptz not null default now(),
  released_by         uuid references public.users(id) on delete set null,
  objection_deadline  timestamptz,
  notes               text check (notes is null or char_length(notes) <= 2000),
  created_at          timestamptz not null default now(),
  unique (org_id, assignment_id, kind),
  foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete restrict
);

create index if not exists idx_answer_key_releases_assignment_org
  on campus.answer_key_releases (assignment_id, org_id);
create index if not exists idx_answer_key_releases_released_by
  on campus.answer_key_releases (released_by) where released_by is not null;

drop trigger if exists audit_row on campus.answer_key_releases;
create trigger audit_row
  after insert or update or delete on campus.answer_key_releases
  for each row execute function campus.audit_row();

-- ---------------------------------------------------------------------------
-- 7. campus.answer_key_amendments (H4.03, H4.07 — IMMUTABLE)
--    NEVER mutates S1 public.test_attempt_questions snapshots.
-- ---------------------------------------------------------------------------

create table if not exists campus.answer_key_amendments (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references campus.organizations(id) on delete cascade,
  assignment_id  uuid not null,
  question_id    uuid not null references public.testseries_questions(id) on delete restrict,
  action         text not null check (action in (
                   'correct_key',
                   'withdraw_full_marks',
                   'withdraw_drop_total',
                   'bonus_marks'
                 )),
  amended_key    jsonb not null default '{}'::jsonb check (jsonb_typeof(amended_key) = 'object'),
  reason         text not null check (char_length(trim(reason)) between 3 and 2000),
  approved_by    uuid references public.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete restrict
);

create index if not exists idx_answer_key_amendments_org_assignment
  on campus.answer_key_amendments (org_id, assignment_id, created_at asc);
create index if not exists idx_answer_key_amendments_question
  on campus.answer_key_amendments (question_id);
create index if not exists idx_answer_key_amendments_approved_by
  on campus.answer_key_amendments (approved_by) where approved_by is not null;

drop trigger if exists trg_answer_key_amendments_immutable on campus.answer_key_amendments;
create trigger trg_answer_key_amendments_immutable
  before update or delete on campus.answer_key_amendments
  for each row execute function campus.block_mutation();

drop trigger if exists audit_row on campus.answer_key_amendments;
create trigger audit_row
  after insert on campus.answer_key_amendments
  for each row execute function campus.audit_row();

-- ---------------------------------------------------------------------------
-- 8. campus.question_objections (H4.06-H4.08)
-- ---------------------------------------------------------------------------

create table if not exists campus.question_objections (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null references campus.organizations(id) on delete cascade,
  assignment_id       uuid not null,
  attempt_id          uuid references public.test_attempts(id) on delete set null,
  question_id         uuid not null references public.testseries_questions(id) on delete restrict,
  student_id          uuid not null references public.users(id) on delete cascade,
  claim_text          text not null check (char_length(trim(claim_text)) between 5 and 3000),
  evidence_url        text check (
                        evidence_url is null
                        or (char_length(evidence_url) <= 2000 and evidence_url ~* '^https?://')
                      ),
  status              text not null default 'submitted' check (status in (
                        'submitted', 'under_review', 'accepted', 'rejected', 'resolved'
                      )),
  reviewer_note       text check (reviewer_note is null or char_length(reviewer_note) <= 2000),
  committee_decision  text check (committee_decision is null or char_length(committee_decision) <= 2000),
  reviewed_by         uuid references public.users(id) on delete set null,
  decided_at          timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete restrict
);

create index if not exists idx_question_objections_org_assignment
  on campus.question_objections (org_id, assignment_id, status);
create index if not exists idx_question_objections_student
  on campus.question_objections (student_id, org_id);
create index if not exists idx_question_objections_question
  on campus.question_objections (question_id);
create index if not exists idx_question_objections_attempt
  on campus.question_objections (attempt_id) where attempt_id is not null;
create index if not exists idx_question_objections_reviewed_by
  on campus.question_objections (reviewed_by) where reviewed_by is not null;

drop trigger if exists trg_question_objections_updated_at on campus.question_objections;
create trigger trg_question_objections_updated_at
  before update on campus.question_objections
  for each row execute function public.update_updated_at();

drop trigger if exists audit_row on campus.question_objections;
create trigger audit_row
  after insert or update or delete on campus.question_objections
  for each row execute function campus.audit_row();

-- ---------------------------------------------------------------------------
-- 9. campus.reevaluation_requests (H2.11, H3.14)
-- ---------------------------------------------------------------------------

create table if not exists campus.reevaluation_requests (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references campus.organizations(id) on delete cascade,
  assignment_id  uuid not null,
  attempt_id     uuid not null references public.test_attempts(id) on delete restrict,
  student_id     uuid not null references public.users(id) on delete cascade,
  question_id    uuid references public.testseries_questions(id) on delete restrict,
  reason         text not null check (char_length(trim(reason)) between 5 and 3000),
  status         text not null default 'requested' check (status in (
                   'requested', 'assigned', 'completed', 'rejected'
                 )),
  old_marks      numeric(8,2),
  new_marks      numeric(8,2),
  decision_note  text check (decision_note is null or char_length(decision_note) <= 2000),
  handled_by     uuid references public.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  resolved_at    timestamptz,
  foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete restrict
);

create index if not exists idx_reevaluation_requests_org_assignment
  on campus.reevaluation_requests (org_id, assignment_id, status);
create index if not exists idx_reevaluation_requests_student
  on campus.reevaluation_requests (student_id, org_id);
create index if not exists idx_reevaluation_requests_attempt
  on campus.reevaluation_requests (attempt_id);
create index if not exists idx_reevaluation_requests_question
  on campus.reevaluation_requests (question_id) where question_id is not null;
create index if not exists idx_reevaluation_requests_handled_by
  on campus.reevaluation_requests (handled_by) where handled_by is not null;

drop trigger if exists audit_row on campus.reevaluation_requests;
create trigger audit_row
  after insert or update or delete on campus.reevaluation_requests
  for each row execute function campus.audit_row();

-- ---------------------------------------------------------------------------
-- 10. RLS Helper functions (prevent nested RLS recursion / fast index lookup)
-- ---------------------------------------------------------------------------

create or replace function campus.has_released_answer_key(p_org uuid, p_assignment uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from campus.answer_key_releases r
     where r.org_id = p_org
       and r.assignment_id = p_assignment
       and r.released_at <= now()
  );
$$;

revoke all on function campus.has_released_answer_key(uuid, uuid) from public, anon;
grant execute on function campus.has_released_answer_key(uuid, uuid) to authenticated;

create or replace function campus.student_semester_released(p_org uuid, p_student uuid, p_semester uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from campus.result_records rr
     where rr.org_id = p_org
       and rr.student_id = p_student
       and rr.semester_id = p_semester
       and rr.published_at is not null
       and not rr.withheld
  );
$$;

revoke all on function campus.student_semester_released(uuid, uuid, uuid) from public, anon;
grant execute on function campus.student_semester_released(uuid, uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 11. Enable + FORCE Row Level Security & Explicit Grants
-- ---------------------------------------------------------------------------

revoke all on campus.grade_scales,
              campus.result_records,
              campus.result_history,
              campus.semester_summaries,
              campus.result_publications,
              campus.answer_key_releases,
              campus.answer_key_amendments,
              campus.question_objections,
              campus.reevaluation_requests
  from anon;

grant select, insert, update, delete on
  campus.grade_scales,
  campus.result_records,
  campus.semester_summaries,
  campus.result_publications,
  campus.answer_key_releases,
  campus.question_objections,
  campus.reevaluation_requests
  to authenticated;

-- Immutable ledgers: SELECT + INSERT only (plus block_mutation trigger)
revoke update, delete on campus.result_history, campus.answer_key_amendments from authenticated;
grant select, insert on campus.result_history, campus.answer_key_amendments to authenticated;

alter table campus.grade_scales          enable row level security;
alter table campus.grade_scales          force row level security;
alter table campus.result_records        enable row level security;
alter table campus.result_records        force row level security;
alter table campus.result_history        enable row level security;
alter table campus.result_history        force row level security;
alter table campus.semester_summaries    enable row level security;
alter table campus.semester_summaries    force row level security;
alter table campus.result_publications   enable row level security;
alter table campus.result_publications   force row level security;
alter table campus.answer_key_releases   enable row level security;
alter table campus.answer_key_releases   force row level security;
alter table campus.answer_key_amendments enable row level security;
alter table campus.answer_key_amendments force row level security;
alter table campus.question_objections   enable row level security;
alter table campus.question_objections   force row level security;
alter table campus.reevaluation_requests enable row level security;
alter table campus.reevaluation_requests force row level security;

-- grade_scales: org members read; org.manage / assessments.create write
drop policy if exists grade_scales_select on campus.grade_scales;
create policy grade_scales_select on campus.grade_scales
  for select to authenticated
  using (campus.is_org_member(org_id));

drop policy if exists grade_scales_write on campus.grade_scales;
create policy grade_scales_write on campus.grade_scales
  for all to authenticated
  using (
    (select campus.has_org_permission(org_id, 'org.manage'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
  )
  with check (
    (select campus.has_org_permission(org_id, 'org.manage'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
  );

-- result_records: students see ONLY their own published, non-withheld rows; staff see/manage org rows
drop policy if exists result_records_select on campus.result_records;
create policy result_records_select on campus.result_records
  for select to authenticated
  using (
    (student_id = (select auth.uid()) and published_at is not null and not withheld)
    or (select campus.has_org_permission(org_id, 'reports.view'))
    or (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'audit.view'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

drop policy if exists result_records_insert on campus.result_records;
create policy result_records_insert on campus.result_records
  for insert to authenticated
  with check (
    (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

drop policy if exists result_records_update on campus.result_records;
create policy result_records_update on campus.result_records
  for update to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  )
  with check (
    (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

drop policy if exists result_records_delete on campus.result_records;
create policy result_records_delete on campus.result_records
  for delete to authenticated
  using ((select campus.has_org_permission(org_id, 'org.manage')));

-- result_history: immutable staff-only ledger
drop policy if exists result_history_select on campus.result_history;
create policy result_history_select on campus.result_history
  for select to authenticated
  using (
    (select campus.has_org_permission(org_id, 'reports.view'))
    or (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'audit.view'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

drop policy if exists result_history_insert on campus.result_history;
create policy result_history_insert on campus.result_history
  for insert to authenticated
  with check (
    (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

-- semester_summaries: students see own non-withheld summary only when >=1 result in semester is published
drop policy if exists semester_summaries_select on campus.semester_summaries;
create policy semester_summaries_select on campus.semester_summaries
  for select to authenticated
  using (
    (
      student_id = (select auth.uid())
      and status <> 'withheld'
      and campus.student_semester_released(org_id, student_id, semester_id)
    )
    or (select campus.has_org_permission(org_id, 'reports.view'))
    or (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'audit.view'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

drop policy if exists semester_summaries_write on campus.semester_summaries;
create policy semester_summaries_write on campus.semester_summaries
  for all to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  )
  with check (
    (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

-- result_publications: students see only published rows for targeted assignments
drop policy if exists result_publications_select on campus.result_publications;
create policy result_publications_select on campus.result_publications
  for select to authenticated
  using (
    (status = 'published' and campus.is_assignment_target(assignment_id))
    or (select campus.has_org_permission(org_id, 'reports.view'))
    or (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'audit.view'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

drop policy if exists result_publications_write on campus.result_publications;
create policy result_publications_write on campus.result_publications
  for all to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  )
  with check (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

-- answer_key_releases: students see ONLY after released_at <= now()
drop policy if exists answer_key_releases_select on campus.answer_key_releases;
create policy answer_key_releases_select on campus.answer_key_releases
  for select to authenticated
  using (
    (released_at <= now() and campus.is_assignment_target(assignment_id))
    or (select campus.has_org_permission(org_id, 'reports.view'))
    or (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'audit.view'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

drop policy if exists answer_key_releases_write on campus.answer_key_releases;
create policy answer_key_releases_write on campus.answer_key_releases
  for all to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  )
  with check (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

-- answer_key_amendments: immutable; students see ONLY after key release
drop policy if exists answer_key_amendments_select on campus.answer_key_amendments;
create policy answer_key_amendments_select on campus.answer_key_amendments
  for select to authenticated
  using (
    (campus.has_released_answer_key(org_id, assignment_id) and campus.is_assignment_target(assignment_id))
    or (select campus.has_org_permission(org_id, 'reports.view'))
    or (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'audit.view'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

drop policy if exists answer_key_amendments_insert on campus.answer_key_amendments;
create policy answer_key_amendments_insert on campus.answer_key_amendments
  for insert to authenticated
  with check (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

-- question_objections: students see & submit their own; staff review org rows
drop policy if exists question_objections_select on campus.question_objections;
create policy question_objections_select on campus.question_objections
  for select to authenticated
  using (
    student_id = (select auth.uid())
    or (select campus.has_org_permission(org_id, 'reports.view'))
    or (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'audit.view'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

drop policy if exists question_objections_insert on campus.question_objections;
create policy question_objections_insert on campus.question_objections
  for insert to authenticated
  with check (
    (
      student_id = (select auth.uid())
      and status = 'submitted'
      and reviewer_note is null
      and committee_decision is null
      and reviewed_by is null
      and decided_at is null
      and campus.is_assignment_target(assignment_id)
      and exists (
        select 1
          from campus.answer_key_releases r
         where r.org_id = question_objections.org_id
           and r.assignment_id = question_objections.assignment_id
           and r.released_at <= now()
           and (r.objection_deadline is null or r.objection_deadline >= now())
      )
    )
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

drop policy if exists question_objections_update on campus.question_objections;
create policy question_objections_update on campus.question_objections
  for update to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  )
  with check (
    (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

drop policy if exists question_objections_delete on campus.question_objections;
create policy question_objections_delete on campus.question_objections
  for delete to authenticated
  using ((select campus.has_org_permission(org_id, 'org.manage')));

-- reevaluation_requests: students see & submit their own for completed attempts; staff resolve
drop policy if exists reevaluation_requests_select on campus.reevaluation_requests;
create policy reevaluation_requests_select on campus.reevaluation_requests
  for select to authenticated
  using (
    student_id = (select auth.uid())
    or (select campus.has_org_permission(org_id, 'reports.view'))
    or (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'audit.view'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

drop policy if exists reevaluation_requests_insert on campus.reevaluation_requests;
create policy reevaluation_requests_insert on campus.reevaluation_requests
  for insert to authenticated
  with check (
    (
      student_id = (select auth.uid())
      and status = 'requested'
      and new_marks is null
      and decision_note is null
      and handled_by is null
      and resolved_at is null
      and campus.is_assignment_target(assignment_id)
      and exists (
        select 1
          from public.test_attempts ta
         where ta.id = reevaluation_requests.attempt_id
           and ta.user_id = (select auth.uid())
           and ta.assignment_id = reevaluation_requests.assignment_id
           and ta.status = 'completed'
      )
    )
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

drop policy if exists reevaluation_requests_update on campus.reevaluation_requests;
create policy reevaluation_requests_update on campus.reevaluation_requests
  for update to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  )
  with check (
    (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

drop policy if exists reevaluation_requests_delete on campus.reevaluation_requests;
create policy reevaluation_requests_delete on campus.reevaluation_requests
  for delete to authenticated
  using ((select campus.has_org_permission(org_id, 'org.manage')));
