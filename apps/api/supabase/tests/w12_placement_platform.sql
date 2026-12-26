-- =============================================================================
-- W12 SQL verification test: Placement Templates (Original Only), Drives v2,
-- Round Scores, Interviews, Immutable Placement History, Readiness & RLS.
-- Run against disposable local PG17 DB (lh_w12) ONLY. Always rolls back.
-- =============================================================================

begin;

do $$
declare
  v_org_a     uuid := '11111111-1212-4000-8000-000000000001';
  v_org_b     uuid := '11111111-1212-4000-8000-000000000002';
  v_po_a      uuid := '11111111-1212-4000-8000-000000000101';
  v_stu_1     uuid := '11111111-1212-4000-8000-000000000102';
  v_stu_2     uuid := '11111111-1212-4000-8000-000000000103';
  v_admin_b   uuid := '11111111-1212-4000-8000-000000000201';
  v_drive_a   uuid := '11111111-1212-4000-8000-000000000301';
  v_drive_b   uuid := '11111111-1212-4000-8000-000000000302';
  v_round_1   uuid;
  v_round_b   uuid;
  v_score_id  uuid;
  v_int_id    uuid;
  v_hist_id   uuid;
  v_rh_id     uuid;
  v_cnt       integer;
  v_pct       numeric(5,2);
  v_failed    boolean;
