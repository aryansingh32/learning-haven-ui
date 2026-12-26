-- =============================================================================
-- W2 SQL verification: built-in institutional roles, role inheritance,
-- cycle/depth guard, role scoping, auditor read-only isolation, cross-org
-- isolation, and student role boundaries.
--
-- Run: psql "postgresql://postgres@127.0.0.1:54329/lh_w2" -v ON_ERROR_STOP=1 -f apps/api/supabase/tests/w2_roles_scoping.sql
-- Everything runs inside a rolled-back transaction.
-- =============================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

begin;

create function pg_temp.check_eq(actual bigint, expected bigint, label text) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', label, expected, actual;
  end if;
  raise notice 'ok  %', label;
end $$;

create function pg_temp.check_true(actual boolean, label text) returns void
language plpgsql as $$
begin
  if actual is not true then
    raise exception 'FAIL: % (got %)', label, actual;
  end if;
  raise notice 'ok  %', label;
end $$;

create function pg_temp.check_text_arr(actual text[], expected text[], label text) returns void
language plpgsql as $$
declare
  a text[];
  e text[];
begin
  select coalesce(array_agg(x order by x), '{}') into a from unnest(coalesce(actual, '{}')) x;
  select coalesce(array_agg(x order by x), '{}') into e from unnest(coalesce(expected, '{}')) x;
  if a is distinct from e then
    raise exception 'FAIL: % (expected %, got %)', label, e, a;
  end if;
  raise notice 'ok  %', label;
end $$;

create function pg_temp.check_denied(stmt text, label text) returns void
language plpgsql as $$
begin
  execute stmt;
  raise exception 'FAIL: % (statement was allowed)', label;
exception
  when insufficient_privilege or check_violation or foreign_key_violation or restrict_violation then
    raise notice 'ok  % (denied: %)', label, sqlstate;
end $$;

create function pg_temp.rows_changed(stmt text) returns bigint
language plpgsql as $$
declare n bigint;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n;
end $$;

create function pg_temp.act_as(uid uuid) returns void
language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

grant execute on all functions in schema pg_temp to authenticated, anon;

-- ── Fixtures ────────────────────────────────────────────────────────────────
insert into auth.users (id, email, email_confirmed_at) values
  ('a2000000-0000-0000-0000-000000000001', 'owner@w2sql.test', now()),
  ('a2000000-0000-0000-0000-000000000002', 'admin@w2sql.test', now()),
  ('a2000000-0000-0000-0000-000000000003', 'principal@w2sql.test', now()),
  ('a2000000-0000-0000-0000-000000000004', 'controller@w2sql.test', now()),
  ('a2000000-0000-0000-0000-000000000005', 'hod@w2sql.test', now()),
  ('a2000000-0000-0000-0000-000000000006', 'auditor@w2sql.test', now()),
  ('a2000000-0000-0000-0000-000000000007', 'faculty@w2sql.test', now()),
  ('a2000000-0000-0000-0000-000000000008', 'evaluator@w2sql.test', now()),
  ('a2000000-0000-0000-0000-000000000009', 'student@w2sql.test', now()),
  ('a2000000-0000-0000-0000-000000000010', 'customuser@w2sql.test', now()),
  ('a2000000-0000-0000-0000-000000000021', 'admin-b@w2sql.test', now()),
  ('a2000000-0000-0000-0000-000000000022', 'auditor-b@w2sql.test', now());

insert into public.users (id, email, full_name)
select id, email, split_part(email, '@', 1) from auth.users where email like '%@w2sql.test';

insert into campus.organizations (id, slug, name) values
  ('a2100000-0000-0000-0000-00000000000a', 'w2sql-college-a', 'W2 College A'),
  ('a2100000-0000-0000-0000-00000000000b', 'w2sql-college-b', 'W2 College B');

insert into campus.departments (id, org_id, name, code, kind, parent_id) values
  ('a2200000-0000-0000-0000-000000000001', 'a2100000-0000-0000-0000-00000000000a', 'Engineering School', 'ENG', 'school', null),
  ('a2200000-0000-0000-0000-000000000002', 'a2100000-0000-0000-0000-00000000000a', 'Computer Science', 'CSE', 'department', 'a2200000-0000-0000-0000-000000000001'),
  ('a2200000-0000-0000-0000-000000000003', 'a2100000-0000-0000-0000-00000000000a', 'CSE AI & ML', 'AIML', 'branch', 'a2200000-0000-0000-0000-000000000002'),
  ('a2200000-0000-0000-0000-000000000004', 'a2100000-0000-0000-0000-00000000000a', 'Mechanical', 'ME', 'department', 'a2200000-0000-0000-0000-000000000001'),
  ('a2200000-0000-0000-0000-0000000000b1', 'a2100000-0000-0000-0000-00000000000b', 'Other Dept', 'OTH', 'department', null);

