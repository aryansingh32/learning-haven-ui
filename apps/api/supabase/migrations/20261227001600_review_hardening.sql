-- =============================================================================
-- Review Hardening Migration (W1–W14)
-- Migration: 20261227001600_review_hardening.sql
--
-- Hardens security, tenancy isolation, authorization, immutability, redaction,
-- and state-machine invariants across W1–W14 without changing existing API
-- contracts or weakening the W4 publishable=false invariant.
--
-- Every SECURITY DEFINER function pins `set search_path = ''` and revokes
-- execute from `public, anon, authenticated` (re-granting ONLY to roles that
-- explicitly invoke RPC/RLS helpers).
--
-- DO NOT apply to any live/Supabase database without explicit owner approval.
-- =============================================================================

begin;

-- =============================================================================
-- W1 — Academic Structure, Audit Redaction & Roster Claim Resilience
-- =============================================================================

-- Redact PII/academic scores (email, cgpa, active_backlogs, tenth/twelfth_percent)
-- alongside answer keys and solution_text; avoid copying email into summary.
create or replace function campus.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  o jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  v_org uuid;
  v_changes jsonb;
  v_summary text;
  skip text[] := array[
    'updated_at', 'created_at', 'answers', 'starter_code', 'search_vector',
    'correct_options', 'nat_answer', 'text_answers', 'rubric', 'expected_output',
    'solution_code', 'solution_text',
    'email', 'cgpa', 'active_backlogs', 'tenth_percent', 'twelfth_percent'
  ];
begin
  if tg_table_schema = 'campus' and tg_table_name = 'organizations' then
    v_org := (r->>'id')::uuid;
  else
    v_org := coalesce((r->>'org_id')::uuid, (r->>'owner_org_id')::uuid);
  end if;

  if v_org is null and r ? 'test_id' then
    select t.owner_org_id into v_org from public.tests t where t.id = (r->>'test_id')::uuid;
  end if;
  if v_org is null or v_org = '00000000-0000-0000-0000-00000000f0f0'
     or not exists (select 1 from campus.organizations x where x.id = v_org) then
    return null;
  end if;

  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, jsonb_build_object('from', o->k, 'to', r->k)) into v_changes
      from jsonb_object_keys(r) k
     where not (k = any(skip)) and (o->k) is distinct from (r->k);
    if v_changes is null then return null; end if;
  elsif tg_op = 'INSERT' then
    select jsonb_object_agg(k, r->k) into v_changes from jsonb_object_keys(r) k
     where not (k = any(skip)) and r->k <> 'null'::jsonb;
  end if;

  v_summary := coalesce(r->>'title', r->>'name', left(r->>'body', 120), r->>'user_id');
  insert into campus.audit_log (org_id, actor_id, action, entity, entity_id, summary, changes)
  values (v_org, (select auth.uid()), case tg_op when 'INSERT' then 'create' else lower(tg_op) end, tg_table_name,
          coalesce(r->>'id', r->>'user_id', r->>'question_id'), left(v_summary, 300), v_changes);
  return null;
end $$;
revoke all on function campus.audit_row() from public, anon, authenticated;

-- Reject archiving an academic year while unarchived child semesters exist.
create or replace function campus.enforce_academic_year_freeze() returns trigger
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

  if old.status = 'active' and new.status = 'archived' then
    if exists (
      select 1 from campus.semesters s
       where s.org_id = old.org_id
         and s.academic_year_id = old.id
         and s.status <> 'archived'
    ) then
      raise exception 'Archive all child semesters before archiving this academic year'
        using errcode = 'check_violation';
    end if;
  end if;

  return new;
end $$;
revoke all on function campus.enforce_academic_year_freeze() from public, anon, authenticated;

