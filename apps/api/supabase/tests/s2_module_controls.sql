-- =============================================================================
-- S2 Module Controls, Per-College Flags & Isolation Checks
-- =============================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

begin;

create function pg_temp.check_true(actual boolean, label text) returns void
language plpgsql as $$
begin
  if actual is not true then raise exception 'FAIL: % (got %)', label, actual; end if;
  raise notice 'ok  %', label;
end $$;

create function pg_temp.check_denied(stmt text, label text) returns void
language plpgsql as $$
begin
  execute stmt;
  raise exception 'FAIL: % (statement was allowed)', label;
exception
  when insufficient_privilege or check_violation or restrict_violation then
    raise notice 'ok  % (denied)', label;
end $$;

create function pg_temp.act_as(uid uuid) returns void
language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

grant execute on all functions in schema pg_temp to authenticated, anon;

insert into auth.users (id, email, email_confirmed_at) values
  ('52000000-0000-0000-0000-000000000001', 's2adm@a.test', now()),
  ('52000000-0000-0000-0000-000000000002', 's2stu@a.test', now()),
  ('52000000-0000-0000-0000-000000000003', 's2plat@forge.test', now());
insert into public.users (id, email, full_name, role) values
  ('52000000-0000-0000-0000-000000000001', 's2adm@a.test', 'Admin A', 'user'),
  ('52000000-0000-0000-0000-000000000002', 's2stu@a.test', 'Stu A', 'user'),
  ('52000000-0000-0000-0000-000000000003', 's2plat@forge.test', 'Plat', 'super_admin');
insert into campus.organizations (id, slug, name) values
  ('52000000-aaaa-0000-0000-00000000000a', 's2-col-a', 'S2 Col A'),
  ('52000000-bbbb-0000-0000-00000000000b', 's2-col-b', 'S2 Col B');
insert into campus.org_memberships (org_id, user_id, role) values
  ('52000000-aaaa-0000-0000-00000000000a', '52000000-0000-0000-0000-000000000001', 'admin'),
  ('52000000-aaaa-0000-0000-00000000000a', '52000000-0000-0000-0000-000000000002', 'student');

-- Core modules cannot be disabled.
select pg_temp.check_denied(
  $$insert into campus.org_module_settings (org_id, module_id, enabled) values ('52000000-aaaa-0000-0000-00000000000a', 'core-tenancy', false)$$,
  'core-tenancy cannot be disabled');
select pg_temp.check_denied(
  $$insert into campus.org_module_settings (org_id, module_id, enabled) values ('52000000-aaaa-0000-0000-00000000000a', 'exam-delivery', false)$$,
  'exam-delivery cannot be disabled');

-- Per-college disable isolates College A from College B.
insert into campus.org_module_settings (org_id, module_id, enabled) values
  ('52000000-aaaa-0000-0000-00000000000a', 'placement', false);
select pg_temp.check_true(not campus.effective_module_enabled('52000000-aaaa-0000-0000-00000000000a', 'placement', 'module.placement'), 'placement off for Col A');
select pg_temp.check_true(campus.effective_module_enabled('52000000-bbbb-0000-0000-00000000000b', 'placement', 'module.placement'), 'placement still on for Col B');

-- Global kill switch overrides per-college enabled=true.
update public.feature_flags set enabled = false where key = 'module.analytics';
insert into campus.org_module_settings (org_id, module_id, enabled) values
  ('52000000-bbbb-0000-0000-00000000000b', 'analytics', true);
select pg_temp.check_true(not campus.effective_module_enabled('52000000-bbbb-0000-0000-00000000000b', 'analytics', 'module.analytics'), 'global kill switch overrides org enabled');

-- College admin & student cannot write org_module_settings.
select pg_temp.act_as('52000000-0000-0000-0000-000000000001');
set local role authenticated;
select pg_temp.check_denied(
  $$update campus.org_module_settings set enabled = true where org_id = '52000000-aaaa-0000-0000-00000000000a'$$,
  'college admin cannot override platform module switches');
reset role;

select pg_temp.act_as('52000000-0000-0000-0000-000000000002');
set local role authenticated;
select pg_temp.check_denied(
  $$insert into campus.org_module_settings (org_id, module_id, enabled) values ('52000000-aaaa-0000-0000-00000000000a', 'integrity', false)$$,
  'student cannot write module settings');
reset role;

rollback;

\o
\echo 'ALL S2 MODULE CONTROL CHECKS PASSED'