insert into campus.subjects (id, org_id, department_id, code, name) values
  ('a2990000-0000-0000-0000-000000000001', 'a2100000-0000-0000-0000-00000000000a', 'a2200000-0000-0000-0000-000000000002', 'CS101', 'Intro to CS'),
  ('a2990000-0000-0000-0000-000000000002', 'a2100000-0000-0000-0000-00000000000a', 'a2200000-0000-0000-0000-000000000002', 'CS102', 'Data Structures'),
  ('a2990000-0000-0000-0000-0000000000b1', 'a2100000-0000-0000-0000-00000000000b', 'a2200000-0000-0000-0000-0000000000b1', 'OT101', 'Other Subject');

insert into campus.batches (id, org_id, name, department_id) values
  ('a2300000-0000-0000-0000-000000000001', 'a2100000-0000-0000-0000-00000000000a', 'CSE-2027', 'a2200000-0000-0000-0000-000000000002'),
  ('a2300000-0000-0000-0000-000000000002', 'a2100000-0000-0000-0000-00000000000a', 'ME-2027', 'a2200000-0000-0000-0000-000000000004'),
  ('a2300000-0000-0000-0000-0000000000b1', 'a2100000-0000-0000-0000-00000000000b', 'OTH-2027', 'a2200000-0000-0000-0000-0000000000b1');

insert into public.tests (id, slug, title, duration_seconds, is_published, owner_org_id, visibility) values
  ('a2400000-0000-0000-0000-000000000001', 'w2sql-test-a', 'W2 Test A', 1800, true, 'a2100000-0000-0000-0000-00000000000a', 'org'),
  ('a2400000-0000-0000-0000-0000000000b1', 'w2sql-test-b', 'W2 Test B', 1800, true, 'a2100000-0000-0000-0000-00000000000b', 'org');

insert into campus.assignments (id, org_id, batch_id, test_id, title, opens_at, closes_at, status) values
  ('a2500000-0000-0000-0000-000000000001', 'a2100000-0000-0000-0000-00000000000a', 'a2300000-0000-0000-0000-000000000001', 'a2400000-0000-0000-0000-000000000001', 'Midterm 1', now() - interval '1 hour', now() + interval '1 hour', 'published'),
  ('a2500000-0000-0000-0000-000000000002', 'a2100000-0000-0000-0000-00000000000a', 'a2300000-0000-0000-0000-000000000002', 'a2400000-0000-0000-0000-000000000001', 'Midterm 2', now() - interval '1 hour', now() + interval '1 hour', 'published'),
  ('a2500000-0000-0000-0000-0000000000b1', 'a2100000-0000-0000-0000-00000000000b', 'a2300000-0000-0000-0000-0000000000b1', 'a2400000-0000-0000-0000-0000000000b1', 'Other Midterm', now() - interval '1 hour', now() + interval '1 hour', 'published');

insert into campus.org_memberships (org_id, user_id, role, department_id) values
  ('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000001', 'owner', null),
  ('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000002', 'admin', null),
  ('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000003', 'principal', null),
  ('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000004', 'exam_controller', null),
  ('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000005', 'hod', 'a2200000-0000-0000-0000-000000000002'),
  ('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000006', 'auditor', null),
  ('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000007', 'faculty', null),
  ('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000008', 'evaluator', null),
  ('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000009', 'student', null),
  ('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000010', 'faculty', null),
  ('a2100000-0000-0000-0000-00000000000b', 'a2000000-0000-0000-0000-000000000021', 'admin', null),
  ('a2100000-0000-0000-0000-00000000000b', 'a2000000-0000-0000-0000-000000000022', 'auditor', null);

-- ── 1. Verify all 4 new institutional roles + backward compatibility ────────
select pg_temp.check_text_arr(
  campus.user_permissions('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000003'),
  array['members.view', 'records.view', 'reports.export', 'reports.view'],
  'principal has exact oversight permissions');

select pg_temp.check_text_arr(
  campus.user_permissions('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000004'),
  array['assessments.create', 'assessments.grade', 'assessments.invigilate', 'batches.manage', 'members.view', 'reports.export', 'reports.view'],
  'exam_controller has exact exam operations permissions');

