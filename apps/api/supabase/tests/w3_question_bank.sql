-- =============================================================================
-- W3 Question Bank, Versioning, Review, Sharing & Passage RLS Checks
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

create function pg_temp.check_eq_text(actual text, expected text, label text) returns void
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

create function pg_temp.rows_changed(stmt text) returns bigint
language plpgsql as $$
declare n bigint;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n;
end $$;

grant execute on all functions in schema pg_temp to authenticated, anon;

-- Fixtures: two colleges, departments, users across roles
insert into auth.users (id, email, email_confirmed_at) values
  ('33000000-0000-0000-0000-000000000001', 'w3fac@a.test', now()),
  ('33000000-0000-0000-0000-000000000002', 'w3rev@a.test', now()),
  ('33000000-0000-0000-0000-000000000003', 'w3rep@a.test', now()),
  ('33000000-0000-0000-0000-000000000004', 'w3stu@a.test', now()),
  ('33000000-0000-0000-0000-000000000005', 'w3fac@b.test', now());
insert into public.users (id, email, full_name)
  select id, email, split_part(email, '@', 1) from auth.users where email like 'w3%@%';

insert into campus.organizations (id, slug, name) values
  ('33000000-aaaa-0000-0000-00000000000a', 'w3-college-a', 'W3 College A'),
  ('33000000-bbbb-0000-0000-00000000000b', 'w3-college-b', 'W3 College B');

insert into campus.departments (id, org_id, name, code, kind) values
  ('33000000-aaaa-0000-0000-0000000000d1', '33000000-aaaa-0000-0000-00000000000a', 'Computer Science', 'CSE', 'department'),
  ('33000000-aaaa-0000-0000-0000000000d2', '33000000-aaaa-0000-0000-00000000000a', 'Mathematics', 'MTH', 'department'),
  ('33000000-bbbb-0000-0000-0000000000d1', '33000000-bbbb-0000-0000-00000000000b', 'Physics', 'PHY', 'department');

insert into campus.custom_roles (id, org_id, name, permissions) values
  ('33000000-aaaa-0000-0000-000000000011', '33000000-aaaa-0000-0000-00000000000a', 'ReviewerOnly', array['assessments.create']),
  ('33000000-aaaa-0000-0000-000000000012', '33000000-aaaa-0000-0000-00000000000a', 'ReportsOnly', array['reports.view']);

insert into campus.org_memberships (org_id, user_id, role, custom_role_id, department_id) values
  ('33000000-aaaa-0000-0000-00000000000a', '33000000-0000-0000-0000-000000000001', 'faculty', null, '33000000-aaaa-0000-0000-0000000000d1'),
  ('33000000-aaaa-0000-0000-00000000000a', '33000000-0000-0000-0000-000000000002', 'faculty', '33000000-aaaa-0000-0000-000000000011', '33000000-aaaa-0000-0000-0000000000d1'),
  ('33000000-aaaa-0000-0000-00000000000a', '33000000-0000-0000-0000-000000000003', 'faculty', '33000000-aaaa-0000-0000-000000000012', '33000000-aaaa-0000-0000-0000000000d1'),
  ('33000000-aaaa-0000-0000-00000000000a', '33000000-0000-0000-0000-000000000004', 'student', null, '33000000-aaaa-0000-0000-0000000000d1'),
  ('33000000-bbbb-0000-0000-00000000000b', '33000000-0000-0000-0000-000000000005', 'faculty', null, '33000000-bbbb-0000-0000-0000000000d1');

-- ── 1. question_groups RLS & updated_at ──────────────────────────────────────
insert into public.question_groups (id, title, stimulus, owner_org_id, created_by) values
  ('33000000-f0f0-0000-0000-000000000091', 'Forge Passage', 'Public passage', '00000000-0000-0000-0000-00000000f0f0', null),
  ('33000000-aaaa-0000-0000-000000000091', 'Passage A', 'College A passage', '33000000-aaaa-0000-0000-00000000000a', '33000000-0000-0000-0000-000000000001'),
  ('33000000-bbbb-0000-0000-000000000091', 'Passage B', 'College B passage', '33000000-bbbb-0000-0000-00000000000b', '33000000-0000-0000-0000-000000000005');