-- Only add students to batch_members on roster claim, and isolate unique_violation
-- per row so a colliding registration_number/roll_number cannot break GET /me.
create or replace function campus.claim_roster_entries() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user    uuid := auth.uid();
  v_email   text;
  v_count   integer := 0;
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
    return 0;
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
       and not exists (
         select 1 from campus.org_memberships m
          where m.org_id = r.org_id and m.user_id = v_user and m.role = 'student' and m.status = 'active'
       ) then
      continue;
    end if;

    begin
      insert into campus.org_memberships (org_id, user_id, role, status, department_id, roll_number, registration_number,
                                          designation, joined_at, cgpa, active_backlogs, tenth_percent, twelfth_percent)
      values (r.org_id, v_user, r.role, 'active', r.department_id, r.roll_number, r.registration_number,
              r.designation, now(), r.cgpa, r.active_backlogs, r.tenth_percent, r.twelfth_percent)
      on conflict (org_id, user_id) do nothing;

      if r.role = 'student' and r.batch_id is not null and exists (
        select 1 from campus.org_memberships m
         where m.org_id = r.org_id and m.user_id = v_user and m.role = 'student' and m.status = 'active'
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
    exception when unique_violation then
      -- Colliding registration_number / roll_number leaves this entry pending
      -- instead of failing the caller's session bootstrap.
      continue;
    end;
  end loop;

  return v_count;
end $$;
revoke all on function campus.claim_roster_entries() from public, anon, authenticated;
grant execute on function campus.claim_roster_entries() to authenticated;

-- Require active membership for department leaders and batch faculty.
create or replace function campus.check_department_leaders() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_role   campus.org_role;
  v_status text;
begin
  if new.dean_user_id is not null then
    select m.role, m.status::text into v_role, v_status
      from campus.org_memberships m
     where m.org_id = new.org_id and m.user_id = new.dean_user_id;
    if not found then
      raise exception 'Dean must be a member of this organization' using errcode = 'foreign_key_violation';
    end if;
    if v_status <> 'active' then
      raise exception 'Dean membership must be active' using errcode = 'check_violation';
    end if;
    if v_role = 'student' then
      raise exception 'A student cannot be assigned as dean' using errcode = 'check_violation';
    end if;
  end if;
  if new.head_user_id is not null then
    select m.role, m.status::text into v_role, v_status
      from campus.org_memberships m
     where m.org_id = new.org_id and m.user_id = new.head_user_id;
    if not found then
      raise exception 'Department head must be a member of this organization' using errcode = 'foreign_key_violation';
    end if;
    if v_status <> 'active' then
      raise exception 'Department head membership must be active' using errcode = 'check_violation';
    end if;
    if v_role = 'student' then
      raise exception 'A student cannot be assigned as department head' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;
revoke all on function campus.check_department_leaders() from public, anon, authenticated;

create or replace function campus.check_batch_faculty_staff() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_role   campus.org_role;
  v_status text;
begin
  select m.role, m.status::text into v_role, v_status
    from campus.org_memberships m
   where m.org_id = new.org_id and m.user_id = new.user_id;
  if not found then
    raise exception 'User is not a member of this organization' using errcode = 'foreign_key_violation';
  end if;
  if v_status <> 'active' then
    raise exception 'Faculty membership must be active' using errcode = 'check_violation';
  end if;
  if v_role = 'student' then
    raise exception 'Students cannot be assigned as faculty' using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke all on function campus.check_batch_faculty_staff() from public, anon, authenticated;

-- Allow batches.manage to read academic_history (matching API).
drop policy if exists academic_history_select on campus.academic_history;
create policy academic_history_select on campus.academic_history for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select campus.has_org_permission(org_id, 'members.view'))
    or (select campus.has_org_permission(org_id, 'batches.manage'))
    or (select campus.has_org_permission(org_id, 'records.view'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
    or (select campus.is_platform_admin())
  );

-- Ensure audit_row trigger is attached to campus.assignment_accommodations.
drop trigger if exists audit_row on campus.assignment_accommodations;
create trigger audit_row
  after insert or update or delete on campus.assignment_accommodations
  for each row execute function campus.audit_row();

-- =============================================================================
-- W2 — Custom Role Scope Bypass Fix & Index
-- =============================================================================

create index if not exists org_memberships_custom_role_idx
  on campus.org_memberships (org_id, custom_role_id)
  where custom_role_id is not null;

-- Org-wide bypass applies ONLY to built-in org-wide roles (custom_role_id IS NULL)
-- or owner. A member with a custom_role_id attached to an admin/auditor row must
-- still honor their configured campus.role_scopes.
create or replace function campus.user_has_scope(
  p_org_id     uuid,
  p_user_id    uuid,
  p_scope_type text,
  p_scope_id   uuid
) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_role        campus.org_role;
  v_custom_role uuid;
begin
  if p_org_id is null or p_user_id is null or p_scope_id is null then
    return false;
  end if;

  if p_scope_type not in ('department', 'batch', 'subject', 'assignment') then
    return false;
  end if;

  if not campus.org_is_active(p_org_id) then
    return false;
  end if;

  select m.role, m.custom_role_id into v_role, v_custom_role
    from campus.org_memberships m
   where m.org_id = p_org_id
     and m.user_id = p_user_id
     and m.status = 'active';

  if not found then
    return false;
  end if;

  if v_role = 'owner'
     or (v_custom_role is null and v_role in ('admin', 'principal', 'exam_controller', 'auditor')) then
    return true;
  end if;

  if not exists (
    select 1 from campus.role_scopes rs
     where rs.org_id = p_org_id
       and rs.user_id = p_user_id
       and rs.scope_type = p_scope_type
  ) then
    return true;
  end if;

  if p_scope_type = 'department' then
    return exists (
      with recursive ancestors as (
        select d.id, d.parent_id, 1 as depth, array[d.id] as visited
          from campus.departments d
         where d.id = p_scope_id and d.org_id = p_org_id
        union all
        select p.id, p.parent_id, a.depth + 1, a.visited || p.id
          from ancestors a
          join campus.departments p on p.id = a.parent_id and p.org_id = p_org_id
         where not (p.id = any(a.visited)) and a.depth < 5
      )
      select 1
        from ancestors a
        join campus.role_scopes rs
          on rs.org_id = p_org_id
         and rs.user_id = p_user_id
         and rs.scope_type = 'department'
         and rs.scope_id = a.id
    );
  end if;

  return exists (
    select 1 from campus.role_scopes rs
     where rs.org_id = p_org_id
       and rs.user_id = p_user_id
       and rs.scope_type = p_scope_type
       and rs.scope_id = p_scope_id
  );
end $$;
revoke all on function campus.user_has_scope(uuid, uuid, text, uuid) from public, anon, authenticated;
grant execute on function campus.user_has_scope(uuid, uuid, text, uuid) to service_role;

-- =============================================================================
-- W3 — Question Bank Write Scoping, Review Separation & Group Tenancy Guard
-- =============================================================================

drop policy if exists "Campus staff manage college questions" on public.testseries_questions;
drop policy if exists "Campus staff read own college questions" on public.testseries_questions;
drop policy if exists "Campus staff insert college questions" on public.testseries_questions;
drop policy if exists "Campus staff update college questions" on public.testseries_questions;

create policy "Campus staff read own college questions" on public.testseries_questions
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and owner_org_id <> '00000000-0000-0000-0000-00000000f0f0'
    and campus.has_org_permission(owner_org_id, 'content.create')
  );

create policy "Campus staff insert college questions" on public.testseries_questions
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and owner_org_id <> '00000000-0000-0000-0000-00000000f0f0'
    and campus.has_org_permission(owner_org_id, 'content.create')
  );

create policy "Campus staff update college questions" on public.testseries_questions
  for update to authenticated
  using (
    (select auth.uid()) is not null
    and owner_org_id <> '00000000-0000-0000-0000-00000000f0f0'
    and campus.has_org_permission(owner_org_id, 'content.create')
  )
  with check (
    (select auth.uid()) is not null
    and owner_org_id <> '00000000-0000-0000-0000-00000000f0f0'
    and campus.has_org_permission(owner_org_id, 'content.create')
  );

-- Block direct review_status transitions to approved/rejected unless service_role
-- (auth.uid() is null) or org.manage or independent reviewer (assessments.create
-- and distinct from author_id).
create or replace function campus.guard_question_review_transition()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or coalesce(current_setting('role', true), 'none') in ('none', 'postgres', 'service_role') then
    return new;
  end if;

  if new.review_status in ('approved', 'rejected')
     and (tg_op = 'INSERT' or new.review_status is distinct from old.review_status) then
    if campus.has_org_permission(new.owner_org_id, 'org.manage') then
      return new;
    end if;

    if tg_op = 'UPDATE'
       and campus.has_org_permission(new.owner_org_id, 'assessments.create')
       and old.author_id is distinct from v_uid then
      return new;
    end if;

    raise exception 'Direct transition of review_status to "%" requires independent review approval or org.manage', new.review_status
      using errcode = 'insufficient_privilege';
  end if;

  return new;
end $$;
revoke all on function campus.guard_question_review_transition() from public, anon, authenticated;

drop trigger if exists trg_guard_question_review_transition on public.testseries_questions;
create trigger trg_guard_question_review_transition
  before insert or update of review_status, owner_org_id on public.testseries_questions
  for each row execute function campus.guard_question_review_transition();

-- Enforce question_group_id belongs to the question's owner_org_id.
create or replace function campus.check_question_group_org()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group_org uuid;
begin
  if new.question_group_id is null then
    return new;
  end if;
  select qg.owner_org_id into v_group_org
    from public.question_groups qg
   where qg.id = new.question_group_id;
  if not found or v_group_org is distinct from new.owner_org_id then
    raise exception 'question_group_id must belong to the same organization as the question'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke all on function campus.check_question_group_org() from public, anon, authenticated;

drop trigger if exists trg_check_question_group_org on public.testseries_questions;
create trigger trg_check_question_group_org
  before insert or update of question_group_id, owner_org_id on public.testseries_questions
  for each row execute function campus.check_question_group_org();

-- Exclude platform sentinel org from campus.question_shares RLS policies.
drop policy if exists question_shares_select on campus.question_shares;
create policy question_shares_select on campus.question_shares
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and org_id <> '00000000-0000-0000-0000-00000000f0f0'
    and (
      campus.has_org_permission(org_id, 'content.create')
      or campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'reports.view')
    )
  );

