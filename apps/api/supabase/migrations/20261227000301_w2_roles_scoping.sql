-- =============================================================================
-- W2: Roles, permissions, role inheritance, scoping & audit read access
-- Checklist IDs: A6.16, A6.18, A6.19, I2.03, I2.04, I2.05, I2.09, I2.10
--
-- Requires 20261227000300_w2_roles_enum.sql to be committed first.
-- DO NOT apply to any live/Supabase database without explicit approval.
-- =============================================================================

-- ── 1. Built-in institutional role grants & audit.view permission ───────────
insert into campus.role_permissions (role, permission)
select r::campus.org_role, p
from (values
  -- Preserve owner/admin full control and include explicit audit.view grant
  ('owner',           array['audit.view']),
  ('admin',           array['audit.view']),
  -- Principal: view-only institution/department oversight
  ('principal',       array['reports.view', 'reports.export', 'members.view', 'records.view']),
  -- Exam Controller: full examination lifecycle & batch coordination
  ('exam_controller', array['assessments.create', 'assessments.invigilate', 'assessments.grade', 'reports.view', 'reports.export', 'members.view', 'batches.manage']),
  -- HOD: department operations (scoped via campus.role_scopes)
  ('hod',             array['members.view', 'batches.manage', 'content.create', 'assessments.create', 'assessments.grade', 'reports.view', 'reports.export', 'records.view']),
  -- Auditor: strictly read-only oversight + audit log access (no writes anywhere)
  ('auditor',         array['reports.view', 'members.view', 'audit.view'])
) as d(r, perms), unnest(d.perms) as p
on conflict do nothing;

-- ── 2. Custom role inheritance & cycle/depth guard (max depth 5) ────────────
alter table campus.custom_roles
  add column if not exists parent_role_id uuid,
  add column if not exists parent_base_role campus.org_role;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'campus.custom_roles'::regclass
       and conname = 'custom_roles_parent_role_org_fkey'
  ) then
    alter table campus.custom_roles
      add constraint custom_roles_parent_role_org_fkey
        foreign key (parent_role_id, org_id)
        references campus.custom_roles(id, org_id)
        on delete restrict;
  end if;

  if not exists (
    select 1 from pg_constraint
     where conrelid = 'campus.custom_roles'::regclass
       and conname = 'custom_roles_parent_base_role_no_owner'
  ) then
    alter table campus.custom_roles
      add constraint custom_roles_parent_base_role_no_owner
        check (parent_base_role is null or parent_base_role <> 'owner');
  end if;
end $$;

alter table campus.custom_roles drop constraint if exists custom_roles_permissions_check;
alter table campus.custom_roles add constraint custom_roles_permissions_check check (
  (
    (cardinality(permissions) between 1 and 13)
    or (cardinality(permissions) = 0 and (parent_role_id is not null or parent_base_role is not null))
  )
  and permissions <@ array[
    'members.manage', 'members.view', 'batches.manage', 'content.create', 'assessments.create',
    'assessments.grade', 'assessments.invigilate', 'reports.view', 'reports.export', 'records.view',
    'placements.manage', 'community.moderate', 'audit.view'
  ]
);

create index if not exists custom_roles_parent_role_idx
  on campus.custom_roles (parent_role_id, org_id)
  where parent_role_id is not null;

create or replace function campus.check_custom_role_parent() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_cur        uuid := new.parent_role_id;
  v_parent_org uuid;
  v_up_depth   int := 1;
  v_down_depth int := 0;
begin
  if new.parent_role_id is null then
    return new;
  end if;

  if new.id is not null and new.parent_role_id = new.id then
    raise exception 'Custom role inheritance cannot reference itself'
      using errcode = 'check_violation';
  end if;

  -- Walk upward checking same-org ownership, cycles, and depth <= 5
  while v_cur is not null loop
    if new.id is not null and v_cur = new.id then
      raise exception 'Custom role inheritance cannot contain a cycle'
        using errcode = 'check_violation';
    end if;

    v_up_depth := v_up_depth + 1;
    if v_up_depth > 5 then
      raise exception 'Custom role inheritance cannot exceed 5 levels'
        using errcode = 'check_violation';
    end if;

    select cr.parent_role_id, cr.org_id
      into v_cur, v_parent_org
      from campus.custom_roles cr
     where cr.id = v_cur;

    if not found then
      raise exception 'Parent custom role does not exist'
        using errcode = 'foreign_key_violation';
    end if;

    if v_parent_org <> new.org_id then
      raise exception 'Parent custom role must belong to the same college'
        using errcode = 'check_violation';
    end if;
  end loop;

  -- On UPDATE, also verify existing descendants do not push total chain past depth 5
  if tg_op = 'UPDATE' and new.id is not null then
    with recursive descendants as (
      select cr.id, 1 as depth, array[new.id, cr.id] as visited
        from campus.custom_roles cr
       where cr.parent_role_id = new.id
      union all
      select cr.id, d.depth + 1, d.visited || cr.id
        from descendants d
        join campus.custom_roles cr on cr.parent_role_id = d.id
       where not (cr.id = any(d.visited)) and d.depth < 6
    )
    select coalesce(max(depth), 0) into v_down_depth from descendants;

    if v_up_depth + v_down_depth > 5 then
      raise exception 'Custom role inheritance cannot exceed 5 levels'
        using errcode = 'check_violation';
    end if;
  end if;

  return new;
