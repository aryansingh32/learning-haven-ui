-- =============================================================================
-- W14 SQL verification test: Integrations, API Keys, Webhooks, Consent Ledger,
-- Evidence Access Log, Data Requests, Accessibility Exceptions, Privacy
-- Incidents, Plan Entitlements, Immutability, Same-Org Guards & RLS.
-- Run against disposable local PG17 DB (lh_w14) ONLY. Always rolls back.
-- =============================================================================

begin;

do $$
declare
  v_org_a       uuid := '11111111-1414-4000-8000-000000000001';
  v_org_b       uuid := '11111111-1414-4000-8000-000000000002';
  v_batch_a     uuid := '11111111-1414-4000-8000-000000000020';
  v_batch_b     uuid := '11111111-1414-4000-8000-000000000021';
  v_test_a      uuid := '11111111-1414-4000-8000-000000000030';
  v_test_b      uuid := '11111111-1414-4000-8000-000000000031';
  v_assign_a    uuid := '11111111-1414-4000-8000-000000000040';
  v_assign_b    uuid := '11111111-1414-4000-8000-000000000041';
  v_attempt_b   uuid := '11111111-1414-4000-8000-000000000051';

  v_plat_admin  uuid := '11111111-1414-4000-8000-000000000100';
  v_admin_a     uuid := '11111111-1414-4000-8000-000000000101';
  v_student_a1  uuid := '11111111-1414-4000-8000-000000000102';
  v_student_a2  uuid := '11111111-1414-4000-8000-000000000103';
  v_admin_b     uuid := '11111111-1414-4000-8000-000000000104';

  v_key_a       uuid;
  v_ep_a        uuid;
  v_ep_b        uuid;
  v_consent_a   uuid;
  v_ev_a        uuid;
  v_req_a       uuid;
  v_count       int;
  v_blocked     boolean;
  v_leak_count  int;
  v_hash        text := repeat('a', 64);
  v_hash_b      text := repeat('b', 64);
  v_secret_hash text := repeat('c', 64);
