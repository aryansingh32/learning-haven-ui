-- =============================================================================
-- W6 Exam Delivery, Judge Queue, Scratchpad, Timers & Adaptive Rules RLS Tests
-- Runs on disposable local Postgres (lh_w6) inside a rolled-back transaction.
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

-- Fixtures: two orgs, students, staff
insert into auth.users (id, email, email_confirmed_at) values
  ('66000000-0000-0000-0000-000000000001', 'w6admin@a.test', now()),
  ('66000000-0000-0000-0000-000000000002', 'w6stu1@a.test', now()),
  ('66000000-0000-0000-0000-000000000003', 'w6stu2@a.test', now()),
  ('66000000-0000-0000-0000-000000000004', 'w6admin@b.test', now());

insert into public.users (id, email, full_name) values
  ('66000000-0000-0000-0000-000000000001', 'w6admin@a.test', 'W6 Admin A'),
  ('66000000-0000-0000-0000-000000000002', 'w6stu1@a.test', 'W6 Student 1'),
  ('66000000-0000-0000-0000-000000000003', 'w6stu2@a.test', 'W6 Student 2'),
  ('66000000-0000-0000-0000-000000000004', 'w6admin@b.test', 'W6 Admin B');

insert into campus.organizations (id, slug, name) values
  ('66000000-0000-0000-0000-0000000000a0', 'w6-org-a', 'W6 College A'),
  ('66000000-0000-0000-0000-0000000000b0', 'w6-org-b', 'W6 College B');

insert into campus.org_memberships (org_id, user_id, role) values
  ('66000000-0000-0000-0000-0000000000a0', '66000000-0000-0000-0000-000000000001', 'admin'),
  ('66000000-0000-0000-0000-0000000000a0', '66000000-0000-0000-0000-000000000002', 'student'),
  ('66000000-0000-0000-0000-0000000000a0', '66000000-0000-0000-0000-000000000003', 'student'),
  ('66000000-0000-0000-0000-0000000000b0', '66000000-0000-0000-0000-000000000004', 'admin');

insert into campus.batches (id, org_id, name) values
  ('66000000-0000-0000-0000-0000000000ba', '66000000-0000-0000-0000-0000000000a0', 'W6 Batch A');

insert into public.tests (id, slug, title, duration_seconds, is_published, owner_org_id, visibility) values
  ('66000000-0000-0000-0000-0000000000f1', 'w6-test-a', 'W6 Exam', 1800, true, '66000000-0000-0000-0000-0000000000a0', 'org');

insert into public.testseries_questions (id, owner_org_id, question_type, body, options, correct_options, marks) values
  ('66000000-0000-0000-0000-000000000c01', '66000000-0000-0000-0000-0000000000a0', 'mcq', 'Q1', '[{"id":"a","text":"1"},{"id":"b","text":"2"}]'::jsonb, '["a"]'::jsonb, 2),
  ('66000000-0000-0000-0000-000000000c02', '66000000-0000-0000-0000-0000000000a0', 'mcq', 'Q2', '[{"id":"a","text":"1"},{"id":"b","text":"2"}]'::jsonb, '["b"]'::jsonb, 2),
  ('66000000-0000-0000-0000-000000000c0b', '66000000-0000-0000-0000-0000000000b0', 'mcq', 'QB', '[{"id":"a","text":"1"},{"id":"b","text":"2"}]'::jsonb, '["a"]'::jsonb, 2);

insert into campus.assignments (id, org_id, batch_id, test_id, title, opens_at, closes_at, status) values
  ('66000000-0000-0000-0000-000000000a01', '66000000-0000-0000-0000-0000000000a0', '66000000-0000-0000-0000-0000000000ba',
   '66000000-0000-0000-0000-0000000000f1', 'W6 Midterm', now() - interval '1 hour', now() + interval '2 hour', 'published');