end $$;

revoke all on function campus.check_custom_role_parent() from public, anon, authenticated;

drop trigger if exists custom_roles_parent_check on campus.custom_roles;
create trigger custom_roles_parent_check
  before insert or update of parent_role_id, org_id on campus.custom_roles
  for each row execute function campus.check_custom_role_parent();

-- Resolve direct + inherited permissions for a custom role (max 5 levels, cycle-safe).
-- Never yields owner-only permissions (org.manage, org.billing).
create or replace function campus.effective_custom_role_permissions(p_role_id uuid)
returns text[]
language sql stable security definer set search_path = '' as $$
  with recursive chain as (
    select cr.id, cr.org_id, cr.permissions, cr.parent_role_id, cr.parent_base_role,
           1 as depth, array[cr.id] as visited
      from campus.custom_roles cr
     where cr.id = p_role_id
    union all
    select p.id, p.org_id, p.permissions, p.parent_role_id, p.parent_base_role,
           c.depth + 1, c.visited || p.id
      from chain c
      join campus.custom_roles p on p.id = c.parent_role_id and p.org_id = c.org_id
     where not (p.id = any(c.visited)) and c.depth < 5
  ),
  perms as (
    select unnest(c.permissions) as permission from chain c
    union
    select rp.permission
      from chain c
      join campus.role_permissions rp on rp.role = c.parent_base_role
     where c.parent_base_role is not null
       and c.parent_base_role <> 'owner'
  )
  select coalesce(array_agg(distinct permission order by permission), '{}'::text[])
    from perms
   where permission not in ('org.manage', 'org.billing');
$$;

revoke all on function campus.effective_custom_role_permissions(uuid) from public, anon, authenticated;
grant execute on function campus.effective_custom_role_permissions(uuid) to service_role;

-- Keep campus.org_is_active(m.org_id) check from college_lifecycle.sql intact!
create or replace function campus.user_permissions(p_org uuid, p_user uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case when m.custom_role_id is not null
                then campus.effective_custom_role_permissions(m.custom_role_id)
                else (select array_agg(rp.permission) from campus.role_permissions rp where rp.role = m.role) end
      from campus.org_memberships m
     where m.org_id = p_org
       and m.user_id = p_user
       and m.status = 'active'
       and campus.org_is_active(m.org_id)
  ), '{}');
$$;

revoke all on function campus.user_permissions(uuid, uuid) from public, anon, authenticated;
grant execute on function campus.user_permissions(uuid, uuid) to service_role;

create or replace function campus.has_org_permission(p_org uuid, p_permission text) returns boolean
language sql stable security definer set search_path = '' as $$
  select campus.is_platform_admin() or p_permission = any(campus.user_permissions(p_org, (select auth.uid())));
$$;

revoke all on function campus.has_org_permission(uuid, text) from public, anon;
grant execute on function campus.has_org_permission(uuid, text) to authenticated, service_role;

-- ── 3. Audit log read access for audit.view (auditor, owner, admin, custom) ─
create index if not exists audit_log_actor_idx
  on campus.audit_log (actor_id)
  where actor_id is not null;

drop policy if exists audit_select on campus.audit_log;
create policy audit_select on campus.audit_log for select to authenticated
  using (
    campus.has_org_permission(org_id, 'org.manage')
    or campus.has_org_permission(org_id, 'members.manage')
    or campus.has_org_permission(org_id, 'audit.view')
  );

-- ── 4. Department / batch / subject / assignment scoping ────────────────────
create table if not exists campus.role_scopes (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references campus.organizations(id) on delete cascade,
  user_id    uuid not null,
  scope_type text not null check (scope_type in ('department', 'batch', 'subject', 'assignment')),
  scope_id   uuid not null,
  granted_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (org_id, user_id, scope_type, scope_id),
  foreign key (org_id, user_id) references campus.org_memberships(org_id, user_id) on delete cascade
);