drop policy if exists question_shares_insert on campus.question_shares;
create policy question_shares_insert on campus.question_shares
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and org_id <> '00000000-0000-0000-0000-00000000f0f0'
    and campus.has_org_permission(org_id, 'content.create')
  );

drop policy if exists question_shares_delete on campus.question_shares;
create policy question_shares_delete on campus.question_shares
  for delete to authenticated
  using (
    (select auth.uid()) is not null
    and org_id <> '00000000-0000-0000-0000-00000000f0f0'
    and campus.has_org_permission(org_id, 'content.create')
  );

-- =============================================================================
-- W4 — Prevent Publishing Unpublishable Extended Questions & Tighten Key RLS
-- =============================================================================

create or replace function campus.guard_test_question_publishable()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_published boolean;
  v_ext_type  text;
begin
  select t.is_published into v_published
    from public.tests t
   where t.id = new.test_id;

  if coalesce(v_published, false) then
    select s.extended_type into v_ext_type
      from campus.extended_question_specs s
     where s.question_id = new.question_id
       and not s.publishable;
    if found then
      raise exception 'Cannot link unpublishable extended question type "%" into a published test', v_ext_type
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;
revoke all on function campus.guard_test_question_publishable() from public, anon, authenticated;

drop trigger if exists trg_guard_test_question_publishable on public.test_questions;
create trigger trg_guard_test_question_publishable
  before insert or update of test_id, question_id on public.test_questions
  for each row execute function campus.guard_test_question_publishable();

create or replace function campus.guard_test_publish_extended()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ext_type text;
begin
  if new.is_published is true then
    select s.extended_type into v_ext_type
      from public.test_questions tq
      join campus.extended_question_specs s on s.question_id = tq.question_id
     where tq.test_id = new.id
       and not s.publishable
     limit 1;
    if found then
      raise exception 'Cannot publish test containing unpublishable extended question type "%"', v_ext_type
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;
revoke all on function campus.guard_test_publish_extended() from public, anon, authenticated;

drop trigger if exists trg_guard_test_publish_extended on public.tests;
create trigger trg_guard_test_publish_extended
  before update of is_published on public.tests
  for each row execute function campus.guard_test_publish_extended();

-- Remove reports.view from answer_key / resolved_key readers; exclude Forge org.
drop policy if exists ext_q_specs_select on campus.extended_question_specs;
create policy ext_q_specs_select on campus.extended_question_specs
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and org_id <> '00000000-0000-0000-0000-00000000f0f0'
    and (
      campus.has_org_permission(org_id, 'content.create')
      or campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'assessments.grade')
    )
  );

drop policy if exists parametric_instances_select on campus.parametric_instances;
create policy parametric_instances_select on campus.parametric_instances
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and org_id <> '00000000-0000-0000-0000-00000000f0f0'
    and (
      campus.has_org_permission(org_id, 'content.create')
      or campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'assessments.grade')
    )
  );

drop policy if exists parametric_instances_insert on campus.parametric_instances;
create policy parametric_instances_insert on campus.parametric_instances
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and org_id <> '00000000-0000-0000-0000-00000000f0f0'
    and (
      campus.has_org_permission(org_id, 'content.create')
      or campus.has_org_permission(org_id, 'assessments.create')
    )
  );

-- =============================================================================
-- W5 — Assignment Publish Gate, Audience Targeting Parity, Template & Snapshot Guards
-- =============================================================================

create or replace function campus.guard_assignment_publish_and_approval()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_ext_type text;
  v_pub_chg  boolean;
  v_app_chg  boolean;
  v_can_pub  boolean;
begin
  -- Block publishing/scheduling any assignment whose test contains unpublishable extended questions.
  if new.status = 'published' or new.exam_state in ('scheduled', 'published', 'active') then
    select s.extended_type into v_ext_type
      from public.test_questions tq
      join campus.extended_question_specs s on s.question_id = tq.question_id
     where tq.test_id = new.test_id
       and not s.publishable
     limit 1;
    if found then
      raise exception 'Cannot publish assignment containing unpublishable extended question type "%"', v_ext_type
        using errcode = 'check_violation';
    end if;
  end if;

  if v_uid is not null
     and coalesce(current_setting('role', true), 'none') not in ('none', 'postgres', 'service_role')
     and current_setting('app.allow_exam_state', true) is distinct from 'on' then
    v_pub_chg := (
      (tg_op = 'INSERT' and (new.status = 'published' or new.exam_state in ('scheduled', 'published', 'active')))
      or (tg_op = 'UPDATE' and (
        (new.status = 'published' and old.status is distinct from 'published')
        or (new.exam_state in ('scheduled', 'published', 'active') and new.exam_state is distinct from old.exam_state)
      ))
    );
    v_app_chg := (
      (tg_op = 'INSERT' and (new.approved_by is not null or new.approved_at is not null))
      or (tg_op = 'UPDATE' and (
        new.approved_by is distinct from old.approved_by
        or new.approved_at is distinct from old.approved_at
      ))
    );

    if v_pub_chg or v_app_chg then
      select (
        campus.is_platform_admin()
        or campus.has_org_permission(new.org_id, 'org.manage')
        or exists (
          select 1 from campus.org_memberships m
           where m.org_id = new.org_id
             and m.user_id = v_uid
             and m.status = 'active'
             and m.custom_role_id is null
             and m.role in ('owner', 'admin', 'exam_controller')
        )
      ) into v_can_pub;

      if not coalesce(v_can_pub, false) then
        raise exception 'Publishing, scheduling, or approving assignments requires owner, admin, exam_controller, or org.manage'
          using errcode = 'insufficient_privilege';
      end if;
    end if;
  end if;

  return new;
end $$;
revoke all on function campus.guard_assignment_publish_and_approval() from public, anon, authenticated;

drop trigger if exists trg_guard_assignment_publish_and_approval on campus.assignments;
create trigger trg_guard_assignment_publish_and_approval
  before insert or update on campus.assignments
  for each row execute function campus.guard_assignment_publish_and_approval();

-- Fix semester exclusion in resolve_assignment_audience to include academic_history.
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
         ) as excluded
    from a
    join dedup d on true
    join campus.org_memberships m on m.org_id = a.org_id and m.user_id = d.user_id
   where (
     campus.has_org_permission(a.org_id, 'assessments.create')
     or campus.has_org_permission(a.org_id, 'assessments.invigilate')
     or campus.has_org_permission(a.org_id, 'reports.view')
     or campus.has_org_permission(a.org_id, 'audit.view')
     or coalesce(current_setting('role', true), 'none') in ('none', 'postgres', 'service_role')
   );
$$;
revoke all on function campus.resolve_assignment_audience(uuid) from public, anon, authenticated;
grant execute on function campus.resolve_assignment_audience(uuid) to authenticated, service_role;

