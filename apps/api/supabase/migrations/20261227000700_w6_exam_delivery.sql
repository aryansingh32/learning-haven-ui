-- =============================================================================
-- W6 — Exam Delivery, Durable Judge Queue & My College Exam UX
-- Migration: 20261227000700_w6_exam_delivery.sql
--
-- Additive & backward-compatible with existing student/attempt flows, S1
-- immutable snapshots (public.test_attempt_questions), and W3 translations.
-- =============================================================================

-- ── 1. Additive columns on public.test_attempts ─────────────────────────────
alter table public.test_attempts
  add column if not exists selected_language text not null default 'en',
  add column if not exists low_bandwidth boolean not null default false,
  add column if not exists grading_status text not null default 'complete',
  add column if not exists last_client_sync_at timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'test_attempts_selected_language_check') then
    alter table public.test_attempts
      add constraint test_attempts_selected_language_check
      check (length(selected_language) between 2 and 16);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'test_attempts_grading_status_check') then
    alter table public.test_attempts
      add constraint test_attempts_grading_status_check
      check (grading_status in ('complete', 'pending', 'partial', 'failed'));
  end if;
end $$;

create index if not exists idx_test_attempts_org_grading_status
  on public.test_attempts (org_id, grading_status)
  where org_id is not null and grading_status <> 'complete';

-- ── 2. Durable Postgres-backed coding judge queue ───────────────────────────
create table if not exists campus.coding_grade_jobs (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references campus.organizations(id) on delete restrict,
  attempt_id         uuid not null references public.test_attempts(id) on delete restrict,
  question_id        uuid not null references public.testseries_questions(id) on delete restrict,
  user_id            uuid not null references public.users(id) on delete restrict,
  language           text not null check (language in ('python', 'java', 'cpp', 'javascript')),
  status             text not null default 'queued'
                       check (status in ('queued', 'running', 'completed', 'failed', 'retrying')),
  attempts           integer not null default 0 check (attempts >= 0),
  max_attempts       integer not null default 5 check (max_attempts between 1 and 20),
  next_run_at        timestamptz not null default now(),
  last_error         text check (last_error is null or length(last_error) <= 4000),
  verdict            jsonb check (verdict is null or jsonb_typeof(verdict) = 'object'),
  cpu_limit_ms       integer not null default 5000 check (cpu_limit_ms between 500 and 60000),
  memory_limit_kb    integer not null default 262144 check (memory_limit_kb between 16384 and 2097152),
  output_limit_bytes integer not null default 1048576 check (output_limit_bytes between 1024 and 16777216),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  completed_at       timestamptz,
  constraint coding_grade_jobs_attempt_org_fk
    foreign key (attempt_id, org_id) references public.test_attempts(id, org_id) on delete restrict
);

create index if not exists idx_coding_grade_jobs_poll
  on campus.coding_grade_jobs (status, next_run_at);
create index if not exists idx_coding_grade_jobs_active_poll
  on campus.coding_grade_jobs (next_run_at, created_at)
  where status in ('queued', 'retrying');
create index if not exists idx_coding_grade_jobs_attempt
  on campus.coding_grade_jobs (attempt_id);
create index if not exists idx_coding_grade_jobs_org_status
  on campus.coding_grade_jobs (org_id, status, created_at desc);
create index if not exists idx_coding_grade_jobs_question
  on campus.coding_grade_jobs (question_id);
create index if not exists idx_coding_grade_jobs_user
  on campus.coding_grade_jobs (user_id);

-- Only one active job per (attempt, question) at a time so retries stay idempotent.
create unique index if not exists uq_coding_grade_jobs_active
  on campus.coding_grade_jobs (attempt_id, question_id)
  where status in ('queued', 'running', 'retrying');

drop trigger if exists trg_coding_grade_jobs_updated_at on campus.coding_grade_jobs;
create trigger trg_coding_grade_jobs_updated_at
  before update on campus.coding_grade_jobs
  for each row execute function public.update_updated_at();

alter table campus.coding_grade_jobs enable row level security;
alter table campus.coding_grade_jobs force row level security;

revoke all on campus.coding_grade_jobs from public, anon, authenticated;
grant select on campus.coding_grade_jobs to authenticated;
grant all on campus.coding_grade_jobs to service_role;

drop policy if exists coding_grade_jobs_staff_select on campus.coding_grade_jobs;
create policy coding_grade_jobs_staff_select on campus.coding_grade_jobs
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.grade')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

