-- =============================================================================
-- College email join requests:
--   Students enter their institutional email in Forge Web -> Settings -> College access.
--   Requests match active colleges by registered email_domains and appear under
--   People -> Waiting to join inside Campus, where college admins approve (with
--   role, department, batch/section, roll number and courses) or deny them.
-- =============================================================================

create table if not exists campus.college_join_requests (
  id                     uuid primary key default gen_random_uuid(),
  org_id                 uuid not null references campus.organizations(id) on delete cascade,
  user_id                uuid not null references public.users(id) on delete cascade,
  college_email          text not null check (college_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  roll_number            text check (roll_number is null or length(trim(roll_number)) between 1 and 40),
  note                   text check (note is null or length(trim(note)) <= 500),
  status                 text not null default 'pending' check (status in ('pending', 'approved', 'denied', 'cancelled')),
  assigned_role          campus.org_role not null default 'student',
  assigned_department_id uuid,
  assigned_batch_id      uuid,
  assigned_section_id    uuid,
  assigned_course_ids    uuid[] not null default '{}',
  decision_note          text check (decision_note is null or length(trim(decision_note)) <= 500),
  reviewed_by            uuid references public.users(id) on delete set null,
  reviewed_at            timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  foreign key (assigned_department_id, org_id) references campus.departments(id, org_id) on delete set null (assigned_department_id),
  foreign key (assigned_batch_id, org_id) references campus.batches(id, org_id) on delete set null (assigned_batch_id),
  foreign key (assigned_section_id, org_id) references campus.sections(id, org_id) on delete set null (assigned_section_id)
);

create unique index if not exists college_join_requests_one_pending
  on campus.college_join_requests (org_id, user_id)
  where status = 'pending';

create index if not exists college_join_requests_org_status_idx
  on campus.college_join_requests (org_id, status, created_at desc);

create index if not exists college_join_requests_user_idx
  on campus.college_join_requests (user_id, created_at desc);

create or replace function campus.guard_college_join_request_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.status <> 'pending' then
    raise exception 'Join request has already been processed (%).', old.status
      using errcode = 'check_violation';
  end if;

  if new.org_id is distinct from old.org_id
     or new.user_id is distinct from old.user_id then
    raise exception 'Cannot reassign join request college or user.'
      using errcode = 'check_violation';
  end if;

  if current_setting('role', true) = 'authenticated'
     and not campus.has_org_permission(old.org_id, 'members.manage')
     and not campus.is_platform_admin() then
    if new.user_id <> (select auth.uid())
       or new.status <> 'cancelled'
       or new.college_email is distinct from old.college_email
       or new.assigned_role is distinct from old.assigned_role
       or new.assigned_department_id is distinct from old.assigned_department_id
       or new.assigned_batch_id is distinct from old.assigned_batch_id
       or new.assigned_section_id is distinct from old.assigned_section_id
       or new.assigned_course_ids is distinct from old.assigned_course_ids
       or new.decision_note is not null
       or new.reviewed_by is not null
       or new.reviewed_at is not null then
      raise exception 'Students may only cancel their own pending join requests.'
        using errcode = 'insufficient_privilege';
    end if;
  end if;

  return new;
end $$;

revoke all on function campus.guard_college_join_request_update() from public;

drop trigger if exists guard_college_join_request_update on campus.college_join_requests;
create trigger guard_college_join_request_update
  before update on campus.college_join_requests
  for each row execute function campus.guard_college_join_request_update();

drop trigger if exists college_join_requests_updated_at on campus.college_join_requests;
create trigger college_join_requests_updated_at
  before update on campus.college_join_requests
  for each row execute function public.update_updated_at();

drop trigger if exists audit_row on campus.college_join_requests;
create trigger audit_row
  after insert or update or delete on campus.college_join_requests
  for each row execute function campus.audit_row();

alter table campus.college_join_requests enable row level security;

drop policy if exists join_req_select on campus.college_join_requests;
create policy join_req_select on campus.college_join_requests
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or campus.has_org_permission(org_id, 'members.manage')
    or campus.is_platform_admin()
  );

drop policy if exists join_req_insert on campus.college_join_requests;
create policy join_req_insert on campus.college_join_requests
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and campus.org_is_active(org_id)
    and status = 'pending'
    and reviewed_by is null
    and reviewed_at is null
  );

drop policy if exists join_req_user_cancel on campus.college_join_requests;
create policy join_req_user_cancel on campus.college_join_requests
  for update to authenticated
  using (user_id = (select auth.uid()) and status = 'pending')
  with check (
    user_id = (select auth.uid())
    and status = 'cancelled'
    and reviewed_by is null
    and reviewed_at is null
  );

drop policy if exists join_req_staff_update on campus.college_join_requests;
create policy join_req_staff_update on campus.college_join_requests
  for update to authenticated
  using (campus.has_org_permission(org_id, 'members.manage'))
  with check (campus.has_org_permission(org_id, 'members.manage'));

drop policy if exists join_req_staff_delete on campus.college_join_requests;
create policy join_req_staff_delete on campus.college_join_requests
  for delete to authenticated
  using (campus.has_org_permission(org_id, 'members.manage'));

grant select, insert, update, delete on campus.college_join_requests to authenticated;
grant all on campus.college_join_requests to service_role;
