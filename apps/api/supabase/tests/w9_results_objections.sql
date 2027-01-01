-- =============================================================================
-- W9 SQL verification test: Results, Grade Scales, SGPA/CGPA, Marksheets,
-- Result History, Publications, Answer Keys, Immutable Amendments, Objections,
-- and Re-evaluation Requests.
-- Run against disposable local PG17 DB (lh_w9) ONLY. Rolls back all test data.
-- =============================================================================

begin;

do $$
declare
  v_org_a       uuid := '11111111-9999-4000-8000-000000000001';
  v_org_b       uuid := '11111111-9999-4000-8000-000000000002';
  v_year_a      uuid := '11111111-9999-4000-8000-000000000010';
  v_sem_a       uuid := '11111111-9999-4000-8000-000000000011';
  v_dept_a      uuid := '11111111-9999-4000-8000-000000000012';
  v_subj_a      uuid := '11111111-9999-4000-8000-000000000013';
  v_batch_a     uuid := '11111111-9999-4000-8000-000000000020';
  v_test_a      uuid := '11111111-9999-4000-8000-000000000030';
  v_q_1         uuid := '11111111-9999-4000-8000-000000000031';
  v_assign_a    uuid := '11111111-9999-4000-8000-000000000040';
  v_attempt_1   uuid := '11111111-9999-4000-8000-000000000050';
  v_attempt_2   uuid := '11111111-9999-4000-8000-000000000051';
  v_ctrl_a      uuid := '11111111-9999-4000-8000-000000000101';
  v_stu_1       uuid := '11111111-9999-4000-8000-000000000102';
  v_stu_2       uuid := '11111111-9999-4000-8000-000000000103';
  v_admin_b     uuid := '11111111-9999-4000-8000-000000000201';
  v_scale_id    uuid;
  v_rec_1       uuid;
  v_rec_2       uuid;
  v_hist_id     uuid;
  v_amend_id    uuid;
  v_obj_id      uuid;
  v_reeval_id   uuid;
  v_cnt         integer;
  v_failed      boolean;
begin
  -- Seed users
  insert into auth.users (id, email, email_confirmed_at) values
    (v_ctrl_a,  'w9.ctrl@a.test',  now()),
    (v_stu_1,   'w9.stu1@a.test',  now()),
    (v_stu_2,   'w9.stu2@a.test',  now()),
    (v_admin_b, 'w9.admin@b.test', now());

  insert into public.users (id, email, full_name) values
    (v_ctrl_a,  'w9.ctrl@a.test',  'W9 Controller'),
    (v_stu_1,   'w9.stu1@a.test',  'W9 Student 1'),
    (v_stu_2,   'w9.stu2@a.test',  'W9 Student 2'),
    (v_admin_b, 'w9.admin@b.test', 'W9 Admin B');

  -- Seed orgs, memberships, academic structure, test, question, assignment, attempts
  insert into campus.organizations (id, slug, name) values
    (v_org_a, 'w9-sql-org-a', 'W9 Org A'),
    (v_org_b, 'w9-sql-org-b', 'W9 Org B');

  insert into campus.org_memberships (org_id, user_id, role, status, roll_number) values
    (v_org_a, v_ctrl_a,  'admin',   'active', null),
    (v_org_a, v_stu_1,   'student', 'active', 'W9-001'),
    (v_org_a, v_stu_2,   'student', 'active', 'W9-002'),
    (v_org_b, v_admin_b, 'admin',   'active', null);

  insert into campus.academic_years (id, org_id, name, starts_on, ends_on, is_current, status) values
    (v_year_a, v_org_a, '2026-27', date '2026-07-01', date '2027-06-30', true, 'active');

  insert into campus.semesters (id, org_id, academic_year_id, number, label, starts_on, ends_on, status) values
    (v_sem_a, v_org_a, v_year_a, 1, 'Semester 1', date '2026-07-01', date '2026-12-31', 'active');

  insert into campus.departments (id, org_id, name, code) values
    (v_dept_a, v_org_a, 'Computer Science', 'CSE');

  insert into campus.subjects (id, org_id, department_id, code, name, credits) values
    (v_subj_a, v_org_a, v_dept_a, 'CS101', 'Algorithms', 4);

  insert into campus.batches (id, org_id, department_id, academic_year_id, name) values
    (v_batch_a, v_org_a, v_dept_a, v_year_a, 'W9 Batch 2026');

  insert into campus.batch_members (batch_id, org_id, user_id) values
    (v_batch_a, v_org_a, v_stu_1),
    (v_batch_a, v_org_a, v_stu_2);

  insert into public.tests (id, owner_org_id, slug, title, duration_seconds, is_published) values
    (v_test_a, v_org_a, 'w9-sql-paper', 'W9 Algorithms Midsem', 3600, true);

  insert into public.testseries_questions (id, owner_org_id, question_type, body, options, correct_options, marks, negative_marks) values
    (v_q_1, v_org_a, 'mcq', 'What is O(n log n)?', '[{"id":"a","text":"Merge sort"},{"id":"b","text":"Linear"}]'::jsonb, '["a"]'::jsonb, 4, 1);

  insert into campus.assignments (
    id, org_id, batch_id, test_id, title, opens_at, closes_at, status,
    academic_year_id, semester_id, subject_id, department_id, passing_marks
  ) values (
    v_assign_a, v_org_a, v_batch_a, v_test_a, 'W9 Midsem',
    now() - interval '2 days', now() - interval '1 day', 'published',
    v_year_a, v_sem_a, v_subj_a, v_dept_a, 1
  );

  insert into public.test_attempts (
    id, user_id, test_id, assignment_id, org_id, status, started_at, expires_at, submitted_at,
    answers, score, correct_count, total_questions, total_marks
  ) values
    (v_attempt_1, v_stu_1, v_test_a, v_assign_a, v_org_a, 'completed',
     now() - interval '2 days', now() - interval '47 hours', now() - interval '47 hours 30 minutes',
     jsonb_build_array(jsonb_build_object('question_id', v_q_1, 'status', 'answered', 'selected_options', jsonb_build_array('a'))),
     4, 1, 1, 4),
    (v_attempt_2, v_stu_2, v_test_a, v_assign_a, v_org_a, 'completed',
     now() - interval '2 days', now() - interval '47 hours', now() - interval '47 hours 30 minutes',
     jsonb_build_array(jsonb_build_object('question_id', v_q_1, 'status', 'answered', 'selected_options', jsonb_build_array('b'))),
     0, 0, 1, 4);

  insert into public.test_attempt_questions (
    attempt_id, question_id, sort_order, question_type, body, options, correct_options, marks, negative_marks
  ) values (
    v_attempt_1, v_q_1, 0, 'mcq', 'What is O(n log n)?',
    '[{"id":"a","text":"Merge sort"},{"id":"b","text":"Linear"}]'::jsonb, '["a"]'::jsonb, 4, 1
  );

  -- 1. Validate grade scale creation + band validation + single default constraint
  insert into campus.grade_scales (org_id, name, is_default, bands) values (
    v_org_a, 'CBCS 10-Point', true,
    '[
      {"grade":"O","minPercent":90,"maxPercent":100,"gradePoint":10,"pass":true},
      {"grade":"A+","minPercent":80,"maxPercent":89.99,"gradePoint":9,"pass":true},
      {"grade":"F","minPercent":0,"maxPercent":39.99,"gradePoint":0,"pass":false}
    ]'::jsonb
  ) returning id into v_scale_id;

  v_failed := false;
  begin
    insert into campus.grade_scales (org_id, name, is_default, bands) values (
      v_org_a, 'Duplicate Default', true,
      '[{"grade":"P","minPercent":0,"maxPercent":100,"gradePoint":5,"pass":true}]'::jsonb
    );
  exception when unique_violation then
    v_failed := true;
  end;
  assert v_failed, 'Expected partial unique index to reject second default grade scale in org';

  v_failed := false;
  begin
    insert into campus.grade_scales (org_id, name, is_default, bands) values (
      v_org_a, 'Bad Bands', false,
      '[{"grade":"X","minPercent":80,"maxPercent":60,"gradePoint":5,"pass":true}]'::jsonb
    );
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'Expected valid_grade_bands to reject minPercent > maxPercent';

  -- 2. Result records: withheld_reason check + student RLS isolation
  v_failed := false;
  begin
    insert into campus.result_records (
      org_id, assignment_id, student_id, withheld
    ) values (v_org_a, v_assign_a, v_stu_1, true);
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'Expected withheld record without reason to fail check constraint';

  insert into campus.result_records (
    org_id, assignment_id, student_id, academic_year_id, semester_id, subject_id, batch_id,
    attempt_id, grade_scale_id, final_marks, total_marks, max_marks, percent,
    letter_grade, grade_point, credits, passed, published_at, withheld
  ) values (
    v_org_a, v_assign_a, v_stu_1, v_year_a, v_sem_a, v_subj_a, v_batch_a,
    v_attempt_1, v_scale_id, 4, 4, 4, 100,
    'O', 10, 4, true, now(), false
  ) returning id into v_rec_1;

  insert into campus.result_records (
    org_id, assignment_id, student_id, academic_year_id, semester_id, subject_id, batch_id,
    attempt_id, grade_scale_id, final_marks, total_marks, max_marks, percent,
    letter_grade, grade_point, credits, passed, is_backlog, published_at, withheld, withheld_reason
  ) values (
    v_org_a, v_assign_a, v_stu_2, v_year_a, v_sem_a, v_subj_a, v_batch_a,
    v_attempt_2, v_scale_id, 0, 0, 4, 0,
    'F', 0, 4, false, true, now(), true, 'Unfair means review'
  ) returning id into v_rec_2;

  insert into campus.semester_summaries (
    org_id, student_id, academic_year_id, semester_id, total_credits, earned_credits, sgpa, cgpa, backlogs, status
  ) values
    (v_org_a, v_stu_1, v_year_a, v_sem_a, 4, 4, 10, 10, 0, 'pass'),
    (v_org_a, v_stu_2, v_year_a, v_sem_a, 4, 0, null, null, 1, 'withheld');

  -- 3. Immutable result_history ledger blocks UPDATE/DELETE
  insert into campus.result_history (
    org_id, result_record_id, assignment_id, student_id, version, event_type, snapshot, actor_id
  ) values (
    v_org_a, v_rec_1, v_assign_a, v_stu_1, 1, 'compute', '{"total":4}'::jsonb, v_ctrl_a
  ) returning id into v_hist_id;

  v_failed := false;
  begin
    update campus.result_history set reason = 'tamper' where id = v_hist_id;
  exception when restrict_violation then
    v_failed := true;
  end;
  assert v_failed, 'Expected result_history UPDATE to be blocked by block_mutation()';

  v_failed := false;
  begin
    delete from campus.result_history where id = v_hist_id;
  exception when restrict_violation then
    v_failed := true;
  end;
  assert v_failed, 'Expected result_history DELETE to be blocked by block_mutation()';

  -- 4. Immutable answer_key_amendments blocks UPDATE/DELETE
  insert into campus.answer_key_amendments (
    org_id, assignment_id, question_id, action, amended_key, reason, approved_by
  ) values (
    v_org_a, v_assign_a, v_q_1, 'correct_key', '{"correct_options":["b"]}'::jsonb,
    'Expert panel corrected key', v_ctrl_a
  ) returning id into v_amend_id;

  v_failed := false;
  begin
    update campus.answer_key_amendments set reason = 'overwrite' where id = v_amend_id;
  exception when restrict_violation then
    v_failed := true;
  end;
  assert v_failed, 'Expected answer_key_amendments UPDATE to be blocked';

  -- 5. XSS guard on question_objections.evidence_url
  v_failed := false;
  begin
    insert into campus.question_objections (
      org_id, assignment_id, question_id, student_id, claim_text, evidence_url
    ) values (
      v_org_a, v_assign_a, v_q_1, v_stu_1, 'Option B looks right too', 'javascript:alert(1)'
    );
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'Expected javascript: evidence_url to be rejected';

  -- 6. RLS check: Student 1 sees own published result & summary, NOT student 2, NOT amendments before key release
  perform set_config('request.jwt.claims', json_build_object('sub', v_stu_1, 'role', 'authenticated')::text, true);
  perform set_config('app.campus_api', 'on', true); -- students act through the Campus API
  set local role authenticated;

  select count(*) into v_cnt from campus.result_records;
  assert v_cnt = 1, format('Student 1 should see 1 own published result, got %s', v_cnt);

  select count(*) into v_cnt from campus.result_history;
  assert v_cnt = 0, format('Student 1 must not read result_history, got %s', v_cnt);

  select count(*) into v_cnt from campus.semester_summaries;
  assert v_cnt = 1, format('Student 1 should see 1 own released semester summary, got %s', v_cnt);

  select count(*) into v_cnt from campus.answer_key_amendments;
  assert v_cnt = 0, format('Student 1 must not see amendments before key release, got %s', v_cnt);

  -- Cannot submit objection before key release
  v_failed := false;
  begin
    insert into campus.question_objections (
      org_id, assignment_id, attempt_id, question_id, student_id, claim_text
    ) values (v_org_a, v_assign_a, v_attempt_1, v_q_1, v_stu_1, 'Premature objection test');
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'Student 1 must not submit objection before key release';

  reset role;

  -- 7. Student 2 with withheld result sees 0 result_records and 0 semester_summaries
  perform set_config('request.jwt.claims', json_build_object('sub', v_stu_2, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into v_cnt from campus.result_records;
  assert v_cnt = 0, format('Withheld student 2 must see 0 result_records, got %s', v_cnt);

  select count(*) into v_cnt from campus.semester_summaries;
  assert v_cnt = 0, format('Withheld student 2 must see 0 semester_summaries, got %s', v_cnt);

  reset role;

  -- 8. Release provisional key with future objection deadline; verify student 1 sees amendments & can object/reeval
  insert into campus.answer_key_releases (
    org_id, assignment_id, kind, released_at, released_by, objection_deadline, notes
  ) values (
    v_org_a, v_assign_a, 'provisional', now() - interval '1 minute', v_ctrl_a, now() + interval '2 days', 'Provisional key'
  );

  perform set_config('request.jwt.claims', json_build_object('sub', v_stu_1, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into v_cnt from campus.answer_key_releases;
  assert v_cnt = 1, format('Student 1 should see released provisional key, got %s', v_cnt);

  select count(*) into v_cnt from campus.answer_key_amendments;
  assert v_cnt = 1, format('Student 1 should see amendments after key release, got %s', v_cnt);

  insert into campus.question_objections (
    org_id, assignment_id, attempt_id, question_id, student_id, claim_text, evidence_url
  ) values (
    v_org_a, v_assign_a, v_attempt_1, v_q_1, v_stu_1, 'Both options satisfy bound', 'https://example.edu/ref'
  ) returning id into v_obj_id;

  insert into campus.reevaluation_requests (
    org_id, assignment_id, attempt_id, student_id, question_id, reason
  ) values (
    v_org_a, v_assign_a, v_attempt_1, v_stu_1, v_q_1, 'Please verify step marking'
  ) returning id into v_reeval_id;

  -- Student 1 cannot forge staff approval or submit reeval for student 2's attempt
  v_failed := false;
  begin
    insert into campus.reevaluation_requests (
      org_id, assignment_id, attempt_id, student_id, question_id, reason
    ) values (v_org_a, v_assign_a, v_attempt_2, v_stu_1, v_q_1, 'Trying another student attempt');
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'Student 1 must not request reevaluation for another student attempt';

  reset role;

  -- 9. Cross-org tenant isolation: Admin B sees 0 rows in Org A
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin_b, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into v_cnt from campus.grade_scales where org_id = v_org_a;
  assert v_cnt = 0, 'Org B admin must not read Org A grade_scales';
  select count(*) into v_cnt from campus.result_records where org_id = v_org_a;
  assert v_cnt = 0, 'Org B admin must not read Org A result_records';
  select count(*) into v_cnt from campus.result_history where org_id = v_org_a;
  assert v_cnt = 0, 'Org B admin must not read Org A result_history';
  select count(*) into v_cnt from campus.semester_summaries where org_id = v_org_a;
  assert v_cnt = 0, 'Org B admin must not read Org A semester_summaries';
  select count(*) into v_cnt from campus.answer_key_releases where org_id = v_org_a;
  assert v_cnt = 0, 'Org B admin must not read Org A answer_key_releases';
  select count(*) into v_cnt from campus.answer_key_amendments where org_id = v_org_a;
  assert v_cnt = 0, 'Org B admin must not read Org A answer_key_amendments';
  select count(*) into v_cnt from campus.question_objections where org_id = v_org_a;
  assert v_cnt = 0, 'Org B admin must not read Org A question_objections';
  select count(*) into v_cnt from campus.reevaluation_requests where org_id = v_org_a;
  assert v_cnt = 0, 'Org B admin must not read Org A reevaluation_requests';

  reset role;

  -- 10. Verify S1 snapshot remained untouched
  select count(*) into v_cnt
    from public.test_attempt_questions
   where attempt_id = v_attempt_1
     and question_id = v_q_1
     and correct_options = '["a"]'::jsonb;
  assert v_cnt = 1, 'S1 test_attempt_questions snapshot must stay completely intact';

  raise notice 'W9 SQL verification passed cleanly (obj=%, reeval=%).', v_obj_id, v_reeval_id;
end $$;

rollback;
