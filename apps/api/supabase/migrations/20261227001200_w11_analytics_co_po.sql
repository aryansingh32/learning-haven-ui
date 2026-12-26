-- =============================================================================
-- W11: Analytics, CO/PO Attainment, Psychometrics, Remedial Plans & Timings
-- Migration range: 20261227001200..20261227001249
-- Covers: A5.01-A5.08, C2.05-C2.07, E4.12, I3.12, I3.13, I6.01, I6.02, I6.04,
--         J1.03-J1.11, J2.02, J2.04, J2.06, J3.01, J3.02, J3.04-J3.08, J3.10,
--         J4.01-J4.07
--
-- Security invariants:
--   * Every table carries org_id FK -> campus.organizations + composite tenant FKs.
--   * RLS enabled AND forced on every table, policies strictly TO authenticated
--     using (select auth.uid()) and campus.has_org_permission().
--   * All FK columns indexed.
--   * Security-definer functions pin search_path = ''.
--   * Same-org triggers guard cross-tenant question_co_mappings, remedial_plans
--     student rosters, and question_response_timings.
--   * S1 public.test_attempt_questions snapshots remain strictly immutable.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 0. Pure JSONB validators (immutable, search_path = '')
-- ---------------------------------------------------------------------------

create or replace function campus.valid_po_mappings(p_map jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_key text;
  v_val jsonb;
  v_num numeric;
begin
  if p_map is null or jsonb_typeof(p_map) <> 'object' then
    return false;
  end if;

  for v_key, v_val in select key, value from jsonb_each(p_map)
  loop
    if char_length(trim(v_key)) not between 1 and 24 then
      return false;
    end if;
    if jsonb_typeof(v_val) <> 'number' then
      return false;
    end if;
    v_num := (v_val #>> '{}')::numeric;
    if v_num < 0 or v_num > 3 then
      return false;
    end if;
  end loop;

  return true;
end $$;

revoke all on function campus.valid_po_mappings(jsonb) from public, anon;
grant execute on function campus.valid_po_mappings(jsonb) to authenticated;

create or replace function campus.valid_cia_components(p_components jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_item jsonb;
  v_weight numeric;
  v_max numeric;
begin
  if p_components is null or jsonb_typeof(p_components) <> 'array' then
    return false;
  end if;
  if jsonb_array_length(p_components) = 0 or jsonb_array_length(p_components) > 40 then
    return false;
  end if;

  for v_item in select jsonb_array_elements(p_components)
  loop
    if jsonb_typeof(v_item) <> 'object' then
      return false;
    end if;
    if not (
      v_item ? 'label'
      and v_item ? 'assignmentIds'
      and v_item ? 'weightPercent'
      and v_item ? 'maxMarks'
    ) then
      return false;
    end if;
    if jsonb_typeof(v_item->'label') <> 'string'
       or char_length(trim(v_item->>'label')) not between 1 and 80 then
      return false;
    end if;
    if jsonb_typeof(v_item->'assignmentIds') <> 'array' then
      return false;
    end if;
    if jsonb_typeof(v_item->'weightPercent') <> 'number'
       or jsonb_typeof(v_item->'maxMarks') <> 'number' then
      return false;
    end if;
    v_weight := (v_item->>'weightPercent')::numeric;
    v_max := (v_item->>'maxMarks')::numeric;
    if v_weight < 0 or v_weight > 100 then
      return false;
    end if;
    if v_max <= 0 or v_max > 10000 then
      return false;
    end if;
  end loop;

  return true;
end $$;

revoke all on function campus.valid_cia_components(jsonb) from public, anon;
grant execute on function campus.valid_cia_components(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 1. campus.course_outcomes
-- ---------------------------------------------------------------------------

create table if not exists campus.course_outcomes (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references campus.organizations(id) on delete cascade,
  subject_id      uuid not null,
  code            text not null check (char_length(trim(code)) between 1 and 24),
  description     text not null default '' check (char_length(description) <= 1000),
  target_percent  numeric(5,2) not null default 60 check (target_percent >= 0 and target_percent <= 100),
  po_mappings     jsonb not null default '{}'::jsonb check (campus.valid_po_mappings(po_mappings)),
  created_by      uuid references public.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (id, org_id),
  unique (org_id, subject_id, code),
  foreign key (subject_id, org_id) references campus.subjects(id, org_id) on delete cascade
);

create index if not exists idx_course_outcomes_org
  on campus.course_outcomes (org_id);
create index if not exists idx_course_outcomes_subject_org
  on campus.course_outcomes (subject_id, org_id);
create index if not exists idx_course_outcomes_created_by
  on campus.course_outcomes (created_by) where created_by is not null;

drop trigger if exists trg_course_outcomes_updated_at on campus.course_outcomes;
create trigger trg_course_outcomes_updated_at
  before update on campus.course_outcomes
  for each row execute function public.update_updated_at();

drop trigger if exists audit_row on campus.course_outcomes;
create trigger audit_row
  after insert or update or delete on campus.course_outcomes
  for each row execute function campus.audit_row();

alter table campus.course_outcomes enable row level security;
alter table campus.course_outcomes force row level security;
revoke all on campus.course_outcomes from public, anon;
grant select, insert, update, delete on campus.course_outcomes to authenticated;

drop policy if exists course_outcomes_select on campus.course_outcomes;
create policy course_outcomes_select on campus.course_outcomes
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'assessments.grade')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

drop policy if exists course_outcomes_write on campus.course_outcomes;
create policy course_outcomes_write on campus.course_outcomes
  for all to authenticated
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

-- ---------------------------------------------------------------------------
-- 2. campus.question_co_mappings
-- ---------------------------------------------------------------------------

create table if not exists campus.question_co_mappings (
  org_id       uuid not null references campus.organizations(id) on delete cascade,
  question_id  uuid not null references public.testseries_questions(id) on delete cascade,
  co_id        uuid not null,
  weight       numeric(4,2) not null default 1 check (weight > 0 and weight <= 10),
  created_at   timestamptz not null default now(),
  primary key (question_id, co_id),
  foreign key (co_id, org_id) references campus.course_outcomes(id, org_id) on delete cascade
);

create index if not exists idx_question_co_mappings_org
  on campus.question_co_mappings (org_id);
create index if not exists idx_question_co_mappings_co_org
  on campus.question_co_mappings (co_id, org_id);
create index if not exists idx_question_co_mappings_question
  on campus.question_co_mappings (question_id);

create or replace function campus.check_question_co_mapping_org()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q_owner uuid;
begin
  select q.owner_org_id into v_q_owner
    from public.testseries_questions q
   where q.id = new.question_id;

  if not found then
    raise exception 'Question does not exist' using errcode = '23503';
  end if;

  -- Allow questions owned by this college, platform bank questions, or questions explicitly shared to this college.
  if v_q_owner is distinct from new.org_id
     and v_q_owner is distinct from '00000000-0000-0000-0000-00000000f0f0'::uuid
     and not exists (
       select 1 from campus.question_shares qs
        where qs.question_id = new.question_id
          and qs.org_id = new.org_id
     ) then
    raise exception 'Question does not belong to this college or is not shared with it.'
      using errcode = '23514';
  end if;

  return new;
end $$;

revoke all on function campus.check_question_co_mapping_org() from public, anon, authenticated;

drop trigger if exists trg_question_co_mapping_org on campus.question_co_mappings;
create trigger trg_question_co_mapping_org
  before insert or update on campus.question_co_mappings
  for each row execute function campus.check_question_co_mapping_org();

drop trigger if exists audit_row on campus.question_co_mappings;
create trigger audit_row
  after insert or update or delete on campus.question_co_mappings
  for each row execute function campus.audit_row();

alter table campus.question_co_mappings enable row level security;
alter table campus.question_co_mappings force row level security;
revoke all on campus.question_co_mappings from public, anon;
grant select, insert, update, delete on campus.question_co_mappings to authenticated;

drop policy if exists question_co_mappings_select on campus.question_co_mappings;
create policy question_co_mappings_select on campus.question_co_mappings
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'assessments.grade')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

drop policy if exists question_co_mappings_write on campus.question_co_mappings;
create policy question_co_mappings_write on campus.question_co_mappings
  for all to authenticated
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

-- ---------------------------------------------------------------------------
-- 3. campus.cia_schemes
-- ---------------------------------------------------------------------------

create table if not exists campus.cia_schemes (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references campus.organizations(id) on delete cascade,
  subject_id        uuid not null,
  academic_year_id  uuid,
  semester_id       uuid,
  name              text not null check (char_length(trim(name)) between 1 and 120),
  components        jsonb not null check (campus.valid_cia_components(components)),
  created_by        uuid references public.users(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (id, org_id),
  foreign key (subject_id, org_id) references campus.subjects(id, org_id) on delete cascade,
  foreign key (academic_year_id, org_id) references campus.academic_years(id, org_id) on delete set null (academic_year_id),
  foreign key (semester_id, org_id) references campus.semesters(id, org_id) on delete set null (semester_id)
);

create index if not exists idx_cia_schemes_org
  on campus.cia_schemes (org_id);
create index if not exists idx_cia_schemes_subject_org
  on campus.cia_schemes (subject_id, org_id);
create index if not exists idx_cia_schemes_year_org
  on campus.cia_schemes (academic_year_id, org_id) where academic_year_id is not null;
create index if not exists idx_cia_schemes_semester_org
  on campus.cia_schemes (semester_id, org_id) where semester_id is not null;
create index if not exists idx_cia_schemes_created_by
  on campus.cia_schemes (created_by) where created_by is not null;

drop trigger if exists trg_cia_schemes_updated_at on campus.cia_schemes;
create trigger trg_cia_schemes_updated_at
  before update on campus.cia_schemes
  for each row execute function public.update_updated_at();

drop trigger if exists audit_row on campus.cia_schemes;
create trigger audit_row
  after insert or update or delete on campus.cia_schemes
  for each row execute function campus.audit_row();

alter table campus.cia_schemes enable row level security;
alter table campus.cia_schemes force row level security;
revoke all on campus.cia_schemes from public, anon;
grant select, insert, update, delete on campus.cia_schemes to authenticated;

drop policy if exists cia_schemes_select on campus.cia_schemes;
create policy cia_schemes_select on campus.cia_schemes
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'assessments.grade')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

drop policy if exists cia_schemes_write on campus.cia_schemes;
create policy cia_schemes_write on campus.cia_schemes
  for all to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'assessments.grade')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  )
  with check (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'assessments.grade')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