select pg_temp.act_as('33000000-0000-0000-0000-000000000001');
set local role authenticated;
select pg_temp.check_eq((select count(*) from public.question_groups), 1, 'Faculty A sees only Org A question_groups (hides Forge and B)');
select pg_temp.check_eq(pg_temp.rows_changed($$update public.question_groups set title = 'Hijack' where id = '33000000-bbbb-0000-0000-000000000091'$$), 0, 'Faculty A cannot update Org B question_groups');
select pg_temp.check_eq(pg_temp.rows_changed($$delete from public.question_groups where id = '33000000-bbbb-0000-0000-000000000091'$$), 0, 'Faculty A cannot delete Org B question_groups');
select pg_temp.check_denied($$insert into public.question_groups (title, stimulus, owner_org_id) values ('Bad', 'S', '33000000-bbbb-0000-0000-00000000000b')$$, 'Faculty A cannot insert Org B question_group');
select pg_temp.check_denied($$insert into public.question_groups (title, stimulus, owner_org_id) values ('Bad', 'S', '00000000-0000-0000-0000-00000000f0f0')$$, 'Faculty A cannot insert Forge question_group');
reset role;

select pg_temp.act_as('33000000-0000-0000-0000-000000000004');
set local role authenticated;
select pg_temp.check_eq((select count(*) from public.question_groups), 0, 'Student sees zero question_groups');
reset role;

set local role anon;
select pg_temp.check_denied($$select count(*) from public.question_groups$$, 'Anon cannot select question_groups');
reset role;

-- ── 2. bank_code auto-generation, uniqueness, metadata constraints ───────────
insert into public.testseries_questions
  (id, question_type, body, options, correct_options, nat_answer, difficulty, bloom_level, marks, negative_marks,
   owner_org_id, author_id, department_id, solution_text, expected_time_seconds, keywords, partial_credit_config)
values
  ('33000000-aaaa-0000-0000-0000000000c1', 'mcq', 'What is asymptotic bound?',
   '[{"id":"a","text":"O(n)"},{"id":"b","text":"O(log n)"}]'::jsonb, '["b"]'::jsonb, null,
   'expert', 'analyze', 2, 0.5, '33000000-aaaa-0000-0000-00000000000a',
   '33000000-0000-0000-0000-000000000001', '33000000-aaaa-0000-0000-0000000000d1',
   'SECRET SOLUTION TEXT', 90, array['big-o', 'complexity'], '{"mode":"exact"}'::jsonb),
  ('33000000-aaaa-0000-0000-0000000000c2', 'nat', 'Compute 2^10', null, null, 1024,
   'medium', 'apply', 0, 0, '33000000-aaaa-0000-0000-00000000000a',
   '33000000-0000-0000-0000-000000000001', null, null, 30, '{}', null),
  ('33000000-bbbb-0000-0000-0000000000c1', 'mcq', 'Org B question',
   '[{"id":"a","text":"Yes"},{"id":"b","text":"No"}]'::jsonb, '["a"]'::jsonb, null,
   'easy', 'remember', 1, 0, '33000000-bbbb-0000-0000-00000000000b',
   '33000000-0000-0000-0000-000000000005', '33000000-bbbb-0000-0000-0000000000d1',
   null, 20, '{}', null);

select pg_temp.check_eq_text(
  (select bank_code from public.testseries_questions where id = '33000000-aaaa-0000-0000-0000000000c1'),
  'Q-00001', 'Org A first question gets Q-00001');
select pg_temp.check_eq_text(
  (select bank_code from public.testseries_questions where id = '33000000-aaaa-0000-0000-0000000000c2'),
  'Q-00002', 'Org A second question gets Q-00002');