select pg_temp.check_text_arr(
  campus.user_permissions('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000005'),
  array['assessments.create', 'assessments.grade', 'batches.manage', 'content.create', 'members.view', 'records.view', 'reports.export', 'reports.view'],
  'hod has exact department management permissions');

select pg_temp.check_text_arr(
  campus.user_permissions('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000006'),
  array['audit.view', 'members.view', 'reports.view'],
  'auditor has strictly read-only permissions including audit.view');

select pg_temp.check_text_arr(
  campus.user_permissions('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000009'),
  array[]::text[],
  'student has zero staff permissions');

-- Existing roles keep their permissions (+ audit.view on owner/admin)
select pg_temp.check_true('org.manage' = any(campus.user_permissions('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000001')), 'owner retains org.manage');
select pg_temp.check_true('audit.view' = any(campus.user_permissions('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000001')), 'owner holds audit.view');
select pg_temp.check_true('members.manage' = any(campus.user_permissions('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000002')), 'admin retains members.manage');
select pg_temp.check_true('audit.view' = any(campus.user_permissions('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000002')), 'admin holds audit.view');
select pg_temp.check_true('assessments.grade' = any(campus.user_permissions('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000008')), 'evaluator retains assessments.grade');

-- ── 2. Auditor is strictly read-only & sees audit_log (org-isolated) ────────
set local role authenticated;
select pg_temp.act_as('a2000000-0000-0000-0000-000000000006');
select pg_temp.check_true((select count(*) from campus.audit_log where org_id = 'a2100000-0000-0000-0000-00000000000a') >= 1, 'auditor reads own college audit_log');
select pg_temp.check_eq((select count(*) from campus.audit_log where org_id = 'a2100000-0000-0000-0000-00000000000b'), 0, 'auditor cannot read other college audit_log');
select pg_temp.check_denied(
  $$insert into campus.departments (org_id, name, code) values ('a2100000-0000-0000-0000-00000000000a', 'Rogue', 'RG')$$,
  'auditor cannot create department');
select pg_temp.check_denied(
  $$insert into campus.batches (org_id, name) values ('a2100000-0000-0000-0000-00000000000a', 'Rogue Batch')$$,
  'auditor cannot create batch');
select pg_temp.check_denied(
  $$insert into campus.custom_roles (org_id, name, permissions) values ('a2100000-0000-0000-0000-00000000000a', 'Rogue Role', '{reports.view}')$$,
  'auditor cannot create custom role');
select pg_temp.check_denied(
  $$insert into campus.role_scopes (org_id, user_id, scope_type, scope_id) values ('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000005', 'department', 'a2200000-0000-0000-0000-000000000002')$$,
  'auditor cannot create role scope');
select pg_temp.check_eq(pg_temp.rows_changed(
  $$update campus.departments set name = 'Hacked' where id = 'a2200000-0000-0000-0000-000000000002'$$), 0, 'auditor cannot update department');
select pg_temp.check_eq(pg_temp.rows_changed(
  $$update campus.org_memberships set role = 'admin' where user_id = 'a2000000-0000-0000-0000-000000000006'$$), 0, 'auditor cannot self-promote');
select pg_temp.check_denied(
  $$insert into campus.audit_log (org_id, action, entity) values ('a2100000-0000-0000-0000-00000000000a', 'update', 'fake')$$,
  'auditor cannot insert audit_log');
select pg_temp.check_denied(
  $$delete from campus.audit_log where org_id = 'a2100000-0000-0000-0000-00000000000a'$$,
  'auditor cannot delete audit_log');

-- Principal is also read-only
select pg_temp.act_as('a2000000-0000-0000-0000-000000000003');
select pg_temp.check_denied(
  $$insert into campus.batches (org_id, name) values ('a2100000-0000-0000-0000-00000000000a', 'Principal Batch')$$,
  'principal cannot create batch');
select pg_temp.check_eq((select count(*) from campus.audit_log where org_id = 'a2100000-0000-0000-0000-00000000000a'), 0, 'principal does not read audit_log');

-- Student cannot read audit_log or assign custom roles
select pg_temp.act_as('a2000000-0000-0000-0000-000000000009');
select pg_temp.check_eq((select count(*) from campus.audit_log), 0, 'student cannot read audit_log');
select pg_temp.check_denied(
  $$select campus.effective_custom_role_permissions('a2600000-0000-0000-0000-000000000001')$$,
  'authenticated cannot call effective_custom_role_permissions directly');
