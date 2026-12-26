-- =============================================================================
-- W8 SQL verification test: Evaluation, Rubrics, Multi-Evaluator, Moderation,
-- Grade Lock, Immutable Adjustments, Peer Reviews (no self-review), Scorecards.
-- Run against disposable local PG17 DB (lh_w8) ONLY. Rolls back all test data.
-- =============================================================================

begin;

do $$
declare
  v_org_a       uuid := '11111111-8888-4000-8000-000000000001';
  v_org_b       uuid := '11111111-8888-4000-8000-000000000002';
  v_batch_a     uuid := '11111111-8888-4000-8000-000000000020';
  v_test_a      uuid := '11111111-8888-4000-8000-000000000030';
  v_q_a         uuid := '11111111-8888-4000-8000-000000000031';
  v_assign_a    uuid := '11111111-8888-4000-8000-000000000040';
  v_attempt_1   uuid := '11111111-8888-4000-8000-000000000050';
  v_ctrl_a      uuid := '11111111-8888-4000-8000-000000000101';
  v_eval_1      uuid := '11111111-8888-4000-8000-000000000102';
  v_eval_2      uuid := '11111111-8888-4000-8000-000000000103';
  v_stu_1       uuid := '11111111-8888-4000-8000-000000000104';
  v_stu_2       uuid := '11111111-8888-4000-8000-000000000105';
  v_admin_b     uuid := '11111111-8888-4000-8000-000000000201';
  v_rubric_a    uuid;
  v_score_id    uuid;
  v_adj_id      uuid;
  v_card_id     uuid;
  v_cnt         integer;
  v_failed      boolean;
begin
  -- Seed users
  insert into auth.users (id, email, email_confirmed_at) values
    (v_ctrl_a,  'w8.ctrl@a.test',  now()),
    (v_eval_1,  'w8.eval1@a.test', now()),
    (v_eval_2,  'w8.eval2@a.test', now()),
    (v_stu_1,   'w8.stu1@a.test',  now()),
    (v_stu_2,   'w8.stu2@a.test',  now()),
    (v_admin_b, 'w8.admin@b.test', now());

  insert into public.users (id, email, full_name) values
    (v_ctrl_a,  'w8.ctrl@a.test',  'W8 Controller'),
    (v_eval_1,  'w8.eval1@a.test', 'W8 Evaluator 1'),
    (v_eval_2,  'w8.eval2@a.test', 'W8 Evaluator 2'),
    (v_stu_1,   'w8.stu1@a.test',  'W8 Student 1'),
    (v_stu_2,   'w8.stu2@a.test',  'W8 Student 2'),
    (v_admin_b, 'w8.admin@b.test', 'W8 Admin B');

  insert into campus.organizations (id, slug, name) values
    (v_org_a, 'w8-sql-org-a', 'W8 Org A'),
    (v_org_b, 'w8-sql-org-b', 'W8 Org B');

  insert into campus.org_memberships (org_id, user_id, role, status, roll_number) values
    (v_org_a, v_ctrl_a,  'exam_controller', 'active', null),
    (v_org_a, v_eval_1,  'evaluator',       'active', null),
    (v_org_a, v_eval_2,  'evaluator',       'active', null),
    (v_org_a, v_stu_1,   'student',         'active', 'W8-01'),
    (v_org_a, v_stu_2,   'student',         'active', 'W8-02'),
    (v_org_b, v_admin_b, 'admin',           'active', null);

  insert into campus.batches (id, org_id, name) values (v_batch_a, v_org_a, 'W8 Batch');
  insert into campus.batch_members (batch_id, org_id, user_id) values
    (v_batch_a, v_org_a, v_stu_1),
    (v_batch_a, v_org_a, v_stu_2);

  insert into public.tests (id, owner_org_id, slug, title, duration_seconds, is_published)
  values (v_test_a, v_org_a, 'w8-sql-test', 'W8 Test', 3600, true);

  insert into public.testseries_questions (id, owner_org_id, question_type, body, marks)
  values (v_q_a, v_org_a, 'descriptive', 'Explain CAP theorem trade-offs.', 20);

  insert into campus.assignments (id, org_id, batch_id, test_id, title, opens_at, closes_at, status)
  values (v_assign_a, v_org_a, v_batch_a, v_test_a, 'W8 Assignment', now() - interval '1 hour', now() + interval '2 hours', 'published');

  insert into public.test_attempts
    (id, user_id, test_id, org_id, assignment_id, status, started_at, expires_at, submitted_at, submit_reason, total_questions, total_marks)
  values
    (v_attempt_1, v_stu_1, v_test_a, v_org_a, v_assign_a, 'completed', now() - interval '50 minutes', now() + interval '10 minutes', now() - interval '10 minutes', 'manual', 1, 20);

  -- 1. Rubric validation: reject malformed criteria, accept valid criteria
  v_failed := false;
  begin
    insert into campus.rubrics (org_id, name, kind, criteria, total_marks)
    values (v_org_a, 'Bad Rubric', 'descriptive', '[]'::jsonb, 10);
  exception when check_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'Expected check_violation for empty rubric criteria';
  end if;

  insert into campus.rubrics (org_id, name, kind, criteria, total_marks, created_by, generator_source)
  values (
    v_org_a,
    'Descriptive CAP Rubric',
    'descriptive',
    '[{"id":"c1","title":"Accuracy","maxMarks":10,"levels":[{"label":"Exemplary","score":10,"descriptor":"Full"},{"label":"Low","score":2,"descriptor":"Partial"}]},{"id":"c2","title":"Clarity","maxMarks":10,"levels":[{"label":"Exemplary","score":10,"descriptor":"Clear"}]}]'::jsonb,
    20,
    v_ctrl_a,
    'deterministic_template'
  )
  returning id into v_rubric_a;

  -- 2. Eval policy + multi-evaluator distinct pass check
  insert into campus.assignment_eval_policies (assignment_id, org_id, enforce_blind, evaluators_required, variance_threshold, rubric_id)
  values (v_assign_a, v_org_a, true, 2, 4, v_rubric_a);

  insert into campus.evaluator_assignments (org_id, assignment_id, evaluator_id, attempt_id, pass_number)
  values (v_org_a, v_assign_a, v_eval_1, v_attempt_1, 1);

  -- Same evaluator cannot hold pass 2 for the same attempt
  v_failed := false;
  begin
    insert into campus.evaluator_assignments (org_id, assignment_id, evaluator_id, attempt_id, pass_number)
    values (v_org_a, v_assign_a, v_eval_1, v_attempt_1, 2);
  exception when unique_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'Expected unique_violation when assigning same evaluator to pass 1 and pass 2';
  end if;

  insert into campus.evaluator_assignments (org_id, assignment_id, evaluator_id, attempt_id, pass_number)
  values (v_org_a, v_assign_a, v_eval_2, v_attempt_1, 2);

  -- 3. Evaluation scores + immutable adjustment ledger
  insert into campus.evaluation_scores (org_id, assignment_id, attempt_id, question_id, evaluator_id, pass_number, marks, max_marks, status)
  values (v_org_a, v_assign_a, v_attempt_1, v_q_a, v_eval_1, 1, 12, 20, 'submitted')
  returning id into v_score_id;

  insert into campus.evaluation_adjustments (org_id, assignment_id, attempt_id, question_id, old_marks, new_marks, reason, actor_id, adjustment_kind)
  values (v_org_a, v_assign_a, v_attempt_1, v_q_a, 12, 14, 'Reconciled variance across passes', v_ctrl_a, 'reconciliation')
  returning id into v_adj_id;

  -- Adjustment rows are immutable
  v_failed := false;
  begin
    update campus.evaluation_adjustments set new_marks = 19 where id = v_adj_id;
  exception when restrict_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'Expected restrict_violation on UPDATE to evaluation_adjustments';
  end if;

  v_failed := false;
  begin
    delete from campus.evaluation_adjustments where id = v_adj_id;
  exception when restrict_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'Expected restrict_violation on DELETE from evaluation_adjustments';
  end if;

  -- 4. Peer review blocks self-review, allows peer
  v_failed := false;
  begin
    insert into campus.peer_review_assignments (org_id, assignment_id, submission_attempt_id, reviewer_user_id)
    values (v_org_a, v_assign_a, v_attempt_1, v_stu_1);
  exception when check_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'Expected check_violation blocking peer self-review';
  end if;

  insert into campus.peer_review_assignments (org_id, assignment_id, submission_attempt_id, reviewer_user_id, is_anonymous)
  values (v_org_a, v_assign_a, v_attempt_1, v_stu_2, true);

  -- 5. Scorecard + Grade lock blocks edits
  insert into campus.scorecards (org_id, assignment_id, student_id, kind, title, rubric_id, total_marks, awarded_marks, evaluator_id, status)
  values (v_org_a, v_assign_a, v_stu_1, 'viva', 'Final Viva', v_rubric_a, 20, 16, v_eval_1, 'approved')
  returning id into v_card_id;

  update campus.assignment_eval_policies
     set grade_locked = true, locked_by = v_ctrl_a, locked_at = now(), lock_reason = 'Board finalized'
   where assignment_id = v_assign_a;

  v_failed := false;
  begin
    update campus.evaluation_scores set marks = 18 where id = v_score_id;
  exception when restrict_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'Expected restrict_violation blocking score edits when grade_locked = true';
  end if;

  v_failed := false;
  begin
    update campus.scorecards set awarded_marks = 19 where id = v_card_id;
  exception when restrict_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'Expected restrict_violation blocking scorecard edits when grade_locked = true';
  end if;

  -- Unlock without reason must fail
  v_failed := false;
  begin
    update campus.assignment_eval_policies set grade_locked = false, unlock_reason = 'no' where assignment_id = v_assign_a;
  exception when check_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'Expected check_violation when unlocking without valid reason';
  end if;

  -- Unlock with valid reason succeeds
  update campus.assignment_eval_policies
     set grade_locked = false, unlocked_by = v_ctrl_a, unlock_reason = 'Re-evaluation approved by senate'
   where assignment_id = v_assign_a;

  -- 6. Cross-org RLS isolation check as org B admin
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin_b, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into v_cnt from campus.rubrics where org_id = v_org_a;
  if v_cnt <> 0 then raise exception 'RLS leak on campus.rubrics'; end if;

  select count(*) into v_cnt from campus.evaluation_scores where org_id = v_org_a;
  if v_cnt <> 0 then raise exception 'RLS leak on campus.evaluation_scores'; end if;

  select count(*) into v_cnt from campus.evaluation_adjustments where org_id = v_org_a;
  if v_cnt <> 0 then raise exception 'RLS leak on campus.evaluation_adjustments'; end if;

  -- Student cannot read evaluation_scores or draft scorecards
  perform set_config('request.jwt.claims', json_build_object('sub', v_stu_1, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from campus.evaluation_scores where attempt_id = v_attempt_1;
  if v_cnt <> 0 then raise exception 'RLS leak: student should not read evaluation_scores'; end if;

  select count(*) into v_cnt from campus.scorecards where id = v_card_id;
  if v_cnt <> 1 then raise exception 'Expected student to read own approved scorecard'; end if;

  raise notice 'W8 SQL verification PASSED.';
end;
$$;

rollback;
