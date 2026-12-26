-- =============================================================================
-- S0 Urgent Security Containment Checks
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
  when insufficient_privilege or restrict_violation or check_violation or foreign_key_violation then
    raise notice 'ok  % (denied)', label;
end $$;

create function pg_temp.act_as(uid uuid) returns void
language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

grant execute on all functions in schema pg_temp to authenticated, anon;

-- Fixtures
insert into auth.users (id, email, email_confirmed_at) values
  ('50000000-0000-0000-0000-000000000001', 's0adm@a.test', now()),
  ('50000000-0000-0000-0000-000000000002', 's0fac@a.test', now()),
  ('50000000-0000-0000-0000-000000000003', 's0stu@a.test', now()),
  ('50000000-0000-0000-0000-000000000004', 's0out@b.test', now());
insert into public.users (id, email, full_name)
  select id, email, split_part(email, '@', 1) from auth.users where email like 's0%@%';
insert into campus.organizations (id, slug, name) values
  ('50000000-aaaa-0000-0000-00000000000a', 's0-college-a', 'S0 College A');
insert into campus.batches (id, org_id, name) values
  ('50000000-aaaa-0000-0000-0000000000b1', '50000000-aaaa-0000-0000-00000000000a', 'S0-B1');
insert into campus.org_memberships (org_id, user_id, role) values
  ('50000000-aaaa-0000-0000-00000000000a', '50000000-0000-0000-0000-000000000001', 'admin'),
  ('50000000-aaaa-0000-0000-00000000000a', '50000000-0000-0000-0000-000000000002', 'faculty'),
  ('50000000-aaaa-0000-0000-00000000000a', '50000000-0000-0000-0000-000000000003', 'student');
insert into campus.batch_members (batch_id, org_id, user_id) values
  ('50000000-aaaa-0000-0000-0000000000b1', '50000000-aaaa-0000-0000-00000000000a', '50000000-0000-0000-0000-000000000003');

-- College tries to publish a test with visibility='public': public catalog must hide it.
insert into public.tests (id, slug, title, duration_seconds, is_published, owner_org_id, visibility) values
  ('50000000-aaaa-0000-0000-0000000000e1', 's0-college-pub', 'College pub', 600, true, '50000000-aaaa-0000-0000-00000000000a', 'public'),
  ('50000000-ffff-0000-0000-0000000000e1', 's0-forge-pub', 'Forge pub', 600, true, '00000000-0000-0000-0000-00000000f0f0', 'public');

set local role anon;
select pg_temp.check_eq((select count(*) from public.tests where id = '50000000-aaaa-0000-0000-0000000000e1'), 0, 'public catalog hides college tests even if visibility=public');
select pg_temp.check_eq((select count(*) from public.tests where id = '50000000-ffff-0000-0000-0000000000e1'), 1, 'public catalog still shows Forge public tests');
reset role;

-- Questions & hidden test cases must NOT leak keys/hidden input to campus.audit_log.
insert into public.testseries_questions (id, question_type, body, options, correct_options, rubric, owner_org_id) values
  ('50000000-aaaa-0000-0000-0000000000c1', 'mcq', 'Secret key Q', '[{"id":"a","text":"1"},{"id":"b","text":"2"}]', '["b"]', 'Secret rubric', '50000000-aaaa-0000-0000-00000000000a');
insert into public.testseries_questions (id, question_type, body, starter_code, judge_config, owner_org_id) values
  ('50000000-aaaa-0000-0000-0000000000c2', 'coding', 'Secret code Q', '{"python":"class Solution:\n    def f(self,x): return x"}', '{}', '50000000-aaaa-0000-0000-00000000000a');
insert into public.question_test_cases (question_id, input, expected_output, is_sample) values
  ('50000000-aaaa-0000-0000-0000000000c2', 'hidden_secret_input', '42', false);

select pg_temp.check_eq(
  (select count(*) from campus.audit_log
    where entity = 'testseries_questions' and entity_id = '50000000-aaaa-0000-0000-0000000000c1'
      and changes ?| array['correct_options', 'nat_answer', 'text_answers', 'rubric']),
  0, 'audit_log redacts answer keys and rubric on question insert');
select pg_temp.check_eq(
  (select count(*) from campus.audit_log
    where entity = 'question_test_cases' and entity_id = '50000000-aaaa-0000-0000-0000000000c2'
      and changes::text like '%hidden_secret_input%'),
  0, 'audit_log does not record hidden test inputs');

-- Test with section, question, published assignment, attempt, and evidence.
insert into public.test_sections (id, test_id, name) values
  ('50000000-aaaa-0000-0000-0000000000d1', '50000000-aaaa-0000-0000-0000000000e1', 'Sec 1');