-- Internal 2-arg targeting helper honoring assignment_audiences (include/exclude
-- incl. academic_history semester exclusion) + active special_attempts, with clean
-- legacy batch_id/section_id fallback when no include rows exist.
create or replace function campus.is_assignment_target(p_assignment_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with recursive a as (
    select * from campus.assignments where id = p_assignment_id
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
  )
  select exists (
    select 1
      from a
      join has_inc hi on true
      join campus.org_memberships m
        on m.org_id = a.org_id
       and m.user_id = p_user_id
       and m.role = 'student'
       and m.status = 'active'
     where campus.org_is_active(m.org_id)
       and campus.meets_eligibility(
             a.eligibility, m.cgpa, m.active_backlogs,
             m.tenth_percent, m.twelfth_percent, m.department_id
           )
       and (
         -- Active special attempt override
         exists (
           select 1 from campus.assignment_special_attempts sa
            where sa.assignment_id = a.id
              and sa.org_id = a.org_id
              and sa.user_id = m.user_id
              and (sa.closes_at is null or sa.closes_at >= now())
         )
         -- Audience include rules (when configured)
         or (
           hi.flag and exists (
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
         )
         -- Legacy batch/section fallback (when no include rows exist)
         or (
           not hi.flag and exists (
             select 1 from campus.batch_members bm
              where bm.org_id = a.org_id
                and bm.batch_id = a.batch_id
                and bm.user_id = m.user_id
                and (a.section_id is null or bm.section_id = a.section_id)
           )
         )
       )
       -- Always subtract explicit exclusions (incl. academic_history semester exclusion)
       and not exists (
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
       )
  );
$$;
revoke all on function campus.is_assignment_target(uuid, uuid) from public, anon, authenticated;
grant execute on function campus.is_assignment_target(uuid, uuid) to service_role;

create or replace function campus.is_assignment_target(p_assignment uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select campus.is_assignment_target(p_assignment, (select auth.uid()));
$$;
revoke all on function campus.is_assignment_target(uuid) from public, anon, authenticated;
grant execute on function campus.is_assignment_target(uuid) to authenticated, service_role;

create or replace function campus.assignment_students(p_assignment uuid)
returns table (user_id uuid, roll_number text, section_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id,
         m.roll_number,
         (select bm.section_id
            from campus.batch_members bm
           where bm.org_id = a.org_id
             and bm.user_id = m.user_id
           order by (bm.batch_id = a.batch_id) desc, bm.added_at asc nulls last
           limit 1) as section_id
    from campus.assignments a
    join campus.org_memberships m
      on m.org_id = a.org_id
     and m.role = 'student'
     and m.status = 'active'
   where a.id = p_assignment
     and (
       coalesce(current_setting('role', true), 'none') in ('none', 'postgres', 'service_role')
       or campus.has_org_permission(a.org_id, 'assessments.create')
       or campus.has_org_permission(a.org_id, 'assessments.invigilate')
       or campus.has_org_permission(a.org_id, 'assessments.grade')
       or campus.has_org_permission(a.org_id, 'reports.view')
       or campus.has_org_permission(a.org_id, 'audit.view')
     )
     and campus.is_assignment_target(a.id, m.user_id);
$$;
revoke all on function campus.assignment_students(uuid) from public, anon, authenticated;
grant execute on function campus.assignment_students(uuid) to authenticated, service_role;

-- Tighten exam_templates_update and exam_template_versions_insert so non-org.manage
-- cannot reassign department_id, widen visibility to 'org', change created_by, or
-- insert versions into another author's private template.
create or replace function campus.guard_exam_template_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null
     or coalesce(current_setting('role', true), 'none') in ('none', 'postgres', 'service_role')
     or campus.has_org_permission(old.org_id, 'org.manage') then
    return new;
  end if;

  if new.org_id is distinct from old.org_id then
    raise exception 'Template org_id cannot be changed' using errcode = 'insufficient_privilege';
  end if;
  if new.created_by is distinct from old.created_by then
    raise exception 'Template owner cannot be reassigned without org.manage' using errcode = 'insufficient_privilege';
  end if;
  if new.department_id is distinct from old.department_id then
    raise exception 'Template department cannot be reassigned without org.manage' using errcode = 'insufficient_privilege';
  end if;
  if new.visibility = 'org' and old.visibility <> 'org' then
    raise exception 'Widening template visibility to org requires org.manage' using errcode = 'insufficient_privilege';
  end if;

  return new;
end $$;
revoke all on function campus.guard_exam_template_update() from public, anon, authenticated;

drop trigger if exists trg_guard_exam_template_update on campus.exam_templates;
create trigger trg_guard_exam_template_update
  before update on campus.exam_templates
  for each row execute function campus.guard_exam_template_update();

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
             and m.custom_role_id is null
             and m.role in ('owner', 'admin', 'exam_controller', 'hod')
             and (m.role <> 'hod' or m.department_id = exam_templates.department_id)
        )
      )
    )
  )
  with check (
    campus.has_org_permission(org_id, 'assessments.create')
    and (
      campus.has_org_permission(org_id, 'org.manage')
      or (
        visibility <> 'org'
        or created_by = (select auth.uid())
      )
    )
  );

drop policy if exists exam_template_versions_insert on campus.exam_template_versions;
create policy exam_template_versions_insert on campus.exam_template_versions
  for insert to authenticated
  with check (
    campus.has_org_permission(org_id, 'assessments.create')
    and (created_by is null or created_by = (select auth.uid()))
    and exists (
      select 1 from campus.exam_templates t
       where t.id = exam_template_versions.template_id
         and t.org_id = exam_template_versions.org_id
         and (
           campus.has_org_permission(t.org_id, 'org.manage')
           or t.created_by = (select auth.uid())
           or (
             t.visibility = 'department'
             and exists (
               select 1 from campus.org_memberships m
                where m.org_id = t.org_id
                  and m.user_id = (select auth.uid())
                  and m.status = 'active'
                  and m.custom_role_id is null
                  and m.role in ('owner', 'admin', 'exam_controller', 'hod')
                  and (m.role <> 'hod' or m.department_id = t.department_id)
             )
           )
         )
    )
  );

-- Config snapshots are written strictly server-side (service_role).
revoke insert on campus.assignment_config_snapshots from authenticated;
drop policy if exists assignment_config_snapshots_insert on campus.assignment_config_snapshots;

-- Revoke stray public execute on W5 trigger/helper functions.
revoke all on function campus.check_assignment_builder_refs() from public, anon, authenticated;
revoke all on function campus.check_assignment_audience_target() from public, anon, authenticated;
revoke all on function campus.prevent_template_version_mutation() from public, anon, authenticated;
revoke all on function campus.prevent_config_snapshot_mutation() from public, anon, authenticated;

-- =============================================================================
-- W7 — Attendance Auth Gate, Tighter Reopening/Admit Card RLS & Active Rooms
-- =============================================================================

create or replace function campus.guard_attendance_authorization()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.start_authorized is true
     and not coalesce(new.identity_verified, false)
     and current_setting('app.allow_auth_override', true) is distinct from 'on' then
    raise exception 'Cannot authorize exam start before identity is verified'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke all on function campus.guard_attendance_authorization() from public, anon, authenticated;

drop trigger if exists trg_guard_attendance_authorization on campus.exam_attendance;
create trigger trg_guard_attendance_authorization
  before insert or update of start_authorized, identity_verified on campus.exam_attendance
  for each row execute function campus.guard_attendance_authorization();

