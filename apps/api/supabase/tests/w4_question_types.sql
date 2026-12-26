-- =============================================================================
-- W4 Extended Question Types, Parametric Instances & Redacted Audit RLS Tests
-- Runs on disposable local Postgres inside a rolled-back transaction.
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

create function pg_temp.check_true(cond boolean, label text) returns void
language plpgsql as $$
begin
  if cond is distinct from true then
    raise exception 'FAIL: %', label;
  end if;
  raise notice 'ok  %', label;
end $$;

create function pg_temp.check_denied(stmt text, label text) returns void
language plpgsql as $$
begin
  execute stmt;
  raise exception 'FAIL: % (statement was allowed)', label;
exception
  when insufficient_privilege or restrict_violation or check_violation or foreign_key_violation or unique_violation then
    raise notice 'ok  % (denied)', label;
end $$;

create function pg_temp.act_as(uid uuid) returns void
language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

grant execute on all functions in schema pg_temp to authenticated, anon;

-- Fixtures: two colleges, staff & students
insert into auth.users (id, email, email_confirmed_at) values
  ('44000000-0000-0000-0000-000000000001', 'w4fac@a.test', now()),
  ('44000000-0000-0000-0000-000000000002', 'w4stu@a.test', now()),
  ('44000000-0000-0000-0000-000000000003', 'w4fac@b.test', now()),
  ('44000000-0000-0000-0000-000000000004', 'w4rep@a.test', now()),
  ('44000000-0000-0000-0000-000000000005', 'w4grd@a.test', now());
insert into public.users (id, email, full_name)
  select id, email, split_part(email, '@', 1) from auth.users where email like 'w4%@%';

insert into campus.organizations (id, slug, name) values
  ('44000000-aaaa-0000-0000-00000000000a', 'w4-college-a', 'W4 College A'),
  ('44000000-bbbb-0000-0000-00000000000b', 'w4-college-b', 'W4 College B');

insert into campus.custom_roles (id, org_id, name, permissions) values
  ('44000000-aaaa-0000-0000-000000000011', '44000000-aaaa-0000-0000-00000000000a', 'ReportsOnlyW4', array['reports.view']),
  ('44000000-aaaa-0000-0000-000000000012', '44000000-aaaa-0000-0000-00000000000a', 'GraderOnlyW4', array['assessments.grade']);

insert into campus.org_memberships (org_id, user_id, role, custom_role_id) values
  ('44000000-aaaa-0000-0000-00000000000a', '44000000-0000-0000-0000-000000000001', 'faculty', null),
  ('44000000-aaaa-0000-0000-00000000000a', '44000000-0000-0000-0000-000000000002', 'student', null),
  ('44000000-bbbb-0000-0000-00000000000b', '44000000-0000-0000-0000-000000000003', 'faculty', null),
  ('44000000-aaaa-0000-0000-00000000000a', '44000000-0000-0000-0000-000000000004', 'faculty', '44000000-aaaa-0000-0000-000000000011'),
  ('44000000-aaaa-0000-0000-00000000000a', '44000000-0000-0000-0000-000000000005', 'evaluator', '44000000-aaaa-0000-0000-000000000012');

insert into public.testseries_questions (id, owner_org_id, question_type, body, options, correct_options, marks) values
  ('44000000-aaaa-0000-0000-00000000a001'::uuid, '44000000-aaaa-0000-0000-00000000000a', 'descriptive', 'Extended Q A', null, null, 4),
  ('44000000-bbbb-0000-0000-00000000a002'::uuid, '44000000-bbbb-0000-0000-00000000000b', 'descriptive', 'Extended Q B', null, null, 4);

insert into public.tests (id, slug, title, duration_seconds, owner_org_id, visibility, is_published) values
  ('44000000-aaaa-0000-0000-00000000c001'::uuid, 'w4-test-a', 'W4 Test A', 1800, '44000000-aaaa-0000-0000-00000000000a', 'org', false);

insert into campus.batches (id, org_id, name) values
  ('44000000-aaaa-0000-0000-00000000b001'::uuid, '44000000-aaaa-0000-0000-00000000000a', 'W4 Batch');

insert into campus.assignments (id, org_id, batch_id, test_id, title, opens_at, closes_at) values
  ('44000000-aaaa-0000-0000-00000000d001'::uuid, '44000000-aaaa-0000-0000-00000000000a', '44000000-aaaa-0000-0000-00000000b001'::uuid, '44000000-aaaa-0000-0000-00000000c001'::uuid, 'W4 Assign', now() - interval '1 hour', now() + interval '1 hour');

insert into public.test_attempts (id, user_id, test_id, assignment_id, org_id, status, started_at, expires_at, total_questions, total_marks) values
  ('44000000-aaaa-0000-0000-00000000e001'::uuid, '44000000-0000-0000-0000-000000000002', '44000000-aaaa-0000-0000-00000000c001'::uuid, '44000000-aaaa-0000-0000-00000000d001'::uuid, '44000000-aaaa-0000-0000-00000000000a', 'in_progress', now(), now() + interval '30 minutes', 1, 4);

-- Test 1: Faculty inserts extended question spec (publishable = false)
set local role authenticated;
select pg_temp.act_as('44000000-0000-0000-0000-000000000001');