insert into public.test_attempts (id, user_id, test_id, org_id, assignment_id, status, started_at, expires_at, submitted_at, total_questions, total_marks) values
  ('66000000-0000-0000-0000-00000000aa01', '66000000-0000-0000-0000-000000000002', '66000000-0000-0000-0000-0000000000f1',
   '66000000-0000-0000-0000-0000000000a0', '66000000-0000-0000-0000-000000000a01', 'in_progress', now(), now() + interval '30 min', null, 2, 4),
  ('66000000-0000-0000-0000-00000000aa02', '66000000-0000-0000-0000-000000000003', '66000000-0000-0000-0000-0000000000f1',
   '66000000-0000-0000-0000-0000000000a0', '66000000-0000-0000-0000-000000000a01', 'completed', now() - interval '20 min', now() + interval '10 min', now() - interval '5 min', 2, 4);

-- 1. Seed queue job, timer, adaptive rule as owner (service_role equivalent)
insert into campus.coding_grade_jobs (id, org_id, attempt_id, question_id, user_id, language, status)
values ('66000000-0000-0000-0000-00000000db01', '66000000-0000-0000-0000-0000000000a0',
        '66000000-0000-0000-0000-00000000aa02', '66000000-0000-0000-0000-000000000c01',
        '66000000-0000-0000-0000-000000000003', 'python', 'queued');

-- Duplicate active job for same (attempt, question) denied by partial unique index
select pg_temp.check_denied(
  $$insert into campus.coding_grade_jobs (org_id, attempt_id, question_id, user_id, language, status)
    values ('66000000-0000-0000-0000-0000000000a0', '66000000-0000-0000-0000-00000000aa02',
            '66000000-0000-0000-0000-000000000c01', '66000000-0000-0000-0000-000000000003', 'python', 'retrying')$$,
  'duplicate active coding_grade_job blocked'
);

-- Cross-org job attempt mismatch blocked by composite FK
select pg_temp.check_denied(
  $$insert into campus.coding_grade_jobs (org_id, attempt_id, question_id, user_id, language)
    values ('66000000-0000-0000-0000-0000000000b0', '66000000-0000-0000-0000-00000000aa02',
            '66000000-0000-0000-0000-000000000c01', '66000000-0000-0000-0000-000000000003', 'python')$$,
  'cross-org coding_grade_job blocked'
);

-- Cross-org adaptive rule question blocked by trigger
select pg_temp.check_denied(
  $$insert into campus.exam_adaptive_rules (org_id, assignment_id, source_question_id, condition, next_question_id)
    values ('66000000-0000-0000-0000-0000000000a0', '66000000-0000-0000-0000-000000000a01',
            '66000000-0000-0000-0000-000000000c01', 'correct', '66000000-0000-0000-0000-000000000c0b')$$,
  'cross-org adaptive rule question blocked'
);

-- Score threshold required for score_gte
select pg_temp.check_denied(
  $$insert into campus.exam_adaptive_rules (org_id, assignment_id, source_question_id, condition, target_difficulty)
    values ('66000000-0000-0000-0000-0000000000a0', '66000000-0000-0000-0000-000000000a01',
            '66000000-0000-0000-0000-000000000c01', 'score_gte', 'hard')$$,
  'score_gte without threshold blocked'
);

-- Self-loop adaptive rule blocked
select pg_temp.check_denied(
  $$insert into campus.exam_adaptive_rules (org_id, assignment_id, source_question_id, condition, next_question_id)
    values ('66000000-0000-0000-0000-0000000000a0', '66000000-0000-0000-0000-000000000a01',
            '66000000-0000-0000-0000-000000000c01', 'correct', '66000000-0000-0000-0000-000000000c01')$$,
  'adaptive rule self-loop blocked'
);

insert into campus.exam_adaptive_rules (org_id, assignment_id, source_question_id, condition, next_question_id)
values ('66000000-0000-0000-0000-0000000000a0', '66000000-0000-0000-0000-000000000a01',
        '66000000-0000-0000-0000-000000000c01', 'correct', '66000000-0000-0000-0000-000000000c02');

insert into campus.attempt_question_timers (attempt_id, question_id, org_id, user_id, seconds_limit)
values ('66000000-0000-0000-0000-00000000aa01', '66000000-0000-0000-0000-000000000c01',
        '66000000-0000-0000-0000-0000000000a0', '66000000-0000-0000-0000-000000000002', 90);

-- Check additive columns on test_attempts exist with defaults
select pg_temp.check_eq(
  (select count(*) from public.test_attempts
    where id = '66000000-0000-0000-0000-00000000aa01'
      and selected_language = 'en'
      and low_bandwidth = false
      and grading_status = 'complete'),
  1,
  'test_attempts additive columns defaulted properly'
);

