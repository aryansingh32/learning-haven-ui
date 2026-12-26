-- =============================================================================
-- W5 Exam Builder, Audience, Eligibility, Templates & Snapshots SQL Tests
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

grant execute on all functions in schema pg_temp to authenticated, anon;

-- Fixtures: 2 orgs, academic structures, users across roles
insert into auth.users (id, email, email_confirmed_at) values
  ('55000000-0000-0000-0000-000000000001', 'w5ctrl@a.test', now()),
  ('55000000-0000-0000-0000-000000000002', 'w5fac1@a.test', now()),
  ('55000000-0000-0000-0000-000000000003', 'w5fac2@a.test', now()),
  ('55000000-0000-0000-0000-000000000004', 'w5stu1@a.test', now()),
  ('55000000-0000-0000-0000-000000000005', 'w5stu2@a.test', now()),
  ('55000000-0000-0000-0000-000000000006', 'w5fac@b.test', now());
insert into public.users (id, email, full_name)
  select id, email, split_part(email, '@', 1) from auth.users where email like 'w5%@%';

insert into campus.organizations (id, slug, name) values
  ('55000000-aaaa-0000-0000-00000000000a', 'w5-college-a', 'W5 College A'),
  ('55000000-bbbb-0000-0000-00000000000b', 'w5-college-b', 'W5 College B');

insert into campus.departments (id, org_id, name, code, kind) values
  ('55000000-aaaa-0000-0000-0000000000d1', '55000000-aaaa-0000-0000-00000000000a', 'Engineering School', 'ENG', 'school'),
  ('55000000-aaaa-0000-0000-0000000000d3', '55000000-aaaa-0000-0000-00000000000a', 'ECE Dept', 'ECE', 'department'),
  ('55000000-bbbb-0000-0000-0000000000d1', '55000000-bbbb-0000-0000-00000000000b', 'Org B Dept', 'OBD', 'department');

insert into campus.departments (id, org_id, name, code, kind, parent_id) values
  ('55000000-aaaa-0000-0000-0000000000d2', '55000000-aaaa-0000-0000-00000000000a', 'CSE Branch', 'CSE', 'branch', '55000000-aaaa-0000-0000-0000000000d1');

insert into campus.academic_years (id, org_id, name, starts_on, ends_on, is_current) values
  ('55000000-aaaa-0000-0000-000000000a01', '55000000-aaaa-0000-0000-00000000000a', '2026-27', '2026-07-01', '2027-06-30', true),
  ('55000000-bbbb-0000-0000-000000000b01', '55000000-bbbb-0000-0000-00000000000b', '2026-27', '2026-07-01', '2027-06-30', true);

insert into campus.semesters (id, org_id, academic_year_id, number, label, starts_on, ends_on) values
  ('55000000-aaaa-0000-0000-000000000501', '55000000-aaaa-0000-0000-00000000000a', '55000000-aaaa-0000-0000-000000000a01', 1, 'Sem 1', '2026-07-01', '2026-12-15'),
  ('55000000-bbbb-0000-0000-000000000501', '55000000-bbbb-0000-0000-00000000000b', '55000000-bbbb-0000-0000-000000000b01', 1, 'Sem 1 B', '2026-07-01', '2026-12-15');

insert into campus.subjects (id, org_id, department_id, code, name) values
  ('55000000-aaaa-0000-0000-000000000601', '55000000-aaaa-0000-0000-00000000000a', '55000000-aaaa-0000-0000-0000000000d2', 'CS101', 'Algorithms');

insert into campus.batches (id, org_id, department_id, name, academic_year_id, current_semester) values
  ('55000000-aaaa-0000-0000-000000000701', '55000000-aaaa-0000-0000-00000000000a', '55000000-aaaa-0000-0000-0000000000d2', 'Batch A', '55000000-aaaa-0000-0000-000000000a01', 1),
  ('55000000-bbbb-0000-0000-000000000701', '55000000-bbbb-0000-0000-00000000000b', '55000000-bbbb-0000-0000-0000000000d1', 'Batch B', '55000000-bbbb-0000-0000-000000000b01', 1);