-- ---------------------------------------------------------------------------
-- 4. campus.remedial_plans
-- ---------------------------------------------------------------------------

create table if not exists campus.remedial_plans (
  id                    uuid primary key default gen_random_uuid(),
  org_id                uuid not null references campus.organizations(id) on delete cascade,
  title                 text not null check (char_length(trim(title)) between 1 and 160),
  subject_id            uuid,
  source_assignment_id  uuid,
  target_assignment_id  uuid,
  student_ids           uuid[] not null default '{}'::uuid[],
  reason                text not null default '' check (char_length(reason) <= 1000),
  scheduled_for         timestamptz,
  status                text not null default 'draft' check (status in ('draft', 'scheduled', 'completed', 'cancelled')),
  created_by            uuid references public.users(id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (id, org_id),
  foreign key (subject_id, org_id) references campus.subjects(id, org_id) on delete set null (subject_id),
  foreign key (source_assignment_id, org_id) references campus.assignments(id, org_id) on delete set null (source_assignment_id),
  foreign key (target_assignment_id, org_id) references campus.assignments(id, org_id) on delete set null (target_assignment_id)
);

create index if not exists idx_remedial_plans_org_status
  on campus.remedial_plans (org_id, status);
create index if not exists idx_remedial_plans_subject_org
  on campus.remedial_plans (subject_id, org_id) where subject_id is not null;
create index if not exists idx_remedial_plans_source_assignment
  on campus.remedial_plans (source_assignment_id, org_id) where source_assignment_id is not null;
create index if not exists idx_remedial_plans_target_assignment
  on campus.remedial_plans (target_assignment_id, org_id) where target_assignment_id is not null;
create index if not exists idx_remedial_plans_created_by
  on campus.remedial_plans (created_by) where created_by is not null;

create or replace function campus.check_remedial_plan_students_org()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_missing_count integer;
begin
  if new.student_ids is null or cardinality(new.student_ids) = 0 then
    return new;
  end if;

  if cardinality(new.student_ids) > 2000 then
    raise exception 'A remedial plan cannot include more than 2000 students.'
      using errcode = '23514';
  end if;

  select count(*) into v_missing_count
    from unnest(new.student_ids) as sid(user_id)
   where not exists (
     select 1 from campus.org_memberships m
      where m.org_id = new.org_id
        and m.user_id = sid.user_id
   );

  if v_missing_count > 0 then
    raise exception 'All students in a remedial plan must belong to this college.'
      using errcode = '23514';
  end if;

  return new;
end $$;

revoke all on function campus.check_remedial_plan_students_org() from public, anon, authenticated;

drop trigger if exists trg_remedial_plan_students_org on campus.remedial_plans;
create trigger trg_remedial_plan_students_org
  before insert or update of student_ids, org_id on campus.remedial_plans
  for each row execute function campus.check_remedial_plan_students_org();

drop trigger if exists trg_remedial_plans_updated_at on campus.remedial_plans;
create trigger trg_remedial_plans_updated_at
  before update on campus.remedial_plans
  for each row execute function public.update_updated_at();

drop trigger if exists audit_row on campus.remedial_plans;
create trigger audit_row
  after insert or update or delete on campus.remedial_plans
  for each row execute function campus.audit_row();

alter table campus.remedial_plans enable row level security;
alter table campus.remedial_plans force row level security;
revoke all on campus.remedial_plans from public, anon;
grant select, insert, update, delete on campus.remedial_plans to authenticated;

drop policy if exists remedial_plans_select on campus.remedial_plans;
create policy remedial_plans_select on campus.remedial_plans
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'assessments.grade')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

