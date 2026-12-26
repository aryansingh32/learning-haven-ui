-- =============================================================================
-- W1 — Academic Structure & Institution Hierarchy SQL / RLS tests.
-- Runs inside a rolled-back transaction against disposable local PG17 (lh_w1).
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

create function pg_temp.check_text_eq(actual text, expected text, label text) returns void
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

create function pg_temp.check_denied(stmt text, label text) returns void
language plpgsql as $$
begin
  execute stmt;
  raise exception 'FAIL: % (statement was allowed)', label;
exception
  when insufficient_privilege or check_violation or foreign_key_violation or unique_violation or restrict_violation then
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

create function pg_temp.as_user(p_uid uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

-- ── Fixtures (hex-only UUIDs) ───────────────────────────────────────────────
-- Org A: a1000000-0000-0000-0000-000000000001
-- Org B: b2000000-0000-0000-0000-000000000001
insert into auth.users (id, email, email_confirmed_at) values
  ('a1000000-0000-0000-0000-000000000011', 'owner-a@w1.test', now()),
  ('a1000000-0000-0000-0000-000000000012', 'admin-a@w1.test', now()),
  ('a1000000-0000-0000-0000-000000000013', 'fac-a@w1.test', now()),
  ('a1000000-0000-0000-0000-000000000014', 'stu1-a@w1.test', now()),
  ('a1000000-0000-0000-0000-000000000015', 'stu2-a@w1.test', now()),
  ('a1000000-0000-0000-0000-000000000016', 'claim-a@w1.test', now()),
  ('a1000000-0000-0000-0000-000000000017', 'revoked-a@w1.test', now()),
  ('b2000000-0000-0000-0000-000000000011', 'owner-b@w1.test', now()),
  ('b2000000-0000-0000-0000-000000000012', 'stu1-b@w1.test', now());

insert into public.users (id, email, full_name) values
  ('a1000000-0000-0000-0000-000000000011', 'owner-a@w1.test', 'Owner A'),
  ('a1000000-0000-0000-0000-000000000012', 'admin-a@w1.test', 'Admin A'),
  ('a1000000-0000-0000-0000-000000000013', 'fac-a@w1.test', 'Faculty A'),
  ('a1000000-0000-0000-0000-000000000014', 'stu1-a@w1.test', 'Student 1A'),
  ('a1000000-0000-0000-0000-000000000015', 'stu2-a@w1.test', 'Student 2A'),
  ('a1000000-0000-0000-0000-000000000016', 'claim-a@w1.test', 'Claimant A'),
  ('a1000000-0000-0000-0000-000000000017', 'revoked-a@w1.test', 'Revoked A'),
  ('b2000000-0000-0000-0000-000000000011', 'owner-b@w1.test', 'Owner B'),
  ('b2000000-0000-0000-0000-000000000012', 'stu1-b@w1.test', 'Student 1B');

insert into campus.organizations (id, slug, name, seat_limit) values
  ('a1000000-0000-0000-0000-000000000001', 'w1-org-a', 'W1 College A', 3),
  ('b2000000-0000-0000-0000-000000000001', 'w1-org-b', 'W1 College B', 10);

insert into campus.org_memberships (org_id, user_id, role, status, registration_number, designation) values
  ('a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000011', 'owner',   'active', null,      'Principal'),
  ('a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000012', 'admin',   'active', null,      'Registrar'),
  ('a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000013', 'faculty', 'active', 'FAC-001', 'Associate Professor'),
  ('a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000014', 'student', 'active', 'REG-100', null),
  ('a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000015', 'student', 'active', 'REG-101', null),
  ('b2000000-0000-0000-0000-000000000001', 'b2000000-0000-0000-0000-000000000011', 'owner',   'active', null,      'Dean'),
  ('b2000000-0000-0000-0000-000000000001', 'b2000000-0000-0000-0000-000000000012', 'student', 'active', 'REG-100', null);

-- ── 1. Registration number uniqueness (case-insensitive per org) ────────────
select pg_temp.check_denied(
  $$insert into campus.org_memberships (org_id, user_id, role, status, registration_number)
    values ('a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000016', 'faculty', 'active', 'reg-100')$$,
  'case-insensitive duplicate registration_number rejected within same org');

-- ── 2. Campuses & departments hierarchy ─────────────────────────────────────
insert into campus.campuses (id, org_id, name, code, address) values
  ('a1000000-0000-0000-0000-000000000c01', 'a1000000-0000-0000-0000-000000000001', 'Main Campus', 'MAIN', '1 College Road'),
  ('b2000000-0000-0000-0000-000000000c01', 'b2000000-0000-0000-0000-000000000001', 'North Campus', 'NORTH', '2 Univ Ave');

select pg_temp.check_denied(
  $$insert into campus.campuses (org_id, name, code, status, archived_at)
    values ('a1000000-0000-0000-0000-000000000001', 'Bad Campus', 'BAD', 'archived', null)$$,
  'archived campus requires archived_at');

insert into campus.departments (id, org_id, name, code, kind, campus_id, dean_user_id, head_user_id) values
  ('a1000000-0000-0000-0000-000000000d01', 'a1000000-0000-0000-0000-000000000001', 'School of CS', 'SCS', 'school',
   'a1000000-0000-0000-0000-000000000c01', 'a1000000-0000-0000-0000-000000000011', 'a1000000-0000-0000-0000-000000000013');

select pg_temp.check_denied(
  $$insert into campus.departments (org_id, name, code, campus_id)
    values ('a1000000-0000-0000-0000-000000000001', 'Cross Campus', 'XC', 'b2000000-0000-0000-0000-000000000c01')$$,
  'department cannot reference another org campus');

select pg_temp.check_denied(
  $$update campus.departments set dean_user_id = 'a1000000-0000-0000-0000-000000000014'
    where id = 'a1000000-0000-0000-0000-000000000d01'$$,
  'student cannot be assigned as dean');

select pg_temp.check_denied(
  $$update campus.departments set head_user_id = 'b2000000-0000-0000-0000-000000000011'
    where id = 'a1000000-0000-0000-0000-000000000d01'$$,
  'cross-org user cannot be assigned as department head');

-- ── 3. Academic years (single is_current + freeze-on-archive) ───────────────
insert into campus.academic_years (id, org_id, name, starts_on, ends_on, is_current) values
  ('a1000000-0000-0000-0000-000000000a01', 'a1000000-0000-0000-0000-000000000001', '2026-27', '2026-07-01', '2027-06-30', true),
  ('a1000000-0000-0000-0000-000000000a02', 'a1000000-0000-0000-0000-000000000001', '2025-26', '2025-07-01', '2026-06-30', false),
  ('b2000000-0000-0000-0000-000000000a01', 'b2000000-0000-0000-0000-000000000001', '2026-27', '2026-07-01', '2027-06-30', true);

select pg_temp.check_denied(
  $$insert into campus.academic_years (org_id, name, starts_on, ends_on, is_current)
    values ('a1000000-0000-0000-0000-000000000001', '2027-28', '2027-07-01', '2028-06-30', true)$$,
  'only one is_current academic year allowed per org');

insert into campus.semesters (id, org_id, academic_year_id, number, label, starts_on, ends_on) values
  ('a1000000-0000-0000-0000-000000000e01', 'a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000a01', 1, 'Sem 1', '2026-07-01', '2026-12-20'),
  ('a1000000-0000-0000-0000-000000000e02', 'a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000a02', 1, 'Old Sem 1', '2025-07-01', '2025-12-20');

select pg_temp.check_denied(
  $$update campus.academic_years set status = 'archived', archived_at = now()
    where id = 'a1000000-0000-0000-0000-000000000a01'$$,
  'current academic year cannot be archived while is_current = true');

-- Archive child semester first, then archive 2025-26
update campus.semesters set status = 'archived', archived_at = now()
 where id = 'a1000000-0000-0000-0000-000000000e02';
update campus.academic_years set status = 'archived', archived_at = now()
 where id = 'a1000000-0000-0000-0000-000000000a02';

select pg_temp.check_denied(
  $$update campus.academic_years set name = '2025-26 Edited'
    where id = 'a1000000-0000-0000-0000-000000000a02'$$,
  'archived academic year is frozen even for postgres');

select pg_temp.check_denied(
  $$delete from campus.academic_years where id = 'a1000000-0000-0000-0000-000000000a02'$$,
  'academic years cannot be hard-deleted');

select pg_temp.check_denied(
  $$insert into campus.semesters (org_id, academic_year_id, number, label, starts_on, ends_on)
    values ('a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000a02', 2, 'Old Sem 2', '2026-01-05', '2026-06-15')$$,
  'cannot add semester to archived academic year');

select pg_temp.check_denied(
  $$update campus.semesters set label = 'Hacked' where id = 'a1000000-0000-0000-0000-000000000e02'$$,
  'cannot edit semester of archived academic year');

-- Admin (batches.manage without org.manage) cannot unarchive; owner (org.manage) can.
select pg_temp.as_user('a1000000-0000-0000-0000-000000000012');
select pg_temp.check_denied(
  $$update campus.academic_years set status = 'active', archived_at = null
    where id = 'a1000000-0000-0000-0000-000000000a02'$$,
  'admin without org.manage cannot unarchive frozen academic year');
reset role;

select pg_temp.as_user('a1000000-0000-0000-0000-000000000011');
select pg_temp.check_eq(
  pg_temp.rows_changed($$update campus.academic_years set status = 'active', archived_at = null
    where id = 'a1000000-0000-0000-0000-000000000a02'$$),
  1, 'owner with org.manage can unarchive academic year');
-- Re-archive so subsequent checks see it archived
update campus.academic_years set status = 'archived', archived_at = now()
 where id = 'a1000000-0000-0000-0000-000000000a02';
reset role;

-- ── 4. Programs, subjects, subject_semesters ────────────────────────────────
insert into campus.programs (id, org_id, department_id, code, name, duration_years, total_semesters) values
  ('a1000000-0000-0000-0000-000000000f01', 'a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000d01', 'BTECH-CS', 'B.Tech CS', 4, 8);

insert into campus.subjects (id, org_id, department_id, code, name, credits, subject_type) values
  ('a1000000-0000-0000-0000-000000000501', 'a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000d01', 'CS101', 'Data Structures', 4.00, 'theory'),
  ('a1000000-0000-0000-0000-000000000502', 'a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000d01', 'CS102', 'DS Lab', 2.00, 'lab'),
  ('b2000000-0000-0000-0000-000000000501', 'b2000000-0000-0000-0000-000000000001', null, 'B101', 'Org B Subject', 3.00, 'theory');

insert into campus.subject_semesters (org_id, program_id, semester_number, subject_id) values
  ('a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000f01', 1, 'a1000000-0000-0000-0000-000000000501');

select pg_temp.check_denied(
  $$insert into campus.subject_semesters (org_id, program_id, semester_number, subject_id)
    values ('a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000f01', 9, 'a1000000-0000-0000-0000-000000000502')$$,
  'subject_semesters rejects semester above program total_semesters');

select pg_temp.check_denied(
  $$insert into campus.subject_semesters (org_id, program_id, semester_number, subject_id)
    values ('a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000f01', 2, 'b2000000-0000-0000-0000-000000000501')$$,
  'subject_semesters rejects cross-org subject');

-- ── 5. Batches, class groups (students only), faculty assignments ───────────
insert into campus.batches (id, org_id, department_id, name, academic_year, academic_year_id, program_id, current_semester, campus_id) values
  ('a1000000-0000-0000-0000-000000000b01', 'a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000d01', 'CS-2026', '2026-27',
   'a1000000-0000-0000-0000-000000000a01', 'a1000000-0000-0000-0000-000000000f01', 1, 'a1000000-0000-0000-0000-000000000c01');

select pg_temp.check_denied(
  $$insert into campus.batches (org_id, name, academic_year_id)
    values ('a1000000-0000-0000-0000-000000000001', 'Cross-Year', 'b2000000-0000-0000-0000-000000000a01')$$,
  'batch rejects cross-org academic_year_id');

insert into campus.sections (id, org_id, batch_id, name) values
  ('a1000000-0000-0000-0000-000000000701', 'a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000b01', 'A');

insert into campus.batch_members (batch_id, org_id, user_id, section_id) values
  ('a1000000-0000-0000-0000-000000000b01', 'a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000014', 'a1000000-0000-0000-0000-000000000701'),
  ('a1000000-0000-0000-0000-000000000b01', 'a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000015', 'a1000000-0000-0000-0000-000000000701');

insert into campus.class_groups (id, org_id, name, subject_id, semester_id, batch_id) values
  ('a1000000-0000-0000-0000-000000000801', 'a1000000-0000-0000-0000-000000000001', 'DS Morning Group',
   'a1000000-0000-0000-0000-000000000501', 'a1000000-0000-0000-0000-000000000e01', 'a1000000-0000-0000-0000-000000000b01');

insert into campus.class_group_members (group_id, org_id, user_id) values
  ('a1000000-0000-0000-0000-000000000801', 'a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000014');

select pg_temp.check_denied(
  $$insert into campus.class_group_members (group_id, org_id, user_id)
    values ('a1000000-0000-0000-0000-000000000801', 'a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000013')$$,
  'faculty cannot be added to class_group_members (students only)');

select pg_temp.check_denied(
  $$insert into campus.class_group_members (group_id, org_id, user_id)
    values ('a1000000-0000-0000-0000-000000000801', 'a1000000-0000-0000-0000-000000000001', 'b2000000-0000-0000-0000-000000000012')$$,
  'cross-org student cannot be added to org A class_group_members');

-- Multi-subject faculty assignments on extended campus.batch_faculty
insert into campus.batch_faculty (org_id, batch_id, user_id, subject_id, semester_id, role_label) values
  ('a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000b01', 'a1000000-0000-0000-0000-000000000013',
   'a1000000-0000-0000-0000-000000000501', 'a1000000-0000-0000-0000-000000000e01', 'Lecturer'),
  ('a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000b01', 'a1000000-0000-0000-0000-000000000013',
   'a1000000-0000-0000-0000-000000000502', 'a1000000-0000-0000-0000-000000000e01', 'Lab Instructor');

select pg_temp.check_denied(
  $$insert into campus.batch_faculty (org_id, batch_id, user_id, subject_id, semester_id)
    values ('a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000b01', 'a1000000-0000-0000-0000-000000000013',
            'a1000000-0000-0000-0000-000000000501', 'a1000000-0000-0000-0000-000000000e01')$$,
  'duplicate batch_faculty assignment rejected');

select pg_temp.check_denied(
  $$insert into campus.batch_faculty (org_id, batch_id, user_id, subject_id)
    values ('a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000b01', 'a1000000-0000-0000-0000-000000000014',
            'a1000000-0000-0000-0000-000000000501')$$,
  'student cannot be assigned in batch_faculty');

select pg_temp.check_denied(
  $$insert into campus.batch_faculty (org_id, batch_id, user_id, subject_id)
    values ('a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000b01', 'a1000000-0000-0000-0000-000000000013',
            'b2000000-0000-0000-0000-000000000501')$$,
  'cross-org subject rejected in batch_faculty');

-- ── 6. Immutable academic_history + restrict delete ─────────────────────────
insert into campus.academic_history (id, org_id, user_id, academic_year_id, semester_id, batch_id, section_id, from_semester, to_semester, action, actor_id, note) values
  ('a1000000-0000-0000-0000-000000000901', 'a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000014',
   'a1000000-0000-0000-0000-000000000a01', 'a1000000-0000-0000-0000-000000000e01', 'a1000000-0000-0000-0000-000000000b01',
   'a1000000-0000-0000-0000-000000000701', 1, 2, 'promoted', 'a1000000-0000-0000-0000-000000000012', 'Year-end promotion'),
  ('a1000000-0000-0000-0000-000000000902', 'a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000015',
   'a1000000-0000-0000-0000-000000000a01', 'a1000000-0000-0000-0000-000000000e01', 'a1000000-0000-0000-0000-000000000b01',
   'a1000000-0000-0000-0000-000000000701', 1, 1, 'retained', 'a1000000-0000-0000-0000-000000000012', 'Backlogs');

select pg_temp.check_denied(
  $$update campus.academic_history set note = 'tampered' where id = 'a1000000-0000-0000-0000-000000000901'$$,
  'academic_history UPDATE forbidden even for postgres');

select pg_temp.check_denied(
  $$delete from campus.academic_history where id = 'a1000000-0000-0000-0000-000000000901'$$,
  'academic_history DELETE forbidden even for postgres');

select pg_temp.check_denied(
  $$delete from campus.batches where id = 'a1000000-0000-0000-0000-000000000b01'$$,
  'batch referenced by academic_history cannot be deleted (restrict)');

-- ── 7. Roster claim copies registration_number & designation, skips revoked ─
insert into campus.roster_entries (org_id, email, full_name, role, registration_number, designation, status) values
  ('a1000000-0000-0000-0000-000000000001', 'claim-a@w1.test', 'Claimant A', 'student', 'REG-202', null, 'pending'),
  ('a1000000-0000-0000-0000-000000000001', 'revoked-a@w1.test', 'Revoked A', 'faculty', 'FAC-999', 'Lecturer', 'revoked');

select pg_temp.as_user('a1000000-0000-0000-0000-000000000016');
select pg_temp.check_eq(campus.claim_roster_entries(), 1, 'verified claimant claims pending roster entry');
reset role;

select pg_temp.check_text_eq(
  (select registration_number from campus.org_memberships
    where org_id = 'a1000000-0000-0000-0000-000000000001' and user_id = 'a1000000-0000-0000-0000-000000000016'),
  'REG-202', 'claim_roster_entries copies registration_number');

select pg_temp.as_user('a1000000-0000-0000-0000-000000000017');
select pg_temp.check_eq(campus.claim_roster_entries(), 0, 'revoked roster entry cannot be claimed');
reset role;

-- ── 8. Cross-org & role RLS checks ──────────────────────────────────────────
-- Student A sees only own academic_history and class_group_members
select pg_temp.as_user('a1000000-0000-0000-0000-000000000014');
select pg_temp.check_eq((select count(*) from campus.academic_history), 1, 'student sees only own academic_history');
select pg_temp.check_eq((select count(*) from campus.class_group_members), 1, 'student sees only own class_group_members');
select pg_temp.check_denied(
  $$insert into campus.campuses (org_id, name, code) values ('a1000000-0000-0000-0000-000000000001', 'Illegal', 'ILL')$$,
  'student cannot create campuses');
select pg_temp.check_denied(
  $$insert into campus.batch_faculty (org_id, batch_id, user_id)
    values ('a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000b01', 'a1000000-0000-0000-0000-000000000013')$$,
  'student cannot write batch_faculty');
reset role;

-- Org A admin cannot edit organization profile (requires org.manage) or spoof actor_id in academic_history
select pg_temp.as_user('a1000000-0000-0000-0000-000000000012');
select pg_temp.check_eq(
  pg_temp.rows_changed($$update campus.organizations set address = 'Nope' where id = 'a1000000-0000-0000-0000-000000000001'$$),
  0, 'admin without org.manage cannot update organization profile');
select pg_temp.check_denied(
  $$insert into campus.academic_history (org_id, user_id, batch_id, action, actor_id)
    values ('a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000014',
            'a1000000-0000-0000-0000-000000000b01', 'promoted', 'a1000000-0000-0000-0000-000000000011')$$,
  'cannot spoof actor_id on academic_history insert');
reset role;

-- Org A owner can update institution profile and it is audited
select pg_temp.as_user('a1000000-0000-0000-0000-000000000011');
select pg_temp.check_eq(
  pg_temp.rows_changed($$update campus.organizations
    set address = '100 Main St', contact_email = 'info@w1a.edu', accreditation_code = 'NAAC-A+'
    where id = 'a1000000-0000-0000-0000-000000000001'$$),
  1, 'owner can update institution profile');
select pg_temp.check_true(
  exists (select 1 from campus.audit_log where org_id = 'a1000000-0000-0000-0000-000000000001' and entity = 'organizations' and action = 'update'),
  'organization profile update is audited');
reset role;

-- Org B owner is completely isolated from Org A
select pg_temp.as_user('b2000000-0000-0000-0000-000000000011');
select pg_temp.check_eq((select count(*) from campus.campuses where org_id = 'a1000000-0000-0000-0000-000000000001'), 0, 'org B cannot see org A campuses');
select pg_temp.check_eq((select count(*) from campus.academic_years where org_id = 'a1000000-0000-0000-0000-000000000001'), 0, 'org B cannot see org A academic_years');
select pg_temp.check_eq((select count(*) from campus.academic_sessions where org_id = 'a1000000-0000-0000-0000-000000000001'), 0, 'org B cannot see org A academic_sessions view');
select pg_temp.check_eq((select count(*) from campus.academic_sessions where org_id = 'b2000000-0000-0000-0000-000000000001'), 1, 'org B sees own academic_sessions view');
select pg_temp.check_eq((select count(*) from campus.semesters where org_id = 'a1000000-0000-0000-0000-000000000001'), 0, 'org B cannot see org A semesters');
select pg_temp.check_eq((select count(*) from campus.programs where org_id = 'a1000000-0000-0000-0000-000000000001'), 0, 'org B cannot see org A programs');
select pg_temp.check_eq((select count(*) from campus.subjects where org_id = 'a1000000-0000-0000-0000-000000000001'), 0, 'org B cannot see org A subjects');
select pg_temp.check_eq((select count(*) from campus.subject_semesters where org_id = 'a1000000-0000-0000-0000-000000000001'), 0, 'org B cannot see org A subject_semesters');
select pg_temp.check_eq((select count(*) from campus.class_groups where org_id = 'a1000000-0000-0000-0000-000000000001'), 0, 'org B cannot see org A class_groups');
select pg_temp.check_eq((select count(*) from campus.class_group_members where org_id = 'a1000000-0000-0000-0000-000000000001'), 0, 'org B cannot see org A class_group_members');
select pg_temp.check_eq((select count(*) from campus.academic_history where org_id = 'a1000000-0000-0000-0000-000000000001'), 0, 'org B cannot see org A academic_history');
select pg_temp.check_eq((select count(*) from campus.batch_faculty where org_id = 'a1000000-0000-0000-0000-000000000001'), 0, 'org B cannot see org A batch_faculty');
select pg_temp.check_denied(
  $$insert into campus.campuses (org_id, name, code) values ('a1000000-0000-0000-0000-000000000001', 'Evil', 'EVL')$$,
  'org B cannot insert into org A campuses');
select pg_temp.check_denied(
  $$insert into campus.batch_faculty (org_id, batch_id, user_id)
    values ('a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000b01', 'a1000000-0000-0000-0000-000000000013')$$,
  'org B cannot write org A batch_faculty');
reset role;

-- Anon blocked from every new table/view
set local role anon;
select pg_temp.check_denied($$select * from campus.campuses$$, 'anon denied campuses');
select pg_temp.check_denied($$select * from campus.academic_years$$, 'anon denied academic_years');
select pg_temp.check_denied($$select * from campus.semesters$$, 'anon denied semesters');
select pg_temp.check_denied($$select * from campus.programs$$, 'anon denied programs');
select pg_temp.check_denied($$select * from campus.subjects$$, 'anon denied subjects');
select pg_temp.check_denied($$select * from campus.subject_semesters$$, 'anon denied subject_semesters');
select pg_temp.check_denied($$select * from campus.class_groups$$, 'anon denied class_groups');
select pg_temp.check_denied($$select * from campus.class_group_members$$, 'anon denied class_group_members');
select pg_temp.check_denied($$select * from campus.academic_history$$, 'anon denied academic_history');
select pg_temp.check_denied($$select * from campus.academic_sessions$$, 'anon denied academic_sessions');
reset role;

rollback;
