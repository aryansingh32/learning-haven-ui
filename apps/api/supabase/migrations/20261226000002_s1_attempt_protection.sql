-- =============================================================================
-- S1 Protect Existing Attempts & Immutable History (idempotent, additive)
-- DO NOT apply to any live database without explicit owner approval.
--
-- 1. Immutable per-attempt question, answer-key, marks & test-case snapshots
--    (server-only: public.test_attempt_questions).
-- 2. Split uq_test_attempts_in_progress by assignment_id (supports simultaneous
--    exams and practice attempts referencing the same test_id).
-- 3. Attempt integrity checks, composite (attempt_id, org_id) FKs, receipt code
--    & hash, and state-machine guard (blocks completed -> in_progress unless
--    explicitly authorized via app.allow_reopen = 'on').
-- 4. Immutable BEFORE UPDATE/DELETE triggers on audit & evidence tables
--    (proctoring_snapshots allows DELETE only when app.allow_retention_purge = 'on').
-- 5. Non-negative marks/negative_marks/nat_tolerance checks.
-- 6. Helper fixes: is_assignment_target (student only), is_drive_eligible
--    (org match), test_usable_by_org (active owner org for shares),
--    claim_roster_entries (skip batch add if org membership not active).
-- =============================================================================

-- ── 1. Immutable per-attempt question & answer-key snapshot table ────────────
create table if not exists public.test_attempt_questions (
  attempt_id      uuid not null references public.test_attempts(id) on delete restrict,
  question_id     uuid not null,
  sort_order      integer not null default 0,
  section_id      uuid,
  section_name    text,
  section_index   integer,
  question_group_id uuid,
  stimulus        text,
  question_type   text not null,
  body            text not null,
  options         jsonb,
  correct_options jsonb,
  nat_answer      numeric,
  nat_tolerance   numeric not null default 0,
  marks           numeric(6,2) not null default 1 check (marks >= 0),
  negative_marks  numeric(6,2) not null default 0 check (negative_marks >= 0),
  starter_code    jsonb not null default '{}'::jsonb,
  judge_config    jsonb not null default '{}'::jsonb,
  text_answers    jsonb,
  rubric          text,
  max_words       integer,
  tags            text[] not null default '{}',
  topic           text,
  test_cases      jsonb not null default '[]'::jsonb,
  created_at      timestamptz not null default now(),
  primary key (attempt_id, question_id)
);

create index if not exists idx_test_attempt_questions_attempt
  on public.test_attempt_questions (attempt_id, sort_order);

-- Server-only: contains answer keys, rubrics, and hidden test cases.
alter table public.test_attempt_questions enable row level security;
revoke all on public.test_attempt_questions from public, anon, authenticated;
grant all on public.test_attempt_questions to service_role;

-- ── 2. Immutability triggers on audit, evidence & snapshot tables ────────────
create or replace function campus.block_mutation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'proctoring_snapshots'
     and tg_op = 'DELETE'
     and current_setting('app.allow_retention_purge', true) = 'on' then
    return old;
  end if;
  raise exception '% rows are immutable (% blocked)', tg_table_name, tg_op
    using errcode = 'restrict_violation';
end $$;
revoke all on function campus.block_mutation() from public;

do $$
declare tbl text;
begin
  foreach tbl in array array[
    'public.test_attempt_questions',
    'campus.audit_log',
    'campus.incident_reviews',
    'campus.attempt_adjustments',
    'campus.proctoring_events',
    'campus.proctoring_snapshots'
  ] loop
    execute format('drop trigger if exists trg_immutable on %s', tbl);
    execute format('create trigger trg_immutable before update or delete on %s for each row execute function campus.block_mutation()', tbl);
  end loop;
end $$;

-- ── 3. Split uq_test_attempts_in_progress by assignment_id ───────────────────
drop index if exists public.uq_test_attempts_in_progress;

create unique index if not exists uq_test_attempts_in_progress_practice
  on public.test_attempts (user_id, test_id)
  where status = 'in_progress' and assignment_id is null;

create unique index if not exists uq_test_attempts_in_progress_assignment
  on public.test_attempts (user_id, assignment_id)
  where status = 'in_progress' and assignment_id is not null;

-- ── 4. Attempt integrity, receipt columns & state-machine guard ──────────────
alter table public.test_attempts
  add column if not exists receipt_code text,
  add column if not exists receipt_hash text;

create unique index if not exists uq_test_attempts_receipt_code
  on public.test_attempts (receipt_code) where receipt_code is not null;

-- Unique (id, org_id) enables composite tenant FKs on evidence tables.
create unique index if not exists uq_test_attempts_id_org
  on public.test_attempts (id, org_id);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'test_attempts_expires_after_start') then
    alter table public.test_attempts
      add constraint test_attempts_expires_after_start check (expires_at > started_at) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'test_attempts_completed_has_submitted_at') then
    alter table public.test_attempts
      add constraint test_attempts_completed_has_submitted_at
      check (status <> 'completed' or submitted_at is not null) not valid;
  end if;
end $$;

create or replace function campus.guard_test_attempt_state() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'completed' and new.status <> 'completed'
     and current_setting('app.allow_reopen', true) is distinct from 'on' then
    raise exception 'Completed attempts cannot return to % without authorised reopen', new.status
      using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke all on function campus.guard_test_attempt_state() from public;

drop trigger if exists trg_guard_attempt_state on public.test_attempts;
create trigger trg_guard_attempt_state before update of status on public.test_attempts
  for each row execute function campus.guard_test_attempt_state();

-- Composite tenant FKs ensuring evidence rows cannot reference another org's attempt.
do $$
declare tbl text;
declare cname text;
begin
  foreach tbl in array array[
    'campus.proctoring_events',
    'campus.proctoring_snapshots',
    'campus.attempt_adjustments',
    'campus.incident_reviews'
  ] loop
    cname := split_part(tbl, '.', 2) || '_attempt_org_fk';
    if not exists (select 1 from pg_constraint where conname = cname) then
      execute format(
        'alter table %s add constraint %I foreign key (attempt_id, org_id) references public.test_attempts(id, org_id) on delete restrict not valid',
        tbl, cname
      );
    end if;
  end loop;
end $$;

-- ── 5. Non-negative question numeric checks ──────────────────────────────────
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'testseries_questions_marks_nonneg') then
    alter table public.testseries_questions
      add constraint testseries_questions_marks_nonneg check (marks >= 0) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'testseries_questions_negative_marks_nonneg') then
    alter table public.testseries_questions
      add constraint testseries_questions_negative_marks_nonneg check (negative_marks >= 0) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'testseries_questions_nat_tolerance_nonneg') then
    alter table public.testseries_questions
      add constraint testseries_questions_nat_tolerance_nonneg check (nat_tolerance >= 0) not valid;
  end if;
end $$;

-- ── 6. Helper bug fixes (tenancy, role & suspended-owner checks) ─────────────
create or replace function campus.is_assignment_target(p_assignment uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from campus.assignments a
      join campus.batch_members bm on bm.batch_id = a.batch_id and bm.org_id = a.org_id and bm.user_id = auth.uid()
      join campus.org_memberships m on m.org_id = bm.org_id and m.user_id = bm.user_id
     where a.id = p_assignment and m.status = 'active' and m.role = 'student' and campus.org_is_active(m.org_id)
       and (a.section_id is null or bm.section_id = a.section_id)
       and campus.meets_eligibility(a.eligibility, m.cgpa, m.active_backlogs, m.tenth_percent, m.twelfth_percent, m.department_id)
  );
$$;
revoke all on function campus.is_assignment_target(uuid) from public;
grant execute on function campus.is_assignment_target(uuid) to authenticated, service_role;

create or replace function campus.is_drive_eligible(p_drive uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from campus.placement_drives d
      join campus.org_memberships m on m.org_id = d.org_id and m.user_id = auth.uid()
     where d.id = p_drive and m.role = 'student' and m.status = 'active' and campus.org_is_active(m.org_id)
       and (
         cardinality(d.batch_ids) = 0
         or exists (
           select 1 from campus.batch_members bm
            where bm.user_id = m.user_id
              and bm.org_id = d.org_id
              and bm.batch_id = any(d.batch_ids)
         )
       )
       and campus.meets_eligibility(d.eligibility, m.cgpa, m.active_backlogs, m.tenth_percent, m.twelfth_percent, m.department_id)
  );
$$;
revoke all on function campus.is_drive_eligible(uuid) from public;
grant execute on function campus.is_drive_eligible(uuid) to authenticated, service_role;

create or replace function campus.test_usable_by_org(p_test uuid, p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tests t
     where t.id = p_test
       and t.deleted_at is null
       and (
         t.owner_org_id = p_org
         or (t.owner_org_id = '00000000-0000-0000-0000-00000000f0f0' and t.visibility = 'public' and t.is_published = true)
         or (
           t.is_published = true
           and campus.org_is_active(t.owner_org_id)
           and exists (select 1 from campus.test_shares s where s.test_id = t.id and s.org_id = p_org)
         )
       )
  );
$$;
revoke all on function campus.test_usable_by_org(uuid, uuid) from public;
grant execute on function campus.test_usable_by_org(uuid, uuid) to authenticated, service_role;

-- ── 7. Enable FORCE ROW LEVEL SECURITY on core assessment/campus tables ──────
-- Note: postgres superuser (service connections in prod/dev/CI) bypasses FORCE RLS,
-- while non-superuser table owners are forced through RLS policies.
do $$
declare tbl text;
begin
  foreach tbl in array array[
    'public.test_attempt_questions',
    'campus.proctoring_events',
    'campus.proctoring_snapshots',
    'campus.attempt_adjustments',
    'campus.incident_reviews',
    'campus.audit_log'
  ] loop
    execute format('alter table %s force row level security', tbl);
  end loop;
end $$;