select pg_temp.check_eq_text(
  (select bank_code from public.testseries_questions where id = '33000000-bbbb-0000-0000-0000000000c1'),
  'Q-00001', 'Org B has independent bank_code sequence starting at Q-00001');

select pg_temp.check_denied(
  $$insert into public.testseries_questions (question_type, body, nat_answer, bank_code, owner_org_id)
    values ('nat', 'dup code', 1, 'Q-00001', '33000000-aaaa-0000-0000-00000000000a')$$,
  'duplicate bank_code in same org rejected');

select pg_temp.check_denied(
  $$insert into public.testseries_questions (question_type, body, nat_answer, difficulty, owner_org_id)
    values ('nat', 'bad diff', 1, 'legendary', '33000000-aaaa-0000-0000-00000000000a')$$,
  'invalid difficulty rejected');

select pg_temp.check_denied(
  $$insert into public.testseries_questions (question_type, body, nat_answer, bloom_level, owner_org_id)
    values ('nat', 'bad bloom', 1, 'memorize', '33000000-aaaa-0000-0000-00000000000a')$$,
  'invalid bloom_level rejected');

select pg_temp.check_denied(
  $$insert into public.testseries_questions (question_type, body, nat_answer, expected_time_seconds, owner_org_id)
    values ('nat', 'bad time', 1, 0, '33000000-aaaa-0000-0000-00000000000a')$$,
  'non-positive expected_time_seconds rejected');

select pg_temp.check_denied(
  $$insert into public.testseries_questions (question_type, body, nat_answer, marks, owner_org_id)
    values ('nat', 'neg marks', 1, -1, '33000000-aaaa-0000-0000-00000000000a')$$,
  'negative marks rejected');

select pg_temp.check_denied(
  $$insert into public.testseries_questions (question_type, body, nat_answer, negative_marks, owner_org_id)
    values ('nat', 'neg penalty', 1, -0.25, '33000000-aaaa-0000-0000-00000000000a')$$,
  'negative penalty rejected');

select pg_temp.check_denied(
  $$insert into public.testseries_questions (question_type, body, options, correct_options, owner_org_id)
    values ('mcq', 'two answers', '[{"id":"a","text":"1"},{"id":"b","text":"2"}]'::jsonb, '["a","b"]'::jsonb, '33000000-aaaa-0000-0000-00000000000a')$$,
  'mcq with two correct options rejected');

select pg_temp.check_denied(
  $$insert into public.testseries_questions (question_type, body, options, correct_options, owner_org_id)
    values ('msq', 'zero answers', '[{"id":"a","text":"1"},{"id":"b","text":"2"}]'::jsonb, '[]'::jsonb, '33000000-aaaa-0000-0000-00000000000a')$$,
  'msq with zero correct options rejected');

select pg_temp.check_denied(
  $$insert into public.testseries_questions (question_type, body, nat_answer, department_id, owner_org_id)
    values ('nat', 'cross dept', 1, '33000000-bbbb-0000-0000-0000000000d1', '33000000-aaaa-0000-0000-00000000000a')$$,
  'cross-org department_id FK rejected');

-- solution_text redacted from campus.audit_log
select pg_temp.check_eq(
  (select count(*) from campus.audit_log
    where org_id = '33000000-aaaa-0000-0000-00000000000a'
      and entity = 'testseries_questions'
      and entity_id = '33000000-aaaa-0000-0000-0000000000c1'
      and coalesce(changes::text, '') like '%SECRET SOLUTION TEXT%'),
  0, 'solution_text redacted from audit_log');

