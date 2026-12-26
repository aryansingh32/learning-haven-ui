-- =============================================================================
-- W11 SQL verification test: course_outcomes, question_co_mappings, cia_schemes,
-- remedial_plans, question_response_timings, same-org triggers & strict RLS.
-- Run against disposable local PG17 DB (lh_w11) ONLY. Always rolls back.
-- =============================================================================

begin;

do $$
declare
  v_org_a     uuid := '11111111-1111-4000-8000-000000000001';
  v_org_b     uuid := '11111111-1111-4000-8000-000000000002';
  v_dept_a    uuid := '11111111-1111-4000-8000-000000000010';
  v_dept_b    uuid := '11111111-1111-4000-8000-000000000011';
  v_subj_a    uuid := '11111111-1111-4000-8000-000000000015';
  v_subj_b    uuid := '11111111-1111-4000-8000-000000000016';
  v_year_a    uuid := '11111111-1111-4000-8000-000000000017';
  v_sem_a     uuid := '11111111-1111-4000-8000-000000000018';
  v_batch_a   uuid := '11111111-1111-4000-8000-000000000020';
  v_test_a    uuid := '11111111-1111-4000-8000-000000000030';
  v_q_a       uuid := '11111111-1111-4000-8000-000000000035';
  v_q_b       uuid := '11111111-1111-4000-8000-000000000036';
  v_assign_a  uuid := '11111111-1111-4000-8000-000000000040';
  v_att_a     uuid := '11111111-1111-4000-8000-000000000050';
  v_fac_a     uuid := '11111111-1111-4000-8000-000000000101';
  v_stu_a     uuid := '11111111-1111-4000-8000-000000000102';
  v_stu_b     uuid := '11111111-1111-4000-8000-000000000202';
  v_admin_b   uuid := '11111111-1111-4000-8000-000000000201';
  v_co_a      uuid;
  v_cia_a     uuid;
  v_rem_a     uuid;
  v_failed    boolean;
  v_cnt       integer;
begin
  insert into auth.users (id, email, email_confirmed_at) values
    (v_fac_a,   'w11.fac@a.test',   now()),
    (v_stu_a,   'w11.stu@a.test',   now()),
    (v_stu_b,   'w11.stu@b.test',   now()),
    (v_admin_b, 'w11.admin@b.test', now());

  insert into public.users (id, email, full_name) values
    (v_fac_a,   'w11.fac@a.test',   'W11 Faculty'),
    (v_stu_a,   'w11.stu@a.test',   'W11 Student A'),
    (v_stu_b,   'w11.stu@b.test',   'W11 Student B'),
    (v_admin_b, 'w11.admin@b.test', 'W11 Admin B');

  insert into campus.organizations (id, slug, name) values
    (v_org_a, 'w11-sql-org-a', 'W11 Org A'),
    (v_org_b, 'w11-sql-org-b', 'W11 Org B');

  insert into campus.org_memberships (org_id, user_id, role, status, roll_number) values
    (v_org_a, v_fac_a,   'faculty', 'active', null),
    (v_org_a, v_stu_a,   'student', 'active', 'W11-001'),
    (v_org_b, v_stu_b,   'student', 'active', 'W11B-001'),
    (v_org_b, v_admin_b, 'admin',   'active', null);

  insert into campus.departments (id, org_id, name, code) values
    (v_dept_a, v_org_a, 'CSE', 'CSE'),
    (v_dept_b, v_org_b, 'ECE', 'ECE');

  insert into campus.subjects (id, org_id, department_id, code, name, credits) values
    (v_subj_a, v_org_a, v_dept_a, 'CS301', 'Algorithms', 4),
    (v_subj_b, v_org_b, v_dept_b, 'EC201', 'Signals', 4);

  insert into campus.academic_years (id, org_id, name, starts_on, ends_on, is_current) values
    (v_year_a, v_org_a, '2026-27', '2026-07-01', '2027-06-30', true);

  insert into campus.semesters (id, org_id, academic_year_id, number, label, starts_on, ends_on) values
    (v_sem_a, v_org_a, v_year_a, 1, 'Sem 1', '2026-07-01', '2026-12-31');

  insert into campus.batches (id, org_id, department_id, name) values
    (v_batch_a, v_org_a, v_dept_a, 'W11 Batch');

  insert into public.tests (id, owner_org_id, slug, title, duration_seconds, is_published) values
    (v_test_a, v_org_a, 'w11-sql-test', 'W11 Exam', 1800, true);

  insert into public.testseries_questions (id, owner_org_id, question_type, body, options, correct_options, marks) values
    (v_q_a, v_org_a, 'mcq', 'Org A Question', '[{"id":"a","text":"1"},{"id":"b","text":"2"}]'::jsonb, '["a"]'::jsonb, 2),
    (v_q_b, v_org_b, 'mcq', 'Org B Question', '[{"id":"a","text":"1"},{"id":"b","text":"2"}]'::jsonb, '["a"]'::jsonb, 2);

  insert into public.test_questions (test_id, question_id, sort_order) values
    (v_test_a, v_q_a, 1);

  insert into campus.assignments (id, org_id, batch_id, test_id, subject_id, academic_year_id, semester_id, title, opens_at, closes_at, status)
  values (v_assign_a, v_org_a, v_batch_a, v_test_a, v_subj_a, v_year_a, v_sem_a, 'W11 Midsem', now() - interval '1 hour', now() + interval '1 hour', 'published');

  insert into public.test_attempts (id, user_id, test_id, org_id, assignment_id, status, started_at, expires_at, total_questions, total_marks)
  values (v_att_a, v_stu_a, v_test_a, v_org_a, v_assign_a, 'in_progress', now() - interval '10 min', now() + interval '20 min', 1, 2);

  insert into public.test_attempt_questions (attempt_id, question_id, sort_order, question_type, body, marks)
  values (v_att_a, v_q_a, 1, 'mcq', 'Org A Question', 2);

  -- 1. Valid CO + PO mapping
  insert into campus.course_outcomes (org_id, subject_id, code, description, target_percent, po_mappings, created_by)
  values (v_org_a, v_subj_a, 'CO1', 'Analyze asymptotic complexity', 65, '{"PO1":3,"PO2":2}'::jsonb, v_fac_a)
  returning id into v_co_a;

  -- Invalid PO level (> 3) must fail
  v_failed := false;
  begin
    insert into campus.course_outcomes (org_id, subject_id, code, po_mappings)
    values (v_org_a, v_subj_a, 'CO_BAD', '{"PO1":5}'::jsonb);
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'po_mappings value > 3 must fail';

  -- Cross-org subject FK must fail
  v_failed := false;
  begin
    insert into campus.course_outcomes (org_id, subject_id, code)
    values (v_org_a, v_subj_b, 'CO_XORG');
  exception when foreign_key_violation then
    v_failed := true;
  end;
  assert v_failed, 'Cross-org subject_id on course_outcomes must fail';

  -- 2. Valid question_co_mapping + cross-org trigger guard
  insert into campus.question_co_mappings (org_id, question_id, co_id, weight)
  values (v_org_a, v_q_a, v_co_a, 1.5);

  v_failed := false;
  begin
    insert into campus.question_co_mappings (org_id, question_id, co_id, weight)
    values (v_org_a, v_q_b, v_co_a, 1.0);
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'Mapping another org unshared question to CO must fail';

  -- 3. CIA scheme validation
  insert into campus.cia_schemes (org_id, subject_id, academic_year_id, semester_id, name, components, created_by)
  values (
    v_org_a, v_subj_a, v_year_a, v_sem_a, 'Standard CIA',
    jsonb_build_array(
      jsonb_build_object('label', 'Midsem', 'assignmentIds', jsonb_build_array(v_assign_a), 'weightPercent', 60, 'maxMarks', 50),
      jsonb_build_object('label', 'Lab', 'assignmentIds', jsonb_build_array(), 'weightPercent', 40, 'maxMarks', 25)
    ),
    v_fac_a
  )
  returning id into v_cia_a;

  v_failed := false;
  begin
    insert into campus.cia_schemes (org_id, subject_id, name, components)
    values (v_org_a, v_subj_a, 'Bad CIA', '[{"label":"X","assignmentIds":[],"weightPercent":120,"maxMarks":10}]'::jsonb);
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'CIA component weightPercent > 100 must fail';

  -- 4. Remedial plan + cross-org student guard
  insert into campus.remedial_plans (org_id, title, subject_id, source_assignment_id, student_ids, reason, status, created_by)
  values (v_org_a, 'Graphs Booster', v_subj_a, v_assign_a, array[v_stu_a], 'Below 40% in Midsem', 'scheduled', v_fac_a)
  returning id into v_rem_a;

  v_failed := false;
  begin
    insert into campus.remedial_plans (org_id, title, student_ids, created_by)
    values (v_org_a, 'Cross-org leak', array[v_stu_b], v_fac_a);
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'Remedial plan with student from another org must fail';

  -- 5. Question response timings + snapshot question check
  insert into campus.question_response_timings (org_id, attempt_id, question_id, elapsed_seconds)
  values (v_org_a, v_att_a, v_q_a, 42.50);

  v_failed := false;
  begin
    insert into campus.question_response_timings (org_id, attempt_id, question_id, elapsed_seconds)
    values (v_org_a, v_att_a, v_q_b, 12.00);
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'Timing for question absent from attempt snapshot must fail';

  -- 6. Strict RLS tenant isolation check (as org B admin)
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin_b, 'role', 'authenticated')::text, true);

  select count(*) into v_cnt from campus.course_outcomes where id = v_co_a;
  assert v_cnt = 0, 'Org B admin must not see Org A course_outcomes';

  select count(*) into v_cnt from campus.question_co_mappings where co_id = v_co_a;
  assert v_cnt = 0, 'Org B admin must not see Org A question_co_mappings';

  select count(*) into v_cnt from campus.cia_schemes where id = v_cia_a;
  assert v_cnt = 0, 'Org B admin must not see Org A cia_schemes';

  select count(*) into v_cnt from campus.remedial_plans where id = v_rem_a;
  assert v_cnt = 0, 'Org B admin must not see Org A remedial_plans';

  select count(*) into v_cnt from campus.question_response_timings where attempt_id = v_att_a;
  assert v_cnt = 0, 'Org B admin must not see Org A question_response_timings';

  -- Student A can read own timing row and update elapsed_seconds while in_progress
  perform set_config('request.jwt.claims', json_build_object('sub', v_stu_a, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from campus.question_response_timings where attempt_id = v_att_a;
  assert v_cnt = 1, 'Student A must see own timing row';

  update campus.question_response_timings set elapsed_seconds = 55.25 where attempt_id = v_att_a and question_id = v_q_a;
  assert found, 'Student A must be able to update own in_progress timing';

  -- Student A must NOT read staff course_outcomes or remedial_plans
  select count(*) into v_cnt from campus.course_outcomes where id = v_co_a;
  assert v_cnt = 0, 'Student must not read staff course_outcomes';

  select count(*) into v_cnt from campus.remedial_plans where id = v_rem_a;
  assert v_cnt = 0, 'Student must not read staff remedial_plans';

  reset role;
  raise notice 'W11 SQL verification PASSED';
end $$;

rollback;
