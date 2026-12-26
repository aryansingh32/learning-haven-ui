-- =============================================================================
-- W13 SQL verification test: Announcements, Notification Jobs Queue,
-- Org-Scoped Preferences, Audience Resolution, Triggers & Strict RLS.
-- Run against disposable local PG17 DB (lh_w13) ONLY. Always rolls back.
-- =============================================================================

begin;

do $$
declare
  v_org_a     uuid := '11111111-1313-4000-8000-000000000001';
  v_org_b     uuid := '11111111-1313-4000-8000-000000000002';
  v_dept_a1   uuid := '11111111-1313-4000-8000-000000000011';
  v_dept_a2   uuid := '11111111-1313-4000-8000-000000000012';
  v_dept_b1   uuid := '11111111-1313-4000-8000-000000000013';
  v_batch_a1  uuid := '11111111-1313-4000-8000-000000000021';
  v_batch_a2  uuid := '11111111-1313-4000-8000-000000000022';
  v_batch_b1  uuid := '11111111-1313-4000-8000-000000000023';

  v_admin_a   uuid := '11111111-1313-4000-8000-000000000101';
  v_faculty_a uuid := '11111111-1313-4000-8000-000000000102';
  v_eval_a    uuid := '11111111-1313-4000-8000-000000000103';
  v_stu_1     uuid := '11111111-1313-4000-8000-000000000104';
  v_stu_2     uuid := '11111111-1313-4000-8000-000000000105';
  v_stu_susp  uuid := '11111111-1313-4000-8000-000000000106';
  v_admin_b   uuid := '11111111-1313-4000-8000-000000000201';

  v_ann_all   uuid;
  v_ann_stu   uuid;
  v_ann_staff uuid;
  v_ann_b1    uuid;
  v_ann_b2    uuid;
  v_ann_d1    uuid;
  v_ann_draft uuid;
  v_ann_exp   uuid;
  v_ann_b_org uuid;
  v_job_a     uuid;
  v_job_b     uuid;
  v_cnt       integer;
  v_failed    boolean;