-- ── 3. Persistent rough-work scratchpad (student-only) ──────────────────────
create table if not exists campus.attempt_scratchpads (
  attempt_id uuid primary key references public.test_attempts(id) on delete restrict,
  user_id    uuid not null references public.users(id) on delete restrict,
  org_id     uuid not null references campus.organizations(id) on delete restrict,
  content    text not null default '' check (length(content) <= 50000),
  updated_at timestamptz not null default now(),
  constraint attempt_scratchpads_attempt_org_fk
    foreign key (attempt_id, org_id) references public.test_attempts(id, org_id) on delete restrict
);

create index if not exists idx_attempt_scratchpads_user
  on campus.attempt_scratchpads (user_id);
create index if not exists idx_attempt_scratchpads_org
  on campus.attempt_scratchpads (org_id);
create index if not exists idx_attempt_scratchpads_attempt_org
  on campus.attempt_scratchpads (attempt_id, org_id);

drop trigger if exists trg_attempt_scratchpads_updated_at on campus.attempt_scratchpads;
create trigger trg_attempt_scratchpads_updated_at
  before update on campus.attempt_scratchpads
  for each row execute function public.update_updated_at();

alter table campus.attempt_scratchpads enable row level security;
alter table campus.attempt_scratchpads force row level security;

revoke all on campus.attempt_scratchpads from public, anon, authenticated;
grant select, insert, update on campus.attempt_scratchpads to authenticated;
grant all on campus.attempt_scratchpads to service_role;

drop policy if exists attempt_scratchpads_select_own on campus.attempt_scratchpads;
create policy attempt_scratchpads_select_own on campus.attempt_scratchpads
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and user_id = (select auth.uid())
    and exists (
      select 1 from public.test_attempts ta
       where ta.id = attempt_scratchpads.attempt_id
         and ta.user_id = (select auth.uid())
         and ta.org_id = attempt_scratchpads.org_id
    )
  );

drop policy if exists attempt_scratchpads_insert_own on campus.attempt_scratchpads;
create policy attempt_scratchpads_insert_own on campus.attempt_scratchpads
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and user_id = (select auth.uid())
    and exists (
      select 1 from public.test_attempts ta
       where ta.id = attempt_scratchpads.attempt_id
         and ta.user_id = (select auth.uid())
         and ta.org_id = attempt_scratchpads.org_id
         and ta.status = 'in_progress'
    )
  );

drop policy if exists attempt_scratchpads_update_own on campus.attempt_scratchpads;
create policy attempt_scratchpads_update_own on campus.attempt_scratchpads
  for update to authenticated
  using (
    (select auth.uid()) is not null
    and user_id = (select auth.uid())
    and exists (
      select 1 from public.test_attempts ta
       where ta.id = attempt_scratchpads.attempt_id
         and ta.user_id = (select auth.uid())
         and ta.org_id = attempt_scratchpads.org_id
         and ta.status = 'in_progress'
    )
  )
  with check (
    (select auth.uid()) is not null
    and user_id = (select auth.uid())
    and exists (
      select 1 from public.test_attempts ta
       where ta.id = attempt_scratchpads.attempt_id
         and ta.user_id = (select auth.uid())
         and ta.org_id = attempt_scratchpads.org_id
         and ta.status = 'in_progress'
    )
  );

-- ── 4. Server-authoritative per-question timers ─────────────────────────────
create table if not exists campus.attempt_question_timers (
  attempt_id    uuid not null references public.test_attempts(id) on delete restrict,
  question_id   uuid not null references public.testseries_questions(id) on delete restrict,
  org_id        uuid not null references campus.organizations(id) on delete restrict,
  user_id       uuid not null references public.users(id) on delete restrict,
  started_at    timestamptz not null default now(),
  seconds_limit integer not null check (seconds_limit between 10 and 14400),
  expired_at    timestamptz,
  primary key (attempt_id, question_id),
  constraint attempt_question_timers_attempt_org_fk
    foreign key (attempt_id, org_id) references public.test_attempts(id, org_id) on delete restrict
);

create index if not exists idx_attempt_question_timers_org_attempt
  on campus.attempt_question_timers (org_id, attempt_id);
create index if not exists idx_attempt_question_timers_user
  on campus.attempt_question_timers (user_id);
create index if not exists idx_attempt_question_timers_question
  on campus.attempt_question_timers (question_id);

alter table campus.attempt_question_timers enable row level security;
alter table campus.attempt_question_timers force row level security;

