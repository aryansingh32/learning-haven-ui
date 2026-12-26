-- =============================================================================
-- W10 SQL verification test: Exam Security Telemetry, Unified Incidents,
-- Appeals, Invigilator Actions, Proctor Chat, Delivery Modes, Similarity & RLS.
-- Run against disposable local PG17 DB (lh_w10) ONLY. Always rolls back.
-- =============================================================================

begin;

do $$
declare
  v_org_a      uuid := '11111111-1010-4000-8000-000000000001';
  v_org_b      uuid := '11111111-1010-4000-8000-000000000002';
  v_batch_a    uuid := '11111111-1010-4000-8000-000000000020';
  v_test_a     uuid := '11111111-1010-4000-8000-000000000030';
  v_q1         uuid := '11111111-1010-4000-8000-000000000035';
  v_assign_a   uuid := '11111111-1010-4000-8000-000000000040';
  v_assign_b   uuid := '11111111-1010-4000-8000-000000000041';
  v_attempt_1  uuid := '11111111-1010-4000-8000-000000000050';
  v_attempt_2  uuid := '11111111-1010-4000-8000-000000000051';
  v_invig_a    uuid := '11111111-1010-4000-8000-000000000101';
  v_stu_1      uuid := '11111111-1010-4000-8000-000000000102';
  v_stu_2      uuid := '11111111-1010-4000-8000-000000000103';
  v_admin_b    uuid := '11111111-1010-4000-8000-000000000201';
  v_inc_open   uuid;
  v_inc_warn   uuid;
  v_inc_fp     uuid;
  v_hist_id    uuid;
  v_act_id     uuid;
  v_job_id     uuid;
  v_pair_id    uuid;
  v_rev_id     uuid;
  v_cnt        integer;
  v_failed     boolean;