select pg_temp.check_denied(
  $$select campus.user_has_scope('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000005', 'department', 'a2200000-0000-0000-0000-000000000002')$$,
  'authenticated cannot probe another user via user_has_scope');
reset role;

-- ── 3. Custom role inheritance, owner ban, cycles & max depth 5 ─────────────
select pg_temp.check_denied(
  $$insert into campus.custom_roles (org_id, name, permissions, parent_base_role)
    values ('a2100000-0000-0000-0000-00000000000a', 'Illegal Owner Child', '{}', 'owner')$$,
  'parent_base_role cannot be owner');

insert into campus.custom_roles (id, org_id, name, permissions, parent_base_role) values
  ('a2600000-0000-0000-0000-000000000001', 'a2100000-0000-0000-0000-00000000000a', 'L1 Role', array['reports.view'], 'evaluator');
insert into campus.custom_roles (id, org_id, name, permissions, parent_role_id) values
  ('a2600000-0000-0000-0000-000000000002', 'a2100000-0000-0000-0000-00000000000a', 'L2 Role', array['members.view'], 'a2600000-0000-0000-0000-000000000001'),
  ('a2600000-0000-0000-0000-000000000003', 'a2100000-0000-0000-0000-00000000000a', 'L3 Role', '{}', 'a2600000-0000-0000-0000-000000000002'),
  ('a2600000-0000-0000-0000-000000000004', 'a2100000-0000-0000-0000-00000000000a', 'L4 Role', array['reports.export'], 'a2600000-0000-0000-0000-000000000003'),
  ('a2600000-0000-0000-0000-000000000005', 'a2100000-0000-0000-0000-00000000000a', 'L5 Role', array['audit.view'], 'a2600000-0000-0000-0000-000000000004');

-- Depth 6 rejected
select pg_temp.check_denied(
  $$insert into campus.custom_roles (id, org_id, name, permissions, parent_role_id)
    values ('a2600000-0000-0000-0000-000000000006', 'a2100000-0000-0000-0000-00000000000a', 'L6 Role', array['records.view'], 'a2600000-0000-0000-0000-000000000005')$$,
  'depth 6 custom role inheritance rejected');

-- Self cycle & multi-hop cycle rejected
select pg_temp.check_denied(
  $$update campus.custom_roles set parent_role_id = id where id = 'a2600000-0000-0000-0000-000000000001'$$,
  'self-cycle rejected');
select pg_temp.check_denied(
  $$update campus.custom_roles set parent_role_id = 'a2600000-0000-0000-0000-000000000005' where id = 'a2600000-0000-0000-0000-000000000001'$$,
  'multi-hop cycle rejected');

-- Subtree re-parenting exceeding depth 5 rejected
insert into campus.custom_roles (id, org_id, name, permissions) values
  ('a2600000-0000-0000-0000-000000000011', 'a2100000-0000-0000-0000-00000000000a', 'Branch Root', array['reports.view']);
insert into campus.custom_roles (id, org_id, name, permissions, parent_role_id) values
  ('a2600000-0000-0000-0000-000000000012', 'a2100000-0000-0000-0000-00000000000a', 'Branch Child', array['members.view'], 'a2600000-0000-0000-0000-000000000011');
select pg_temp.check_denied(
  $$update campus.custom_roles set parent_role_id = 'a2600000-0000-0000-0000-000000000004' where id = 'a2600000-0000-0000-0000-000000000011'$$,
  're-parenting subtree past depth 5 rejected');

-- Cross-org parent rejected
select pg_temp.check_denied(
  $$insert into campus.custom_roles (org_id, name, permissions, parent_role_id)
    values ('a2100000-0000-0000-0000-00000000000b', 'Cross Org Child', array['reports.view'], 'a2600000-0000-0000-0000-000000000001')$$,
  'cross-org parent custom role rejected');

-- Parent with child cannot be deleted (ON DELETE RESTRICT)
select pg_temp.check_denied(
  $$delete from campus.custom_roles where id = 'a2600000-0000-0000-0000-000000000001'$$,
  'cannot delete custom role with child roles');

-- Effective permissions resolve recursively through all 5 levels + parent_base_role
select pg_temp.check_text_arr(
  campus.effective_custom_role_permissions('a2600000-0000-0000-0000-000000000005'),
  array['assessments.grade', 'audit.view', 'members.view', 'reports.export', 'reports.view'],
  'L5 role inherits permissions across 5 levels and parent_base_role');