revoke all on campus.attempt_question_timers from public, anon, authenticated;
grant select on campus.attempt_question_timers to authenticated;
grant all on campus.attempt_question_timers to service_role;

drop policy if exists attempt_question_timers_select on campus.attempt_question_timers;
create policy attempt_question_timers_select on campus.attempt_question_timers
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      user_id = (select auth.uid())
      or campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'assessments.grade')
      or campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

-- ── 5. Adaptive branching rules (staff-only RLS — zero answer leak) ─────────
create table if not exists campus.exam_adaptive_rules (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references campus.organizations(id) on delete restrict,
  assignment_id      uuid not null,
  source_question_id uuid not null references public.testseries_questions(id) on delete restrict,
  condition          text not null check (condition in ('correct', 'incorrect', 'score_gte', 'score_lt')),
  threshold          numeric,
  target_difficulty  text check (target_difficulty is null or target_difficulty in ('easy', 'medium', 'hard', 'expert')),
  next_question_id   uuid references public.testseries_questions(id) on delete restrict,
  created_at         timestamptz not null default now(),
  constraint exam_adaptive_rules_assignment_org_fk
    foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete restrict,
  constraint exam_adaptive_rules_threshold_check
    check ((condition in ('score_gte', 'score_lt')) = (threshold is not null)),
  constraint exam_adaptive_rules_target_check
    check (next_question_id is not null or target_difficulty is not null),
  constraint exam_adaptive_rules_no_self_loop
    check (next_question_id is null or next_question_id <> source_question_id)
);

create index if not exists idx_exam_adaptive_rules_lookup
  on campus.exam_adaptive_rules (org_id, assignment_id, source_question_id);
create index if not exists idx_exam_adaptive_rules_assignment_org
  on campus.exam_adaptive_rules (assignment_id, org_id);
create index if not exists idx_exam_adaptive_rules_source_question
  on campus.exam_adaptive_rules (source_question_id);
create index if not exists idx_exam_adaptive_rules_next_question
  on campus.exam_adaptive_rules (next_question_id)
  where next_question_id is not null;

-- Guard against cross-college question references inside adaptive rules.
create or replace function campus.check_adaptive_rule_org()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_src_org uuid;
  v_next_org uuid;
  c_platform constant uuid := '00000000-0000-0000-0000-00000000f0f0';
begin
  select q.owner_org_id into v_src_org
    from public.testseries_questions q
   where q.id = new.source_question_id;
  if v_src_org is null or (v_src_org <> new.org_id and v_src_org <> c_platform) then
    raise exception 'Adaptive rule source question must belong to this college or platform bank'
      using errcode = 'check_violation';
  end if;
  if new.next_question_id is not null then
    select q.owner_org_id into v_next_org
      from public.testseries_questions q
     where q.id = new.next_question_id;
    if v_next_org is null or (v_next_org <> new.org_id and v_next_org <> c_platform) then
      raise exception 'Adaptive rule target question must belong to this college or platform bank'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;

revoke all on function campus.check_adaptive_rule_org() from public, anon, authenticated;

drop trigger if exists trg_check_adaptive_rule_org on campus.exam_adaptive_rules;
create trigger trg_check_adaptive_rule_org
  before insert or update on campus.exam_adaptive_rules
  for each row execute function campus.check_adaptive_rule_org();

alter table campus.exam_adaptive_rules enable row level security;
alter table campus.exam_adaptive_rules force row level security;

revoke all on campus.exam_adaptive_rules from public, anon, authenticated;
grant select, insert, update, delete on campus.exam_adaptive_rules to authenticated;
grant all on campus.exam_adaptive_rules to service_role;

drop policy if exists exam_adaptive_rules_staff_select on campus.exam_adaptive_rules;
create policy exam_adaptive_rules_staff_select on campus.exam_adaptive_rules
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'assessments.grade')
      or campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

drop policy if exists exam_adaptive_rules_staff_write on campus.exam_adaptive_rules;
create policy exam_adaptive_rules_staff_write on campus.exam_adaptive_rules
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

drop policy if exists exam_adaptive_rules_staff_update on campus.exam_adaptive_rules;
create policy exam_adaptive_rules_staff_update on campus.exam_adaptive_rules
  for update to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  )
  with check (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

drop policy if exists exam_adaptive_rules_staff_delete on campus.exam_adaptive_rules;
create policy exam_adaptive_rules_staff_delete on campus.exam_adaptive_rules
  for delete to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );
