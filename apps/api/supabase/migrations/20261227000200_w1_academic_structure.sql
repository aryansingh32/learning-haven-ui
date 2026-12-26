-- =============================================================================
-- W1 — Academic Structure & Institution Hierarchy
-- Migration range: 20261227000200..20261227000249
-- DO NOT apply to any live database without explicit owner approval.
--
-- Extends existing campus tables additively:
--   * campus.organizations (institution profile metadata)
--   * campus.campuses (multi-campus support)
--   * campus.departments (campus_id, dean_user_id, head_user_id, soft archive)
--   * campus.academic_years (single is_current per org, freeze-on-archive)
--   * campus.semesters (frozen when parent academic year is archived)
--   * campus.programs, campus.subjects, campus.subject_semesters
--   * campus.batches (academic_year_id, program_id, current_semester, campus_id, archived_at)
--   * campus.class_groups, campus.class_group_members (students only)
--   * campus.academic_history (immutable ledger, forbid UPDATE/DELETE)
--   * campus.academic_sessions (security_invoker archive summary view)
--   * campus.org_memberships & campus.roster_entries (registration_number, designation)
--   * campus.batch_faculty (id PK, subject_id, semester_id, role_label, staff-only)
-- =============================================================================

-- ── 1. Institution profile on campus.organizations ──────────────────────────
alter table campus.organizations
  add column if not exists address            text check (address is null or length(address) <= 500),
  add column if not exists contact_email      text check (contact_email is null or (length(contact_email) <= 254 and contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  add column if not exists contact_phone      text check (contact_phone is null or length(contact_phone) <= 40),
  add column if not exists accreditation_code text check (accreditation_code is null or length(accreditation_code) <= 80),
  add column if not exists affiliation        text check (affiliation is null or length(affiliation) <= 200),
  add column if not exists academic_info      jsonb not null default '{}'::jsonb check (jsonb_typeof(academic_info) = 'object');

-- ── 2. Multi-campus support ─────────────────────────────────────────────────
create table campus.campuses (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references campus.organizations(id) on delete restrict,
  name        text not null check (length(trim(name)) between 1 and 120),
  code        text not null check (length(trim(code)) between 1 and 30),
  address     text check (address is null or length(address) <= 500),
  status      text not null default 'active' check (status in ('active', 'archived')),
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, code),
  unique (id, org_id),
  check ((status = 'archived') = (archived_at is not null))
);
create index campuses_org_status_idx on campus.campuses (org_id, status);

alter table campus.campuses enable row level security;
create policy campuses_select on campus.campuses for select to authenticated
  using ((select campus.is_org_member(org_id)) or (select campus.is_platform_admin()));
create policy campuses_insert on campus.campuses for insert to authenticated
  with check ((select campus.has_org_permission(org_id, 'org.manage')) or (select campus.has_org_permission(org_id, 'batches.manage')));
create policy campuses_update on campus.campuses for update to authenticated
  using ((select campus.has_org_permission(org_id, 'org.manage')) or (select campus.has_org_permission(org_id, 'batches.manage')))
  with check ((select campus.has_org_permission(org_id, 'org.manage')) or (select campus.has_org_permission(org_id, 'batches.manage')));
create policy campuses_delete on campus.campuses for delete to authenticated
  using ((select campus.has_org_permission(org_id, 'org.manage')));

revoke all on campus.campuses from public, anon;
grant select, insert, update, delete on campus.campuses to authenticated;
grant all on campus.campuses to service_role;

create trigger campuses_updated_at before update on campus.campuses
  for each row execute function public.update_updated_at();
create trigger audit_row after insert or update or delete on campus.campuses
  for each row execute function campus.audit_row();

-- ── 3. Extend campus.departments (campus link, dean/head, soft archive) ─────
alter table campus.departments
  add column if not exists campus_id    uuid,
  add column if not exists dean_user_id uuid,
  add column if not exists head_user_id uuid,
  add column if not exists status       text not null default 'active' check (status in ('active', 'archived')),
  add column if not exists archived_at  timestamptz,
  add column if not exists updated_at   timestamptz not null default now(),
  add constraint departments_campus_fk foreign key (campus_id, org_id) references campus.campuses(id, org_id) on delete restrict,
  add constraint departments_dean_fk foreign key (org_id, dean_user_id) references campus.org_memberships(org_id, user_id) on delete restrict,
  add constraint departments_head_fk foreign key (org_id, head_user_id) references campus.org_memberships(org_id, user_id) on delete restrict,
  add constraint departments_archive_state_check check ((status = 'archived') = (archived_at is not null));

create index if not exists departments_parent_idx on campus.departments (parent_id, org_id) where parent_id is not null;
create index if not exists departments_campus_idx on campus.departments (campus_id, org_id) where campus_id is not null;
create index if not exists departments_dean_idx on campus.departments (org_id, dean_user_id) where dean_user_id is not null;
create index if not exists departments_head_idx on campus.departments (org_id, head_user_id) where head_user_id is not null;
create index if not exists departments_org_status_idx on campus.departments (org_id, status);

create function campus.check_department_leaders() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_role campus.org_role;
begin
  if new.dean_user_id is not null then
    select m.role into v_role from campus.org_memberships m
     where m.org_id = new.org_id and m.user_id = new.dean_user_id;
    if v_role = 'student' then
      raise exception 'A student cannot be assigned as dean' using errcode = 'check_violation';
    end if;
  end if;
  if new.head_user_id is not null then
    select m.role into v_role from campus.org_memberships m
     where m.org_id = new.org_id and m.user_id = new.head_user_id;
    if v_role = 'student' then
      raise exception 'A student cannot be assigned as department head' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;
revoke all on function campus.check_department_leaders() from public, anon, authenticated;

create trigger departments_leaders_check
  before insert or update of org_id, dean_user_id, head_user_id on campus.departments
  for each row execute function campus.check_department_leaders();
create trigger departments_updated_at before update on campus.departments
  for each row execute function public.update_updated_at();

-- ── 4. Academic years (single is_current per org, freeze-on-archive) ────────
create table campus.academic_years (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references campus.organizations(id) on delete restrict,
  name        text not null check (length(trim(name)) between 2 and 60),
  starts_on   date not null,
  ends_on     date not null,
  is_current  boolean not null default false,
  status      text not null default 'active' check (status in ('active', 'archived')),
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, name),
  unique (id, org_id),
  check (ends_on > starts_on),
  check ((status = 'archived') = (archived_at is not null)),
  check (not (status = 'archived' and is_current))
);
create unique index academic_years_single_current on campus.academic_years (org_id) where is_current;
create index academic_years_org_status_idx on campus.academic_years (org_id, status, starts_on desc);

create function campus.enforce_academic_year_freeze() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Academic years cannot be deleted; archive them instead' using errcode = 'check_violation';
  end if;

  if old.status = 'archived' then
    if new.status = 'active' and new.archived_at is null then
      if (select auth.uid()) is not null and not (select campus.has_org_permission(old.org_id, 'org.manage')) then
        raise exception 'Only org.manage may unarchive an academic year' using errcode = 'insufficient_privilege';
      end if;
      if (new.name, new.starts_on, new.ends_on, new.is_current, new.org_id)
         is distinct from (old.name, old.starts_on, old.ends_on, old.is_current, old.org_id) then
        raise exception 'Unarchive the academic year before editing its details' using errcode = 'check_violation';
      end if;
      return new;
    end if;
    raise exception 'Archived academic year is frozen; unarchive it with org.manage to make changes' using errcode = 'check_violation';
  end if;

  if new.org_id is distinct from old.org_id then
    raise exception 'Academic year cannot be moved to another organization' using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke all on function campus.enforce_academic_year_freeze() from public, anon, authenticated;

create trigger academic_years_freeze
  before update or delete on campus.academic_years
  for each row execute function campus.enforce_academic_year_freeze();
create trigger academic_years_updated_at before update on campus.academic_years
  for each row execute function public.update_updated_at();
create trigger audit_row after insert or update or delete on campus.academic_years
  for each row execute function campus.audit_row();

alter table campus.academic_years enable row level security;
create policy academic_years_select on campus.academic_years for select to authenticated
  using ((select campus.is_org_member(org_id)) or (select campus.is_platform_admin()));
create policy academic_years_insert on campus.academic_years for insert to authenticated
  with check ((select campus.has_org_permission(org_id, 'batches.manage')) or (select campus.has_org_permission(org_id, 'org.manage')));
create policy academic_years_update on campus.academic_years for update to authenticated
  using ((select campus.has_org_permission(org_id, 'batches.manage')) or (select campus.has_org_permission(org_id, 'org.manage')))
  with check ((select campus.has_org_permission(org_id, 'batches.manage')) or (select campus.has_org_permission(org_id, 'org.manage')));

revoke all on campus.academic_years from public, anon;
grant select, insert, update on campus.academic_years to authenticated;
grant all on campus.academic_years to service_role;

-- ── 5. Semesters ────────────────────────────────────────────────────────────
create table campus.semesters (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references campus.organizations(id) on delete restrict,
  academic_year_id uuid not null,
  number           integer not null check (number between 1 and 20),
  label            text not null check (length(trim(label)) between 1 and 60),
  starts_on        date not null,
  ends_on          date not null,
  status           text not null default 'active' check (status in ('active', 'archived')),
  archived_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (org_id, academic_year_id, number),
  unique (id, org_id),
  foreign key (academic_year_id, org_id) references campus.academic_years(id, org_id) on delete restrict,
  check (ends_on > starts_on),
  check ((status = 'archived') = (archived_at is not null))
);
create index semesters_year_idx on campus.semesters (academic_year_id, org_id);
create index semesters_org_status_idx on campus.semesters (org_id, status);

create function campus.enforce_semester_year_active() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_year_id uuid := case when tg_op = 'DELETE' then old.academic_year_id else new.academic_year_id end;
  v_status  text;
begin
  if tg_op = 'DELETE' then
    raise exception 'Semesters cannot be deleted; archive them instead' using errcode = 'check_violation';
  end if;
  if tg_op = 'UPDATE' then
    select status into v_status from campus.academic_years where id = old.academic_year_id;
    if v_status = 'archived' then
      raise exception 'Cannot modify a semester belonging to an archived academic year' using errcode = 'check_violation';
    end if;
  end if;
  select status into v_status from campus.academic_years where id = v_year_id;
  if v_status = 'archived' then
    raise exception 'Cannot attach a semester to an archived academic year' using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke all on function campus.enforce_semester_year_active() from public, anon, authenticated;

create trigger semesters_year_active
  before insert or update or delete on campus.semesters
  for each row execute function campus.enforce_semester_year_active();
create trigger semesters_updated_at before update on campus.semesters
  for each row execute function public.update_updated_at();
create trigger audit_row after insert or update or delete on campus.semesters
  for each row execute function campus.audit_row();

alter table campus.semesters enable row level security;
create policy semesters_select on campus.semesters for select to authenticated
  using ((select campus.is_org_member(org_id)) or (select campus.is_platform_admin()));
create policy semesters_insert on campus.semesters for insert to authenticated
  with check ((select campus.has_org_permission(org_id, 'batches.manage')) or (select campus.has_org_permission(org_id, 'org.manage')));
create policy semesters_update on campus.semesters for update to authenticated
  using ((select campus.has_org_permission(org_id, 'batches.manage')) or (select campus.has_org_permission(org_id, 'org.manage')))
  with check ((select campus.has_org_permission(org_id, 'batches.manage')) or (select campus.has_org_permission(org_id, 'org.manage')));

revoke all on campus.semesters from public, anon;
grant select, insert, update on campus.semesters to authenticated;
grant all on campus.semesters to service_role;

-- ── 6. Programs, subjects & semester mapping ────────────────────────────────
create table campus.programs (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references campus.organizations(id) on delete restrict,
  department_id   uuid,
  code            text not null check (length(trim(code)) between 1 and 30),
  name            text not null check (length(trim(name)) between 2 and 120),
  duration_years  integer not null check (duration_years between 1 and 10),
  total_semesters integer not null check (total_semesters between 1 and 20),
  status          text not null default 'active' check (status in ('active', 'archived')),
  archived_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (org_id, code),
  unique (id, org_id),
  foreign key (department_id, org_id) references campus.departments(id, org_id) on delete restrict,
  check ((status = 'archived') = (archived_at is not null))
);
create index programs_org_status_idx on campus.programs (org_id, status);
create index programs_dept_idx on campus.programs (department_id, org_id) where department_id is not null;

alter table campus.programs enable row level security;
create policy programs_select on campus.programs for select to authenticated
  using ((select campus.is_org_member(org_id)) or (select campus.is_platform_admin()));
create policy programs_write on campus.programs for all to authenticated
  using ((select campus.has_org_permission(org_id, 'batches.manage')) or (select campus.has_org_permission(org_id, 'org.manage')))
  with check ((select campus.has_org_permission(org_id, 'batches.manage')) or (select campus.has_org_permission(org_id, 'org.manage')));

revoke all on campus.programs from public, anon;
grant select, insert, update on campus.programs to authenticated;
grant all on campus.programs to service_role;

create trigger programs_updated_at before update on campus.programs
  for each row execute function public.update_updated_at();
create trigger audit_row after insert or update or delete on campus.programs
  for each row execute function campus.audit_row();

create table campus.subjects (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references campus.organizations(id) on delete restrict,
  department_id uuid,
  code          text not null check (length(trim(code)) between 1 and 30),
  name          text not null check (length(trim(name)) between 2 and 120),
  credits       numeric(4, 2) not null default 3.00 check (credits >= 0 and credits <= 30),
  subject_type  text not null default 'theory' check (subject_type in ('theory', 'lab', 'project', 'elective')),
  status        text not null default 'active' check (status in ('active', 'archived')),
  archived_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (org_id, code),
  unique (id, org_id),
  foreign key (department_id, org_id) references campus.departments(id, org_id) on delete restrict,
  check ((status = 'archived') = (archived_at is not null))
);
create index subjects_org_status_idx on campus.subjects (org_id, status);
create index subjects_dept_idx on campus.subjects (department_id, org_id) where department_id is not null;

alter table campus.subjects enable row level security;
create policy subjects_select on campus.subjects for select to authenticated
  using ((select campus.is_org_member(org_id)) or (select campus.is_platform_admin()));
create policy subjects_write on campus.subjects for all to authenticated
  using ((select campus.has_org_permission(org_id, 'batches.manage')) or (select campus.has_org_permission(org_id, 'org.manage')))
  with check ((select campus.has_org_permission(org_id, 'batches.manage')) or (select campus.has_org_permission(org_id, 'org.manage')));

revoke all on campus.subjects from public, anon;
grant select, insert, update on campus.subjects to authenticated;
grant all on campus.subjects to service_role;

create trigger subjects_updated_at before update on campus.subjects
  for each row execute function public.update_updated_at();
create trigger audit_row after insert or update or delete on campus.subjects
  for each row execute function campus.audit_row();

create table campus.subject_semesters (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references campus.organizations(id) on delete restrict,
  program_id      uuid not null,
  semester_number integer not null check (semester_number between 1 and 20),
  subject_id      uuid not null,
  created_at      timestamptz not null default now(),
  unique (org_id, program_id, semester_number, subject_id),
  foreign key (program_id, org_id) references campus.programs(id, org_id) on delete restrict,
  foreign key (subject_id, org_id) references campus.subjects(id, org_id) on delete restrict
);
create index subject_semesters_program_idx on campus.subject_semesters (program_id, org_id, semester_number);
create index subject_semesters_subject_idx on campus.subject_semesters (subject_id, org_id);

create function campus.check_subject_semester_bounds() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_total integer;
begin
  select total_semesters into v_total from campus.programs where id = new.program_id and org_id = new.org_id;
  if v_total is not null and new.semester_number > v_total then
    raise exception 'Semester number % exceeds program total semesters (%)', new.semester_number, v_total
      using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke all on function campus.check_subject_semester_bounds() from public, anon, authenticated;

create trigger subject_semesters_bounds_check
  before insert or update of program_id, semester_number on campus.subject_semesters
  for each row execute function campus.check_subject_semester_bounds();
create trigger audit_row after insert or update or delete on campus.subject_semesters
  for each row execute function campus.audit_row();

alter table campus.subject_semesters enable row level security;
create policy subject_semesters_select on campus.subject_semesters for select to authenticated
  using ((select campus.is_org_member(org_id)) or (select campus.is_platform_admin()));
create policy subject_semesters_write on campus.subject_semesters for all to authenticated
  using ((select campus.has_org_permission(org_id, 'batches.manage')) or (select campus.has_org_permission(org_id, 'org.manage')))
  with check ((select campus.has_org_permission(org_id, 'batches.manage')) or (select campus.has_org_permission(org_id, 'org.manage')));

revoke all on campus.subject_semesters from public, anon;
grant select, insert, delete on campus.subject_semesters to authenticated;
grant all on campus.subject_semesters to service_role;

-- ── 7. Extend campus.batches ────────────────────────────────────────────────
alter table campus.batches
  add column if not exists academic_year_id uuid,
  add column if not exists program_id       uuid,
  add column if not exists current_semester integer check (current_semester is null or current_semester between 1 and 20),
  add column if not exists campus_id        uuid,
  add column if not exists archived_at      timestamptz,
  add constraint batches_academic_year_fk foreign key (academic_year_id, org_id) references campus.academic_years(id, org_id) on delete restrict,
  add constraint batches_program_fk foreign key (program_id, org_id) references campus.programs(id, org_id) on delete restrict,
  add constraint batches_campus_fk foreign key (campus_id, org_id) references campus.campuses(id, org_id) on delete restrict;

update campus.batches set archived_at = updated_at where status = 'archived' and archived_at is null;

create index if not exists batches_academic_year_idx on campus.batches (academic_year_id, org_id) where academic_year_id is not null;
create index if not exists batches_program_idx on campus.batches (program_id, org_id) where program_id is not null;
create index if not exists batches_campus_idx on campus.batches (campus_id, org_id) where campus_id is not null;
create index if not exists batches_department_idx on campus.batches (department_id, org_id) where department_id is not null;

-- ── 8. Class groups & student-only members ──────────────────────────────────
create table campus.class_groups (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references campus.organizations(id) on delete restrict,
  name        text not null check (length(trim(name)) between 1 and 120),
  subject_id  uuid,
  semester_id uuid,
  batch_id    uuid,
  status      text not null default 'active' check (status in ('active', 'archived')),
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, org_id),
  foreign key (subject_id, org_id) references campus.subjects(id, org_id) on delete restrict,
  foreign key (semester_id, org_id) references campus.semesters(id, org_id) on delete restrict,
  foreign key (batch_id, org_id) references campus.batches(id, org_id) on delete restrict,
  check ((status = 'archived') = (archived_at is not null))
);
create unique index class_groups_org_name_sem_idx on campus.class_groups (org_id, lower(name), semester_id) where semester_id is not null;
create unique index class_groups_org_name_no_sem_idx on campus.class_groups (org_id, lower(name)) where semester_id is null;
create index class_groups_org_status_idx on campus.class_groups (org_id, status);
create index class_groups_subject_idx on campus.class_groups (subject_id, org_id) where subject_id is not null;
create index class_groups_semester_idx on campus.class_groups (semester_id, org_id) where semester_id is not null;
create index class_groups_batch_idx on campus.class_groups (batch_id, org_id) where batch_id is not null;

alter table campus.class_groups enable row level security;
create policy class_groups_select on campus.class_groups for select to authenticated
  using ((select campus.is_org_member(org_id)) or (select campus.is_platform_admin()));
create policy class_groups_write on campus.class_groups for all to authenticated
  using ((select campus.has_org_permission(org_id, 'batches.manage')) or (select campus.has_org_permission(org_id, 'org.manage')))
  with check ((select campus.has_org_permission(org_id, 'batches.manage')) or (select campus.has_org_permission(org_id, 'org.manage')));

revoke all on campus.class_groups from public, anon;
grant select, insert, update on campus.class_groups to authenticated;
grant all on campus.class_groups to service_role;

create trigger class_groups_updated_at before update on campus.class_groups
  for each row execute function public.update_updated_at();
create trigger audit_row after insert or update or delete on campus.class_groups
  for each row execute function campus.audit_row();

create table campus.class_group_members (
  group_id uuid not null,
  org_id   uuid not null,
  user_id  uuid not null,
  added_at timestamptz not null default now(),
  primary key (group_id, user_id),
  foreign key (group_id, org_id) references campus.class_groups(id, org_id) on delete restrict,
  foreign key (org_id, user_id) references campus.org_memberships(org_id, user_id) on delete restrict
);
create index class_group_members_org_user_idx on campus.class_group_members (org_id, user_id);
create index class_group_members_user_idx on campus.class_group_members (user_id);

create function campus.check_class_group_member_student() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_role campus.org_role;
begin
  select m.role into v_role
    from campus.org_memberships m
   where m.org_id = new.org_id and m.user_id = new.user_id;
  if v_role is null then
    raise exception 'User is not a member of this organization' using errcode = 'foreign_key_violation';
  end if;
  if v_role <> 'student' then
    raise exception 'Only students can be added to a class group' using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke all on function campus.check_class_group_member_student() from public, anon, authenticated;

create trigger class_group_members_student_only
  before insert or update of org_id, user_id on campus.class_group_members
  for each row execute function campus.check_class_group_member_student();
create trigger audit_row after insert or update or delete on campus.class_group_members
  for each row execute function campus.audit_row();

alter table campus.class_group_members enable row level security;
create policy class_group_members_select on campus.class_group_members for select to authenticated
  using (user_id = (select auth.uid()) or (select campus.has_org_permission(org_id, 'members.view')) or (select campus.has_org_permission(org_id, 'batches.manage')) or (select campus.is_platform_admin()));
create policy class_group_members_write on campus.class_group_members for all to authenticated
  using ((select campus.has_org_permission(org_id, 'batches.manage')) or (select campus.has_org_permission(org_id, 'org.manage')))
  with check ((select campus.has_org_permission(org_id, 'batches.manage')) or (select campus.has_org_permission(org_id, 'org.manage')));

revoke all on campus.class_group_members from public, anon;
grant select, insert, delete on campus.class_group_members to authenticated;
grant all on campus.class_group_members to service_role;

-- ── 9. Immutable academic history ledger ────────────────────────────────────
create table campus.academic_history (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references campus.organizations(id) on delete restrict,
  user_id          uuid not null,
  academic_year_id uuid,
  semester_id      uuid,
  batch_id         uuid,
  section_id       uuid,
  from_semester    integer check (from_semester is null or from_semester between 1 and 20),
  to_semester      integer check (to_semester is null or to_semester between 1 and 20),
  action           text not null check (action in ('enrolled', 'promoted', 'retained', 'graduated', 'archived')),
  actor_id         uuid references public.users(id) on delete restrict,
  note             text check (note is null or length(note) <= 500),
  created_at       timestamptz not null default now(),
  foreign key (org_id, user_id) references campus.org_memberships(org_id, user_id) on delete restrict,
  foreign key (academic_year_id, org_id) references campus.academic_years(id, org_id) on delete restrict,
  foreign key (semester_id, org_id) references campus.semesters(id, org_id) on delete restrict,
  foreign key (batch_id, org_id) references campus.batches(id, org_id) on delete restrict,
  foreign key (section_id, org_id) references campus.sections(id, org_id) on delete restrict
);
create index academic_history_org_user_idx on campus.academic_history (org_id, user_id, created_at desc);
create index academic_history_batch_idx on campus.academic_history (batch_id, org_id) where batch_id is not null;
create index academic_history_year_idx on campus.academic_history (academic_year_id, org_id) where academic_year_id is not null;
create index academic_history_semester_idx on campus.academic_history (semester_id, org_id) where semester_id is not null;
create index academic_history_section_idx on campus.academic_history (section_id, org_id) where section_id is not null;
create index academic_history_actor_idx on campus.academic_history (actor_id) where actor_id is not null;
create index academic_history_user_idx on campus.academic_history (user_id);

create function campus.prevent_academic_history_mutation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'academic_history is immutable and cannot be modified or deleted' using errcode = 'check_violation';
end $$;
revoke all on function campus.prevent_academic_history_mutation() from public, anon, authenticated;

create trigger academic_history_immutable
  before update or delete on campus.academic_history
  for each row execute function campus.prevent_academic_history_mutation();

alter table campus.academic_history enable row level security;
create policy academic_history_select on campus.academic_history for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select campus.has_org_permission(org_id, 'members.view'))
    or (select campus.has_org_permission(org_id, 'records.view'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
    or (select campus.is_platform_admin())
  );
create policy academic_history_insert on campus.academic_history for insert to authenticated
  with check (
    ((select campus.has_org_permission(org_id, 'batches.manage')) or (select campus.has_org_permission(org_id, 'org.manage')))
    and (actor_id is null or actor_id = (select auth.uid()))
  );

revoke all on campus.academic_history from public, anon;
revoke update, delete, truncate on campus.academic_history from authenticated;
grant select, insert on campus.academic_history to authenticated;
grant all on campus.academic_history to service_role;

-- ── 10. Archive summary view (security_invoker preserves caller RLS) ────────
create or replace view campus.academic_sessions
with (security_invoker = true) as
select
  ay.id,
  ay.org_id,
  ay.name,
  ay.starts_on,
  ay.ends_on,
  ay.is_current,
  ay.status,
  ay.archived_at,
  ay.created_at,
  ay.updated_at,
  (select count(*)::int from campus.semesters s where s.org_id = ay.org_id and s.academic_year_id = ay.id) as semester_count,
  (select count(*)::int from campus.batches b where b.org_id = ay.org_id and b.academic_year_id = ay.id) as batch_count,
  (select count(*)::int from campus.academic_history ah where ah.org_id = ay.org_id and ah.academic_year_id = ay.id) as history_count
from campus.academic_years ay;

revoke all on campus.academic_sessions from public, anon;
grant select on campus.academic_sessions to authenticated;
grant all on campus.academic_sessions to service_role;

-- ── 11. Member & roster extensions (registration_number, designation) ───────
alter table campus.org_memberships
  add column if not exists registration_number text check (registration_number is null or length(trim(registration_number)) between 1 and 60),
  add column if not exists designation         text check (designation is null or length(trim(designation)) between 1 and 120);

create unique index if not exists org_memberships_reg_number_idx
  on campus.org_memberships (org_id, lower(registration_number))
  where registration_number is not null;

alter table campus.roster_entries
  add column if not exists registration_number text check (registration_number is null or length(trim(registration_number)) between 1 and 60),
  add column if not exists designation         text check (designation is null or length(trim(designation)) between 1 and 120);

create unique index if not exists roster_entries_pending_reg_number_idx
  on campus.roster_entries (org_id, lower(registration_number))
  where registration_number is not null and status = 'pending';

create index if not exists roster_entries_org_status_idx on campus.roster_entries (org_id, status);
create index if not exists roster_entries_dept_idx on campus.roster_entries (department_id, org_id) where department_id is not null;
create index if not exists roster_entries_batch_idx on campus.roster_entries (batch_id, org_id) where batch_id is not null;

drop trigger if exists audit_row on campus.roster_entries;
create trigger audit_row after insert or update or delete on campus.roster_entries
  for each row execute function campus.audit_row();

-- Preserve college_lifecycle's active-college and seat_limit checks while copying
-- registration_number and designation on roster claim.
create or replace function campus.claim_roster_entries() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user  uuid := auth.uid();
  v_email text;
  v_count integer := 0;
  v_section uuid;
  r record;
begin
  if v_user is null then
    return 0;
  end if;

  select lower(u.email) into v_email
  from auth.users u
  where u.id = v_user and u.email_confirmed_at is not null;
  if v_email is null then
    return 0; -- unverified emails never claim anything
  end if;
  if not exists (select 1 from public.users where id = v_user) then
    return 0;
  end if;

  for r in
    select * from campus.roster_entries
    where email = v_email and status = 'pending'
    for update skip locked
  loop
    if not campus.org_is_active(r.org_id) then
      continue;
    end if;
    if r.role = 'student' and campus.seats_available(r.org_id) = 0
       and not exists (select 1 from campus.org_memberships m
                        where m.org_id = r.org_id and m.user_id = v_user and m.role = 'student' and m.status = 'active') then
      continue; -- stays pending until a seat is free
    end if;

    insert into campus.org_memberships (org_id, user_id, role, status, department_id, roll_number, registration_number,
                                        designation, joined_at, cgpa, active_backlogs, tenth_percent, twelfth_percent)
    values (r.org_id, v_user, r.role, 'active', r.department_id, r.roll_number, r.registration_number,
            r.designation, now(), r.cgpa, r.active_backlogs, r.tenth_percent, r.twelfth_percent)
    on conflict (org_id, user_id) do nothing;

    if r.batch_id is not null and exists (
      select 1 from campus.org_memberships m
       where m.org_id = r.org_id and m.user_id = v_user and m.status = 'active'
    ) then
      v_section := null;
      if r.section_name is not null then
        select s.id into v_section from campus.sections s
         where s.batch_id = r.batch_id and lower(s.name) = lower(r.section_name);
      end if;
      insert into campus.batch_members (batch_id, org_id, user_id, section_id)
      values (r.batch_id, r.org_id, v_user, v_section)
      on conflict do nothing;
    end if;

    update campus.roster_entries
    set status = 'claimed', claimed_by = v_user, claimed_at = now()
    where id = r.id;
    v_count := v_count + 1;
  end loop;

  return v_count;
end $$;
revoke all on function campus.claim_roster_entries() from public, anon;
grant execute on function campus.claim_roster_entries() to authenticated;

-- ── 12. Extend campus.batch_faculty for subject/semester/role assignments ───
alter table campus.batch_faculty
  add column if not exists id          uuid not null default gen_random_uuid(),
  add column if not exists subject_id  uuid,
  add column if not exists semester_id uuid,
  add column if not exists role_label  text check (role_label is null or length(trim(role_label)) between 1 and 80),
  add constraint batch_faculty_subject_fk foreign key (subject_id, org_id) references campus.subjects(id, org_id) on delete restrict,
  add constraint batch_faculty_semester_fk foreign key (semester_id, org_id) references campus.semesters(id, org_id) on delete restrict;

alter table campus.batch_faculty drop constraint batch_faculty_pkey;
alter table campus.batch_faculty add primary key (id);

create unique index batch_faculty_unique_assignment_idx on campus.batch_faculty (
  org_id,
  batch_id,
  user_id,
  coalesce(subject_id, '00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(semester_id, '00000000-0000-0000-0000-000000000000'::uuid)
);
create index if not exists batch_faculty_org_user_idx on campus.batch_faculty (org_id, user_id);
create index if not exists batch_faculty_batch_idx on campus.batch_faculty (batch_id, org_id);
create index if not exists batch_faculty_subject_idx on campus.batch_faculty (subject_id, org_id) where subject_id is not null;
create index if not exists batch_faculty_semester_idx on campus.batch_faculty (semester_id, org_id) where semester_id is not null;

create function campus.check_batch_faculty_staff() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_role campus.org_role;
begin
  select m.role into v_role
    from campus.org_memberships m
   where m.org_id = new.org_id and m.user_id = new.user_id;
  if v_role is null then
    raise exception 'User is not a member of this organization' using errcode = 'foreign_key_violation';
  end if;
  if v_role = 'student' then
    raise exception 'Students cannot be assigned as faculty' using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke all on function campus.check_batch_faculty_staff() from public, anon, authenticated;

create trigger batch_faculty_staff_only
  before insert or update of org_id, user_id on campus.batch_faculty
  for each row execute function campus.check_batch_faculty_staff();
drop trigger if exists audit_row on campus.batch_faculty;
create trigger audit_row after insert or update or delete on campus.batch_faculty
  for each row execute function campus.audit_row();

revoke all on campus.batch_faculty from public, anon;
grant select, insert, update, delete on campus.batch_faculty to authenticated;
grant all on campus.batch_faculty to service_role;