begin
  -- Verify required indexes exist
  assert exists (
    select 1 from pg_indexes
     where schemaname = 'campus' and tablename = 'notification_jobs'
       and indexdef like '%(status, next_run_at)%'
  ), 'Missing index on notification_jobs (status, next_run_at)';

  assert exists (
    select 1 from pg_indexes
     where schemaname = 'campus' and tablename = 'notification_jobs'
       and indexdef like '%(org_id, created_at DESC)%'
  ), 'Missing index on notification_jobs (org_id, created_at desc)';

  -- Seed users
  insert into auth.users (id, email, email_confirmed_at) values
    (v_admin_a,   'w13.admin@a.test',   now()),
    (v_faculty_a, 'w13.faculty@a.test', now()),
    (v_eval_a,    'w13.eval@a.test',    now()),
    (v_stu_1,     'w13.stu1@a.test',    now()),
    (v_stu_2,     'w13.stu2@a.test',    now()),
    (v_stu_susp,  'w13.susp@a.test',    now()),
    (v_admin_b,   'w13.admin@b.test',   now());

  insert into public.users (id, email, full_name) values
    (v_admin_a,   'w13.admin@a.test',   'W13 Admin A'),
    (v_faculty_a, 'w13.faculty@a.test', 'W13 Faculty A'),
    (v_eval_a,    'w13.eval@a.test',    'W13 Evaluator A'),
    (v_stu_1,     'w13.stu1@a.test',    'W13 Student 1'),
    (v_stu_2,     'w13.stu2@a.test',    'W13 Student 2'),
    (v_stu_susp,  'w13.susp@a.test',    'W13 Suspended'),
    (v_admin_b,   'w13.admin@b.test',   'W13 Admin B');

  insert into campus.organizations (id, slug, name) values
    (v_org_a, 'w13-sql-org-a', 'W13 Org A'),
    (v_org_b, 'w13-sql-org-b', 'W13 Org B');

  insert into campus.departments (id, org_id, code, name) values
    (v_dept_a1, v_org_a, 'CSE', 'Computer Science'),
    (v_dept_a2, v_org_a, 'ECE', 'Electronics'),
    (v_dept_b1, v_org_b, 'ME',  'Mechanical');

  insert into campus.org_memberships (org_id, user_id, role, status, department_id, roll_number) values
    (v_org_a, v_admin_a,   'admin',     'active',    v_dept_a1, null),
    (v_org_a, v_faculty_a, 'faculty',   'active',    v_dept_a1, null),
    (v_org_a, v_eval_a,    'evaluator', 'active',    v_dept_a2, null),
    (v_org_a, v_stu_1,     'student',   'active',    v_dept_a1, 'W13-001'),
    (v_org_a, v_stu_2,     'student',   'active',    v_dept_a2, 'W13-002'),
    (v_org_a, v_stu_susp,  'student',   'suspended', v_dept_a1, 'W13-003'),
    (v_org_b, v_admin_b,   'admin',     'active',    v_dept_b1, null);

  insert into campus.batches (id, org_id, name, department_id) values
    (v_batch_a1, v_org_a, 'CSE 2026', v_dept_a1),
    (v_batch_a2, v_org_a, 'ECE 2026', v_dept_a2),
    (v_batch_b1, v_org_b, 'ME 2026',  v_dept_b1);

  insert into campus.batch_members (batch_id, org_id, user_id) values
    (v_batch_a1, v_org_a, v_stu_1),
    (v_batch_a2, v_org_a, v_stu_2);

  insert into campus.batch_faculty (batch_id, org_id, user_id) values
    (v_batch_a1, v_org_a, v_faculty_a);

  -- 1. Check constraints & cross-org audience guard
  v_failed := false;
  begin
    insert into campus.announcements (org_id, title, body, audience_type, audience_id)
    values (v_org_a, 'Bad all', 'Should fail', 'all', v_batch_a1);
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'audience_type=all must reject non-null audience_id';

  v_failed := false;
  begin
    insert into campus.announcements (org_id, title, body, audience_type, audience_id)
    values (v_org_a, 'Bad batch', 'Should fail', 'batch', null);
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'audience_type=batch must require audience_id';

  v_failed := false;
  begin
    insert into campus.announcements (org_id, title, body, audience_type, audience_id)
    values (v_org_a, 'Cross org batch', 'Should fail', 'batch', v_batch_b1);
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'Cross-org batch audience_id must be rejected';

  v_failed := false;
  begin
    insert into campus.announcements (org_id, title, body, audience_type, audience_id)
    values (v_org_a, 'Cross org dept', 'Should fail', 'department', v_dept_b1);
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'Cross-org department audience_id must be rejected';

  v_failed := false;
  begin
    insert into campus.announcements (org_id, title, body, audience_type, published_at, expires_at)
    values (v_org_a, 'Bad window', 'Should fail', 'all', now(), now() - interval '1 hour');
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'expires_at must be after published_at';

  v_failed := false;
  begin
    insert into campus.notification_jobs (org_id, channel, event_kind, recipient_email, subject, body)
    values (v_org_a, 'in_app', 'announcement', 'x@y.test', 'Missing user', 'body');
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'in_app job must require recipient_user_id';

  v_failed := false;
  begin
    insert into campus.notification_preferences (org_id, user_id, muted_categories)
    values (v_org_a, v_stu_1, array['not_a_real_kind']);
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'muted_categories check must reject unknown event kinds';

  -- Seed valid announcements
  insert into campus.announcements (org_id, title, body, audience_type, audience_id, pinned, published_at, created_by)
  values
    (v_org_a, 'Campus Welcome', 'All members',      'all',        null,       true,  now() - interval '1 hour', v_admin_a)
  returning id into v_ann_all;
  insert into campus.announcements (org_id, title, body, audience_type, audience_id, published_at, created_by)
  values (v_org_a, 'Students Only', 'Exam tips',     'students',   null,       now() - interval '30 min', v_admin_a)
  returning id into v_ann_stu;
  insert into campus.announcements (org_id, title, body, audience_type, audience_id, published_at, created_by)
  values (v_org_a, 'Staff Briefing', 'Faculty note', 'staff',      null,       now() - interval '30 min', v_admin_a)
  returning id into v_ann_staff;
  insert into campus.announcements (org_id, title, body, audience_type, audience_id, published_at, created_by)
  values (v_org_a, 'Batch A1 Notice', 'CSE lab',    'batch',      v_batch_a1, now() - interval '20 min', v_faculty_a)
  returning id into v_ann_b1;
  insert into campus.announcements (org_id, title, body, audience_type, audience_id, published_at, created_by)
  values (v_org_a, 'Batch A2 Notice', 'ECE lab',    'batch',      v_batch_a2, now() - interval '20 min', v_faculty_a)
  returning id into v_ann_b2;
  insert into campus.announcements (org_id, title, body, audience_type, audience_id, published_at, created_by)
  values (v_org_a, 'Dept CSE Notice', 'Seminar',    'department', v_dept_a1,  now() - interval '10 min', v_faculty_a)
  returning id into v_ann_d1;
  insert into campus.announcements (org_id, title, body, audience_type, published_at, created_by)
  values (v_org_a, 'Draft Notice', 'Not live yet',  'all',        null,       v_admin_a)
  returning id into v_ann_draft;
  insert into campus.announcements (org_id, title, body, audience_type, published_at, expires_at, created_by)
  values (v_org_a, 'Expired Notice', 'Old news',    'all',        now() - interval '2 days', now() - interval '1 day', v_admin_a)
  returning id into v_ann_exp;
  insert into campus.announcements (org_id, title, body, audience_type, published_at, created_by)
  values (v_org_b, 'Org B Notice', 'External org',  'all',        now() - interval '10 min', v_admin_b)
  returning id into v_ann_b_org;

  -- Verify audit_row captured announcement inserts
  select count(*) into v_cnt
    from campus.audit_log
   where org_id = v_org_a and entity = 'announcements';
  assert v_cnt >= 8, format('Expected audit_log entries for announcements, got %s', v_cnt);

  -- 2. Audience resolver excludes suspended & includes batch_faculty
  select count(*) into v_cnt
    from campus.resolve_notification_audience(v_org_a, 'batch', v_batch_a1);
  assert v_cnt = 2, format('Expected 2 batch A1 members (stu_1 + faculty_a), got %s', v_cnt);

  select count(*) into v_cnt
    from campus.resolve_notification_audience(v_org_a, 'students', null);
  assert v_cnt = 2, format('Expected 2 active students (excluding suspended), got %s', v_cnt);

  select count(*) into v_cnt
    from campus.resolve_notification_audience(v_org_a, 'department', v_dept_a1);
  assert v_cnt = 3, format('Expected 3 active members in dept A1 (admin + faculty + stu_1), got %s', v_cnt);

  -- Seed notification_jobs & prefs
  insert into campus.notification_jobs (org_id, channel, event_kind, recipient_user_id, recipient_email, subject, body, status, created_by)
  values
    (v_org_a, 'email', 'exam_reminder', v_stu_1, 'w13.stu1@a.test', 'Exam Tomorrow', 'Bring ID', 'skipped_unconfigured', v_faculty_a)
  returning id into v_job_a;
  insert into campus.notification_jobs (org_id, channel, event_kind, recipient_user_id, recipient_email, subject, body, status, created_by)
  values
    (v_org_b, 'in_app', 'result_published', v_admin_b, 'w13.admin@b.test', 'Org B Result', 'Published', 'sent', v_admin_b)
  returning id into v_job_b;

  insert into campus.notification_preferences (org_id, user_id, email_enabled, in_app_enabled, muted_categories) values
    (v_org_a, v_stu_1, false, true, array['drive_announcement']),
    (v_org_a, v_stu_2, true,  true, '{}'::text[]);

  -- 3. Strict RLS as Student 1
  perform set_config('request.jwt.claims', json_build_object('sub', v_stu_1, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into v_cnt from campus.announcements;
  assert v_cnt = 4, format('Student 1 should see exactly 4 announcements (all, students, batch_a1, dept_a1), got %s', v_cnt);
  assert exists (select 1 from campus.announcements where id = v_ann_all)
     and exists (select 1 from campus.announcements where id = v_ann_stu)
     and exists (select 1 from campus.announcements where id = v_ann_b1)
     and exists (select 1 from campus.announcements where id = v_ann_d1)
     and not exists (select 1 from campus.announcements where id in (v_ann_staff, v_ann_b2, v_ann_draft, v_ann_exp, v_ann_b_org)),
    'Student 1 announcement visibility mismatch';

  -- Student cannot insert announcements
  v_failed := false;
  begin
    insert into campus.announcements (org_id, title, body, audience_type)
    values (v_org_a, 'Unauthorized', 'Nope', 'all');
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'Student must not insert announcements';

  -- Student cannot see notification_jobs
  select count(*) into v_cnt from campus.notification_jobs;
  assert v_cnt = 0, format('Student must see 0 notification_jobs, got %s', v_cnt);

  -- Student sees & edits ONLY own notification_preferences
  select count(*) into v_cnt from campus.notification_preferences;
  assert v_cnt = 1, format('Student 1 must see only 1 preference row, got %s', v_cnt);
  update campus.notification_preferences set email_enabled = true where org_id = v_org_a and user_id = v_stu_1;

  v_failed := false;
  begin
    insert into campus.notification_preferences (org_id, user_id, email_enabled)
    values (v_org_a, v_stu_2, false);
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'Student 1 must not insert preferences for Student 2';

  reset role;

  -- 4. Strict RLS as Evaluator (assessments.grade only — NOT notifications manager)
  perform set_config('request.jwt.claims', json_build_object('sub', v_eval_a, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into v_cnt from campus.notification_jobs;
  assert v_cnt = 0, format('Evaluator must see 0 notification_jobs, got %s', v_cnt);
  select count(*) into v_cnt from campus.announcements where id = v_ann_staff;
  assert v_cnt = 1, 'Evaluator should see published staff announcement';
  select count(*) into v_cnt from campus.announcements where id = v_ann_draft;
  assert v_cnt = 0, 'Evaluator must not see draft announcement';

  reset role;

  -- 5. Strict RLS as Faculty (has assessments.create -> notification manager for Org A)
  perform set_config('request.jwt.claims', json_build_object('sub', v_faculty_a, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into v_cnt from campus.announcements;
  assert v_cnt = 8, format('Faculty A should see all 8 Org A announcements (including draft & expired), got %s', v_cnt);
  assert not exists (select 1 from campus.announcements where id = v_ann_b_org), 'Faculty A must not see Org B announcement';

  select count(*) into v_cnt from campus.notification_jobs;
  assert v_cnt = 1 and exists (select 1 from campus.notification_jobs where id = v_job_a), 'Faculty A should see only Org A job';
  assert not exists (select 1 from campus.notification_jobs where id = v_job_b), 'Faculty A must not see Org B job';

  select count(*) into v_cnt from campus.notification_preferences;
  assert v_cnt = 0, format('Faculty A must not read students notification_preferences, got %s', v_cnt);

  reset role;

  -- 6. Strict RLS as Admin B (Org B isolation)
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin_b, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into v_cnt from campus.announcements;
  assert v_cnt = 1 and exists (select 1 from campus.announcements where id = v_ann_b_org), 'Admin B must see only Org B announcement';
  select count(*) into v_cnt from campus.notification_jobs;
  assert v_cnt = 1 and exists (select 1 from campus.notification_jobs where id = v_job_b), 'Admin B must see only Org B job';

  reset role;
end $$;

rollback;
