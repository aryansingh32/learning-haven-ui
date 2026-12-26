-- =============================================================================
-- W7 SQL verification test: Exam Operations, Centres/Labs, Seating, Attendance,
-- Admit Cards, Interruptions, Attempt Reopenings & Accommodations v2
-- Run against disposable local PG17 DB (lh_w7) ONLY. Rolls back all test data.
-- =============================================================================

begin;

do $$
declare
  v_org_a       uuid := '11111111-7777-4000-8000-000000000001';
  v_org_b       uuid := '11111111-7777-4000-8000-000000000002';
  v_campus_a    uuid := '11111111-7777-4000-8000-000000000010';
  v_campus_b    uuid := '11111111-7777-4000-8000-000000000011';
  v_batch_a     uuid := '11111111-7777-4000-8000-000000000020';
  v_test_a      uuid := '11111111-7777-4000-8000-000000000030';
  v_assign_a    uuid := '11111111-7777-4000-8000-000000000040';
  v_assign_a2   uuid := '11111111-7777-4000-8000-000000000041';
  v_attempt_a   uuid := '11111111-7777-4000-8000-000000000050';
  v_ctrl_a      uuid := '11111111-7777-4000-8000-000000000101';
  v_fac_a       uuid := '11111111-7777-4000-8000-000000000102';
  v_stu_1       uuid := '11111111-7777-4000-8000-000000000103';
  v_stu_2       uuid := '11111111-7777-4000-8000-000000000104';
  v_stu_3       uuid := '11111111-7777-4000-8000-000000000105';
  v_admin_b     uuid := '11111111-7777-4000-8000-000000000201';
  v_centre_a    uuid;
  v_room_1      uuid;
  v_room_2      uuid;
  v_ws_1        uuid;
  v_ws_2        uuid;
  v_session_a   uuid;
  v_reopen_id   uuid;
  v_cnt         integer;
  v_failed      boolean;