insert into public.test_questions (test_id, question_id, section_id) values
  ('50000000-aaaa-0000-0000-0000000000e1', '50000000-aaaa-0000-0000-0000000000c1', '50000000-aaaa-0000-0000-0000000000d1');
insert into campus.assignments (id, org_id, batch_id, test_id, title, opens_at, closes_at, status) values
  ('50000000-aaaa-0000-0000-0000000000a1', '50000000-aaaa-0000-0000-00000000000a', '50000000-aaaa-0000-0000-0000000000b1',
   '50000000-aaaa-0000-0000-0000000000e1', 'S0 exam', now() - interval '1 hour', now() + interval '1 day', 'published');
insert into public.test_attempts (id, user_id, test_id, expires_at, total_questions, total_marks, assignment_id, org_id) values
  ('50000000-aaaa-0000-0000-0000000000f1', '50000000-0000-0000-0000-000000000003', '50000000-aaaa-0000-0000-0000000000e1',
   now() + interval '1 hour', 1, 1, '50000000-aaaa-0000-0000-0000000000a1', '50000000-aaaa-0000-0000-00000000000a');
insert into campus.proctoring_events (org_id, attempt_id, user_id, event_type, severity) values
  ('50000000-aaaa-0000-0000-00000000000a', '50000000-aaaa-0000-0000-0000000000f1', '50000000-0000-0000-0000-000000000003', 'tab_switch', 'warning');

-- Destructive deletes & cascades MUST be blocked.
select pg_temp.check_denied($$delete from public.test_questions where test_id = '50000000-aaaa-0000-0000-0000000000e1'$$, 'cannot remove question from test with attempts');
select pg_temp.check_denied($$delete from public.test_sections where id = '50000000-aaaa-0000-0000-0000000000d1'$$, 'cannot delete section from test with attempts');
select pg_temp.check_denied($$delete from public.testseries_questions where id = '50000000-aaaa-0000-0000-0000000000c1'$$, 'cannot delete question used by test with attempts');
select pg_temp.check_denied($$delete from campus.batches where id = '50000000-aaaa-0000-0000-0000000000b1'$$, 'cannot cascade-delete batch with assignments');
select pg_temp.check_denied($$delete from campus.assignments where id = '50000000-aaaa-0000-0000-0000000000a1'$$, 'cannot cascade-delete assignment with attempts');
select pg_temp.check_denied($$delete from public.tests where id = '50000000-aaaa-0000-0000-0000000000e1'$$, 'cannot cascade-delete test with attempts');
select pg_temp.check_denied($$delete from public.test_attempts where id = '50000000-aaaa-0000-0000-0000000000f1'$$, 'cannot cascade-delete attempt with proctoring evidence');

-- Direct student writes to proctoring_events and test_attempts are denied.
select pg_temp.act_as('50000000-0000-0000-0000-000000000003');
set local role authenticated;
select pg_temp.check_denied(
  $$insert into campus.proctoring_events (org_id, attempt_id, user_id, event_type, severity)
    values ('50000000-aaaa-0000-0000-00000000000a', '50000000-aaaa-0000-0000-0000000000f1', '50000000-0000-0000-0000-000000000003', 'device_change', 'violation')$$,
  'student cannot directly insert forged proctoring event');
select pg_temp.check_denied(
  $$update public.test_attempts set score = 999 where id = '50000000-aaaa-0000-0000-0000000000f1'$$,
  'student cannot directly update test_attempts');
reset role;

-- Deleting an UNUSED question on a test with NO attempts still works cleanly.
insert into public.tests (id, slug, title, duration_seconds, is_published, owner_org_id, visibility) values
  ('50000000-aaaa-0000-0000-0000000000e2', 's0-draft', 'S0 draft', 600, false, '50000000-aaaa-0000-0000-00000000000a', 'org');
insert into public.test_questions (test_id, question_id) values
  ('50000000-aaaa-0000-0000-0000000000e2', '50000000-aaaa-0000-0000-0000000000c2');
delete from public.test_questions where test_id = '50000000-aaaa-0000-0000-0000000000e2' and question_id = '50000000-aaaa-0000-0000-0000000000c2';
delete from public.testseries_questions where id = '50000000-aaaa-0000-0000-0000000000c2';

-- Program stages, coupons, content_import_* locked down.
select pg_temp.check_eq((select count(*) from pg_policies where schemaname = 'public' and tablename = 'program_stages' and cmd = 'SELECT'), 0, 'program_stages has no public SELECT policy');
select pg_temp.check_eq((select count(*) from pg_policies where schemaname = 'public' and tablename = 'coupons' and cmd = 'SELECT'), 0, 'coupons has no authenticated SELECT policy');

rollback;

\o
\echo 'ALL S0 SECURITY CONTAINMENT CHECKS PASSED'