drop policy if exists attempt_reopenings_insert on campus.attempt_reopenings;
create policy attempt_reopenings_insert on campus.attempt_reopenings
  for insert to authenticated
  with check (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

drop policy if exists admit_cards_update on campus.admit_cards;
create policy admit_cards_update on campus.admit_cards
  for update to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  )
  with check (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

create or replace function campus.check_exam_seating_integrity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_role         campus.org_role;
  v_session_room uuid;
  v_ws_room      uuid;
  v_ws_status    text;
  v_room_status  text;
  v_capacity     integer;
  v_count        integer;
begin
  select m.role into v_role
    from campus.org_memberships m
   where m.org_id = new.org_id
     and m.user_id = new.user_id
     and m.status = 'active';

  if not found or v_role <> 'student' then
    raise exception 'Only active students of this college can be assigned exam seats'
      using errcode = 'check_violation';
  end if;

  select s.room_id into v_session_room
    from campus.exam_sessions s
   where s.id = new.session_id
     and s.org_id = new.org_id;

  if not found then
    raise exception 'Exam session not found in this college'
      using errcode = 'foreign_key_violation';
  end if;

  if new.room_id is null then
    new.room_id := v_session_room;
  elsif v_session_room is not null and new.room_id <> v_session_room then
    raise exception 'Seated room must match the exam session room'
      using errcode = 'check_violation';
  end if;

  if new.workstation_id is not null then
    select w.room_id, w.status into v_ws_room, v_ws_status
      from campus.exam_workstations w
     where w.id = new.workstation_id
       and w.org_id = new.org_id;

    if not found then
      raise exception 'Workstation not found in this college'
        using errcode = 'foreign_key_violation';
    end if;

    if v_ws_status <> 'active' then
      raise exception 'Cannot assign seating to a workstation with status "%"', v_ws_status
        using errcode = 'check_violation';
    end if;

    if new.room_id is null or v_ws_room <> new.room_id then
      raise exception 'Workstation must belong to the assigned exam room'
        using errcode = 'check_violation';
    end if;
  end if;

  if new.room_id is not null then
    select r.seating_capacity, r.status into v_capacity, v_room_status
      from campus.exam_rooms r
     where r.id = new.room_id
       and r.org_id = new.org_id
       for update;

    if v_room_status <> 'active' then
      raise exception 'Cannot assign seating in an exam room with status "%"', v_room_status
        using errcode = 'check_violation';
    end if;

    select count(*)::integer into v_count
      from campus.exam_seating es
     where es.session_id = new.session_id
       and es.room_id = new.room_id
       and (tg_op = 'INSERT' or es.id <> new.id);

    if v_count >= v_capacity then
      raise exception 'Exam room seating capacity (%) exceeded', v_capacity
        using errcode = 'check_violation';
    end if;
  end if;

  return new;
end $$;
revoke all on function campus.check_exam_seating_integrity() from public, anon, authenticated;

-- =============================================================================
-- W8 — Grade Lock Authority, Scorecard Lock, Peer Review & Staff Checks
-- =============================================================================

create or replace function campus.guard_eval_policy_unlock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_can_lock boolean;
begin
  if v_uid is not null
     and coalesce(current_setting('role', true), 'none') not in ('none', 'postgres', 'service_role')
     and (
    (tg_op = 'INSERT' and new.grade_locked = true)
    or (tg_op = 'UPDATE' and new.grade_locked is distinct from old.grade_locked)
  ) then
    select (
      campus.is_platform_admin()
      or campus.has_org_permission(new.org_id, 'org.manage')
      or exists (
        select 1 from campus.org_memberships m
         where m.org_id = new.org_id
           and m.user_id = v_uid
           and m.status = 'active'
           and m.custom_role_id is null
           and m.role = 'exam_controller'
      )
    ) into v_can_lock;
    if not coalesce(v_can_lock, false) then
      raise exception 'Changing grade_locked requires org.manage or exam_controller'
        using errcode = 'insufficient_privilege';
    end if;
  end if;

  if tg_op = 'UPDATE' and old.grade_locked = true and new.grade_locked = false then
    if length(btrim(coalesce(new.unlock_reason, ''))) < 3 then
      raise exception 'An unlock reason (at least 3 characters) is required to unlock grades.'
        using errcode = 'check_violation';
    end if;
    new.unlocked_at := coalesce(new.unlocked_at, now());
  end if;
  if new.grade_locked = true and (tg_op = 'INSERT' or old.grade_locked = false) then
    new.locked_at := coalesce(new.locked_at, now());
  end if;
  return new;
end $$;
revoke all on function campus.guard_eval_policy_unlock() from public, anon, authenticated;

drop trigger if exists trg_guard_eval_policy_unlock on campus.assignment_eval_policies;
create trigger trg_guard_eval_policy_unlock
  before insert or update on campus.assignment_eval_policies
  for each row execute function campus.guard_eval_policy_unlock();

drop policy if exists eval_policies_insert on campus.assignment_eval_policies;
create policy eval_policies_insert on campus.assignment_eval_policies
  for insert to authenticated
  with check (
    (
      (select campus.has_org_permission(org_id, 'assessments.create'))
      or (select campus.has_org_permission(org_id, 'org.manage'))
    )
    and (
      not grade_locked
      or (select campus.has_org_permission(org_id, 'org.manage'))
      or exists (
        select 1 from campus.org_memberships m
         where m.org_id = assignment_eval_policies.org_id
           and m.user_id = (select auth.uid())
           and m.status = 'active'
           and m.custom_role_id is null
           and m.role = 'exam_controller'
      )
    )
  );

drop policy if exists eval_policies_update on campus.assignment_eval_policies;
create policy eval_policies_update on campus.assignment_eval_policies
  for update to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  )
  with check (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

-- Fix guard_scorecard_lock: protect locked status AND both old/new assignment_id.
create or replace function campus.guard_scorecard_lock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_locked boolean;
begin
  if tg_op in ('UPDATE', 'DELETE') and old.status = 'locked' then
    raise exception 'Locked scorecards cannot be modified or deleted.'
      using errcode = 'restrict_violation';
  end if;

  if tg_op in ('UPDATE', 'DELETE') and old.assignment_id is not null then
    select p.grade_locked into v_locked
      from campus.assignment_eval_policies p
     where p.assignment_id = old.assignment_id;
    if coalesce(v_locked, false) then
      raise exception 'Grades are locked for the linked assignment; scorecards cannot be modified.'
        using errcode = 'restrict_violation';
    end if;
  end if;

  if tg_op in ('INSERT', 'UPDATE') and new.assignment_id is not null then
    select p.grade_locked into v_locked
      from campus.assignment_eval_policies p
     where p.assignment_id = new.assignment_id;
    if coalesce(v_locked, false) then
      raise exception 'Grades are locked for the linked assignment; scorecards cannot be modified.'
        using errcode = 'restrict_violation';
    end if;
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
revoke all on function campus.guard_scorecard_lock() from public, anon, authenticated;

-- Restrict evaluator_assignments and evaluation_scores to active staff only.
create or replace function campus.guard_evaluator_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assign         uuid := case when tg_op = 'DELETE' then old.assignment_id else new.assignment_id end;
  v_locked         boolean;
  v_attempt_assign uuid;
  v_conflict       boolean;
begin
  select p.grade_locked into v_locked
    from campus.assignment_eval_policies p
   where p.assignment_id = v_assign;

  if coalesce(v_locked, false) then
    raise exception 'Grades are locked for this assignment; evaluator assignments cannot be modified.'
      using errcode = 'restrict_violation';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  if not exists (
    select 1 from campus.org_memberships m
     where m.org_id = new.org_id
       and m.user_id = new.evaluator_id
       and m.status = 'active'
       and m.role <> 'student'
  ) then
    raise exception 'Evaluator must be an active staff member of this college.'
      using errcode = 'check_violation';
  end if;

  select a.assignment_id into v_attempt_assign
    from public.test_attempts a
   where a.id = new.attempt_id and a.org_id = new.org_id;
  if v_attempt_assign is distinct from new.assignment_id then
    raise exception 'Attempt does not belong to the specified assignment.'
      using errcode = 'check_violation';
  end if;

  select exists (
    select 1 from campus.evaluator_assignments ea
     where ea.attempt_id = new.attempt_id
       and ea.evaluator_id = new.evaluator_id
       and ea.pass_number <> new.pass_number
       and ea.id is distinct from new.id
  ) into v_conflict;

  if v_conflict then
    raise exception 'An evaluator cannot be assigned to multiple passes for the same attempt.'
      using errcode = 'unique_violation';
  end if;

  return new;
end $$;
revoke all on function campus.guard_evaluator_assignment() from public, anon, authenticated;

create or replace function campus.guard_evaluation_score_lock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assign         uuid := case when tg_op = 'DELETE' then old.assignment_id else new.assignment_id end;
  v_locked         boolean;
  v_attempt_assign uuid;
begin
  select p.grade_locked into v_locked
    from campus.assignment_eval_policies p
   where p.assignment_id = v_assign;

  if coalesce(v_locked, false) then
    raise exception 'Grades are locked for this assignment; unlock with a reason before modifying evaluation scores.'
      using errcode = 'restrict_violation';
  end if;

  if tg_op = 'UPDATE' and old.assignment_id is distinct from new.assignment_id then
    select p.grade_locked into v_locked
      from campus.assignment_eval_policies p
     where p.assignment_id = new.assignment_id;
    if coalesce(v_locked, false) then
      raise exception 'Grades are locked for the target assignment.'
        using errcode = 'restrict_violation';
    end if;
  end if;

  if tg_op <> 'DELETE' then
    if not exists (
      select 1 from campus.org_memberships m
       where m.org_id = new.org_id
         and m.user_id = new.evaluator_id
         and m.status = 'active'
         and m.role <> 'student'
    ) then
      raise exception 'Evaluation score evaluator_id must be an active staff member of this college.'
        using errcode = 'check_violation';
    end if;

    select a.assignment_id into v_attempt_assign
      from public.test_attempts a
     where a.id = new.attempt_id and a.org_id = new.org_id;
    if v_attempt_assign is distinct from new.assignment_id then
      raise exception 'Attempt does not belong to the specified assignment.'
        using errcode = 'check_violation';
    end if;
    return new;
  end if;
  return old;
end $$;
revoke all on function campus.guard_evaluation_score_lock() from public, anon, authenticated;

-- Restrict eval_scores_insert so non-org.manage callers can only record their own scores.
drop policy if exists eval_scores_insert on campus.evaluation_scores;
create policy eval_scores_insert on campus.evaluation_scores
  for insert to authenticated
  with check (
    (select campus.has_org_permission(org_id, 'org.manage'))
    or (
      evaluator_id = (select auth.uid())
      and (
        (select campus.has_org_permission(org_id, 'assessments.grade'))
        or (select campus.has_org_permission(org_id, 'assessments.create'))
      )
    )
  );

-- Restrict direct student updates on peer_review_assignments to a single submission
-- of marks/rubric_breakdown/feedback/status='submitted' when old.status='assigned'.
create or replace function campus.guard_peer_review_student_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or coalesce(current_setting('role', true), 'none') in ('none', 'postgres', 'service_role') then
    return new;
  end if;

  if campus.has_org_permission(old.org_id, 'assessments.create')
     or campus.has_org_permission(old.org_id, 'assessments.grade')
     or campus.has_org_permission(old.org_id, 'org.manage') then
    return new;
  end if;

  if old.reviewer_user_id is distinct from v_uid then
    raise exception 'You can only update your own peer review assignment.'
      using errcode = 'insufficient_privilege';
  end if;

  if old.status <> 'assigned' then
    raise exception 'Peer review has already been submitted or flagged and cannot be edited.'
      using errcode = 'check_violation';
  end if;

  if new.status <> 'submitted' then
    raise exception 'Students may only submit a peer review (status = submitted).'
      using errcode = 'check_violation';
  end if;

  if (new.id, new.org_id, new.assignment_id, new.submission_attempt_id, new.reviewer_user_id, new.is_anonymous, new.assigned_by)
     is distinct from
     (old.id, old.org_id, old.assignment_id, old.submission_attempt_id, old.reviewer_user_id, old.is_anonymous, old.assigned_by) then
    raise exception 'Immutable peer review metadata cannot be modified.'
      using errcode = 'insufficient_privilege';
  end if;

  new.submitted_at := coalesce(new.submitted_at, now());
  return new;
end $$;
revoke all on function campus.guard_peer_review_student_update() from public, anon, authenticated;

drop trigger if exists trg_guard_peer_review_student_update on campus.peer_review_assignments;
create trigger trg_guard_peer_review_student_update
  before update on campus.peer_review_assignments
  for each row execute function campus.guard_peer_review_student_update();

-- Revoke execute on remaining W8 trigger functions from public, anon, authenticated.
revoke all on function campus.guard_eval_adjustment_attempt() from public, anon, authenticated;
revoke all on function campus.guard_peer_review_no_self() from public, anon, authenticated;

-- =============================================================================
-- W9 — Objection Question Membership, Latest Key Window & Probing Guards
-- =============================================================================

create or replace function campus.check_question_objection_question()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
      from campus.assignments a
      join public.test_questions tq on tq.test_id = a.test_id
     where a.id = new.assignment_id
       and a.org_id = new.org_id
       and tq.question_id = new.question_id
  )
  and not exists (
    select 1
      from public.test_attempt_questions taq
      join public.test_attempts ta on ta.id = taq.attempt_id
     where ta.assignment_id = new.assignment_id
       and ta.org_id = new.org_id
       and (new.attempt_id is null or ta.id = new.attempt_id)
       and taq.question_id = new.question_id
  ) then
    raise exception 'Question does not belong to this assignment.'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke all on function campus.check_question_objection_question() from public, anon, authenticated;

drop trigger if exists trg_question_objection_question on campus.question_objections;
create trigger trg_question_objection_question
  before insert or update of org_id, assignment_id, attempt_id, question_id on campus.question_objections
  for each row execute function campus.check_question_objection_question();

-- Inspect only the latest released answer key for objection deadline checks.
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
          from (
            select r.objection_deadline
              from campus.answer_key_releases r
             where r.org_id = question_objections.org_id
               and r.assignment_id = question_objections.assignment_id
               and r.released_at <= now()
             order by r.released_at desc
             limit 1
          ) latest
         where latest.objection_deadline is null
            or latest.objection_deadline >= now()
      )
    )
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

-- Guard W9 helper functions against cross-org probing & prevent unpublished leakage.
create or replace function campus.has_released_answer_key(p_org uuid, p_assignment uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (
    coalesce(current_setting('role', true), 'none') in ('none', 'postgres', 'service_role')
    or campus.is_assignment_target(p_assignment)
    or campus.has_org_permission(p_org, 'reports.view')
    or campus.has_org_permission(p_org, 'assessments.grade')
    or campus.has_org_permission(p_org, 'assessments.create')
    or campus.has_org_permission(p_org, 'audit.view')
    or campus.has_org_permission(p_org, 'org.manage')
  )
  and exists (
    select 1
      from campus.answer_key_releases r
     where r.org_id = p_org
       and r.assignment_id = p_assignment
       and r.released_at <= now()
  );
$$;
revoke all on function campus.has_released_answer_key(uuid, uuid) from public, anon, authenticated;
grant execute on function campus.has_released_answer_key(uuid, uuid) to authenticated, service_role;

create or replace function campus.student_semester_released(p_org uuid, p_student uuid, p_semester uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (
    coalesce(current_setting('role', true), 'none') in ('none', 'postgres', 'service_role')
    or p_student = (select auth.uid())
    or campus.has_org_permission(p_org, 'reports.view')
    or campus.has_org_permission(p_org, 'assessments.grade')
    or campus.has_org_permission(p_org, 'assessments.create')
    or campus.has_org_permission(p_org, 'audit.view')
    or campus.has_org_permission(p_org, 'org.manage')
  )
  and exists (
    select 1
      from campus.result_records rr
     where rr.org_id = p_org
       and rr.student_id = p_student
       and rr.semester_id = p_semester
       and rr.published_at is not null
       and not rr.withheld
  )
  and not exists (
    select 1
      from campus.result_records rr2
     where rr2.org_id = p_org
       and rr2.student_id = p_student
       and rr2.semester_id = p_semester
       and (rr2.published_at is null or rr2.withheld)
  );
$$;
revoke all on function campus.student_semester_released(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function campus.student_semester_released(uuid, uuid, uuid) to authenticated, service_role;

-- Explicit revoke from public, anon on all W9 tables.
revoke all on campus.grade_scales,
              campus.result_records,
              campus.result_history,
              campus.semester_summaries,
              campus.result_publications,
              campus.answer_key_releases,
              campus.answer_key_amendments,
              campus.question_objections,
              campus.reevaluation_requests
  from public, anon;

-- =============================================================================
-- W10 — Answer Revision Retention Purge & Incident Student Membership Guard
-- =============================================================================

create or replace function campus.block_mutation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name in ('proctoring_snapshots', 'answer_revisions')
     and tg_op = 'DELETE'
     and current_setting('app.allow_retention_purge', true) = 'on' then
    return old;
  end if;
  raise exception '% rows are immutable (% blocked)', tg_table_name, tg_op
    using errcode = 'restrict_violation';
end $$;
revoke all on function campus.block_mutation() from public, anon, authenticated;

create or replace function campus.check_incident_refs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attempt_assign uuid;
  v_attempt_user   uuid;
begin
  if new.incident_code is null or btrim(new.incident_code) = '' then
    new.incident_code := campus.next_incident_code(new.org_id);
  end if;

  if not exists (
    select 1 from campus.org_memberships m
     where m.org_id = new.org_id
       and m.user_id = new.student_id
  ) then
    raise exception 'Incident student must belong to this college'
      using errcode = 'check_violation';
  end if;

  if new.attempt_id is not null then
    select ta.assignment_id, ta.user_id
      into v_attempt_assign, v_attempt_user
      from public.test_attempts ta
     where ta.id = new.attempt_id
       and ta.org_id = new.org_id;

    if not found then
      raise exception 'Attempt does not belong to this college'
        using errcode = 'foreign_key_violation';
    end if;

    if v_attempt_assign is distinct from new.assignment_id then
      raise exception 'Incident attempt must belong to the same assignment'
        using errcode = 'check_violation';
    end if;

    if v_attempt_user is distinct from new.student_id then
      raise exception 'Incident student must match the attempt owner'
        using errcode = 'check_violation';
    end if;
  end if;

  return new;
end $$;
revoke all on function campus.check_incident_refs() from public, anon, authenticated;

-- =============================================================================
-- W11 — Remedial Write Scoping, CO Mapping Guard & service_role Grants
-- =============================================================================

drop policy if exists remedial_plans_write on campus.remedial_plans;
create policy remedial_plans_write on campus.remedial_plans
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

create or replace function campus.check_question_co_mapping_org()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q_owner      uuid;
  v_q_visibility public.content_visibility;
begin
  select q.owner_org_id, q.visibility
    into v_q_owner, v_q_visibility
    from public.testseries_questions q
   where q.id = new.question_id;

  if not found then
    raise exception 'Question is not available to this college.'
      using errcode = '23514';
  end if;

  if v_q_owner = new.org_id then
    return new;
  end if;

  if v_q_owner = '00000000-0000-0000-0000-00000000f0f0'::uuid
     and v_q_visibility = 'public'
     and exists (
       select 1
         from public.test_questions tq
         join public.tests t on t.id = tq.test_id
        where tq.question_id = new.question_id
          and t.owner_org_id = '00000000-0000-0000-0000-00000000f0f0'::uuid
          and t.visibility = 'public'
          and t.is_published = true
          and t.deleted_at is null
     ) then
    return new;
  end if;

  raise exception 'Question is not available to this college.'
    using errcode = '23514';
end $$;
revoke all on function campus.check_question_co_mapping_org() from public, anon, authenticated;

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
        and m.role = 'student'
        and m.status = 'active'
   );

  if v_missing_count > 0 then
    raise exception 'All students in a remedial plan must be active students of this college.'
      using errcode = '23514';
  end if;

  return new;
end $$;
revoke all on function campus.check_remedial_plan_students_org() from public, anon, authenticated;

grant all on
  campus.course_outcomes,
  campus.question_co_mappings,
  campus.cia_schemes,
  campus.remedial_plans,
  campus.question_response_timings
to service_role;

-- =============================================================================
-- W12 — Active Staff Interviewer, Placement History & Readiness Write Guards
-- =============================================================================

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
       and m.status = 'active'
       and m.role <> 'student'
  ) then
    raise exception 'Interviewer must be an active staff member of the same organization'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke all on function campus.check_drive_interview_interviewer_org() from public, anon, authenticated;

drop policy if exists placement_history_insert on campus.placement_history;
create policy placement_history_insert on campus.placement_history
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and actor_id = (select auth.uid())
    and campus.has_org_permission(org_id, 'placements.manage')
  );