-- 2. Act as student 1 (owns aa01, in_progress)
set local role authenticated;
select pg_temp.act_as('66000000-0000-0000-0000-000000000002');

insert into campus.attempt_scratchpads (attempt_id, user_id, org_id, content)
values ('66000000-0000-0000-0000-00000000aa01', '66000000-0000-0000-0000-000000000002',
        '66000000-0000-0000-0000-0000000000a0', 'rough work x = 4');

update campus.attempt_scratchpads
   set content = 'rough work x = 4, y = 7'
 where attempt_id = '66000000-0000-0000-0000-00000000aa01';

select pg_temp.check_eq((select count(*) from campus.attempt_scratchpads), 1, 'student 1 reads own scratchpad');
select pg_temp.check_eq((select count(*) from campus.attempt_question_timers), 1, 'student 1 reads own question timer');
select pg_temp.check_eq((select count(*) from campus.coding_grade_jobs), 0, 'student 1 cannot read coding_grade_jobs');
select pg_temp.check_eq((select count(*) from campus.exam_adaptive_rules), 0, 'student 1 cannot read adaptive rules');

select pg_temp.check_denied(
  $$insert into campus.attempt_question_timers (attempt_id, question_id, org_id, user_id, seconds_limit)
    values ('66000000-0000-0000-0000-00000000aa01', '66000000-0000-0000-0000-000000000c02',
            '66000000-0000-0000-0000-0000000000a0', '66000000-0000-0000-0000-000000000002', 600)$$,
  'student cannot insert own question timer directly'
);

-- 3. Act as student 2 (owns aa02, completed)
select pg_temp.act_as('66000000-0000-0000-0000-000000000003');
select pg_temp.check_eq((select count(*) from campus.attempt_scratchpads), 0, 'student 2 cannot read student 1 scratchpad');
select pg_temp.check_eq((select count(*) from campus.attempt_question_timers), 0, 'student 2 cannot read student 1 timer');
select pg_temp.check_denied(
  $$insert into campus.attempt_scratchpads (attempt_id, user_id, org_id, content)
    values ('66000000-0000-0000-0000-00000000aa02', '66000000-0000-0000-0000-000000000003',
            '66000000-0000-0000-0000-0000000000a0', 'late edit')$$,
  'student cannot write scratchpad on completed attempt'
);

-- 4. Act as org A admin
select pg_temp.act_as('66000000-0000-0000-0000-000000000001');
select pg_temp.check_eq((select count(*) from campus.coding_grade_jobs), 1, 'org A admin reads org A grade jobs');
select pg_temp.check_eq((select count(*) from campus.exam_adaptive_rules), 1, 'org A admin reads org A adaptive rules');
select pg_temp.check_eq((select count(*) from campus.attempt_question_timers), 1, 'org A admin reads org A question timers');
select pg_temp.check_eq((select count(*) from campus.attempt_scratchpads), 0, 'org A admin cannot read student scratchpad (student-only)');

-- 5. Act as org B admin (cross-org isolation)
select pg_temp.act_as('66000000-0000-0000-0000-000000000004');
select pg_temp.check_eq((select count(*) from campus.coding_grade_jobs), 0, 'org B admin isolated from org A grade jobs');
select pg_temp.check_eq((select count(*) from campus.exam_adaptive_rules), 0, 'org B admin isolated from org A adaptive rules');
select pg_temp.check_eq((select count(*) from campus.attempt_question_timers), 0, 'org B admin isolated from org A question timers');

-- 6. Anon denied
set local role anon;
select pg_temp.check_denied($$select count(*) from campus.coding_grade_jobs$$, 'anon denied coding_grade_jobs');
select pg_temp.check_denied($$select count(*) from campus.attempt_scratchpads$$, 'anon denied attempt_scratchpads');
select pg_temp.check_denied($$select count(*) from campus.attempt_question_timers$$, 'anon denied attempt_question_timers');
select pg_temp.check_denied($$select count(*) from campus.exam_adaptive_rules$$, 'anon denied exam_adaptive_rules');

rollback;