-- Indexes on all FK and RLS lookup columns
create index if not exists role_scopes_org_user_type_idx
  on campus.role_scopes (org_id, user_id, scope_type);
create index if not exists role_scopes_org_scope_idx
  on campus.role_scopes (org_id, scope_type, scope_id);
create index if not exists role_scopes_user_idx
  on campus.role_scopes (user_id);
create index if not exists role_scopes_granted_by_idx
  on campus.role_scopes (granted_by)
  where granted_by is not null;

-- Cross-org target check for department, batch, assignment (subject FK deferred post-W1 merge)
create or replace function campus.check_role_scope_target() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.scope_type = 'department' then
    if not exists (select 1 from campus.departments d where d.id = new.scope_id and d.org_id = new.org_id) then
      raise exception 'Department not found in this college' using errcode = 'foreign_key_violation';
    end if;
  elsif new.scope_type = 'batch' then
    if not exists (select 1 from campus.batches b where b.id = new.scope_id and b.org_id = new.org_id) then
      raise exception 'Batch not found in this college' using errcode = 'foreign_key_violation';
    end if;
  elsif new.scope_type = 'assignment' then
    if not exists (select 1 from campus.assignments a where a.id = new.scope_id and a.org_id = new.org_id) then
      raise exception 'Assignment not found in this college' using errcode = 'foreign_key_violation';
    end if;
  end if;
  return new;
end $$;

revoke all on function campus.check_role_scope_target() from public, anon, authenticated;

drop trigger if exists role_scopes_target_check on campus.role_scopes;
create trigger role_scopes_target_check
  before insert or update of org_id, scope_type, scope_id on campus.role_scopes
  for each row execute function campus.check_role_scope_target();

drop trigger if exists audit_row on campus.role_scopes;
create trigger audit_row
  after insert or update or delete on campus.role_scopes
  for each row execute function campus.audit_row();

alter table campus.role_scopes enable row level security;

drop policy if exists role_scopes_select on campus.role_scopes;
create policy role_scopes_select on campus.role_scopes for select to authenticated
  using (
    user_id = (select auth.uid())
    or campus.has_org_permission(org_id, 'members.view')
    or campus.has_org_permission(org_id, 'members.manage')
    or campus.has_org_permission(org_id, 'audit.view')
  );

drop policy if exists role_scopes_write on campus.role_scopes;
create policy role_scopes_write on campus.role_scopes for all to authenticated
  using (campus.has_org_permission(org_id, 'members.manage'))
  with check (campus.has_org_permission(org_id, 'members.manage'));

revoke all on table campus.role_scopes from public, anon;
grant select, insert, update, delete on table campus.role_scopes to authenticated;
grant all on table campus.role_scopes to service_role;

-- Returns true if:
--   1. user is active member in an org-wide role (owner/admin/principal/exam_controller/auditor), OR
--   2. user has NO scopes of p_scope_type configured in p_org_id (backward compatible), OR
--   3. user holds a matching scope row (or an ancestor department row for 'department' scope).
-- Always returns false for inactive orgs, invalid scope_type, or non-members / cross-org users.
create or replace function campus.user_has_scope(
  p_org_id     uuid,
  p_user_id    uuid,
  p_scope_type text,
  p_scope_id   uuid
) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_role campus.org_role;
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

  select m.role into v_role
    from campus.org_memberships m
   where m.org_id = p_org_id
     and m.user_id = p_user_id
     and m.status = 'active';

  if not found then
    return false;
  end if;

  -- Org-wide institutional roles bypass narrow scopes
  if v_role in ('owner', 'admin', 'principal', 'exam_controller', 'auditor') then
    return true;
  end if;

  -- Backward compatible: no scopes of this type configured means unrestricted on this axis
  if not exists (
    select 1 from campus.role_scopes rs
     where rs.org_id = p_org_id
       and rs.user_id = p_user_id
       and rs.scope_type = p_scope_type
  ) then
    return true;
  end if;

  if p_scope_type = 'department' then
    -- Match direct department or any ancestor unit within the same org (school -> dept -> branch)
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

-- Caller-scoped wrapper safe to invoke from RLS policies and authenticated sessions
create or replace function campus.has_org_scope(
  p_org_id     uuid,
  p_scope_type text,
  p_scope_id   uuid
) returns boolean
language sql stable security definer set search_path = '' as $$
  select campus.is_platform_admin()
      or campus.user_has_scope(p_org_id, (select auth.uid()), p_scope_type, p_scope_id);
$$;

revoke all on function campus.has_org_scope(uuid, text, uuid) from public, anon;
grant execute on function campus.has_org_scope(uuid, text, uuid) to authenticated, service_role;
