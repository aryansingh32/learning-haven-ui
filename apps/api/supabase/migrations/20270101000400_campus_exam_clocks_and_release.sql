-- Campus audit fixes (D3, D4, D5, D7).
--
-- Deploy the Campus API that sets app.campus_api together with this migration:
-- an older build would no longer be able to read students' own attempts.

-- A whole-session pause is remembered, so resuming the session doesn't release
-- students an invigilator paused one by one.
alter table public.test_attempts
  add column if not exists paused_session_id uuid references campus.exam_sessions(id) on delete set null;
create index if not exists idx_test_attempts_paused_session
  on public.test_attempts (paused_session_id) where paused_session_id is not null;

-- The internal maximum used for a result, so a recompute can't drop it.
alter table campus.result_records
  add column if not exists internal_max_marks numeric
  check (internal_max_marks is null or internal_max_marks >= 0);

-- Backfill where it can be worked out: record maximum minus the attempt's own
-- maximum, for assignments whose key was never amended.
update campus.result_records r
   set internal_max_marks = r.max_marks - t.total_marks
  from public.test_attempts t
 where t.id = r.attempt_id
   and r.internal_max_marks is null
   and r.internal_marks > 0
   and r.max_marks > t.total_marks
   and not exists (select 1 from campus.answer_key_amendments k where k.assignment_id = r.assignment_id);

-- A submitted college attempt holds the score and judged answers, and a
-- re-evaluation request holds marks. Students read them only through the
-- Campus API, which applies the release rules; a direct (PostgREST) read
-- returns nothing. An open, unscored attempt stays readable, as do practice
-- attempts. Staff policies are separate and unchanged.
drop policy if exists "Users read own attempts" on public.test_attempts;
create policy "Users read own attempts" on public.test_attempts for select to authenticated
  using (
    (select auth.uid()) = user_id
    and (
      assignment_id is null
      or (status = 'in_progress' and score is null)
      or current_setting('app.campus_api', true) = 'on'
    )
  );

drop policy if exists reevaluation_requests_select on campus.reevaluation_requests;
create policy reevaluation_requests_select on campus.reevaluation_requests
  for select to authenticated
  using (
    (student_id = (select auth.uid()) and current_setting('app.campus_api', true) = 'on')
    or (select campus.has_org_permission(org_id, 'reports.view'))
    or (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'audit.view'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );
