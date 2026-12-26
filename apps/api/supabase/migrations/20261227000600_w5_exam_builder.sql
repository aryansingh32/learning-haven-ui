-- =============================================================================
-- W5 — Exam Builder, Audience, Eligibility, Structure, Rules & Templates
-- Migration: 20261227000600_w5_exam_builder.sql
--
-- Checklist IDs: A1.01-A1.05, A1.08, A1.09, A1.11, A4.01, A4.06,
--   C3.01-C3.03, D1.01-D1.05, D1.07-D1.14, D2.01-D2.04, D2.06-D2.10,
--   D3.01-D3.06, D3.08, D3.09, D3.11-D3.15, D4.02-D4.14, I3.04, N2.08
--
-- Backward-compatible & additive: preserves campus.assignments legacy columns,
-- status check, result_release enum, and existing RLS/RPC contracts.
-- =============================================================================

-- ── 1. Helper validators ─────────────────────────────────────────────────────
create or replace function campus.valid_difficulty_distribution(p_dist jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_dist is null or (
    jsonb_typeof(p_dist) = 'object'
    and not exists (
      select 1
        from jsonb_each(p_dist) as kv(k, v)
       where kv.k not in ('easy', 'medium', 'hard', 'expert')
          or jsonb_typeof(kv.v) <> 'number'
          or (kv.v::text)::numeric < 0
          or (kv.v::text)::numeric > 100
    )
    and coalesce((
      select sum((kv.v::text)::numeric)
        from jsonb_each(p_dist) as kv(k, v)
    ), 0) between 0 and 100
  );
$$;

revoke all on function campus.valid_difficulty_distribution(jsonb) from public;
grant execute on function campus.valid_difficulty_distribution(jsonb) to authenticated, service_role;

create or replace function campus.valid_extended_eligibility(p_rules jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_rules is not null
    and jsonb_typeof(p_rules) = 'object'
    and not exists (
      select 1
        from jsonb_object_keys(p_rules) as k
       where k not in (
         'minCgpa', 'maxBacklogs', 'minTenth', 'minTwelfth', 'departmentIds',
         'minAttendancePercent', 'minPreviousScore', 'previousExamId',
         'requiredCourseIds', 'placementCriteria'
       )
    )
    and (
      not (p_rules ? 'minCgpa')
      or (jsonb_typeof(p_rules->'minCgpa') = 'number' and (p_rules->>'minCgpa')::numeric between 0 and 10)
    )
    and (
      not (p_rules ? 'maxBacklogs')
      or (jsonb_typeof(p_rules->'maxBacklogs') = 'number' and (p_rules->>'maxBacklogs')::numeric between 0 and 100)
    )
    and (
      not (p_rules ? 'minTenth')
      or (jsonb_typeof(p_rules->'minTenth') = 'number' and (p_rules->>'minTenth')::numeric between 0 and 100)
    )
    and (
      not (p_rules ? 'minTwelfth')
      or (jsonb_typeof(p_rules->'minTwelfth') = 'number' and (p_rules->>'minTwelfth')::numeric between 0 and 100)
    )
    and (
      not (p_rules ? 'minAttendancePercent')
      or (jsonb_typeof(p_rules->'minAttendancePercent') = 'number' and (p_rules->>'minAttendancePercent')::numeric between 0 and 100)
    )
    and (
      not (p_rules ? 'minPreviousScore')
      or (jsonb_typeof(p_rules->'minPreviousScore') = 'number' and (p_rules->>'minPreviousScore')::numeric between 0 and 100)
    )
    and (
      not (p_rules ? 'departmentIds')
      or jsonb_typeof(p_rules->'departmentIds') = 'array'
    )
    and (
      not (p_rules ? 'requiredCourseIds')
      or jsonb_typeof(p_rules->'requiredCourseIds') = 'array'
    )
    and (
      not (p_rules ? 'previousExamId')
      or (jsonb_typeof(p_rules->'previousExamId') = 'string')
    )
    and (
      not (p_rules ? 'placementCriteria')
      or jsonb_typeof(p_rules->'placementCriteria') = 'object'
    );
$$;

revoke all on function campus.valid_extended_eligibility(jsonb) from public;
grant execute on function campus.valid_extended_eligibility(jsonb) to authenticated, service_role;

-- ── 2. Extend campus.assignments backward-compatibly ─────────────────────────
alter table campus.assignments
  add column if not exists description text check (description is null or length(description) <= 5000),
  add column if not exists exam_type text check (exam_type in (
    'mid_sem','end_sem','unit_test','class_test','department_wide','subject_wise',
    'semester_wise','backlog','supplementary','retest','improvement','homework',
    'practical','placement_mock','custom'
  )),
  add column if not exists preset text not null default 'exam' check (preset in (
    'exam','homework','quiz','lab','placement'
  )),
  add column if not exists academic_year_id uuid,
  add column if not exists semester_id uuid,
  add column if not exists subject_id uuid,
  add column if not exists department_id uuid,
  add column if not exists course_id uuid references public.courses(id) on delete restrict,
  add column if not exists assigned_faculty_id uuid references public.users(id) on delete set null,
  add column if not exists passing_marks numeric(8,2) check (passing_marks is null or passing_marks >= 0),
  add column if not exists language text not null default 'en' check (length(trim(language)) between 2 and 16),
  add column if not exists mode text not null default 'online' check (mode in ('online','offline_lab','hybrid')),
  add column if not exists visibility text not null default 'assigned' check (visibility in ('private','assigned','department','org')),
  add column if not exists exam_state text not null default 'draft' check (exam_state in (
    'draft','in_review','scheduled','published','active','completed','archived'
  )),
  add column if not exists is_group_exam boolean not null default false,
  add column if not exists group_size integer check (group_size is null or group_size >= 2),
  add column if not exists group_config jsonb not null default '{}'::jsonb check (jsonb_typeof(group_config) = 'object'),
  add column if not exists navigation_mode text not null default 'free' check (navigation_mode in ('free','sequential')),
  add column if not exists allow_backtracking boolean not null default true,
  add column if not exists allow_review_flag boolean not null default true,
  add column if not exists allow_answer_changes boolean not null default true,
  add column if not exists lock_after_section boolean not null default false,
  add column if not exists timer_mode text not null default 'whole' check (timer_mode in ('whole','section','question')),
  add column if not exists late_grace_seconds integer not null default 0 check (late_grace_seconds between 0 and 3600),
  add column if not exists reject_late_submissions boolean not null default false,
  add column if not exists allow_resume boolean not null default true,
  add column if not exists auto_submit_on_expiry boolean not null default true,
  add column if not exists result_release_at timestamptz,
  add column if not exists answer_key_release_mode text not null default 'manual' check (answer_key_release_mode in (
    'never','after_close','after_result','scheduled','manual'
  )),
  add column if not exists answer_key_release_at timestamptz,
  add column if not exists feedback_timing text not null default 'after_result' check (feedback_timing in (
    'never','immediate','after_close','after_result','manual'
  )),
  add column if not exists shuffle_questions boolean not null default false,
  add column if not exists shuffle_options boolean not null default false,
  add column if not exists difficulty_distribution jsonb check (campus.valid_difficulty_distribution(difficulty_distribution)),
  add column if not exists optional_question_count integer check (optional_question_count is null or optional_question_count >= 0),
  add column if not exists approved_by uuid references public.users(id) on delete set null,
  add column if not exists approved_at timestamptz,
  add column if not exists config_version integer not null default 1 check (config_version >= 1),
  add column if not exists parent_exam_id uuid;

-- Composite org-safe FKs for academic structure & supplementary/retest linkage
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'assignments_academic_year_org_fk') then
    alter table campus.assignments
      add constraint assignments_academic_year_org_fk
      foreign key (academic_year_id, org_id) references campus.academic_years(id, org_id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'assignments_semester_org_fk') then
    alter table campus.assignments
      add constraint assignments_semester_org_fk
      foreign key (semester_id, org_id) references campus.semesters(id, org_id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'assignments_subject_org_fk') then
    alter table campus.assignments
      add constraint assignments_subject_org_fk
      foreign key (subject_id, org_id) references campus.subjects(id, org_id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'assignments_department_org_fk') then
    alter table campus.assignments
      add constraint assignments_department_org_fk
      foreign key (department_id, org_id) references campus.departments(id, org_id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'assignments_parent_exam_org_fk') then
    alter table campus.assignments
      add constraint assignments_parent_exam_org_fk
      foreign key (parent_exam_id, org_id) references campus.assignments(id, org_id) on delete set null (parent_exam_id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'assignments_parent_not_self_check') then
    alter table campus.assignments
      add constraint assignments_parent_not_self_check
      check (parent_exam_id is null or parent_exam_id <> id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'assignments_eligibility_extended_check') then
    alter table campus.assignments
      add constraint assignments_eligibility_extended_check
      check (campus.valid_extended_eligibility(eligibility));
  end if;
end $$;

-- Backfill exam_state from legacy status cleanly for existing rows
update campus.assignments
   set exam_state = status
 where exam_state = 'draft'
   and status in ('published', 'archived');

-- Indexes on all new FKs and filter columns
create index if not exists idx_assignments_academic_year on campus.assignments (academic_year_id, org_id) where academic_year_id is not null;
create index if not exists idx_assignments_semester on campus.assignments (semester_id, org_id) where semester_id is not null;
create index if not exists idx_assignments_subject on campus.assignments (subject_id, org_id) where subject_id is not null;
create index if not exists idx_assignments_department on campus.assignments (department_id, org_id) where department_id is not null;
create index if not exists idx_assignments_course on campus.assignments (course_id) where course_id is not null;
create index if not exists idx_assignments_faculty on campus.assignments (assigned_faculty_id) where assigned_faculty_id is not null;
create index if not exists idx_assignments_approved_by on campus.assignments (approved_by) where approved_by is not null;
create index if not exists idx_assignments_parent_exam on campus.assignments (parent_exam_id, org_id) where parent_exam_id is not null;
create index if not exists idx_assignments_org_exam_state on campus.assignments (org_id, exam_state);
create index if not exists idx_assignments_org_preset on campus.assignments (org_id, preset);

-- Cross-org / integrity checks on campus.assignments metadata
create or replace function campus.check_assignment_builder_refs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.semester_id is not null and new.academic_year_id is not null then
    if not exists (
      select 1 from campus.semesters s
       where s.id = new.semester_id
         and s.org_id = new.org_id
         and s.academic_year_id = new.academic_year_id
    ) then
      raise exception 'Selected semester does not belong to the selected academic year'
        using errcode = 'check_violation';
    end if;
  end if;

  if new.course_id is not null then
    if not exists (
      select 1 from public.courses c
       where c.id = new.course_id
         and c.deleted_at is null
         and (
           c.owner_org_id = new.org_id
           or (c.owner_org_id = '00000000-0000-0000-0000-00000000f0f0'::uuid and c.visibility = 'public' and c.is_published)
         )
    ) then
      raise exception 'Selected course is not available to this college'
        using errcode = 'check_violation';
    end if;
  end if;

  if new.assigned_faculty_id is not null then
    if not exists (
      select 1 from campus.org_memberships m
       where m.org_id = new.org_id
         and m.user_id = new.assigned_faculty_id
         and m.role <> 'student'
         and m.status = 'active'
    ) then
      raise exception 'Assigned faculty must be an active staff member of this college'
        using errcode = 'check_violation';
    end if;
  end if;

  if new.is_group_exam and new.group_size is not null and new.group_size < 2 then
    raise exception 'Group size must be at least 2'
      using errcode = 'check_violation';
  end if;

  -- Keep legacy status and exam_state consistent when one side is explicitly changed
  if tg_op = 'UPDATE' then
    if new.exam_state is distinct from old.exam_state and new.status is not distinct from old.status then
      if new.exam_state in ('draft', 'in_review', 'scheduled') then
        new.status := 'draft';
      elsif new.exam_state in ('published', 'active', 'completed') then
        new.status := 'published';
      elsif new.exam_state = 'archived' then
        new.status := 'archived';
      end if;
    elsif new.status is distinct from old.status and new.exam_state is not distinct from old.exam_state then
      new.exam_state := new.status;
    end if;
  elsif tg_op = 'INSERT' then
    if new.exam_state = 'draft' and new.status in ('published', 'archived') then
      new.exam_state := new.status;
    elsif new.exam_state in ('published', 'active', 'completed') and new.status = 'draft' then
      new.status := 'published';
    elsif new.exam_state = 'archived' and new.status = 'draft' then
      new.status := 'archived';
    end if;
  end if;

  return new;
end $$;

revoke all on function campus.check_assignment_builder_refs() from public;

drop trigger if exists assignments_builder_refs on campus.assignments;
create trigger assignments_builder_refs
  before insert or update of org_id, academic_year_id, semester_id, course_id, assigned_faculty_id,
    is_group_exam, group_size, exam_state, status
  on campus.assignments
  for each row execute function campus.check_assignment_builder_refs();

-- ── 3. Extend public.test_sections ───────────────────────────────────────────
alter table public.test_sections
  add column if not exists instructions text check (instructions is null or length(instructions) <= 5000),
  add column if not exists is_mandatory boolean not null default true,
  add column if not exists pass_marks numeric(8,2) check (pass_marks is null or pass_marks >= 0),
  add column if not exists negative_marks numeric(8,2) check (negative_marks is null or negative_marks >= 0),
  add column if not exists optional_pick_count integer check (optional_pick_count is null or optional_pick_count >= 1),
  add column if not exists nav_locked boolean not null default false,
  add column if not exists section_marks numeric(8,2) check (section_marks is null or section_marks >= 0),
  add column if not exists difficulty_distribution jsonb check (campus.valid_difficulty_distribution(difficulty_distribution));

-- ── 4. Multi-target Audience Targeting (D2.01-D2.05) ─────────────────────────
create table if not exists campus.assignment_audiences (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references campus.organizations(id) on delete cascade,
  assignment_id uuid not null,
  target_type   text not null check (target_type in ('org','department','branch','semester','batch','section','user')),
  target_id     uuid,
  include       boolean not null default true,
  source        text not null default 'manual' check (source in ('manual','csv')),
  note          text check (note is null or length(note) <= 300),
  created_by    uuid references public.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  constraint assignment_audiences_assignment_org_fk
    foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete restrict,
  constraint assignment_audiences_target_present_check
    check (
      (target_type = 'org' and (target_id is null or target_id = org_id))
      or (target_type <> 'org' and target_id is not null)
    )
);

create unique index if not exists uq_assignment_audiences_rule
  on campus.assignment_audiences (
    assignment_id,
    target_type,
    coalesce(target_id, '00000000-0000-0000-0000-000000000000'::uuid),
    include
  );
create index if not exists idx_assignment_audiences_org on campus.assignment_audiences (org_id);
create index if not exists idx_assignment_audiences_assignment on campus.assignment_audiences (assignment_id, org_id);
create index if not exists idx_assignment_audiences_target on campus.assignment_audiences (org_id, target_type, target_id);
create index if not exists idx_assignment_audiences_created_by on campus.assignment_audiences (created_by) where created_by is not null;

create or replace function campus.check_assignment_audience_target()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ok boolean := false;
begin
  case new.target_type
    when 'org' then
      v_ok := (new.target_id is null or new.target_id = new.org_id);
    when 'department' then
      select exists (
        select 1 from campus.departments d
         where d.id = new.target_id and d.org_id = new.org_id
      ) into v_ok;
    when 'branch' then
      select exists (
        select 1 from campus.departments d
         where d.id = new.target_id and d.org_id = new.org_id and d.kind = 'branch'
      ) into v_ok;
    when 'semester' then
      select exists (
        select 1 from campus.semesters s
         where s.id = new.target_id and s.org_id = new.org_id
      ) into v_ok;
    when 'batch' then
      select exists (
        select 1 from campus.batches b
         where b.id = new.target_id and b.org_id = new.org_id
      ) into v_ok;
    when 'section' then
      select exists (
        select 1 from campus.sections s
         where s.id = new.target_id and s.org_id = new.org_id
      ) into v_ok;
    when 'user' then
      select exists (
        select 1 from campus.org_memberships m
         where m.user_id = new.target_id and m.org_id = new.org_id
      ) into v_ok;
    else
      v_ok := false;
  end case;

  if not v_ok then
    raise exception 'Audience target (% / %) does not exist in this college', new.target_type, new.target_id
      using errcode = 'check_violation';
  end if;

  return new;
end $$;

revoke all on function campus.check_assignment_audience_target() from public;

drop trigger if exists assignment_audiences_target_check on campus.assignment_audiences;
create trigger assignment_audiences_target_check
  before insert or update of org_id, target_type, target_id
  on campus.assignment_audiences
  for each row execute function campus.check_assignment_audience_target();

drop trigger if exists audit_row on campus.assignment_audiences;
create trigger audit_row
  after insert or update or delete on campus.assignment_audiences
  for each row execute function campus.audit_row();

alter table campus.assignment_audiences enable row level security;
alter table campus.assignment_audiences force row level security;
revoke all on campus.assignment_audiences from public, anon;
grant select, insert, update, delete on campus.assignment_audiences to authenticated;
grant all on campus.assignment_audiences to service_role;

drop policy if exists assignment_audiences_select on campus.assignment_audiences;
create policy assignment_audiences_select on campus.assignment_audiences
  for select to authenticated
  using (
    (target_type = 'user' and target_id = (select auth.uid()))
    or campus.has_org_permission(org_id, 'assessments.create')
    or campus.has_org_permission(org_id, 'assessments.invigilate')
    or campus.has_org_permission(org_id, 'assessments.grade')
    or campus.has_org_permission(org_id, 'reports.view')
    or campus.has_org_permission(org_id, 'audit.view')
  );

drop policy if exists assignment_audiences_insert on campus.assignment_audiences;
create policy assignment_audiences_insert on campus.assignment_audiences
  for insert to authenticated
  with check (
    campus.has_org_permission(org_id, 'assessments.create')
    and (created_by is null or created_by = (select auth.uid()))
  );

drop policy if exists assignment_audiences_update on campus.assignment_audiences;
create policy assignment_audiences_update on campus.assignment_audiences
  for update to authenticated
  using (campus.has_org_permission(org_id, 'assessments.create'))
  with check (campus.has_org_permission(org_id, 'assessments.create'));

drop policy if exists assignment_audiences_delete on campus.assignment_audiences;
create policy assignment_audiences_delete on campus.assignment_audiences
  for delete to authenticated
  using (campus.has_org_permission(org_id, 'assessments.create'));

-- ── 5. Special Attempts (absentees, retests, improvement — D2.10) ────────────
create table if not exists campus.assignment_special_attempts (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references campus.organizations(id) on delete cascade,
  assignment_id  uuid not null,
  user_id        uuid not null,
  category       text not null default 'retest' check (category in ('absentee','retest','improvement','supplementary','medical','technical','other')),
  reason         text not null check (length(trim(reason)) between 3 and 500),
  extra_attempts integer not null default 1 check (extra_attempts between 1 and 10),
  opens_at       timestamptz,
  closes_at      timestamptz,
  granted_by     uuid references public.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  constraint assignment_special_attempts_window_check
    check (opens_at is null or closes_at is null or closes_at > opens_at),
  constraint assignment_special_attempts_assignment_org_fk
    foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete restrict,
  constraint assignment_special_attempts_member_org_fk
    foreign key (org_id, user_id) references campus.org_memberships(org_id, user_id) on delete restrict
);

create index if not exists idx_assignment_special_attempts_org on campus.assignment_special_attempts (org_id);
create index if not exists idx_assignment_special_attempts_assignment on campus.assignment_special_attempts (assignment_id, org_id);
create index if not exists idx_assignment_special_attempts_user on campus.assignment_special_attempts (org_id, user_id);
create index if not exists idx_assignment_special_attempts_granted_by on campus.assignment_special_attempts (granted_by) where granted_by is not null;

drop trigger if exists audit_row on campus.assignment_special_attempts;
create trigger audit_row
  after insert or update or delete on campus.assignment_special_attempts
  for each row execute function campus.audit_row();

alter table campus.assignment_special_attempts enable row level security;
alter table campus.assignment_special_attempts force row level security;
revoke all on campus.assignment_special_attempts from public, anon;
grant select, insert, update, delete on campus.assignment_special_attempts to authenticated;
grant all on campus.assignment_special_attempts to service_role;

drop policy if exists assignment_special_attempts_select on campus.assignment_special_attempts;
create policy assignment_special_attempts_select on campus.assignment_special_attempts
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or campus.has_org_permission(org_id, 'assessments.create')
    or campus.has_org_permission(org_id, 'assessments.invigilate')
    or campus.has_org_permission(org_id, 'reports.view')
    or campus.has_org_permission(org_id, 'audit.view')
  );

drop policy if exists assignment_special_attempts_insert on campus.assignment_special_attempts;
create policy assignment_special_attempts_insert on campus.assignment_special_attempts
  for insert to authenticated
  with check (
    campus.has_org_permission(org_id, 'assessments.create')
    and (granted_by is null or granted_by = (select auth.uid()))
  );

drop policy if exists assignment_special_attempts_update on campus.assignment_special_attempts;
create policy assignment_special_attempts_update on campus.assignment_special_attempts
  for update to authenticated
  using (campus.has_org_permission(org_id, 'assessments.create'))
  with check (campus.has_org_permission(org_id, 'assessments.create'));

drop policy if exists assignment_special_attempts_delete on campus.assignment_special_attempts;
create policy assignment_special_attempts_delete on campus.assignment_special_attempts
  for delete to authenticated
  using (campus.has_org_permission(org_id, 'assessments.create'));

-- ── 6. Exam Templates & Immutable Version Snapshots (C3.02, C3.03, D1.14) ────
create table if not exists campus.exam_templates (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references campus.organizations(id) on delete cascade,
  name          text not null check (length(trim(name)) between 2 and 160),
  description   text check (description is null or length(description) <= 2000),
  category      text not null default 'general' check (category in ('subject','semester','department','placement','general')),
  subject_id    uuid,
  department_id uuid,
  visibility    text not null default 'org' check (visibility in ('private','department','org')),
  version       integer not null default 1 check (version >= 1),
  config        jsonb not null default '{}'::jsonb check (jsonb_typeof(config) = 'object'),
  created_by    uuid references public.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  archived_at   timestamptz,
  constraint exam_templates_id_org_key unique (id, org_id),
  constraint exam_templates_subject_org_fk
    foreign key (subject_id, org_id) references campus.subjects(id, org_id) on delete restrict,
  constraint exam_templates_department_org_fk
    foreign key (department_id, org_id) references campus.departments(id, org_id) on delete restrict
);

create index if not exists idx_exam_templates_org on campus.exam_templates (org_id);
create index if not exists idx_exam_templates_org_category on campus.exam_templates (org_id, category) where archived_at is null;
create index if not exists idx_exam_templates_org_visibility on campus.exam_templates (org_id, visibility);
create index if not exists idx_exam_templates_subject on campus.exam_templates (subject_id, org_id) where subject_id is not null;
create index if not exists idx_exam_templates_department on campus.exam_templates (department_id, org_id) where department_id is not null;
create index if not exists idx_exam_templates_created_by on campus.exam_templates (created_by) where created_by is not null;

drop trigger if exists exam_templates_updated_at on campus.exam_templates;
create trigger exam_templates_updated_at
  before update on campus.exam_templates
  for each row execute function public.update_updated_at();

drop trigger if exists audit_row on campus.exam_templates;
create trigger audit_row
  after insert or update or delete on campus.exam_templates
  for each row execute function campus.audit_row();

alter table campus.exam_templates enable row level security;
alter table campus.exam_templates force row level security;
revoke all on campus.exam_templates from public, anon;
grant select, insert, update, delete on campus.exam_templates to authenticated;
grant all on campus.exam_templates to service_role;

drop policy if exists exam_templates_select on campus.exam_templates;
create policy exam_templates_select on campus.exam_templates
  for select to authenticated
  using (
    (
      campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'content.create')
      or campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'audit.view')
    )
    and (
      visibility = 'org'
      or campus.has_org_permission(org_id, 'org.manage')
      or (visibility = 'private' and created_by = (select auth.uid()))
      or (
        visibility = 'department'
        and (
          created_by = (select auth.uid())
          or department_id is null
          or exists (
            select 1 from campus.org_memberships m
             where m.org_id = exam_templates.org_id
               and m.user_id = (select auth.uid())
               and m.status = 'active'
               and (
                 m.department_id = exam_templates.department_id
                 or m.role in ('owner', 'admin', 'exam_controller', 'principal', 'auditor')
               )
          )
        )
      )
    )
  );