begin
  -- Seed users & orgs
  insert into auth.users (id, email, email_confirmed_at) values
    (v_po_a,    'w12.po@a.test',    now()),
    (v_stu_1,   'w12.stu1@a.test',  now()),
    (v_stu_2,   'w12.stu2@a.test',  now()),
    (v_admin_b, 'w12.admin@b.test', now());

  insert into public.users (id, email, full_name) values
    (v_po_a,    'w12.po@a.test',    'W12 Placement Officer'),
    (v_stu_1,   'w12.stu1@a.test',  'W12 Student 1'),
    (v_stu_2,   'w12.stu2@a.test',  'W12 Student 2'),
    (v_admin_b, 'w12.admin@b.test', 'W12 Admin B');

  insert into campus.organizations (id, slug, name) values
    (v_org_a, 'w12-sql-org-a', 'W12 Org A'),
    (v_org_b, 'w12-sql-org-b', 'W12 Org B');

  insert into campus.org_memberships (org_id, user_id, role, status, roll_number) values
    (v_org_a, v_po_a,    'placement_officer', 'active', null),
    (v_org_a, v_stu_1,   'student',           'active', 'W12-001'),
    (v_org_a, v_stu_2,   'student',           'active', 'W12-002'),
    (v_org_b, v_admin_b, 'admin',             'active', null);

  -- 1. Verify all 8 original platform blueprints exist & none are official
  select count(*) into v_cnt
    from campus.placement_templates
   where org_id is null
     and is_official = false
     and position('NOT official' in disclaimer) > 0;
  assert v_cnt = 8, format('Expected 8 original platform blueprints, got %s', v_cnt);

  -- Attempt to insert is_official = true must fail
  v_failed := false;
  begin
    insert into campus.placement_templates (org_id, slug, name, style_family, is_official, duration_minutes)
    values (v_org_a, 'bad-official', 'Fake Official', 'tcs_nqt_style', true, 60);
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'is_official = true must be blocked by CHECK constraint';

  -- Attempt to insert without NOT official disclaimer must fail
  v_failed := false;
  begin
    insert into campus.placement_templates (org_id, slug, name, style_family, duration_minutes, disclaimer)
    values (v_org_a, 'bad-disclaimer', 'Missing Disclaimer', 'custom_employer', 60, 'Approved partner exam');
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'Disclaimer omitting NOT official must fail CHECK constraint';

  -- 2. Drives v2 rounds, scores & computed percent
  insert into campus.placement_drives (id, org_id, company, role_title, status, created_by) values
    (v_drive_a, v_org_a, 'Acme Systems', 'Software Trainee', 'open', v_po_a),
    (v_drive_b, v_org_b, 'Other Corp',   'Analyst',          'open', v_admin_b);

  insert into campus.drive_rounds_v2 (org_id, drive_id, round_number, name, kind, cutoff_percent)
  values (v_org_a, v_drive_a, 1, 'Aptitude Screen', 'aptitude', 60.00)
  returning id into v_round_1;

  insert into campus.drive_rounds_v2 (org_id, drive_id, round_number, name, kind, cutoff_percent)
  values (v_org_b, v_drive_b, 1, 'Org B Round', 'technical', 50.00)
  returning id into v_round_b;

  insert into campus.drive_round_scores (org_id, drive_id, round_id, student_id, score, max_score, percent, outcome, evaluated_by)
  values (v_org_a, v_drive_a, v_round_1, v_stu_1, 39, 50, 0, 'pending', v_po_a)
  returning id, percent into v_score_id, v_pct;
  assert v_pct = 78.00, format('Expected trigger-computed percent 78.00, got %s', v_pct);

  -- Cross-org drive/round score must fail FK
  v_failed := false;
  begin
    insert into campus.drive_round_scores (org_id, drive_id, round_id, student_id, score, max_score, percent)
    values (v_org_a, v_drive_a, v_round_b, v_stu_1, 10, 20, 50);
  exception when foreign_key_violation then
    v_failed := true;
  end;
  assert v_failed, 'Cross-org round_id in drive_round_scores must fail composite FK';

  -- Score > max_score must fail
  v_failed := false;
  begin
    insert into campus.drive_round_scores (org_id, drive_id, round_id, student_id, score, max_score, percent)
    values (v_org_a, v_drive_a, v_round_1, v_stu_2, 60, 50, 100);
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'Score exceeding max_score must fail CHECK constraint';

  -- 3. Interviews & cross-org interviewer guard
  insert into campus.drive_interviews (org_id, drive_id, round_id, student_id, interviewer_id, scheduled_at, duration_minutes, location_or_link, outcome)
  values (v_org_a, v_drive_a, v_round_1, v_stu_1, v_po_a, now() + interval '1 day', 45, 'Room 302', 'scheduled')
  returning id into v_int_id;

  v_failed := false;
  begin
    insert into campus.drive_interviews (org_id, drive_id, round_id, student_id, interviewer_id, scheduled_at)
    values (v_org_a, v_drive_a, v_round_1, v_stu_1, v_admin_b, now() + interval '2 days');
  exception when check_violation then
    v_failed := true;
  end;
  assert v_failed, 'Cross-org interviewer_id must fail trigger guard';

  -- 4. Immutable placement_history
  insert into campus.placement_history (org_id, drive_id, student_id, company, role_title, round_name, event_kind, outcome, actor_id)
  values (v_org_a, v_drive_a, v_stu_1, 'Acme Systems', 'Software Trainee', 'Aptitude Screen', 'shortlisted', 'shortlisted', v_po_a)
  returning id into v_hist_id;

  v_failed := false;
  begin
    update campus.placement_history set outcome = 'tampered' where id = v_hist_id;
  exception when restrict_violation then
    v_failed := true;
  end;
  assert v_failed, 'UPDATE on placement_history must be blocked by block_mutation()';

  v_failed := false;
  begin
    delete from campus.placement_history where id = v_hist_id;
  exception when restrict_violation then
    v_failed := true;
  end;
  assert v_failed, 'DELETE on placement_history must be blocked by block_mutation()';

  -- 5. Readiness profiles & immutable readiness_history
  insert into campus.readiness_profiles (org_id, student_id, aptitude_score, coding_score, overall_score, company_fit)
  values (v_org_a, v_stu_1, 78.00, null, 78.00, '[]'::jsonb);

  insert into campus.readiness_history (org_id, student_id, aptitude_score, coding_score, overall_score, source_note)
  values (v_org_a, v_stu_1, 78.00, null, 78.00, 'Measured from completed aptitude assessment')
  returning id into v_rh_id;

  v_failed := false;
  begin
    update campus.readiness_history set overall_score = 99.00 where id = v_rh_id;
  exception when restrict_violation then
    v_failed := true;
  end;
  assert v_failed, 'UPDATE on readiness_history must be blocked by block_mutation()';

  -- 6. RLS checks under authenticated role
  perform set_config('request.jwt.claims', json_build_object('sub', v_stu_1, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- Student 1 sees 8 original platform templates
  select count(*) into v_cnt from campus.placement_templates;
  assert v_cnt = 8, format('Student should see 8 platform templates, got %s', v_cnt);

  -- Student 1 sees own score, interview, history, readiness, and NEVER Org B
  select count(*) into v_cnt from campus.drive_round_scores where student_id = v_stu_1;
  assert v_cnt = 1, 'Student 1 should read own round score';

  select count(*) into v_cnt from campus.drive_interviews where id = v_int_id;
  assert v_cnt = 1, 'Student 1 should read own interview';

  select count(*) into v_cnt from campus.placement_history where id = v_hist_id;
  assert v_cnt = 1, 'Student 1 should read own placement history';

  select count(*) into v_cnt from campus.readiness_profiles where student_id = v_stu_1;
  assert v_cnt = 1, 'Student 1 should read own readiness profile';

  select count(*) into v_cnt from campus.drive_rounds_v2 where id = v_round_b;
  assert v_cnt = 0, 'Student 1 must NOT see Org B rounds';

  -- Switch to Org B admin: must see ZERO Org A rows
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin_b, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from campus.drive_round_scores where org_id = v_org_a;
  assert v_cnt = 0, 'Org B admin must NOT see Org A round scores';
  select count(*) into v_cnt from campus.drive_interviews where org_id = v_org_a;
  assert v_cnt = 0, 'Org B admin must NOT see Org A interviews';
  select count(*) into v_cnt from campus.placement_history where org_id = v_org_a;
  assert v_cnt = 0, 'Org B admin must NOT see Org A placement history';
  select count(*) into v_cnt from campus.readiness_profiles where org_id = v_org_a;
  assert v_cnt = 0, 'Org B admin must NOT see Org A readiness profiles';

  -- Student 2 must NOT see Student 1 score/interview/history/readiness
  perform set_config('request.jwt.claims', json_build_object('sub', v_stu_2, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from campus.drive_round_scores where student_id = v_stu_1;
  assert v_cnt = 0, 'Student 2 must NOT see Student 1 round scores';
  select count(*) into v_cnt from campus.drive_interviews where student_id = v_stu_1;
  assert v_cnt = 0, 'Student 2 must NOT see Student 1 interviews';
  select count(*) into v_cnt from campus.readiness_profiles where student_id = v_stu_1;
  assert v_cnt = 0, 'Student 2 must NOT see Student 1 readiness';

  reset role;
  raise notice 'W12 SQL verification passed.';
end $$;

rollback;