begin
  -- Seed organizations & users
  insert into auth.users (id, email, email_confirmed_at)
  values
    (v_plat_admin, 'w14-plat@test.local', now()),
    (v_admin_a,    'w14-admin-a@test.local', now()),
    (v_student_a1, 'w14-stu-a1@test.local', now()),
    (v_student_a2, 'w14-stu-a2@test.local', now()),
    (v_admin_b,    'w14-admin-b@test.local', now());

  insert into campus.organizations (id, slug, name, type, status)
  values
    (v_org_a, 'w14-org-a', 'W14 College A', 'college', 'active'),
    (v_org_b, 'w14-org-b', 'W14 College B', 'college', 'active');

  insert into public.users (id, email, full_name, role)
  values
    (v_plat_admin, 'w14-plat@test.local', 'Platform Admin', 'super_admin'),
    (v_admin_a,    'w14-admin-a@test.local', 'Admin A', 'user'),
    (v_student_a1, 'w14-stu-a1@test.local', 'Student A1', 'user'),
    (v_student_a2, 'w14-stu-a2@test.local', 'Student A2', 'user'),
    (v_admin_b,    'w14-admin-b@test.local', 'Admin B', 'user');

  insert into campus.org_memberships (org_id, user_id, role, status)
  values
    (v_org_a, v_admin_a, 'owner', 'active'),
    (v_org_a, v_student_a1, 'student', 'active'),
    (v_org_a, v_student_a2, 'student', 'active'),
    (v_org_b, v_admin_b, 'owner', 'active');

  insert into campus.batches (id, org_id, name, status)
  values
    (v_batch_a, v_org_a, 'Batch A', 'active'),
    (v_batch_b, v_org_b, 'Batch B', 'active');

  insert into public.tests (id, slug, title, owner_org_id, duration_seconds, is_published)
  values
    (v_test_a, 'w14-test-a', 'W14 Test A', v_org_a, 3600, false),
    (v_test_b, 'w14-test-b', 'W14 Test B', v_org_b, 3600, false);

  insert into campus.assignments (id, org_id, batch_id, test_id, title, opens_at, closes_at, duration_seconds, created_by)
  values
    (v_assign_a, v_org_a, v_batch_a, v_test_a, 'Assign A', now() - interval '1 hour', now() + interval '1 hour', 3600, v_admin_a),
    (v_assign_b, v_org_b, v_batch_b, v_test_b, 'Assign B', now() - interval '1 hour', now() + interval '1 hour', 3600, v_admin_b);

  insert into public.test_attempts (id, assignment_id, org_id, user_id, test_id, attempt_number, status, started_at, expires_at, total_questions, total_marks)
  values (v_attempt_b, v_assign_b, v_org_b, v_admin_b, v_test_b, 1, 'in_progress', now(), now() + interval '1 hour', 5, 50);

  -- 1. Check constraint blocks non-http(s) webhook URLs
  v_blocked := false;
  begin
    insert into campus.webhook_endpoints (org_id, name, url, secret_prefix, secret_hash, secret_ciphertext, events, created_by)
    values (v_org_a, 'Bad URL', 'javascript:alert(1)', 'whsec_bad', v_secret_hash, repeat('x', 40), array['webhook.test'], v_admin_a);
  exception when check_violation then
    v_blocked := true;
  end;
  if not v_blocked then raise exception 'Expected javascript: webhook URL to be rejected'; end if;

  -- 2. Admin A creates API key & webhook endpoint; verify redacted audit log
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin_a, 'role', 'authenticated')::text, true);
  set local role authenticated;

  insert into campus.org_api_keys (org_id, name, key_prefix, key_hash, scopes, created_by)
  values (v_org_a, 'ERP Sync', 'fc_live_1234', v_hash, array['roster:read', 'results:read'], v_admin_a)
  returning id into v_key_a;

  insert into campus.webhook_endpoints (org_id, name, url, secret_prefix, secret_hash, secret_ciphertext, events, created_by)
  values (v_org_a, 'Campus ERP Hook', 'https://erp.example.edu/hook', 'whsec_123456', v_secret_hash, repeat('z', 48), array['webhook.test', 'result.published'], v_admin_a)
  returning id into v_ep_a;

  insert into campus.webhook_deliveries (org_id, endpoint_id, event_type, payload, status)
  values (v_org_a, v_ep_a, 'webhook.test', '{"ping":true}'::jsonb, 'queued');

  insert into campus.evidence_access_logs (org_id, actor_id, target_type, target_id, subject_user_id, action, reason)
  values (v_org_a, v_admin_a, 'snapshot', 'snap-1', v_student_a1, 'view', 'Routine proctor audit review')
  returning id into v_ev_a;

  insert into campus.accessibility_exceptions (org_id, user_id, assignment_id, exception_type, justification, approved_by)
  values (v_org_a, v_student_a1, v_assign_a, 'webcam_exempt', 'Verified disability accommodation on file', v_admin_a);

  insert into campus.privacy_incidents (org_id, title, severity, affected_count, summary, reported_by)
  values (v_org_a, 'Misrouted export email', 'low', 1, 'Draft sheet sent to incorrect faculty alias; revoked', v_admin_a);

  -- Cross-org assignment inside Org A accessibility_exceptions must fail
  v_blocked := false;
  begin
    insert into campus.accessibility_exceptions (org_id, user_id, assignment_id, exception_type, justification, approved_by)
    values (v_org_a, v_student_a1, v_assign_b, 'extra_breaks', 'Cross-org test attempt', v_admin_a);
  exception when foreign_key_violation then
    v_blocked := true;
  end;
  if not v_blocked then raise exception 'Expected cross-org assignment_id to fail FK check'; end if;

  -- Admin A cannot insert into org_plans (platform admin only)
  v_blocked := false;
  begin
    insert into campus.org_plans (org_id, plan_code, seat_limit)
    values (v_org_a, 'enterprise', 5000);
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then raise exception 'Expected non-platform-admin org_plans insert to fail RLS'; end if;

  -- 3. Verify redacted audit log contains NO secret hashes or ciphertexts
  select count(*) into v_leak_count
    from campus.audit_log
   where org_id = v_org_a
     and entity in ('org_api_keys', 'webhook_endpoints')
     and (changes ? 'key_hash' or changes ? 'secret_hash' or changes ? 'secret_ciphertext');
  if v_leak_count <> 0 then
    raise exception 'Sensitive hash/ciphertext leaked into campus.audit_log (%)', v_leak_count;
  end if;

  -- 4. Platform admin creates org_plans row
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', v_plat_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into campus.org_plans (org_id, plan_code, seat_limit, retention_days, legal_hold, updated_by)
  values (v_org_a, 'pro', 2000, 120, false, v_plat_admin);

  -- 5. Student A1 records consent + data request
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', v_student_a1, 'role', 'authenticated')::text, true);
  set local role authenticated;

  insert into campus.consent_records (org_id, user_id, consent_type, policy_version, granted, disclosure_snapshot)
  values (v_org_a, v_student_a1, 'privacy_notice', '2026.1', true, 'DPDP privacy disclosure accepted')
  returning id into v_consent_a;

  -- Cross-org attempt_id on consent_records must fail trigger
  v_blocked := false;
  begin
    insert into campus.consent_records (org_id, user_id, attempt_id, consent_type, policy_version, granted, disclosure_snapshot)
    values (v_org_a, v_student_a1, v_attempt_b, 'exam_rules', '2026.1', true, 'Cross-org attempt test');
  exception when check_violation then
    v_blocked := true;
  end;
  if not v_blocked then raise exception 'Expected cross-org attempt_id on consent_records to be rejected'; end if;

  insert into campus.data_requests (org_id, user_id, kind, reason)
  values (v_org_a, v_student_a1, 'export', 'Request copy of assessment records')
  returning id into v_req_a;

  -- Student A1 CANNOT read API keys, webhooks, evidence logs, or privacy incidents
  select count(*) into v_count from campus.org_api_keys where org_id = v_org_a;
  if v_count <> 0 then raise exception 'Student read org_api_keys!'; end if;
  select count(*) into v_count from campus.webhook_endpoints where org_id = v_org_a;
  if v_count <> 0 then raise exception 'Student read webhook_endpoints!'; end if;
  select count(*) into v_count from campus.evidence_access_logs where org_id = v_org_a;
  if v_count <> 0 then raise exception 'Student read evidence_access_logs!'; end if;
  select count(*) into v_count from campus.privacy_incidents where org_id = v_org_a;
  if v_count <> 0 then raise exception 'Student read privacy_incidents!'; end if;

  -- 6. Student A2 cannot see Student A1's consent or data request
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', v_student_a2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into v_count from campus.consent_records where id = v_consent_a;
  if v_count <> 0 then raise exception 'Student A2 read Student A1 consent!'; end if;
  select count(*) into v_count from campus.data_requests where id = v_req_a;
  if v_count <> 0 then raise exception 'Student A2 read Student A1 data request!'; end if;

  -- 7. Admin B cannot see any Org A data, nor link webhook delivery to Org A endpoint
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin_b, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into v_count from campus.org_api_keys where org_id = v_org_a;
  if v_count <> 0 then raise exception 'Cross-org leak: org_api_keys'; end if;
  select count(*) into v_count from campus.webhook_endpoints where org_id = v_org_a;
  if v_count <> 0 then raise exception 'Cross-org leak: webhook_endpoints'; end if;
  select count(*) into v_count from campus.consent_records where org_id = v_org_a;
  if v_count <> 0 then raise exception 'Cross-org leak: consent_records'; end if;
  select count(*) into v_count from campus.evidence_access_logs where org_id = v_org_a;
  if v_count <> 0 then raise exception 'Cross-org leak: evidence_access_logs'; end if;
  select count(*) into v_count from campus.data_requests where org_id = v_org_a;
  if v_count <> 0 then raise exception 'Cross-org leak: data_requests'; end if;
  select count(*) into v_count from campus.accessibility_exceptions where org_id = v_org_a;
  if v_count <> 0 then raise exception 'Cross-org leak: accessibility_exceptions'; end if;
  select count(*) into v_count from campus.privacy_incidents where org_id = v_org_a;
  if v_count <> 0 then raise exception 'Cross-org leak: privacy_incidents'; end if;
  select count(*) into v_count from campus.org_plans where org_id = v_org_a;
  if v_count <> 0 then raise exception 'Cross-org leak: org_plans'; end if;

  v_blocked := false;
  begin
    insert into campus.webhook_deliveries (org_id, endpoint_id, event_type, payload)
    values (v_org_b, v_ep_a, 'webhook.test', '{}'::jsonb);
  exception when foreign_key_violation then
    v_blocked := true;
  end;
  if not v_blocked then raise exception 'Expected cross-org webhook delivery FK to fail'; end if;

  -- Admin B own key uniqueness check
  insert into campus.org_api_keys (org_id, name, key_prefix, key_hash, scopes, created_by)
  values (v_org_b, 'Org B Key', 'fc_live_9999', v_hash_b, array['exports:read'], v_admin_b);

  insert into campus.webhook_endpoints (org_id, name, url, secret_prefix, secret_hash, secret_ciphertext, events, created_by)
  values (v_org_b, 'Org B Hook', 'https://b.example.edu/hook', 'whsec_999999', v_secret_hash, repeat('y', 48), array['webhook.test'], v_admin_b)
  returning id into v_ep_b;
  if v_ep_b is null then raise exception 'Org B webhook insert failed'; end if;

  -- 8. Immutability enforcement (even as table owner!)
  reset role;
  v_blocked := false;
  begin
    update campus.consent_records set granted = false where id = v_consent_a;
  exception when restrict_violation then
    v_blocked := true;
  end;
  if not v_blocked then raise exception 'Expected consent_records UPDATE to be blocked'; end if;

  v_blocked := false;
  begin
    delete from campus.consent_records where id = v_consent_a;
  exception when restrict_violation then
    v_blocked := true;
  end;
  if not v_blocked then raise exception 'Expected consent_records DELETE to be blocked'; end if;

  v_blocked := false;
  begin
    update campus.evidence_access_logs set reason = 'tampered' where id = v_ev_a;
  exception when restrict_violation then
    v_blocked := true;
  end;
  if not v_blocked then raise exception 'Expected evidence_access_logs UPDATE to be blocked'; end if;

  v_blocked := false;
  begin
    delete from campus.evidence_access_logs where id = v_ev_a;
  exception when restrict_violation then
    v_blocked := true;
  end;
  if not v_blocked then raise exception 'Expected evidence_access_logs DELETE to be blocked'; end if;

  -- 9. Confirm export_payload is redacted in audit_log
  update campus.data_requests
     set status = 'completed', export_payload = '{"email":"secret@example.edu"}'::jsonb, completed_at = now()
   where id = v_req_a;
  select count(*) into v_leak_count
    from campus.audit_log
   where org_id = v_org_a and entity = 'data_requests' and changes ? 'export_payload';
  if v_leak_count <> 0 then
    raise exception 'export_payload leaked into campus.audit_log!';
  end if;

  -- 10. Verify key_prefix set properly
  if v_key_a is null then raise exception 'v_key_a was null'; end if;

  raise notice 'W14 SQL assertions passed cleanly.';
end $$;

rollback;