-- ── 3. question_versions immutability & RLS ──────────────────────────────────
insert into public.question_versions (id, question_id, owner_org_id, version_number, snapshot, change_note, created_by) values
  ('33000000-aaaa-0000-0000-000000000081', '33000000-aaaa-0000-0000-0000000000c1', '33000000-aaaa-0000-0000-00000000000a',
   1, '{"body":"What is asymptotic bound?","marks":2}'::jsonb, 'Initial version', '33000000-0000-0000-0000-000000000001'),
  ('33000000-bbbb-0000-0000-000000000081', '33000000-bbbb-0000-0000-0000000000c1', '33000000-bbbb-0000-0000-00000000000b',
   1, '{"body":"Org B question","marks":1}'::jsonb, 'Initial version', '33000000-0000-0000-0000-000000000005');

select pg_temp.check_denied(
  $$insert into public.question_versions (question_id, owner_org_id, version_number, snapshot)
    values ('33000000-aaaa-0000-0000-0000000000c1', '33000000-bbbb-0000-0000-00000000000b', 2, '{}'::jsonb)$$,
  'version with mismatched owner_org_id rejected');

select pg_temp.check_denied(
  $$update public.question_versions set change_note = 'tampered' where id = '33000000-aaaa-0000-0000-000000000081'$$,
  'question_versions UPDATE blocked by immutability trigger');

select pg_temp.check_denied(
  $$delete from public.question_versions where id = '33000000-aaaa-0000-0000-000000000081'$$,
  'question_versions DELETE blocked by immutability trigger');

select pg_temp.act_as('33000000-0000-0000-0000-000000000002');
set local role authenticated;
select pg_temp.check_eq((select count(*) from public.question_versions), 1, 'Reviewer (assessments.create) reads Org A versions only');
select pg_temp.check_eq((select count(*) from public.testseries_questions where owner_org_id = '33000000-aaaa-0000-0000-00000000000a'), 2, 'Reviewer reads Org A questions');
select pg_temp.check_eq(pg_temp.rows_changed($$update public.testseries_questions set body = 'tamper' where id = '33000000-aaaa-0000-0000-0000000000c1'$$), 0, 'Reviewer cannot update question body directly');
select pg_temp.check_denied($$insert into public.question_versions (question_id, owner_org_id, version_number, snapshot) values ('33000000-aaaa-0000-0000-0000000000c1', '33000000-aaaa-0000-0000-00000000000a', 2, '{}'::jsonb)$$, 'Reviewer cannot insert question_versions');
reset role;

select pg_temp.act_as('33000000-0000-0000-0000-000000000003');
set local role authenticated;
select pg_temp.check_eq((select count(*) from public.question_versions), 1, 'Reports viewer reads Org A versions only');
reset role;

select pg_temp.act_as('33000000-0000-0000-0000-000000000004');
set local role authenticated;
select pg_temp.check_eq((select count(*) from public.question_versions), 0, 'Student sees zero question_versions');
select pg_temp.check_eq((select count(*) from public.testseries_questions), 0, 'Student sees zero testseries_questions');
reset role;

set local role anon;
select pg_temp.check_denied($$select count(*) from public.question_versions$$, 'Anon cannot select question_versions');
reset role;

-- ── 4. campus.question_shares RLS & org isolation ────────────────────────────
select pg_temp.act_as('33000000-0000-0000-0000-000000000001');
set local role authenticated;
select pg_temp.check_eq(pg_temp.rows_changed(
  $$insert into campus.question_shares (question_id, org_id, department_id, shared_by)
    values ('33000000-aaaa-0000-0000-0000000000c1', '33000000-aaaa-0000-0000-00000000000a', '33000000-aaaa-0000-0000-0000000000d2', '33000000-0000-0000-0000-000000000001')$$),
  1, 'Faculty A shares Org A question with Org A department');
select pg_temp.check_denied(
  $$insert into campus.question_shares (question_id, org_id, department_id)
    values ('33000000-aaaa-0000-0000-0000000000c1', '33000000-aaaa-0000-0000-00000000000a', '33000000-bbbb-0000-0000-0000000000d1')$$,
  'Cannot share to another org department');