drop policy if exists remedial_plans_write on campus.remedial_plans;
create policy remedial_plans_write on campus.remedial_plans
  for all to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'assessments.grade')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  )
  with check (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'assessments.grade')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

-- ---------------------------------------------------------------------------
-- 5. campus.question_response_timings
-- ---------------------------------------------------------------------------

create table if not exists campus.question_response_timings (
  org_id           uuid not null references campus.organizations(id) on delete cascade,
  attempt_id       uuid not null,
  question_id      uuid not null references public.testseries_questions(id) on delete restrict,
  elapsed_seconds  numeric(8,2) not null check (elapsed_seconds >= 0),
  updated_at       timestamptz not null default now(),
  primary key (attempt_id, question_id),
  foreign key (attempt_id, org_id) references public.test_attempts(id, org_id) on delete cascade
);

create index if not exists idx_question_response_timings_org_attempt
  on campus.question_response_timings (org_id, attempt_id);
create index if not exists idx_question_response_timings_question
  on campus.question_response_timings (question_id);

create or replace function campus.check_question_timing_attempt()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_test_id uuid;
begin
  select ta.test_id into v_test_id
    from public.test_attempts ta
   where ta.id = new.attempt_id
     and ta.org_id = new.org_id;

  if not found then
    raise exception 'Attempt does not belong to this college.' using errcode = '23514';
  end if;

  if exists (select 1 from public.test_attempt_questions taq where taq.attempt_id = new.attempt_id) then
    if not exists (
      select 1 from public.test_attempt_questions taq
       where taq.attempt_id = new.attempt_id
         and taq.question_id = new.question_id
    ) then
      raise exception 'Question is not part of this attempt snapshot.' using errcode = '23514';
    end if;
  elsif not exists (
    select 1 from public.test_questions tq
     where tq.test_id = v_test_id
       and tq.question_id = new.question_id
  ) then
    raise exception 'Question is not part of this attempt test.' using errcode = '23514';
  end if;

  return new;