begin
  -- Seed users
  insert into auth.users (id, email, email_confirmed_at) values
    (v_invig_a, 'w10.invig@a.test', now()),
    (v_stu_1,   'w10.stu1@a.test',  now()),
    (v_stu_2,   'w10.stu2@a.test',  now()),
    (v_admin_b, 'w10.admin@b.test', now());

  insert into public.users (id, email, full_name) values
    (v_invig_a, 'w10.invig@a.test', 'W10 Invigilator'),
    (v_stu_1,   'w10.stu1@a.test',  'W10 Student 1'),
    (v_stu_2,   'w10.stu2@a.test',  'W10 Student 2'),
    (v_admin_b, 'w10.admin@b.test', 'W10 Admin B');

  insert into campus.organizations (id, slug, name) values
    (v_org_a, 'w10-sql-org-a', 'W10 Org A'),
    (v_org_b, 'w10-sql-org-b', 'W10 Org B');

  insert into campus.org_memberships (org_id, user_id, role, status, roll_number) values
    (v_org_a, v_invig_a, 'faculty', 'active', null),
    (v_org_a, v_stu_1,   'student', 'active', 'W10-001'),
    (v_org_a, v_stu_2,   'student', 'active', 'W10-002'),
    (v_org_b, v_admin_b, 'admin',   'active', null);

  insert into campus.batches (id, org_id, name) values
    (v_batch_a, v_org_a, 'W10 Batch 2026');

  insert into campus.batch_members (batch_id, org_id, user_id) values
    (v_batch_a, v_org_a, v_stu_1),
    (v_batch_a, v_org_a, v_stu_2);

  insert into public.tests (id, owner_org_id, slug, title, duration_seconds, is_published)
  values (v_test_a, v_org_a, 'w10-sql-test', 'W10 Security Test', 3600, true);

  insert into public.testseries_questions (id, owner_org_id, question_type, body, marks, starter_code)
  values (v_q1, v_org_a, 'coding', 'Implement twoSum', 10, '{"javascript":"function twoSum(nums, target) {}"}'::jsonb);

  insert into campus.assignments (id, org_id, batch_id, test_id, title, opens_at, closes_at, status)
  values
    (v_assign_a, v_org_a, v_batch_a, v_test_a, 'W10 Midterm', now() - interval '1 hour', now() + interval '2 hours', 'published'),
    (v_assign_b, v_org_a, v_batch_a, v_test_a, 'W10 Other',   now() + interval '1 day',  now() + interval '1 day 2 hours', 'published');

  insert into public.test_attempts (id, user_id, test_id, org_id, assignment_id, status, started_at, expires_at, total_questions, total_marks)
  values
    (v_attempt_1, v_stu_1, v_test_a, v_org_a, v_assign_a, 'in_progress', now() - interval '30 minutes', now() + interval '30 minutes', 5, 50),
    (v_attempt_2, v_stu_2, v_test_a, v_org_a, v_assign_a, 'in_progress', now() - interval '30 minutes', now() + interval '30 minutes', 5, 50);

  -- 1. Auto incident code generation & cross-student mismatch guard
  insert into campus.incidents (org_id, incident_code, assignment_id, attempt_id, student_id, category, severity, risk_score, confidence, source, review_status)
  values (v_org_a, '', v_assign_a, v_attempt_1, v_stu_1, 'tab_switch', 'low', 12.5, 40, 'browser', 'open')
  returning id into v_inc_open;
  assert exists (select 1 from campus.incidents where id = v_inc_open and incident_code = 'INC-0001'), 'incident_code should auto-generate INC-0001';

  insert into campus.incidents (org_id, incident_code, assignment_id, attempt_id, student_id, category, severity, risk_score, confidence, source, review_status, decision_note, student_notified_at)
  values (v_org_a, '', v_assign_a, v_attempt_1, v_stu_1, 'code_similarity', 'review_required', 48.0, 75, 'similarity', 'warning_issued', 'Please review policy.', now())
  returning id into v_inc_warn;

  insert into campus.incidents (org_id, incident_code, assignment_id, attempt_id, student_id, category, severity, risk_score, confidence, source, review_status, false_positive_reason)
  values (v_org_a, '', v_assign_a, v_attempt_1, v_stu_1, 'multiple_screens', 'low', 14.0, 50, 'browser', 'dismissed_false_positive', 'External display disconnected before start')
  returning id into v_inc_fp;

  -- Wrong student vs attempt must fail
  v_failed := false;
  begin
    insert into campus.incidents (org_id, incident_code, assignment_id, attempt_id, student_id, category, severity, source)
    values (v_org_a, '', v_assign_a, v_attempt_1, v_stu_2, 'tab_switch', 'low', 'browser');
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'Incident with mismatched student_id and attempt owner must fail';

  -- Wrong assignment vs attempt must fail
  v_failed := false;
  begin
    insert into campus.incidents (org_id, incident_code, assignment_id, attempt_id, student_id, category, severity, source)
    values (v_org_a, '', v_assign_b, v_attempt_1, v_stu_1, 'tab_switch', 'low', 'browser');
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'Incident with mismatched assignment_id and attempt assignment must fail';

  -- 2. Immutable incident_history
  insert into campus.incident_history (org_id, incident_id, from_status, to_status, action, actor_id, note)
  values (v_org_a, v_inc_open, null, 'open', 'created', v_invig_a, 'Initial signal logged')
  returning id into v_hist_id;

  v_failed := false;
  begin
    update campus.incident_history set note = 'tampered' where id = v_hist_id;
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'incident_history must be immutable against UPDATE';

  v_failed := false;
  begin
    delete from campus.incident_history where id = v_hist_id;
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'incident_history must be immutable against DELETE';

  -- 3. Immutable invigilator_actions & proctor_messages
  insert into campus.invigilator_actions (org_id, assignment_id, attempt_id, actor_id, action, message)
  values (v_org_a, v_assign_a, v_attempt_1, v_invig_a, 'note', 'Internal observation only — do not expose')
  returning id into v_act_id;

  v_failed := false;
  begin
    delete from campus.invigilator_actions where id = v_act_id;
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'invigilator_actions must be immutable';

  insert into campus.proctor_messages (org_id, assignment_id, attempt_id, sender_id, sender_role, body)
  values
    (v_org_a, v_assign_a, v_attempt_1, v_invig_a, 'invigilator', 'Please keep your camera centered.'),
    (v_org_a, v_assign_a, v_attempt_2, v_invig_a, 'invigilator', 'Student 2 message.');

  -- 4. Delivery mode & disclosure settings
  insert into campus.assignment_security_settings (assignment_id, org_id, delivery_mode, webcam_disclosure_text, screen_disclosure_text)
  values (v_assign_a, v_org_a, 'seb_pending_ext', 'Snapshots disclosed for human review.', 'Browser screen-share permission requested.');

  -- 5. Cross-org invigilator allocation must fail
  v_failed := false;
  begin
    insert into campus.invigilator_allocations (org_id, assignment_id, invigilator_id, student_id)
    values (v_org_a, v_assign_a, v_admin_b, v_stu_1);
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'Cross-org invigilator allocation must fail';

  -- 6. Similarity jobs & pairs (staff-only) + self-pair rejected
  insert into campus.similarity_jobs (org_id, assignment_id, compare_scope, kind, status, pairs_flagged, requested_by)
  values (v_org_a, v_assign_a, 'within_assignment', 'code', 'completed', 1, v_invig_a)
  returning id into v_job_id;

  v_failed := false;
  begin
    insert into campus.similarity_pairs (org_id, job_id, assignment_id, attempt_a, attempt_b, question_id, kind, score)
    values (v_org_a, v_job_id, v_assign_a, v_attempt_1, v_attempt_1, v_q1, 'code', 95);
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'similarity_pairs must reject comparing an attempt to itself';

  insert into campus.similarity_pairs (org_id, job_id, assignment_id, attempt_a, attempt_b, question_id, kind, score, timing_delta_seconds)
  values (v_org_a, v_job_id, v_assign_a, v_attempt_1, v_attempt_2, v_q1, 'code', 89.5, 45)
  returning id into v_pair_id;

  -- 7. Immutable answer_revisions
  insert into campus.answer_revisions (org_id, attempt_id, question_id, student_id, content_kind, content_hash, char_count, word_count, chars_added, large_insert, content_snapshot)
  values (v_org_a, v_attempt_1, v_q1, v_stu_1, 'code', repeat('a', 64), 240, 35, 240, true, 'function solve() {}')
  returning id into v_rev_id;

  v_failed := false;
  begin
    update campus.answer_revisions set large_insert = false where id = v_rev_id;
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'answer_revisions must be immutable';

  -- ── RLS checks as student 1 ──────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', v_stu_1, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- Student 1 sees ONLY notified warning_issued incident (never open or false positive)
  select count(*) into v_cnt from campus.incidents;
  assert v_cnt = 1, format('Student should see exactly 1 notified incident, saw %s', v_cnt);

  -- Student 1 sees ZERO invigilator actions, similarity jobs/pairs, or answer revisions
  select count(*) into v_cnt from campus.invigilator_actions;
  assert v_cnt = 0, 'Students must NEVER see internal invigilator_actions';
  select count(*) into v_cnt from campus.similarity_jobs;
  assert v_cnt = 0, 'Students must NEVER see similarity_jobs';
  select count(*) into v_cnt from campus.similarity_pairs;
  assert v_cnt = 0, 'Students must NEVER see similarity_pairs';
  select count(*) into v_cnt from campus.answer_revisions;
  assert v_cnt = 0, 'Students must NEVER see answer_revisions';

  -- Student 1 sees ONLY their own proctor messages
  select count(*) into v_cnt from campus.proctor_messages;
  assert v_cnt = 1, format('Student 1 should see only 1 proctor message, saw %s', v_cnt);

  -- Student 1 CAN see delivery mode & disclosure text for published assigned exam
  select count(*) into v_cnt from campus.assignment_security_settings where assignment_id = v_assign_a;
  assert v_cnt = 1, 'Student should see disclosure settings for assigned published exam';

  -- Student 1 CAN appeal their warning_issued incident
  insert into campus.incident_appeals (org_id, incident_id, student_id, appeal_text)
  values (v_org_a, v_inc_warn, v_stu_1, 'I did not share code; this was the standard textbook algorithm.');

  -- Student 1 CANNOT appeal an open incident
  v_failed := false;
  begin
    insert into campus.incident_appeals (org_id, incident_id, student_id, appeal_text)
    values (v_org_a, v_inc_open, v_stu_1, 'Attempting to appeal an unnotified open incident.');
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'Student must not appeal an unnotified open incident';

  -- ── RLS checks as org B admin (zero cross-tenant leakage) ────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin_b, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from campus.incidents;
  assert v_cnt = 0, 'Org B admin must see zero Org A incidents';
  select count(*) into v_cnt from campus.similarity_pairs;
  assert v_cnt = 0, 'Org B admin must see zero Org A similarity pairs';
  select count(*) into v_cnt from campus.proctor_messages;
  assert v_cnt = 0, 'Org B admin must see zero Org A proctor messages';

  reset role;
  raise notice 'W10 SQL verification passed cleanly!';
end $$;

rollback;