-- Assigning L5 role grants inherited permissions via campus.user_permissions & has_org_permission
update campus.org_memberships
   set custom_role_id = 'a2600000-0000-0000-0000-000000000005'
 where org_id = 'a2100000-0000-0000-0000-00000000000a'
   and user_id = 'a2000000-0000-0000-0000-000000000010';

select pg_temp.check_text_arr(
  campus.user_permissions('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000010'),
  array['assessments.grade', 'audit.view', 'members.view', 'reports.export', 'reports.view'],
  'user_permissions uses effective_custom_role_permissions');

set local role authenticated;
select pg_temp.act_as('a2000000-0000-0000-0000-000000000010');
select pg_temp.check_true(campus.has_org_permission('a2100000-0000-0000-0000-00000000000a', 'assessments.grade'), 'inherited base permission grants access');
select pg_temp.check_true(campus.has_org_permission('a2100000-0000-0000-0000-00000000000a', 'audit.view'), 'direct audit.view grants audit access');
select pg_temp.check_true(not campus.has_org_permission('a2100000-0000-0000-0000-00000000000a', 'content.create'), 'uninherited base role perm is not granted');
select pg_temp.check_true((select count(*) from campus.audit_log where org_id = 'a2100000-0000-0000-0000-00000000000a') >= 1, 'custom role with audit.view reads audit_log');
reset role;

-- ── 4. Scoping (department hierarchy, batch, subject, assignment, org-wide) ─
-- Before any scopes exist, user_has_scope returns true (backward compatible)
select pg_temp.check_true(
  campus.user_has_scope('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000005', 'department', 'a2200000-0000-0000-0000-000000000004'),
  'no department scope configured stays backward-compatible true');

-- Cross-org scope target rejected by trigger
select pg_temp.check_denied(
  $$insert into campus.role_scopes (org_id, user_id, scope_type, scope_id)
    values ('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000005', 'department', 'a2200000-0000-0000-0000-0000000000b1')$$,
  'cross-org department scope rejected');
select pg_temp.check_denied(
  $$insert into campus.role_scopes (org_id, user_id, scope_type, scope_id)
    values ('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000005', 'batch', 'a2300000-0000-0000-0000-0000000000b1')$$,
  'cross-org batch scope rejected');
select pg_temp.check_denied(
  $$insert into campus.role_scopes (org_id, user_id, scope_type, scope_id)
    values ('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000008', 'assignment', 'a2500000-0000-0000-0000-0000000000b1')$$,
  'cross-org assignment scope rejected');
select pg_temp.check_denied(
  $$insert into campus.role_scopes (org_id, user_id, scope_type, scope_id)
    values ('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000007', 'subject', 'a2990000-0000-0000-0000-0000000000b1')$$,
  'cross-org subject scope rejected');

-- Grant HOD scope to CSE dept, Faculty scope to batch 1 & subject UUID, Evaluator scope to assignment 1
insert into campus.role_scopes (org_id, user_id, scope_type, scope_id, granted_by) values
  ('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000005', 'department', 'a2200000-0000-0000-0000-000000000002', 'a2000000-0000-0000-0000-000000000002'),
  ('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000007', 'batch', 'a2300000-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000002'),
  ('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000007', 'subject', 'a2990000-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000002'),
  ('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000008', 'assignment', 'a2500000-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000002');

-- HOD sees CSE and descendant AIML, NOT Mechanical or parent School
select pg_temp.check_true(campus.user_has_scope('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000005', 'department', 'a2200000-0000-0000-0000-000000000002'), 'hod has direct dept scope');
select pg_temp.check_true(campus.user_has_scope('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000005', 'department', 'a2200000-0000-0000-0000-000000000003'), 'hod inherits descendant branch scope');
select pg_temp.check_true(not campus.user_has_scope('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000005', 'department', 'a2200000-0000-0000-0000-000000000004'), 'hod blocked from sibling dept');
select pg_temp.check_true(not campus.user_has_scope('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000005', 'department', 'a2200000-0000-0000-0000-000000000001'), 'hod blocked from ancestor school');