end $$;

revoke all on function campus.check_question_timing_attempt() from public, anon, authenticated;

drop trigger if exists trg_question_timing_attempt on campus.question_response_timings;
create trigger trg_question_timing_attempt
  before insert or update on campus.question_response_timings
  for each row execute function campus.check_question_timing_attempt();

drop trigger if exists trg_question_response_timings_updated_at on campus.question_response_timings;
create trigger trg_question_response_timings_updated_at
  before update on campus.question_response_timings
  for each row execute function public.update_updated_at();

alter table campus.question_response_timings enable row level security;
alter table campus.question_response_timings force row level security;
revoke all on campus.question_response_timings from public, anon;
grant select, insert, update on campus.question_response_timings to authenticated;

drop policy if exists question_response_timings_select on campus.question_response_timings;
create policy question_response_timings_select on campus.question_response_timings
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      exists (
        select 1 from public.test_attempts ta
         where ta.id = question_response_timings.attempt_id
           and ta.user_id = (select auth.uid())
      )
      or campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'assessments.grade')
      or campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

drop policy if exists question_response_timings_insert on campus.question_response_timings;
create policy question_response_timings_insert on campus.question_response_timings
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and exists (
      select 1 from public.test_attempts ta
       where ta.id = question_response_timings.attempt_id
         and ta.org_id = question_response_timings.org_id
         and ta.user_id = (select auth.uid())
         and ta.status = 'in_progress'
    )
  );

drop policy if exists question_response_timings_update on campus.question_response_timings;
create policy question_response_timings_update on campus.question_response_timings
  for update to authenticated
  using (
    (select auth.uid()) is not null
    and exists (
      select 1 from public.test_attempts ta
       where ta.id = question_response_timings.attempt_id
         and ta.org_id = question_response_timings.org_id
         and ta.user_id = (select auth.uid())
         and ta.status = 'in_progress'
    )
  )
  with check (
    (select auth.uid()) is not null
    and exists (
      select 1 from public.test_attempts ta
       where ta.id = question_response_timings.attempt_id
         and ta.org_id = question_response_timings.org_id
         and ta.user_id = (select auth.uid())
         and ta.status = 'in_progress'
    )
  );