select pg_temp.check_denied(
  $$insert into campus.question_shares (question_id, org_id, department_id)
    values ('33000000-bbbb-0000-0000-0000000000c1', '33000000-aaaa-0000-0000-00000000000a', '33000000-aaaa-0000-0000-0000000000d2')$$,
  'Cannot share another org question');
reset role;

select pg_temp.act_as('33000000-0000-0000-0000-000000000005');
set local role authenticated;
select pg_temp.check_eq((select count(*) from campus.question_shares), 0, 'Org B sees zero Org A question_shares');
reset role;

select pg_temp.act_as('33000000-0000-0000-0000-000000000004');
set local role authenticated;
select pg_temp.check_eq((select count(*) from campus.question_shares), 0, 'Student sees zero question_shares');
reset role;

-- ── 5. test_questions.marks_override & non-mutation of S1 snapshots ──────────
insert into public.tests (id, slug, title, duration_seconds, is_published, owner_org_id, visibility) values
  ('33000000-aaaa-0000-0000-0000000000e1', 'w3-test-1', 'W3 Test', 600, true, '33000000-aaaa-0000-0000-00000000000a', 'org');
insert into public.test_questions (test_id, question_id, sort_order, marks_override) values
  ('33000000-aaaa-0000-0000-0000000000e1', '33000000-aaaa-0000-0000-0000000000c1', 0, 5.50);
select pg_temp.check_denied(
  $$insert into public.test_questions (test_id, question_id, sort_order, marks_override)
    values ('33000000-aaaa-0000-0000-0000000000e1', '33000000-aaaa-0000-0000-0000000000c2', 1, -2)$$,
  'negative marks_override rejected');

insert into campus.batches (id, org_id, name, department_id) values
  ('33000000-aaaa-0000-0000-0000000000b1', '33000000-aaaa-0000-0000-00000000000a', 'W3 Batch', '33000000-aaaa-0000-0000-0000000000d1');
insert into campus.assignments (id, org_id, batch_id, test_id, title, opens_at, closes_at, status) values
  ('33000000-aaaa-0000-0000-0000000000a1', '33000000-aaaa-0000-0000-00000000000a', '33000000-aaaa-0000-0000-0000000000b1',
   '33000000-aaaa-0000-0000-0000000000e1', 'W3 Exam', now() - interval '1 hour', now() + interval '1 day', 'published');
insert into public.test_attempts (id, user_id, test_id, org_id, assignment_id, status, started_at, expires_at, total_questions, total_marks) values
  ('33000000-aaaa-0000-0000-000000000071', '33000000-0000-0000-0000-000000000004', '33000000-aaaa-0000-0000-0000000000e1',
   '33000000-aaaa-0000-0000-00000000000a', '33000000-aaaa-0000-0000-0000000000a1', 'in_progress', now(), now() + interval '10 minutes', 1, 5.50);
insert into public.test_attempt_questions (attempt_id, question_id, sort_order, question_type, body, options, correct_options, marks, negative_marks) values
  ('33000000-aaaa-0000-0000-000000000071', '33000000-aaaa-0000-0000-0000000000c1', 0, 'mcq', 'Original snapshot body',
   '[{"id":"a","text":"O(n)"},{"id":"b","text":"O(log n)"}]'::jsonb, '["b"]'::jsonb, 5.50, 0.50);

update public.testseries_questions
   set body = 'Edited live question body', marks = 10
 where id = '33000000-aaaa-0000-0000-0000000000c1';

select pg_temp.check_eq_text(
  (select body from public.test_attempt_questions where attempt_id = '33000000-aaaa-0000-0000-000000000071' and question_id = '33000000-aaaa-0000-0000-0000000000c1'),
  'Original snapshot body', 'Editing live question does not mutate S1 test_attempt_questions snapshot');

select pg_temp.check_denied(
  $$delete from public.testseries_questions where id = '33000000-aaaa-0000-0000-0000000000c1'$$,
  'Deleting question referenced by test_questions / attempts blocked');

rollback;
\o
\echo ALL W3 QUESTION BANK SQL CHECKS PASSED