insert into campus.extended_question_specs (org_id, question_id, extended_type, publishable, definition, answer_key)
values (
  '44000000-aaaa-0000-0000-00000000000a',
  '44000000-aaaa-0000-0000-00000000a001'::uuid,
  'regex',
  false,
  '{"prompt":"Match digits"}'::jsonb,
  '{"secret":"SUPER_SECRET_REGEX_KEY","testCases":[{"input":"123","shouldMatch":true}]}'::jsonb
);

-- Test 2: publishable = true MUST be denied until approved in campus.approved_extended_question_types
select pg_temp.check_denied(
  $$update campus.extended_question_specs set publishable = true where question_id = '44000000-aaaa-0000-0000-00000000a001'::uuid$$,
  'publishable=true blocked without platform approval'
);

-- Test 3: authenticated cannot approve extended types directly
select pg_temp.check_denied(
  $$insert into campus.approved_extended_question_types (extended_type) values ('regex')$$,
  'authenticated cannot self-approve extended question types'
);

-- Test 4: cross-org question link blocked
select pg_temp.check_denied(
  $$insert into campus.extended_question_specs (org_id, question_id, extended_type, definition, answer_key)
    values ('44000000-aaaa-0000-0000-00000000000a', '44000000-bbbb-0000-0000-00000000a002'::uuid, 'yes_no', '{}'::jsonb, '{}'::jsonb)$$,
  'cross-org question_id rejected by trigger'
);

-- Test 5: Faculty creates parametric instance
insert into campus.parametric_instances (org_id, attempt_id, question_id, seed, resolved_prompt, resolved_key)
values (
  '44000000-aaaa-0000-0000-00000000000a',
  '44000000-aaaa-0000-0000-00000000e001'::uuid,
  '44000000-aaaa-0000-0000-00000000a001'::uuid,
  'seed-42',
  'Compute 6 + 7',
  '{"nat_answer":13,"secret":"PARAM_SECRET_13"}'::jsonb
);

-- Test 6: Parametric instance is immutable
select pg_temp.check_denied(
  $$update campus.parametric_instances set resolved_prompt = 'tampered' where seed = 'seed-42'$$,
  'parametric_instances UPDATE blocked'
);
select pg_temp.check_denied(
  $$delete from campus.parametric_instances where seed = 'seed-42'$$,
  'parametric_instances DELETE blocked'
);

-- Test 7: Grader CAN read specs; reports.view-only staff CANNOT read answer keys / parametric instances
select pg_temp.act_as('44000000-0000-0000-0000-000000000004');
select pg_temp.check_eq((select count(*) from campus.extended_question_specs), 0, 'reports.view cannot read extended specs');
select pg_temp.check_eq((select count(*) from campus.parametric_instances), 0, 'reports.view cannot read parametric instances');
select pg_temp.check_denied(
  $$insert into campus.extended_question_specs (org_id, question_id, extended_type, definition, answer_key)
    values ('44000000-aaaa-0000-0000-00000000000a', '44000000-aaaa-0000-0000-00000000a001'::uuid, 'yes_no', '{}'::jsonb, '{}'::jsonb)$$,
  'reports.view cannot insert extended specs'
);

select pg_temp.act_as('44000000-0000-0000-0000-000000000005');
select pg_temp.check_eq((select count(*) from campus.extended_question_specs), 1, 'assessments.grade can read extended specs');

-- Test 8: STUDENT cannot read answer_key or parametric_instances (0 rows!)
select pg_temp.act_as('44000000-0000-0000-0000-000000000002');
select pg_temp.check_eq((select count(*) from campus.extended_question_specs), 0, 'student cannot read extended_question_specs');
select pg_temp.check_eq((select count(*) from campus.parametric_instances), 0, 'student cannot read parametric_instances');

-- Test 9: Other college staff cannot read College A specs/instances
select pg_temp.act_as('44000000-0000-0000-0000-000000000003');
select pg_temp.check_eq((select count(*) from campus.extended_question_specs), 0, 'other org cannot read extended_question_specs');
select pg_temp.check_eq((select count(*) from campus.parametric_instances), 0, 'other org cannot read parametric_instances');

-- Test 10: anon denied completely
set local role anon;
select pg_temp.check_denied(
  $$select count(*) from campus.extended_question_specs$$,
  'anon denied on extended_question_specs'
);
select pg_temp.check_denied(
  $$select count(*) from campus.parametric_instances$$,
  'anon denied on parametric_instances'
);

-- Test 11: Audit trigger redacted secret keys
reset role;
select pg_temp.check_true(
  not exists (
    select 1 from campus.audit_log
     where entity in ('extended_question_specs', 'parametric_instances')
       and (changes::text like '%SUPER_SECRET_REGEX_KEY%' or changes::text like '%PARAM_SECRET_13%')
  ),
  'audit_log redacts answer_key and resolved_key'
);
select pg_temp.check_eq(
  (select count(*) from campus.audit_log where entity = 'extended_question_specs' and action = 'create'),
  1,
  'audit_log records extended_question_specs creation'
);

rollback;
\o
\echo W4 SQL checks passed.