insert into campus.org_memberships (org_id, user_id, role, department_id, roll_number, cgpa, active_backlogs) values
  ('55000000-aaaa-0000-0000-00000000000a', '55000000-0000-0000-0000-000000000001', 'exam_controller', '55000000-aaaa-0000-0000-0000000000d2', null, null, null),
  ('55000000-aaaa-0000-0000-00000000000a', '55000000-0000-0000-0000-000000000002', 'faculty', '55000000-aaaa-0000-0000-0000000000d2', null, null, null),
  ('55000000-aaaa-0000-0000-00000000000a', '55000000-0000-0000-0000-000000000003', 'faculty', '55000000-aaaa-0000-0000-0000000000d3', null, null, null),
  ('55000000-aaaa-0000-0000-00000000000a', '55000000-0000-0000-0000-000000000004', 'student', '55000000-aaaa-0000-0000-0000000000d2', 'W5-01', 8.5, 0),
  ('55000000-aaaa-0000-0000-00000000000a', '55000000-0000-0000-0000-000000000005', 'student', '55000000-aaaa-0000-0000-0000000000d3', 'W5-02', 7.0, 1),
  ('55000000-bbbb-0000-0000-00000000000b', '55000000-0000-0000-0000-000000000006', 'faculty', '55000000-bbbb-0000-0000-0000000000d1', null, null, null);

insert into campus.batch_members (batch_id, org_id, user_id) values
  ('55000000-aaaa-0000-0000-000000000701', '55000000-aaaa-0000-0000-00000000000a', '55000000-0000-0000-0000-000000000004');

insert into public.tests (id, slug, title, duration_seconds, owner_org_id, visibility, is_published) values
  ('55000000-aaaa-0000-0000-000000000801', 'w5-test-a', 'W5 Test A', 3600, '55000000-aaaa-0000-0000-00000000000a', 'org', true),
  ('55000000-bbbb-0000-0000-000000000801', 'w5-test-b', 'W5 Test B', 3600, '55000000-bbbb-0000-0000-00000000000b', 'org', true);

insert into public.test_sections (id, test_id, name, instructions, is_mandatory, pass_marks, negative_marks, optional_pick_count, nav_locked, section_marks, difficulty_distribution) values
  ('55000000-aaaa-0000-0000-000000000811', '55000000-aaaa-0000-0000-000000000801', 'Part A', 'Answer all', true, 10, 0.25, 2, true, 25, '{"easy":40,"medium":40,"hard":20}'::jsonb);

-- ── 1. Extended assignments constraints & cross-org checks ───────────────────
insert into campus.assignments (
  id, org_id, batch_id, test_id, title, opens_at, closes_at,
  preset, exam_type, academic_year_id, semester_id, subject_id, department_id,
  assigned_faculty_id, passing_marks, mode, visibility, exam_state,
  is_group_exam, group_size, difficulty_distribution, eligibility
) values (
  '55000000-aaaa-0000-0000-000000000901', '55000000-aaaa-0000-0000-00000000000a',
  '55000000-aaaa-0000-0000-000000000701', '55000000-aaaa-0000-0000-000000000801',
  'Mid Sem CS101', now(), now() + interval '2 hours',
  'exam', 'mid_sem', '55000000-aaaa-0000-0000-000000000a01', '55000000-aaaa-0000-0000-000000000501',
  '55000000-aaaa-0000-0000-000000000601', '55000000-aaaa-0000-0000-0000000000d2',
  '55000000-0000-0000-0000-000000000002', 40, 'online', 'assigned', 'draft',
  true, 3, '{"easy":30,"medium":50,"hard":20}'::jsonb,
  '{"minCgpa":7.5,"maxBacklogs":0,"minAttendancePercent":75}'::jsonb
);

select pg_temp.check_denied(
  $$update campus.assignments set parent_exam_id = id where id = '55000000-aaaa-0000-0000-000000000901'$$,
  'exam cannot be its own parent');

select pg_temp.check_denied(
  $$update campus.assignments set difficulty_distribution = '{"easy":70,"hard":50}'::jsonb where id = '55000000-aaaa-0000-0000-000000000901'$$,
  'difficulty distribution > 100% rejected');

select pg_temp.check_denied(
  $$update campus.assignments set eligibility = '{"unknownKey":1}'::jsonb where id = '55000000-aaaa-0000-0000-000000000901'$$,
  'unknown eligibility key rejected');

select pg_temp.check_denied(
  $$update campus.assignments set semester_id = '55000000-bbbb-0000-0000-000000000501' where id = '55000000-aaaa-0000-0000-000000000901'$$,
  'cross-org semester FK rejected');

select pg_temp.check_denied(
  $$update campus.assignments set assigned_faculty_id = '55000000-0000-0000-0000-000000000004' where id = '55000000-aaaa-0000-0000-000000000901'$$,
  'student cannot be assigned_faculty_id');

-- Status <-> exam_state sync
update campus.assignments set exam_state = 'published' where id = '55000000-aaaa-0000-0000-000000000901';
select pg_temp.check_eq_text((select status from campus.assignments where id = '55000000-aaaa-0000-0000-000000000901'), 'published', 'exam_state=published syncs status=published');

-- ── 2. Audiences include/exclude + recursive dept + cross-org guard ──────────
insert into campus.assignment_audiences (org_id, assignment_id, target_type, target_id, include) values
  ('55000000-aaaa-0000-0000-00000000000a', '55000000-aaaa-0000-0000-000000000901', 'department', '55000000-aaaa-0000-0000-0000000000d1', true),
  ('55000000-aaaa-0000-0000-00000000000a', '55000000-aaaa-0000-0000-000000000901', 'user', '55000000-0000-0000-0000-000000000005', true),
  ('55000000-aaaa-0000-0000-00000000000a', '55000000-aaaa-0000-0000-000000000901', 'user', '55000000-0000-0000-0000-000000000005', false);

select pg_temp.check_denied(
  $$insert into campus.assignment_audiences (org_id, assignment_id, target_type, target_id, include)
    values ('55000000-aaaa-0000-0000-00000000000a', '55000000-aaaa-0000-0000-000000000901', 'department', '55000000-bbbb-0000-0000-0000000000d1', true)$$,
  'cross-org audience department target denied');

select pg_temp.check_eq(
  (select count(*) from campus.resolve_assignment_audience('55000000-aaaa-0000-0000-000000000901') where user_id = '55000000-0000-0000-0000-000000000004' and excluded = false),
  1, 'recursive school include catches student in child branch');

select pg_temp.check_eq(
  (select count(*) from campus.resolve_assignment_audience('55000000-aaaa-0000-0000-000000000901') where user_id = '55000000-0000-0000-0000-000000000005' and excluded = true),
  1, 'exclude rule marks student excluded');

-- ── 3. Special attempts & RLS ────────────────────────────────────────────────
insert into campus.assignment_special_attempts (id, org_id, assignment_id, user_id, category, reason, extra_attempts, granted_by) values
  ('55000000-aaaa-0000-0000-000000000991', '55000000-aaaa-0000-0000-00000000000a', '55000000-aaaa-0000-0000-000000000901',
   '55000000-0000-0000-0000-000000000004', 'medical', 'Verified hospital admission', 1, '55000000-0000-0000-0000-000000000001');

select pg_temp.act_as('55000000-0000-0000-0000-000000000004');
set local role authenticated;
select pg_temp.check_eq((select count(*) from campus.assignment_special_attempts), 1, 'Student 1 sees own special attempt');
reset role;

select pg_temp.act_as('55000000-0000-0000-0000-000000000005');
set local role authenticated;
select pg_temp.check_eq((select count(*) from campus.assignment_special_attempts), 0, 'Student 2 cannot see Student 1 special attempt');
reset role;

-- ── 4. Exam templates visibility RLS & immutable versions ────────────────────
insert into campus.exam_templates (id, org_id, name, category, department_id, visibility, version, config, created_by) values
  ('55000000-aaaa-0000-0000-00000000e001', '55000000-aaaa-0000-0000-00000000000a', 'Org Template', 'general', null, 'org', 1, '{"preset":"exam"}'::jsonb, '55000000-0000-0000-0000-000000000002'),
  ('55000000-aaaa-0000-0000-00000000e002', '55000000-aaaa-0000-0000-00000000000a', 'CSE Template', 'department', '55000000-aaaa-0000-0000-0000000000d2', 'department', 1, '{"preset":"lab"}'::jsonb, '55000000-0000-0000-0000-000000000002'),
  ('55000000-aaaa-0000-0000-00000000e003', '55000000-aaaa-0000-0000-00000000000a', 'Private Fac1', 'general', null, 'private', 1, '{"preset":"quiz"}'::jsonb, '55000000-0000-0000-0000-000000000002');

insert into campus.exam_template_versions (id, org_id, template_id, version, name, category, visibility, config, created_by) values
  ('55000000-aaaa-0000-0000-00000000f001', '55000000-aaaa-0000-0000-00000000000a', '55000000-aaaa-0000-0000-00000000e001', 1, 'Org Template', 'general', 'org', '{"preset":"exam"}'::jsonb, '55000000-0000-0000-0000-000000000002');

-- Immutability check on template versions
select pg_temp.check_denied(
  $$update campus.exam_template_versions set name = 'Tampered' where id = '55000000-aaaa-0000-0000-00000000f001'$$,
  'exam_template_versions cannot be updated');
select pg_temp.check_denied(
  $$delete from campus.exam_template_versions where id = '55000000-aaaa-0000-0000-00000000f001'$$,
  'exam_template_versions cannot be deleted');

-- Visibility checks
select pg_temp.act_as('55000000-0000-0000-0000-000000000002');
set local role authenticated;
select pg_temp.check_eq((select count(*) from campus.exam_templates), 3, 'Creator fac1 sees org + CSE dept + own private template');
reset role;

select pg_temp.act_as('55000000-0000-0000-0000-000000000003');
set local role authenticated;
select pg_temp.check_eq((select count(*) from campus.exam_templates), 1, 'ECE fac2 sees only org template (not CSE dept or fac1 private)');
reset role;

select pg_temp.act_as('55000000-0000-0000-0000-000000000006');
set local role authenticated;
select pg_temp.check_eq((select count(*) from campus.exam_templates), 0, 'Org B faculty sees zero Org A templates');
reset role;

-- ── 5. Immutable config snapshots (N2.08) ────────────────────────────────────
insert into campus.assignment_config_snapshots (id, org_id, assignment_id, config_version, snapshot, created_by) values
  ('55000000-aaaa-0000-0000-000000000c01', '55000000-aaaa-0000-0000-00000000000a', '55000000-aaaa-0000-0000-000000000901', 1, '{"preset":"exam"}'::jsonb, '55000000-0000-0000-0000-000000000001');

select pg_temp.check_denied(
  $$update campus.assignment_config_snapshots set config_version = 2 where id = '55000000-aaaa-0000-0000-000000000c01'$$,
  'assignment_config_snapshots cannot be updated');
select pg_temp.check_denied(
  $$delete from campus.assignment_config_snapshots where id = '55000000-aaaa-0000-0000-000000000c01'$$,
  'assignment_config_snapshots cannot be deleted');

-- Anon access denied
set local role anon;
select pg_temp.check_denied($$select count(*) from campus.exam_templates$$, 'anon denied on exam_templates');
select pg_temp.check_denied($$select count(*) from campus.assignment_audiences$$, 'anon denied on assignment_audiences');
select pg_temp.check_denied($$select count(*) from campus.assignment_config_snapshots$$, 'anon denied on assignment_config_snapshots');
reset role;

rollback;