drop policy if exists readiness_profiles_write on campus.readiness_profiles;
create policy readiness_profiles_write on campus.readiness_profiles
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'placements.manage')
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
      or campus.has_org_permission(org_id, 'org.manage')
    )
  )
  with check (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'placements.manage')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

drop policy if exists readiness_history_insert on campus.readiness_history;
create policy readiness_history_insert on campus.readiness_history
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'placements.manage')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

-- =============================================================================
-- W13 — Lock Down Direct notification_jobs Writes & Scope Announcements
-- =============================================================================

drop policy if exists notification_jobs_insert on campus.notification_jobs;
drop policy if exists notification_jobs_update on campus.notification_jobs;
drop policy if exists notification_jobs_delete on campus.notification_jobs;
revoke insert, update, delete on campus.notification_jobs from authenticated;

drop policy if exists announcements_insert on campus.announcements;
create policy announcements_insert on campus.announcements
  for insert to authenticated
  with check (
    campus.has_org_permission(org_id, 'org.manage')
    or campus.has_org_permission(org_id, 'members.manage')
    or (
      campus.has_org_permission(org_id, 'assessments.create')
      and created_by = (select auth.uid())
      and audience_type not in ('all', 'staff', 'students')
    )
  );

drop policy if exists announcements_update on campus.announcements;
create policy announcements_update on campus.announcements
  for update to authenticated
  using (
    campus.has_org_permission(org_id, 'org.manage')
    or campus.has_org_permission(org_id, 'members.manage')
    or (
      campus.has_org_permission(org_id, 'assessments.create')
      and created_by = (select auth.uid())
      and audience_type not in ('all', 'staff', 'students')
    )
  )
  with check (
    campus.has_org_permission(org_id, 'org.manage')
    or campus.has_org_permission(org_id, 'members.manage')
    or (
      campus.has_org_permission(org_id, 'assessments.create')
      and created_by = (select auth.uid())
      and audience_type not in ('all', 'staff', 'students')
    )
  );

drop policy if exists announcements_delete on campus.announcements;
create policy announcements_delete on campus.announcements
  for delete to authenticated
  using (
    campus.has_org_permission(org_id, 'org.manage')
    or campus.has_org_permission(org_id, 'members.manage')
    or (
      campus.has_org_permission(org_id, 'assessments.create')
      and created_by = (select auth.uid())
      and audience_type not in ('all', 'staff', 'students')
    )
  );

-- =============================================================================
-- W14 — Membership Checks, Read-Only audit.view, Secret Column Grants & Claim
-- =============================================================================

drop policy if exists data_requests_insert on campus.data_requests;
create policy data_requests_insert on campus.data_requests
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and status = 'requested'
    and handled_by is null
    and export_payload is null
    and exists (
      select 1 from campus.org_memberships m
       where m.org_id = data_requests.org_id
         and m.user_id = data_requests.user_id
         and m.status = 'active'
    )
    and (
      user_id = (select auth.uid())
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

drop policy if exists data_requests_update on campus.data_requests;
create policy data_requests_update on campus.data_requests
  for update to authenticated
  using ((select auth.uid()) is not null and campus.has_org_permission(org_id, 'org.manage'))
  with check ((select auth.uid()) is not null and campus.has_org_permission(org_id, 'org.manage'));

drop policy if exists a11y_exceptions_insert on campus.accessibility_exceptions;
create policy a11y_exceptions_insert on campus.accessibility_exceptions
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and approved_by = (select auth.uid())
    and exists (
      select 1 from campus.org_memberships m
       where m.org_id = accessibility_exceptions.org_id
         and m.user_id = accessibility_exceptions.user_id
         and m.status = 'active'
    )
    and (
      campus.has_org_permission(org_id, 'org.manage')
      or campus.has_org_permission(org_id, 'assessments.create')
    )
  );

drop policy if exists a11y_exceptions_delete on campus.accessibility_exceptions;
create policy a11y_exceptions_delete on campus.accessibility_exceptions
  for delete to authenticated
  using ((select auth.uid()) is not null and campus.has_org_permission(org_id, 'org.manage'));

drop policy if exists privacy_incidents_insert on campus.privacy_incidents;
create policy privacy_incidents_insert on campus.privacy_incidents
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and reported_by = (select auth.uid())
    and campus.has_org_permission(org_id, 'org.manage')
  );

drop policy if exists privacy_incidents_update on campus.privacy_incidents;
create policy privacy_incidents_update on campus.privacy_incidents
  for update to authenticated
  using ((select auth.uid()) is not null and campus.has_org_permission(org_id, 'org.manage'))
  with check ((select auth.uid()) is not null and campus.has_org_permission(org_id, 'org.manage'));

-- Revoke public/anon privileges explicitly and restrict SELECT columns on tables
-- carrying secret hashes, ciphertexts, or raw export payloads.
revoke all on
  campus.org_api_keys,
  campus.webhook_endpoints,
  campus.webhook_deliveries,
  campus.consent_records,
  campus.evidence_access_logs,
  campus.data_requests,
  campus.accessibility_exceptions,
  campus.privacy_incidents,
  campus.org_plans
from public, anon;

grant all on
  campus.org_api_keys,
  campus.webhook_endpoints,
  campus.webhook_deliveries,
  campus.consent_records,
  campus.evidence_access_logs,
  campus.data_requests,
  campus.accessibility_exceptions,
  campus.privacy_incidents,
  campus.org_plans
to service_role;

revoke select on campus.org_api_keys from authenticated;
grant select (id, org_id, name, key_prefix, scopes, created_by, last_used_at, expires_at, revoked_at, created_at)
  on campus.org_api_keys to authenticated;

revoke select on campus.webhook_endpoints from authenticated;
grant select (id, org_id, name, url, secret_prefix, events, active, created_by, created_at, updated_at)
  on campus.webhook_endpoints to authenticated;

revoke select on campus.data_requests from authenticated;
grant select (id, org_id, user_id, kind, scope, status, reason, handled_by, created_at, updated_at, completed_at)
  on campus.data_requests to authenticated;

-- Revoke stray public execute on W14 trigger functions.
revoke all on function campus.audit_w14_redacted_row() from public, anon, authenticated;
revoke all on function campus.check_w14_attempt_org() from public, anon, authenticated;
revoke all on function campus.guard_w14_immutable_owner() from public, anon, authenticated;

-- Atomic webhook delivery claim state ('sending' + locked_until lease).
alter table campus.webhook_deliveries
  add column if not exists locked_until timestamptz;

alter table campus.webhook_deliveries
  drop constraint if exists webhook_deliveries_status_check;

alter table campus.webhook_deliveries
  add constraint webhook_deliveries_status_check
  check (status in ('queued', 'sending', 'retrying', 'delivered', 'failed'));

create index if not exists idx_webhook_deliveries_sending_lock
  on campus.webhook_deliveries (locked_until)
  where status = 'sending';

-- Revoke stray public/anon/authenticated execute on legacy trigger function.
revoke all on function campus.check_assignment_test() from public, anon, authenticated;

commit;