-- Batch & subject scopes enforced
select pg_temp.check_true(campus.user_has_scope('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000007', 'batch', 'a2300000-0000-0000-0000-000000000001'), 'faculty has batch 1 scope');
select pg_temp.check_true(not campus.user_has_scope('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000007', 'batch', 'a2300000-0000-0000-0000-000000000002'), 'faculty blocked from batch 2');
select pg_temp.check_true(campus.user_has_scope('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000007', 'subject', 'a2990000-0000-0000-0000-000000000001'), 'faculty has subject 1 scope');
select pg_temp.check_true(not campus.user_has_scope('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000007', 'subject', 'a2990000-0000-0000-0000-000000000002'), 'faculty blocked from subject 2');

-- Evaluator assignment scope enforced
select pg_temp.check_true(campus.user_has_scope('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000008', 'assignment', 'a2500000-0000-0000-0000-000000000001'), 'evaluator has assignment 1 scope');
select pg_temp.check_true(not campus.user_has_scope('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000008', 'assignment', 'a2500000-0000-0000-0000-000000000002'), 'evaluator blocked from assignment 2');

-- Org-wide roles stay unscoped even when rows exist
insert into campus.role_scopes (org_id, user_id, scope_type, scope_id) values
  ('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000003', 'department', 'a2200000-0000-0000-0000-000000000002'),
  ('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000004', 'assignment', 'a2500000-0000-0000-0000-000000000001'),
  ('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000006', 'department', 'a2200000-0000-0000-0000-000000000002');
select pg_temp.check_true(campus.user_has_scope('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000001', 'department', 'a2200000-0000-0000-0000-000000000004'), 'owner is org-wide');
select pg_temp.check_true(campus.user_has_scope('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000002', 'batch', 'a2300000-0000-0000-0000-000000000002'), 'admin is org-wide');
select pg_temp.check_true(campus.user_has_scope('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000003', 'department', 'a2200000-0000-0000-0000-000000000004'), 'principal is org-wide');
select pg_temp.check_true(campus.user_has_scope('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000004', 'assignment', 'a2500000-0000-0000-0000-000000000002'), 'exam_controller is org-wide');
select pg_temp.check_true(campus.user_has_scope('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000006', 'department', 'a2200000-0000-0000-0000-000000000004'), 'auditor is org-wide');

-- Cross-org isolation on user_has_scope and role_scopes RLS
select pg_temp.check_true(not campus.user_has_scope('a2100000-0000-0000-0000-00000000000b', 'a2000000-0000-0000-0000-000000000001', 'department', 'a2200000-0000-0000-0000-0000000000b1'), 'owner of org A has no scope in org B');

set local role authenticated;
select pg_temp.act_as('a2000000-0000-0000-0000-000000000005');
select pg_temp.check_true(campus.has_org_scope('a2100000-0000-0000-0000-00000000000a', 'department', 'a2200000-0000-0000-0000-000000000003'), 'has_org_scope allows own descendant dept');
select pg_temp.check_true(not campus.has_org_scope('a2100000-0000-0000-0000-00000000000a', 'department', 'a2200000-0000-0000-0000-000000000004'), 'has_org_scope blocks sibling dept');
select pg_temp.check_eq((select count(*) from campus.role_scopes where org_id = 'a2100000-0000-0000-0000-00000000000b'), 0, 'org A hod cannot see org B scopes');
select pg_temp.act_as('a2000000-0000-0000-0000-000000000021');
select pg_temp.check_eq((select count(*) from campus.role_scopes where org_id = 'a2100000-0000-0000-0000-00000000000a'), 0, 'org B admin cannot see org A scopes');
select pg_temp.check_denied(
  $$insert into campus.role_scopes (org_id, user_id, scope_type, scope_id) values ('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000005', 'department', 'a2200000-0000-0000-0000-000000000004')$$,
  'org B admin cannot write org A scopes');
reset role;

-- Audit log captured role_scopes inserts
select pg_temp.check_true(
  (select count(*) from campus.audit_log where org_id = 'a2100000-0000-0000-0000-00000000000a' and entity = 'role_scopes' and action = 'create') >= 4,
  'role_scopes changes are audited in campus.audit_log');

-- Suspended org revokes scope access (clear JWT claims so Forge system update passes guard_org_columns)
select set_config('request.jwt.claims', '', true);
update campus.organizations set status = 'suspended' where id = 'a2100000-0000-0000-0000-00000000000a';
select pg_temp.check_true(not campus.user_has_scope('a2100000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000001', 'department', 'a2200000-0000-0000-0000-000000000002'), 'suspended org returns false on user_has_scope');

rollback;

\o
\echo 'ALL W2 ROLES AND SCOPING CHECKS PASSED'