drop policy if exists exam_templates_insert on campus.exam_templates;
create policy exam_templates_insert on campus.exam_templates
  for insert to authenticated
  with check (
    campus.has_org_permission(org_id, 'assessments.create')
    and (created_by is null or created_by = (select auth.uid()))
  );

drop policy if exists exam_templates_update on campus.exam_templates;
create policy exam_templates_update on campus.exam_templates
  for update to authenticated
  using (
    campus.has_org_permission(org_id, 'assessments.create')
    and (
      created_by = (select auth.uid())
      or campus.has_org_permission(org_id, 'org.manage')
      or (
        visibility = 'department'
        and exists (
          select 1 from campus.org_memberships m
           where m.org_id = exam_templates.org_id
             and m.user_id = (select auth.uid())
             and m.status = 'active'
             and m.role in ('owner', 'admin', 'exam_controller', 'hod')
             and (m.role <> 'hod' or m.department_id = exam_templates.department_id)
        )
      )
    )
  )
  with check (campus.has_org_permission(org_id, 'assessments.create'));

drop policy if exists exam_templates_delete on campus.exam_templates;
create policy exam_templates_delete on campus.exam_templates
  for delete to authenticated
  using (
    campus.has_org_permission(org_id, 'org.manage')
    or (campus.has_org_permission(org_id, 'assessments.create') and created_by = (select auth.uid()))
  );

create table if not exists campus.exam_template_versions (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references campus.organizations(id) on delete cascade,
  template_id uuid not null,
  version     integer not null check (version >= 1),
  name        text not null,
  description text,
  category    text not null check (category in ('subject','semester','department','placement','general')),
  visibility  text not null check (visibility in ('private','department','org')),
  config      jsonb not null check (jsonb_typeof(config) = 'object'),
  change_note text check (change_note is null or length(change_note) <= 500),
  created_by  uuid references public.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  constraint exam_template_versions_template_org_fk
    foreign key (template_id, org_id) references campus.exam_templates(id, org_id) on delete restrict,
  constraint exam_template_versions_unique unique (template_id, version)
);

create index if not exists idx_exam_template_versions_org on campus.exam_template_versions (org_id);
create index if not exists idx_exam_template_versions_template on campus.exam_template_versions (template_id, version desc);
create index if not exists idx_exam_template_versions_created_by on campus.exam_template_versions (created_by) where created_by is not null;

create or replace function campus.prevent_template_version_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'Exam template versions are immutable'
    using errcode = 'restrict_violation';
end $$;

revoke all on function campus.prevent_template_version_mutation() from public;

drop trigger if exists exam_template_versions_immutable on campus.exam_template_versions;
create trigger exam_template_versions_immutable
  before update or delete on campus.exam_template_versions
  for each row execute function campus.prevent_template_version_mutation();

alter table campus.exam_template_versions enable row level security;
alter table campus.exam_template_versions force row level security;
revoke all on campus.exam_template_versions from public, anon;
grant select, insert on campus.exam_template_versions to authenticated;
grant all on campus.exam_template_versions to service_role;

drop policy if exists exam_template_versions_select on campus.exam_template_versions;
create policy exam_template_versions_select on campus.exam_template_versions
  for select to authenticated
  using (
    exists (
      select 1 from campus.exam_templates t
       where t.id = exam_template_versions.template_id
         and t.org_id = exam_template_versions.org_id
    )
  );

drop policy if exists exam_template_versions_insert on campus.exam_template_versions;
create policy exam_template_versions_insert on campus.exam_template_versions
  for insert to authenticated
  with check (
    campus.has_org_permission(org_id, 'assessments.create')
    and (created_by is null or created_by = (select auth.uid()))
  );

-- ── 7. Immutable Exam Config Snapshots (N2.08) ───────────────────────────────
create table if not exists campus.assignment_config_snapshots (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references campus.organizations(id) on delete restrict,
  assignment_id  uuid not null,
  attempt_id     uuid,
  config_version integer not null check (config_version >= 1),
  snapshot       jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  created_by     uuid references public.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  constraint assignment_config_snapshots_assignment_org_fk
    foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete restrict,
  constraint assignment_config_snapshots_attempt_org_fk
    foreign key (attempt_id, org_id) references public.test_attempts(id, org_id) on delete restrict
);

create index if not exists idx_assignment_config_snapshots_org on campus.assignment_config_snapshots (org_id);
create index if not exists idx_assignment_config_snapshots_assignment on campus.assignment_config_snapshots (assignment_id, config_version desc);
create index if not exists idx_assignment_config_snapshots_attempt on campus.assignment_config_snapshots (attempt_id, org_id) where attempt_id is not null;
create index if not exists idx_assignment_config_snapshots_created_by on campus.assignment_config_snapshots (created_by) where created_by is not null;

create or replace function campus.prevent_config_snapshot_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'Assignment configuration snapshots are immutable'
    using errcode = 'restrict_violation';
end $$;

revoke all on function campus.prevent_config_snapshot_mutation() from public;

drop trigger if exists assignment_config_snapshots_immutable on campus.assignment_config_snapshots;
create trigger assignment_config_snapshots_immutable
  before update or delete on campus.assignment_config_snapshots
  for each row execute function campus.prevent_config_snapshot_mutation();

alter table campus.assignment_config_snapshots enable row level security;
alter table campus.assignment_config_snapshots force row level security;
revoke all on campus.assignment_config_snapshots from public, anon;
grant select, insert on campus.assignment_config_snapshots to authenticated;
grant all on campus.assignment_config_snapshots to service_role;

drop policy if exists assignment_config_snapshots_select on campus.assignment_config_snapshots;
create policy assignment_config_snapshots_select on campus.assignment_config_snapshots
  for select to authenticated
  using (
    campus.has_org_permission(org_id, 'assessments.create')
    or campus.has_org_permission(org_id, 'assessments.invigilate')
    or campus.has_org_permission(org_id, 'assessments.grade')
    or campus.has_org_permission(org_id, 'reports.view')
    or campus.has_org_permission(org_id, 'audit.view')
  );

drop policy if exists assignment_config_snapshots_insert on campus.assignment_config_snapshots;
create policy assignment_config_snapshots_insert on campus.assignment_config_snapshots
  for insert to authenticated
  with check (
    campus.has_org_permission(org_id, 'assessments.create')
    and (created_by is null or created_by = (select auth.uid()))
  );

-- ── 8. Audience resolution helper RPC (org/dept/branch/sem/batch/section/user)
create or replace function campus.resolve_assignment_audience(p_assignment uuid)
returns table (
  user_id uuid,
  roll_number text,
  registration_number text,
  department_id uuid,
  cgpa numeric,
  active_backlogs integer,
  tenth_percent numeric,
  twelfth_percent numeric,
  source text,
  excluded boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with recursive a as (
    select * from campus.assignments where id = p_assignment
  ),
  aud_inc as (
    select aa.target_type, aa.target_id
      from campus.assignment_audiences aa
      join a on a.id = aa.assignment_id and a.org_id = aa.org_id
     where aa.include = true
  ),
  has_inc as (
    select exists (select 1 from aud_inc) as flag
  ),
  dept_tree as (
    select d.id, ai.target_id as root_id
      from aud_inc ai
      join a on true
      join campus.departments d on d.id = ai.target_id and d.org_id = a.org_id
     where ai.target_type = 'department'
    union
    select d.id, dt.root_id
      from campus.departments d
      join dept_tree dt on d.parent_id = dt.id
      join a on a.org_id = d.org_id
  ),
  exc_dept_tree as (
    select d.id
      from campus.assignment_audiences aa
      join a on a.id = aa.assignment_id and a.org_id = aa.org_id
      join campus.departments d on d.id = aa.target_id and d.org_id = a.org_id
     where aa.include = false and aa.target_type = 'department'
    union
    select d.id
      from campus.departments d
      join exc_dept_tree edt on d.parent_id = edt.id
      join a on a.org_id = d.org_id
  ),
  candidates as (
    select m.user_id, 'audience'::text as source
      from a
      join has_inc hi on hi.flag
      join campus.org_memberships m on m.org_id = a.org_id and m.role = 'student' and m.status = 'active'
     where exists (
       select 1 from aud_inc ai
        where (ai.target_type = 'org')
           or (ai.target_type = 'user' and m.user_id = ai.target_id)
           or (ai.target_type = 'branch' and m.department_id = ai.target_id)
           or (ai.target_type = 'department' and m.department_id in (select id from dept_tree dt where dt.root_id = ai.target_id))
           or (ai.target_type = 'batch' and exists (
                select 1 from campus.batch_members bm
                 where bm.org_id = a.org_id and bm.batch_id = ai.target_id and bm.user_id = m.user_id
              ))
           or (ai.target_type = 'section' and exists (
                select 1 from campus.batch_members bm
                 where bm.org_id = a.org_id and bm.section_id = ai.target_id and bm.user_id = m.user_id
              ))
           or (ai.target_type = 'semester' and exists (
                select 1 from campus.semesters sem
                 where sem.id = ai.target_id and sem.org_id = a.org_id
                   and (
                     exists (
                       select 1 from campus.batch_members bm
                         join campus.batches b on b.id = bm.batch_id and b.org_id = bm.org_id
                        where bm.org_id = a.org_id and bm.user_id = m.user_id
                          and b.current_semester = sem.number
                          and (b.academic_year_id is null or b.academic_year_id = sem.academic_year_id)
                     )
                     or exists (
                       select 1 from campus.academic_history ah
                        where ah.org_id = a.org_id and ah.user_id = m.user_id and ah.semester_id = sem.id
                     )
                   )
              ))
     )
    union
    select m.user_id, 'legacy_batch'::text as source
      from a
      join has_inc hi on not hi.flag
      join campus.batch_members bm on bm.batch_id = a.batch_id and bm.org_id = a.org_id
      join campus.org_memberships m on m.org_id = a.org_id and m.user_id = bm.user_id
     where m.role = 'student' and m.status = 'active'
       and (a.section_id is null or bm.section_id = a.section_id)
    union
    select sa.user_id, 'special_attempt'::text as source
      from a
      join campus.assignment_special_attempts sa on sa.assignment_id = a.id and sa.org_id = a.org_id
      join campus.org_memberships m on m.org_id = a.org_id and m.user_id = sa.user_id
     where m.role = 'student' and m.status = 'active'
  ),
  dedup as (
    select c.user_id,
           (array_agg(c.source order by case c.source when 'audience' then 1 when 'legacy_batch' then 2 else 3 end))[1] as source
      from candidates c
     group by c.user_id
  )
  select m.user_id,
         m.roll_number,
         m.registration_number,
         m.department_id,
         m.cgpa,
         m.active_backlogs,
         m.tenth_percent,
         m.twelfth_percent,
         d.source,
         exists (
           select 1 from campus.assignment_audiences ex
            where ex.assignment_id = a.id
              and ex.org_id = a.org_id
              and ex.include = false
              and (
                (ex.target_type = 'org')
                or (ex.target_type = 'user' and m.user_id = ex.target_id)
                or (ex.target_type = 'branch' and m.department_id = ex.target_id)
                or (ex.target_type = 'department' and m.department_id in (select id from exc_dept_tree))
                or (ex.target_type = 'batch' and exists (
                     select 1 from campus.batch_members bm
                      where bm.org_id = a.org_id and bm.batch_id = ex.target_id and bm.user_id = m.user_id
                   ))
                or (ex.target_type = 'section' and exists (
                     select 1 from campus.batch_members bm
                      where bm.org_id = a.org_id and bm.section_id = ex.target_id and bm.user_id = m.user_id
                   ))
                or (ex.target_type = 'semester' and exists (
                     select 1 from campus.semesters sem
                      where sem.id = ex.target_id and sem.org_id = a.org_id
                        and exists (
                          select 1 from campus.batch_members bm
                            join campus.batches b on b.id = bm.batch_id and b.org_id = bm.org_id
                           where bm.org_id = a.org_id and bm.user_id = m.user_id
                             and b.current_semester = sem.number
                             and (b.academic_year_id is null or b.academic_year_id = sem.academic_year_id)
                        )
                   ))
              )
         ) as excluded
    from a
    join dedup d on true
    join campus.org_memberships m on m.org_id = a.org_id and m.user_id = d.user_id
   where (
     campus.has_org_permission(a.org_id, 'assessments.create')
     or campus.has_org_permission(a.org_id, 'assessments.invigilate')
     or campus.has_org_permission(a.org_id, 'reports.view')
     or campus.has_org_permission(a.org_id, 'audit.view')
     or current_user in ('postgres', 'service_role')
   );
$$;

revoke all on function campus.resolve_assignment_audience(uuid) from public;
grant execute on function campus.resolve_assignment_audience(uuid) to authenticated, service_role;
