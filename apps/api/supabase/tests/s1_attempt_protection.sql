-- =============================================================================
-- S1 Attempt Protection, Snapshots & Immutable History Checks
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

insert into auth.users (id, email, email_confirmed_at) values
  ('51000000-0000-0000-0000-000000000001', 's1fac@a.test', now()),
  ('51000000-0000-0000-0000-000000000002', 's1stu@a.test', now()),
  ('51000000-0000-0000-0000-000000000003', 's1fac@b.test', now());
insert into public.users (id, email, full_name)
  select id, email, split_part(email, '@', 1) from auth.users where email like 's1%@%';
insert into campus.organizations (id, slug, name) values
  ('51000000-aaaa-0000-0000-00000000000a', 's1-college-a', 'S1 College A'),
  ('51000000-bbbb-0000-0000-00000000000b', 's1-college-b', 'S1 College B');
insert into campus.batches (id, org_id, name) values
  ('51000000-aaaa-0000-0000-0000000000b1', '51000000-aaaa-0000-0000-00000000000a', 'S1-B1');
insert into campus.org_memberships (org_id, user_id, role) values
  ('51000000-aaaa-0000-0000-00000000000a', '51000000-0000-0000-0000-000000000001', 'faculty'),
  ('51000000-aaaa-0000-0000-00000000000a', '51000000-0000-0000-0000-000000000002', 'student'),
  ('51000000-bbbb-0000-0000-00000000000b', '51000000-0000-0000-0000-000000000003', 'faculty');
insert into campus.batch_members (batch_id, org_id, user_id) values
  ('51000000-aaaa-0000-0000-0000000000b1', '51000000-aaaa-0000-0000-00000000000a', '51000000-0000-0000-0000-000000000001'),
  ('51000000-aaaa-0000-0000-0000000000b1', '51000000-aaaa-0000-0000-00000000000a', '51000000-0000-0000-0000-000000000002');

insert into public.tests (id, slug, title, duration_seconds, is_published, owner_org_id, visibility) values
  ('51000000-aaaa-0000-0000-0000000000e1', 's1-test-1', 'S1 Test', 600, true, '51000000-aaaa-0000-0000-00000000000a', 'org');
insert into campus.assignments (id, org_id, batch_id, test_id, title, opens_at, closes_at, status) values
  ('51000000-aaaa-0000-0000-0000000000a1', '51000000-aaaa-0000-0000-00000000000a', '51000000-aaaa-0000-0000-0000000000b1',
   '51000000-aaaa-0000-0000-0000000000e1', 'S1 Exam 1', now() - interval '1 hour', now() + interval '1 day', 'published'),
  ('51000000-aaaa-0000-0000-0000000000a2', '51000000-aaaa-0000-0000-00000000000a', '51000000-aaaa-0000-0000-0000000000b1',
   '51000000-aaaa-0000-0000-0000000000e1', 'S1 Exam 2', now() - interval '1 hour', now() + interval '1 day', 'published');

-- Simultaneous in-progress attempts across two assignments sharing the same test_id work.
insert into public.test_attempts (id, user_id, test_id, expires_at, total_questions, total_marks, assignment_id, org_id) values
  ('51000000-aaaa-0000-0000-0000000000f1', '51000000-0000-0000-0000-000000000002', '51000000-aaaa-0000-0000-0000000000e1',
   now() + interval '1 hour', 1, 2, '51000000-aaaa-0000-0000-0000000000a1', '51000000-aaaa-0000-0000-00000000000a'),
  ('51000000-aaaa-0000-0000-0000000000f2', '51000000-0000-0000-0000-000000000002', '51000000-aaaa-0000-0000-0000000000e1',
   now() + interval '1 hour', 1, 2, '51000000-aaaa-0000-0000-0000000000a2', '51000000-aaaa-0000-0000-00000000000a');

-- Snapshot rows are immutable and hidden from students/staff.
insert into public.test_attempt_questions (attempt_id, question_id, question_type, body, marks, correct_options) values
  ('51000000-aaaa-0000-0000-0000000000f1', '51000000-aaaa-0000-0000-0000000000c1', 'mcq', 'Snap Q', 2, '["a"]');
select pg_temp.check_denied(
  $$update public.test_attempt_questions set marks = 99 where attempt_id = '51000000-aaaa-0000-0000-0000000000f1'$$,
  'snapshot rows cannot be updated');
select pg_temp.check_denied(
  $$delete from public.test_attempt_questions where attempt_id = '51000000-aaaa-0000-0000-0000000000f1'$$,
  'snapshot rows cannot be deleted');

select pg_temp.act_as('51000000-0000-0000-0000-000000000002');
set local role authenticated;
select pg_temp.check_denied($$select count(*) from public.test_attempt_questions$$, 'students cannot read snapshot table');
reset role;

-- Cross-org evidence row referencing another org's attempt is denied by composite FK.
select pg_temp.check_denied(
  $$insert into campus.proctoring_events (org_id, attempt_id, user_id, event_type, severity)
    values ('51000000-bbbb-0000-0000-00000000000b', '51000000-aaaa-0000-0000-0000000000f1', '51000000-0000-0000-0000-000000000002', 'tab_switch', 'warning')$$,
  'composite FK blocks cross-org proctoring_events');

-- Audit/evidence tables are immutable even for owner/service_role.
insert into campus.proctoring_events (id, org_id, attempt_id, user_id, event_type, severity) values
  ('51000000-aaaa-0000-0000-0000000000d1', '51000000-aaaa-0000-0000-00000000000a', '51000000-aaaa-0000-0000-0000000000f1', '51000000-0000-0000-0000-000000000002', 'tab_switch', 'warning');
select pg_temp.check_denied(
  $$update campus.proctoring_events set severity = 'warning' where id = '51000000-aaaa-0000-0000-0000000000d1'$$,
  'proctoring_events cannot be updated');
select pg_temp.check_denied(
  $$delete from campus.proctoring_events where id = '51000000-aaaa-0000-0000-0000000000d1'$$,
  'proctoring_events cannot be deleted');
select pg_temp.check_denied(
  $$delete from campus.audit_log$$,
  'audit_log cannot be deleted');

-- State machine: completed -> in_progress denied without app.allow_reopen.
update public.test_attempts set status = 'completed', submitted_at = now() where id = '51000000-aaaa-0000-0000-0000000000f1';
select pg_temp.check_denied(
  $$update public.test_attempts set status = 'in_progress' where id = '51000000-aaaa-0000-0000-0000000000f1'$$,
  'completed attempt cannot return to in_progress');

-- is_assignment_target excludes faculty even if in batch_members.
select pg_temp.act_as('51000000-0000-0000-0000-000000000001');
set local role authenticated;
select pg_temp.check_eq((case when campus.is_assignment_target('51000000-aaaa-0000-0000-0000000000a1') then 1 else 0 end), 0, 'faculty is not an assignment target');
reset role;

select pg_temp.act_as('51000000-0000-0000-0000-000000000002');
set local role authenticated;
select pg_temp.check_eq((case when campus.is_assignment_target('51000000-aaaa-0000-0000-0000000000a1') then 1 else 0 end), 1, 'student is an assignment target');
reset role;

-- Negative marks check.
select pg_temp.check_denied(
  $$insert into public.testseries_questions (question_type, body, options, correct_options, marks, owner_org_id)
    values ('mcq', 'Bad', '[{"id":"a","text":"1"}]', '["a"]', -1, '51000000-aaaa-0000-0000-00000000000a')$$,
  'negative marks rejected');

rollback;

\o
\echo 'ALL S1 ATTEMPT PROTECTION CHECKS PASSED'