begin
  -- Seed users
  insert into auth.users (id, email, email_confirmed_at) values
    (v_ctrl_a,  'w7.ctrl@a.test',  now()),
    (v_fac_a,   'w7.fac@a.test',   now()),
    (v_stu_1,   'w7.stu1@a.test',  now()),
    (v_stu_2,   'w7.stu2@a.test',  now()),
    (v_stu_3,   'w7.stu3@a.test',  now()),
    (v_admin_b, 'w7.admin@b.test', now());

  insert into public.users (id, email, full_name) values
    (v_ctrl_a,  'w7.ctrl@a.test',  'W7 Controller'),
    (v_fac_a,   'w7.fac@a.test',   'W7 Faculty'),
    (v_stu_1,   'w7.stu1@a.test',  'W7 Student 1'),
    (v_stu_2,   'w7.stu2@a.test',  'W7 Student 2'),
    (v_stu_3,   'w7.stu3@a.test',  'W7 Student 3'),
    (v_admin_b, 'w7.admin@b.test', 'W7 Admin B');

  -- Seed orgs, campuses, memberships, batch, test, assignments, attempt
  insert into campus.organizations (id, slug, name) values
    (v_org_a, 'w7-sql-org-a', 'W7 Org A'),
    (v_org_b, 'w7-sql-org-b', 'W7 Org B');

  insert into campus.campuses (id, org_id, name, code) values
    (v_campus_a, v_org_a, 'Main Campus A', 'MC-A'),
    (v_campus_b, v_org_b, 'Main Campus B', 'MC-B');

  insert into campus.org_memberships (org_id, user_id, role, status, roll_number) values
    (v_org_a, v_ctrl_a,  'exam_controller', 'active', null),
    (v_org_a, v_fac_a,   'faculty',         'active', null),
    (v_org_a, v_stu_1,   'student',         'active', 'W7-001'),
    (v_org_a, v_stu_2,   'student',         'active', 'W7-002'),
    (v_org_a, v_stu_3,   'student',         'active', 'W7-003'),
    (v_org_b, v_admin_b, 'admin',           'active', null);

  insert into campus.batches (id, org_id, name) values
    (v_batch_a, v_org_a, 'W7 Batch 2026');

  insert into campus.batch_members (batch_id, org_id, user_id) values
    (v_batch_a, v_org_a, v_stu_1),
    (v_batch_a, v_org_a, v_stu_2),
    (v_batch_a, v_org_a, v_stu_3);

  insert into public.tests (id, owner_org_id, slug, title, duration_seconds, is_published)
  values (v_test_a, v_org_a, 'w7-sql-test-paper', 'W7 Test Paper', 3600, true);

  insert into campus.assignments (id, org_id, batch_id, test_id, title, opens_at, closes_at, status)
  values
    (v_assign_a,  v_org_a, v_batch_a, v_test_a, 'W7 Exam 1', now() - interval '1 hour', now() + interval '2 hours', 'published'),
    (v_assign_a2, v_org_a, v_batch_a, v_test_a, 'W7 Exam 2', now() + interval '1 day',  now() + interval '1 day 2 hours', 'published');

  insert into public.test_attempts (id, user_id, test_id, org_id, assignment_id, status, started_at, expires_at, submitted_at, submit_reason, total_questions, total_marks)
  values (v_attempt_a, v_stu_1, v_test_a, v_org_a, v_assign_a, 'completed', now() - interval '40 minutes', now() + interval '20 minutes', now() - interval '5 minutes', 'manual', 10, 100);

  -- 1. Cross-org campus FK must fail
  v_failed := false;
  begin
    insert into campus.exam_centres (org_id, campus_id, name, code)
    values (v_org_a, v_campus_b, 'Bad Centre', 'BAD-1');
  exception when foreign_key_violation then
    v_failed := true;
  end;
  assert v_failed, 'Cross-org campus reference on exam_centres should fail';

  -- 2. Valid centre, rooms (room_1 capacity=2), workstations
  insert into campus.exam_centres (org_id, campus_id, name, code)
  values (v_org_a, v_campus_a, 'North Block Centre', 'NBC')
  returning id into v_centre_a;

  insert into campus.exam_rooms (org_id, centre_id, name, code, room_type, seating_capacity, workstation_count)
  values (v_org_a, v_centre_a, 'CS Lab 1', 'LAB-1', 'computer_lab', 2, 2)
  returning id into v_room_1;

  insert into campus.exam_rooms (org_id, centre_id, name, code, room_type, seating_capacity, workstation_count)
  values (v_org_a, v_centre_a, 'Hall A', 'HALL-A', 'hall', 100, 0)
  returning id into v_room_2;

  insert into campus.exam_workstations (org_id, room_id, label, specs)
  values (v_org_a, v_room_1, 'WS-01', '{"ramGb":16}'::jsonb)
  returning id into v_ws_1;

  insert into campus.exam_workstations (org_id, room_id, label, specs)
  values (v_org_a, v_room_1, 'WS-02', '{"ramGb":16}'::jsonb)
  returning id into v_ws_2;

  -- 3. Valid exam session
  insert into campus.exam_sessions (org_id, assignment_id, room_id, session_label, starts_at, ends_at, lab_practical)
  values (v_org_a, v_assign_a, v_room_1, 'Morning Lab', now(), now() + interval '2 hours', true)
  returning id into v_session_a;

  -- 4. Invigilator staff-only check
  v_failed := false;
  begin
    insert into campus.exam_invigilators (org_id, session_id, user_id)
    values (v_org_a, v_session_a, v_stu_1);
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'Student must be blocked from exam_invigilators';

  insert into campus.exam_invigilators (org_id, session_id, user_id, role_label, assigned_by)
  values (v_org_a, v_session_a, v_fac_a, 'Chief Invigilator', v_ctrl_a);

  -- 5. Seating integrity: wrong room rejected, capacity limit enforced
  v_failed := false;
  begin
    insert into campus.exam_seating (org_id, session_id, user_id, room_id, seat_number)
    values (v_org_a, v_session_a, v_stu_1, v_room_2, 'S-01');
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'Seating room mismatch should be rejected';

  insert into campus.exam_seating (org_id, session_id, user_id, workstation_id, seat_number)
  values
    (v_org_a, v_session_a, v_stu_1, v_ws_1, 'L1-01'),
    (v_org_a, v_session_a, v_stu_2, v_ws_2, 'L1-02');

  v_failed := false;
  begin
    insert into campus.exam_seating (org_id, session_id, user_id, seat_number)
    values (v_org_a, v_session_a, v_stu_3, 'L1-03');
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'Seating beyond room capacity must be rejected';

  -- 6. Session/assignment mismatch rejected on attendance and interruptions
  v_failed := false;
  begin
    insert into campus.exam_attendance (org_id, assignment_id, session_id, user_id, status)
    values (v_org_a, v_assign_a2, v_session_a, v_stu_1, 'checked_in');
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'Attendance session/assignment mismatch should fail';

  insert into campus.exam_attendance (org_id, assignment_id, session_id, user_id, status, checked_in_at, identity_verified, verified_by, start_authorized, authorized_by, authorized_at)
  values (v_org_a, v_assign_a, v_session_a, v_stu_1, 'present', now(), true, v_fac_a, true, v_ctrl_a, now());

  insert into campus.admit_cards (org_id, assignment_id, user_id, card_number, verification_code, room_label, seat_number, issued_by)
  values
    (v_org_a, v_assign_a, v_stu_1, 'ADM-W7-0001', 'VERW7A0001', 'CS Lab 1', 'L1-01', v_ctrl_a),
    (v_org_a, v_assign_a, v_stu_2, 'ADM-W7-0002', 'VERW7A0002', 'CS Lab 1', 'L1-02', v_ctrl_a);

  -- 7. Attempt reopening integrity + immutability + S1 reopen guard
  v_failed := false;
  begin
    update public.test_attempts set status = 'in_progress' where id = v_attempt_a;
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'Completed attempt reopen without app.allow_reopen must fail';

  v_failed := false;
  begin
    insert into campus.attempt_reopenings (org_id, assignment_id, attempt_id, user_id, reason, extra_minutes, authorized_by)
    values (v_org_a, v_assign_a2, v_attempt_a, v_stu_1, 'Wrong assignment test', 10, v_ctrl_a);
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'Attempt reopening with wrong assignment_id must fail';

  insert into campus.attempt_reopenings (org_id, assignment_id, attempt_id, user_id, reason, extra_minutes, authorized_by)
  values (v_org_a, v_assign_a, v_attempt_a, v_stu_1, 'Network drop during submission', 15, v_ctrl_a)
  returning id into v_reopen_id;

  v_failed := false;
  begin
    update campus.attempt_reopenings set reason = 'tampered' where id = v_reopen_id;
  exception when restrict_violation then
    v_failed := true;
  end;
  assert v_failed, 'attempt_reopenings UPDATE must be blocked by immutability trigger';

  v_failed := false;
  begin
    delete from campus.attempt_reopenings where id = v_reopen_id;
  exception when restrict_violation then
    v_failed := true;
  end;
  assert v_failed, 'attempt_reopenings DELETE must be blocked by immutability trigger';

  perform set_config('app.allow_reopen', 'on', true);
  update public.test_attempts set status = 'in_progress', submitted_at = null where id = v_attempt_a;
  perform set_config('app.allow_reopen', 'off', true);

  -- 8. Accommodations v2: fixed minutes allowed with extra_percent = 0
  insert into campus.assignment_accommodations
    (org_id, assignment_id, user_id, extra_percent, extra_minutes_fixed, separate_attempt_allowed, alt_arrangement_note, created_by)
  values
    (v_org_a, v_assign_a, v_stu_1, 0, 30, true, 'Ground-floor room with scribe', v_ctrl_a);

  -- 9. Audit log populated for W7 entities
  select count(*)::integer into v_cnt
    from campus.audit_log
   where org_id = v_org_a
     and entity in ('exam_centres', 'exam_rooms', 'exam_sessions', 'exam_seating', 'exam_invigilators', 'admit_cards', 'attempt_reopenings');
  assert v_cnt >= 7, 'Expected audit_log entries for W7 operations';

  -- 10. RLS isolation: student 1 reads only own admit card; org B admin reads zero org A rows
  perform set_config('request.jwt.claims', json_build_object('sub', v_stu_1, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*)::integer into v_cnt from campus.admit_cards where org_id = v_org_a;
  assert v_cnt = 1, 'Student 1 must see only their own admit card';

  select count(*)::integer into v_cnt from campus.exam_attendance where org_id = v_org_a;
  assert v_cnt = 1, 'Student 1 must see only their own attendance';

  perform set_config('request.jwt.claims', json_build_object('sub', v_admin_b, 'role', 'authenticated')::text, true);
  select count(*)::integer into v_cnt from campus.exam_centres where org_id = v_org_a;
  assert v_cnt = 0, 'Org B admin must not see Org A exam centres';

  select count(*)::integer into v_cnt from campus.admit_cards where org_id = v_org_a;
  assert v_cnt = 0, 'Org B admin must not see Org A admit cards';

  reset role;
  raise notice 'W7 SQL verification passed all assertions.';
end $$;

rollback;
