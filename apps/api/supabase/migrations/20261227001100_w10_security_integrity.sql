-- =============================================================================
-- W10 — Exam Security Telemetry, Unified Incidents, Appeals,
--       Invigilator Actions & Internal Similarity
-- Migration: 20261227001100_w10_security_integrity.sql
--
-- Checklist IDs:
--   F3.01, F3.02, G1.01-G1.04, G1.06-G1.09, G1.11, G1.14, G2.12, G2.18,
--   G3.01, G3.03, G4.11, G5.04-G5.08, G5.10, G5.11, G5.13-G5.15,
--   G6.01, G6.02, G6.04-G6.08, G7.01, G7.02, G7.06, G7.07, G8.01-G8.13
--
-- Honesty & fairness invariants:
--   * Automated/AI/similarity signals are strictly evidence for human review,
--     NEVER automatic cheating verdicts.
--   * ZERO external plagiarism corpus tables or fake SEB/WebRTC/face-ML fakes.
--   * Strict RLS (to authenticated, (select auth.uid())), FK indexes,
--     same-org composite FKs & triggers, immutable logs via block_mutation().
--   * DO NOT apply to any live/Supabase DB without explicit approval.
-- =============================================================================

-- ── 1. Additive active-session & invigilator pause columns on test_attempts ─
alter table public.test_attempts
  add column if not exists active_session_token_hash text,
  add column if not exists active_session_updated_at timestamptz,
  add column if not exists paused_at timestamptz,
  add column if not exists paused_by uuid references public.users(id) on delete set null;

create index if not exists idx_test_attempts_paused_by
  on public.test_attempts (paused_by)
  where paused_by is not null;

-- ── 2. Per-org atomic incident code counter (INC-0001, INC-0002, ...) ───────
create table if not exists campus.incident_code_counters (
  org_id   uuid primary key references campus.organizations(id) on delete cascade,
  last_seq bigint not null default 0 check (last_seq >= 0)
);

alter table campus.incident_code_counters enable row level security;
alter table campus.incident_code_counters force row level security;
revoke all on campus.incident_code_counters from public, anon, authenticated;
grant all on campus.incident_code_counters to service_role;

create or replace function campus.next_incident_code(p_org_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_seq bigint;
begin
  insert into campus.incident_code_counters (org_id, last_seq)
  values (p_org_id, 1)
  on conflict (org_id) do update
    set last_seq = campus.incident_code_counters.last_seq + 1
  returning last_seq into v_seq;
  return 'INC-' || lpad(v_seq::text, 4, '0');
end $$;

revoke all on function campus.next_incident_code(uuid) from public, anon, authenticated;
grant execute on function campus.next_incident_code(uuid) to service_role;

-- ── 3. Unified Incidents Ledger (G8.01-G8.13, F3.01) ────────────────────────
create table if not exists campus.incidents (
  id                    uuid primary key default gen_random_uuid(),
  org_id                uuid not null references campus.organizations(id) on delete cascade,
  incident_code         text not null check (length(btrim(incident_code)) between 3 and 40),
  assignment_id         uuid not null,
  attempt_id            uuid,
  student_id            uuid not null references public.users(id) on delete restrict,
  occurred_at           timestamptz not null default now(),
  duration_seconds      integer check (duration_seconds is null or duration_seconds >= 0),
  category              text not null check (length(btrim(category)) between 2 and 80),
  severity              text not null check (severity in ('low', 'medium', 'high', 'critical', 'review_required')),
  risk_score            numeric(5,2) not null default 0 check (risk_score >= 0 and risk_score <= 100),
  confidence            numeric(5,2) not null default 0 check (confidence >= 0 and confidence <= 100),
  source                text not null check (source in ('browser', 'invigilator', 'similarity', 'system', 'secure_client')),
  evidence              jsonb not null default '{}'::jsonb check (jsonb_typeof(evidence) = 'object'),
  review_status         text not null default 'open' check (review_status in (
                          'open', 'under_review', 'escalated', 'dismissed_false_positive',
                          'warning_issued', 'confirmed_violation', 'appealed', 'resolved'
                        )),
  assigned_reviewer_id  uuid references public.users(id) on delete set null,
  decision              text check (decision is null or length(decision) <= 120),
  decision_note         text check (decision_note is null or length(decision_note) <= 4000),
  false_positive_reason text check (false_positive_reason is null or length(false_positive_reason) <= 2000),
  student_notified_at   timestamptz,
  decided_by            uuid references public.users(id) on delete set null,
  decided_at            timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (id, org_id),
  unique (org_id, incident_code),
  foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete cascade,
  foreign key (attempt_id, org_id) references public.test_attempts(id, org_id) on delete restrict
);

create index if not exists idx_incidents_org_status_occurred
  on campus.incidents (org_id, review_status, occurred_at desc);
create index if not exists idx_incidents_org_severity
  on campus.incidents (org_id, severity, occurred_at desc);
create index if not exists idx_incidents_assignment_org
  on campus.incidents (assignment_id, org_id);
create index if not exists idx_incidents_attempt_org
  on campus.incidents (attempt_id, org_id)
  where attempt_id is not null;
create index if not exists idx_incidents_student
  on campus.incidents (student_id, org_id);
create index if not exists idx_incidents_reviewer
  on campus.incidents (assigned_reviewer_id)
  where assigned_reviewer_id is not null;
create index if not exists idx_incidents_decided_by
  on campus.incidents (decided_by)
  where decided_by is not null;

create or replace function campus.check_incident_refs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attempt_assign uuid;
  v_attempt_user   uuid;
begin
  if new.incident_code is null or btrim(new.incident_code) = '' then
    new.incident_code := campus.next_incident_code(new.org_id);
  end if;

  if new.attempt_id is not null then
    select ta.assignment_id, ta.user_id
      into v_attempt_assign, v_attempt_user
      from public.test_attempts ta
     where ta.id = new.attempt_id
       and ta.org_id = new.org_id;

    if not found then
      raise exception 'Attempt does not belong to this college'
        using errcode = 'foreign_key_violation';
    end if;

    if v_attempt_assign is distinct from new.assignment_id then
      raise exception 'Incident attempt must belong to the same assignment'
        using errcode = 'check_violation';
    end if;

    if v_attempt_user is distinct from new.student_id then
      raise exception 'Incident student must match the attempt owner'
        using errcode = 'check_violation';
    end if;
  end if;

  return new;
end $$;

revoke all on function campus.check_incident_refs() from public, anon, authenticated;

drop trigger if exists trg_incidents_refs on campus.incidents;
create trigger trg_incidents_refs
  before insert or update of org_id, assignment_id, attempt_id, student_id, incident_code on campus.incidents
  for each row execute function campus.check_incident_refs();

drop trigger if exists trg_incidents_updated_at on campus.incidents;
create trigger trg_incidents_updated_at
  before update on campus.incidents
  for each row execute function public.update_updated_at();

drop trigger if exists audit_row on campus.incidents;
create trigger audit_row
  after insert or update or delete on campus.incidents
  for each row execute function campus.audit_row();

alter table campus.incidents enable row level security;
alter table campus.incidents force row level security;

revoke all on campus.incidents from public, anon, authenticated;
grant select, insert, update on campus.incidents to authenticated;
grant all on campus.incidents to service_role;

drop policy if exists incidents_staff_select on campus.incidents;
create policy incidents_staff_select on campus.incidents
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'audit.view')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

-- Students see ONLY their own notified/decided incidents (never raw open signals or false-positive dismissals).
drop policy if exists incidents_student_select on campus.incidents;
create policy incidents_student_select on campus.incidents
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and student_id = (select auth.uid())
    and (
      (student_notified_at is not null and review_status <> 'dismissed_false_positive')
      or review_status in ('warning_issued', 'confirmed_violation', 'appealed', 'resolved')
    )
    and review_status <> 'dismissed_false_positive'
  );

drop policy if exists incidents_staff_insert on campus.incidents;
create policy incidents_staff_insert on campus.incidents
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

drop policy if exists incidents_staff_update on campus.incidents;
create policy incidents_staff_update on campus.incidents
  for update to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  )
  with check (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

-- ── 4. Immutable incident history log (G8.08, G8.12) ────────────────────────
create table if not exists campus.incident_history (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references campus.organizations(id) on delete cascade,
  incident_id uuid not null,
  from_status text,
  to_status   text not null check (to_status in (
                'open', 'under_review', 'escalated', 'dismissed_false_positive',
                'warning_issued', 'confirmed_violation', 'appealed', 'resolved'
              )),
  action      text not null check (length(btrim(action)) between 2 and 80),
  actor_id    uuid references public.users(id) on delete set null,
  note        text check (note is null or length(note) <= 4000),
  metadata    jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at  timestamptz not null default now(),
  foreign key (incident_id, org_id) references campus.incidents(id, org_id) on delete restrict
);

create index if not exists idx_incident_history_incident_created
  on campus.incident_history (incident_id, created_at desc);
create index if not exists idx_incident_history_org
  on campus.incident_history (org_id, created_at desc);
create index if not exists idx_incident_history_actor
  on campus.incident_history (actor_id)
  where actor_id is not null;

drop trigger if exists trg_incident_history_immutable on campus.incident_history;
create trigger trg_incident_history_immutable
  before update or delete on campus.incident_history
  for each row execute function campus.block_mutation();

alter table campus.incident_history enable row level security;
alter table campus.incident_history force row level security;

revoke all on campus.incident_history from public, anon, authenticated;
grant select, insert on campus.incident_history to authenticated;
grant all on campus.incident_history to service_role;

drop policy if exists incident_history_staff_select on campus.incident_history;
create policy incident_history_staff_select on campus.incident_history
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'audit.view')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

drop policy if exists incident_history_staff_insert on campus.incident_history;
create policy incident_history_staff_insert on campus.incident_history
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and actor_id = (select auth.uid())
    and (
      campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

-- ── 5. Incident Appeals (G8.10, G8.11) ──────────────────────────────────────
create table if not exists campus.incident_appeals (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references campus.organizations(id) on delete cascade,
  incident_id   uuid not null,
  student_id    uuid not null references public.users(id) on delete restrict,
  appeal_text   text not null check (length(btrim(appeal_text)) between 10 and 4000),
  evidence_note text check (evidence_note is null or length(evidence_note) <= 2000),
  status        text not null default 'submitted' check (status in ('submitted', 'reviewing', 'upheld', 'overturned')),
  decision_note text check (decision_note is null or length(decision_note) <= 4000),
  decided_by    uuid references public.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  decided_at    timestamptz,
  foreign key (incident_id, org_id) references campus.incidents(id, org_id) on delete restrict
);

create index if not exists idx_incident_appeals_incident
  on campus.incident_appeals (incident_id, created_at desc);
create index if not exists idx_incident_appeals_org_status
  on campus.incident_appeals (org_id, status, created_at desc);
create index if not exists idx_incident_appeals_student
  on campus.incident_appeals (student_id, org_id);
create index if not exists idx_incident_appeals_decided_by
  on campus.incident_appeals (decided_by)
  where decided_by is not null;

create or replace function campus.check_incident_appeal_refs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid;
begin
  select i.student_id into v_student
    from campus.incidents i
   where i.id = new.incident_id
     and i.org_id = new.org_id;
  if not found then
    raise exception 'Incident not found in this college'
      using errcode = 'foreign_key_violation';
  end if;
  if v_student <> new.student_id then
    raise exception 'Appeal student must match the incident student'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

revoke all on function campus.check_incident_appeal_refs() from public, anon, authenticated;

drop trigger if exists trg_incident_appeals_refs on campus.incident_appeals;
create trigger trg_incident_appeals_refs
  before insert or update of org_id, incident_id, student_id on campus.incident_appeals
  for each row execute function campus.check_incident_appeal_refs();

drop trigger if exists audit_row on campus.incident_appeals;
create trigger audit_row
  after insert or update or delete on campus.incident_appeals
  for each row execute function campus.audit_row();

alter table campus.incident_appeals enable row level security;
alter table campus.incident_appeals force row level security;

revoke all on campus.incident_appeals from public, anon, authenticated;
grant select, insert, update on campus.incident_appeals to authenticated;
grant all on campus.incident_appeals to service_role;

drop policy if exists incident_appeals_select on campus.incident_appeals;
create policy incident_appeals_select on campus.incident_appeals
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      student_id = (select auth.uid())
      or campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'audit.view')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

drop policy if exists incident_appeals_student_insert on campus.incident_appeals;
create policy incident_appeals_student_insert on campus.incident_appeals
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and student_id = (select auth.uid())
    and status = 'submitted'
    and exists (
      select 1 from campus.incidents i
       where i.id = incident_appeals.incident_id
         and i.org_id = incident_appeals.org_id
         and i.student_id = (select auth.uid())
         and i.review_status in ('warning_issued', 'confirmed_violation')
    )
  );

drop policy if exists incident_appeals_staff_update on campus.incident_appeals;
create policy incident_appeals_staff_update on campus.incident_appeals
  for update to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  )
  with check (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

-- ── 6. Invigilator Allocations, Actions & Proctor Messages (G5.*) ───────────
create table if not exists campus.invigilator_allocations (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references campus.organizations(id) on delete cascade,
  assignment_id  uuid not null,
  invigilator_id uuid not null references public.users(id) on delete cascade,
  student_id     uuid not null references public.users(id) on delete cascade,
  assigned_at    timestamptz not null default now(),
  unique (assignment_id, invigilator_id, student_id),
  foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete cascade
);

create index if not exists idx_invig_alloc_org_assign
  on campus.invigilator_allocations (org_id, assignment_id);
create index if not exists idx_invig_alloc_invigilator
  on campus.invigilator_allocations (invigilator_id, org_id);
create index if not exists idx_invig_alloc_student
  on campus.invigilator_allocations (student_id, org_id);
create index if not exists idx_invig_alloc_assignment_org
  on campus.invigilator_allocations (assignment_id, org_id);

create or replace function campus.check_invigilator_allocation_members()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from campus.org_memberships m
     where m.org_id = new.org_id and m.user_id = new.invigilator_id and m.status = 'active'
  ) then
    raise exception 'Invigilator must be an active member of this college'
      using errcode = 'check_violation';
  end if;
  if not exists (
    select 1 from campus.org_memberships m
     where m.org_id = new.org_id and m.user_id = new.student_id and m.status = 'active'
  ) then
    raise exception 'Student must be an active member of this college'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

revoke all on function campus.check_invigilator_allocation_members() from public, anon, authenticated;

drop trigger if exists trg_invig_alloc_members on campus.invigilator_allocations;
create trigger trg_invig_alloc_members
  before insert or update on campus.invigilator_allocations
  for each row execute function campus.check_invigilator_allocation_members();

drop trigger if exists audit_row on campus.invigilator_allocations;
create trigger audit_row
  after insert or update or delete on campus.invigilator_allocations
  for each row execute function campus.audit_row();

alter table campus.invigilator_allocations enable row level security;
alter table campus.invigilator_allocations force row level security;

revoke all on campus.invigilator_allocations from public, anon, authenticated;
grant select, insert, delete on campus.invigilator_allocations to authenticated;
grant all on campus.invigilator_allocations to service_role;

drop policy if exists invig_alloc_staff_select on campus.invigilator_allocations;
create policy invig_alloc_staff_select on campus.invigilator_allocations
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'audit.view')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

drop policy if exists invig_alloc_staff_insert on campus.invigilator_allocations;
create policy invig_alloc_staff_insert on campus.invigilator_allocations
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

drop policy if exists invig_alloc_staff_delete on campus.invigilator_allocations;
create policy invig_alloc_staff_delete on campus.invigilator_allocations
  for delete to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

-- Immutable invigilator interventions (staff-only visibility so internal notes NEVER leak to students).
create table if not exists campus.invigilator_actions (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references campus.organizations(id) on delete cascade,
  assignment_id uuid not null,
  attempt_id    uuid not null,
  actor_id      uuid references public.users(id) on delete set null,
  action        text not null check (action in (
                  'manual_id_check', 'warning', 'pause', 'resume',
                  'terminate', 'room_scan_request', 'escalate', 'note'
                )),
  message       text check (message is null or length(message) <= 2000),
  evidence_ref  text check (evidence_ref is null or length(evidence_ref) <= 500),
  created_at    timestamptz not null default now(),
  foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete restrict,
  foreign key (attempt_id, org_id) references public.test_attempts(id, org_id) on delete restrict
);

create index if not exists idx_invig_actions_attempt_created
  on campus.invigilator_actions (attempt_id, created_at desc);
create index if not exists idx_invig_actions_org_assign
  on campus.invigilator_actions (org_id, assignment_id, created_at desc);
create index if not exists idx_invig_actions_actor
  on campus.invigilator_actions (actor_id)
  where actor_id is not null;

create or replace function campus.check_attempt_matches_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assign uuid;
begin
  select ta.assignment_id into v_assign
    from public.test_attempts ta
   where ta.id = new.attempt_id
     and ta.org_id = new.org_id;
  if not found or v_assign is distinct from new.assignment_id then
    raise exception 'Attempt does not belong to this assignment and college'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

revoke all on function campus.check_attempt_matches_assignment() from public, anon, authenticated;

drop trigger if exists trg_invig_actions_match on campus.invigilator_actions;
create trigger trg_invig_actions_match
  before insert or update of org_id, assignment_id, attempt_id on campus.invigilator_actions
  for each row execute function campus.check_attempt_matches_assignment();

drop trigger if exists trg_invig_actions_immutable on campus.invigilator_actions;
create trigger trg_invig_actions_immutable
  before update or delete on campus.invigilator_actions
  for each row execute function campus.block_mutation();

alter table campus.invigilator_actions enable row level security;
alter table campus.invigilator_actions force row level security;

revoke all on campus.invigilator_actions from public, anon, authenticated;
grant select, insert on campus.invigilator_actions to authenticated;
grant all on campus.invigilator_actions to service_role;

drop policy if exists invig_actions_staff_select on campus.invigilator_actions;
create policy invig_actions_staff_select on campus.invigilator_actions
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'audit.view')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

drop policy if exists invig_actions_staff_insert on campus.invigilator_actions;
create policy invig_actions_staff_insert on campus.invigilator_actions
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and actor_id = (select auth.uid())
    and (
      campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

-- Candidate <-> Invigilator chat (students see ONLY their own attempt's messages).
create table if not exists campus.proctor_messages (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references campus.organizations(id) on delete cascade,
  assignment_id uuid not null,
  attempt_id    uuid not null,
  sender_id     uuid not null references public.users(id) on delete restrict,
  sender_role   text not null check (sender_role in ('invigilator', 'student')),
  body          text not null check (length(btrim(body)) between 1 and 2000),
  created_at    timestamptz not null default now(),
  foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete restrict,
  foreign key (attempt_id, org_id) references public.test_attempts(id, org_id) on delete restrict
);

create index if not exists idx_proctor_messages_attempt_created
  on campus.proctor_messages (attempt_id, created_at asc);
create index if not exists idx_proctor_messages_org_assign
  on campus.proctor_messages (org_id, assignment_id, created_at desc);
create index if not exists idx_proctor_messages_sender
  on campus.proctor_messages (sender_id);

drop trigger if exists trg_proctor_messages_match on campus.proctor_messages;
create trigger trg_proctor_messages_match
  before insert or update of org_id, assignment_id, attempt_id on campus.proctor_messages
  for each row execute function campus.check_attempt_matches_assignment();

alter table campus.proctor_messages enable row level security;
alter table campus.proctor_messages force row level security;

revoke all on campus.proctor_messages from public, anon, authenticated;
grant select, insert on campus.proctor_messages to authenticated;
grant all on campus.proctor_messages to service_role;

drop policy if exists proctor_messages_select on campus.proctor_messages;
create policy proctor_messages_select on campus.proctor_messages
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'audit.view')
      or campus.has_org_permission(org_id, 'org.manage')
      or exists (
        select 1 from public.test_attempts ta
         where ta.id = proctor_messages.attempt_id
           and ta.org_id = proctor_messages.org_id
           and ta.user_id = (select auth.uid())
      )
    )
  );

drop policy if exists proctor_messages_insert on campus.proctor_messages;
create policy proctor_messages_insert on campus.proctor_messages
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and sender_id = (select auth.uid())
    and (
      (
        sender_role = 'invigilator'
        and (
          campus.has_org_permission(org_id, 'assessments.invigilate')
          or campus.has_org_permission(org_id, 'org.manage')
        )
      )
      or (
        sender_role = 'student'
        and exists (
          select 1 from public.test_attempts ta
           where ta.id = proctor_messages.attempt_id
             and ta.org_id = proctor_messages.org_id
             and ta.user_id = (select auth.uid())
        )
      )
    )
  );

-- ── 7. Delivery Mode & Recording Disclosure (G4.11, F3.02, G1.11) ───────────
create table if not exists campus.assignment_security_settings (
  assignment_id             uuid primary key,
  org_id                    uuid not null references campus.organizations(id) on delete cascade,
  delivery_mode             text not null default 'standard'
                              check (delivery_mode in ('standard', 'monitored', 'computer_lab', 'seb_pending_ext')),
  block_print               boolean not null default true,
  detect_devtools           boolean not null default true,
  detect_multi_screen       boolean not null default true,
  require_screen_share_perm boolean not null default false,
  single_active_session     boolean not null default true,
  webcam_disclosure_text    text check (webcam_disclosure_text is null or length(webcam_disclosure_text) <= 2000),
  screen_disclosure_text    text check (screen_disclosure_text is null or length(screen_disclosure_text) <= 2000),
  updated_at                timestamptz not null default now(),
  foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete cascade
);

create index if not exists idx_assign_sec_settings_org
  on campus.assignment_security_settings (org_id);
create index if not exists idx_assign_sec_settings_assign_org
  on campus.assignment_security_settings (assignment_id, org_id);

drop trigger if exists trg_assign_sec_settings_updated_at on campus.assignment_security_settings;
create trigger trg_assign_sec_settings_updated_at
  before update on campus.assignment_security_settings
  for each row execute function public.update_updated_at();

drop trigger if exists audit_row on campus.assignment_security_settings;
create trigger audit_row
  after insert or update or delete on campus.assignment_security_settings
  for each row execute function campus.audit_row();

alter table campus.assignment_security_settings enable row level security;
alter table campus.assignment_security_settings force row level security;

revoke all on campus.assignment_security_settings from public, anon, authenticated;
grant select, insert, update on campus.assignment_security_settings to authenticated;
grant all on campus.assignment_security_settings to service_role;

drop policy if exists assign_sec_settings_select on campus.assignment_security_settings;
create policy assign_sec_settings_select on campus.assignment_security_settings
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'audit.view')
      or campus.has_org_permission(org_id, 'org.manage')
      or exists (
        select 1 from campus.assignments a
         where a.id = assignment_security_settings.assignment_id
           and a.org_id = assignment_security_settings.org_id
           and a.status = 'published'
           and campus.is_assignment_target(a.id)
      )
    )
  );

drop policy if exists assign_sec_settings_write on campus.assignment_security_settings;
create policy assign_sec_settings_write on campus.assignment_security_settings
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

drop policy if exists assign_sec_settings_update on campus.assignment_security_settings;
create policy assign_sec_settings_update on campus.assignment_security_settings
  for update to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  )
  with check (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

-- ── 8. Background Similarity Jobs & Findings (G6.*, G7.* — staff-only!) ────
create table if not exists campus.similarity_jobs (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references campus.organizations(id) on delete cascade,
  assignment_id uuid not null,
  compare_scope text not null default 'within_assignment'
                  check (compare_scope in ('within_assignment', 'cross_batch', 'historical')),
  kind          text not null check (kind in ('code', 'written', 'answers')),
  status        text not null default 'queued'
                  check (status in ('queued', 'running', 'completed', 'failed')),
  pairs_flagged integer not null default 0 check (pairs_flagged >= 0),
  last_error    text check (last_error is null or length(last_error) <= 2000),
  requested_by  uuid references public.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  completed_at  timestamptz,
  unique (id, org_id),
  foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete cascade
);

create index if not exists idx_similarity_jobs_org_assign
  on campus.similarity_jobs (org_id, assignment_id, created_at desc);
create index if not exists idx_similarity_jobs_requested_by
  on campus.similarity_jobs (requested_by)
  where requested_by is not null;
create index if not exists idx_similarity_jobs_status
  on campus.similarity_jobs (status, created_at desc);

alter table campus.similarity_jobs enable row level security;
alter table campus.similarity_jobs force row level security;

revoke all on campus.similarity_jobs from public, anon, authenticated;
grant select, insert, update on campus.similarity_jobs to authenticated;
grant all on campus.similarity_jobs to service_role;

drop policy if exists similarity_jobs_staff_select on campus.similarity_jobs;
create policy similarity_jobs_staff_select on campus.similarity_jobs
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'audit.view')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

drop policy if exists similarity_jobs_staff_insert on campus.similarity_jobs;
create policy similarity_jobs_staff_insert on campus.similarity_jobs
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and requested_by = (select auth.uid())
    and (
      campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

drop policy if exists similarity_jobs_staff_update on campus.similarity_jobs;
create policy similarity_jobs_staff_update on campus.similarity_jobs
  for update to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  )
  with check (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

create table if not exists campus.similarity_pairs (
  id                   uuid primary key default gen_random_uuid(),
  org_id               uuid not null references campus.organizations(id) on delete cascade,
  job_id               uuid not null,
  assignment_id        uuid not null,
  attempt_a            uuid not null,
  attempt_b            uuid not null,
  question_id          uuid references public.testseries_questions(id) on delete set null,
  kind                 text not null check (kind in ('code', 'written', 'answers')),
  score                numeric(5,2) not null check (score >= 0 and score <= 100),
  shared_fragments     jsonb not null default '[]'::jsonb check (jsonb_typeof(shared_fragments) = 'array'),
  timing_delta_seconds integer check (timing_delta_seconds is null or timing_delta_seconds >= 0),
  review_status        text not null default 'pending' check (review_status in ('pending', 'dismissed', 'escalated')),
  reviewer_note        text check (reviewer_note is null or length(reviewer_note) <= 2000),
  created_at           timestamptz not null default now(),
  check (attempt_a <> attempt_b),
  foreign key (job_id, org_id) references campus.similarity_jobs(id, org_id) on delete cascade,
  foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete cascade,
  foreign key (attempt_a, org_id) references public.test_attempts(id, org_id) on delete restrict,
  foreign key (attempt_b, org_id) references public.test_attempts(id, org_id) on delete restrict
);

create index if not exists idx_similarity_pairs_org_assign_score
  on campus.similarity_pairs (org_id, assignment_id, score desc);
create index if not exists idx_similarity_pairs_job
  on campus.similarity_pairs (job_id, org_id);
create index if not exists idx_similarity_pairs_attempt_a
  on campus.similarity_pairs (attempt_a, org_id);
create index if not exists idx_similarity_pairs_attempt_b
  on campus.similarity_pairs (attempt_b, org_id);
create index if not exists idx_similarity_pairs_question
  on campus.similarity_pairs (question_id)
  where question_id is not null;

drop trigger if exists audit_row on campus.similarity_pairs;
create trigger audit_row
  after insert or update or delete on campus.similarity_pairs
  for each row execute function campus.audit_row();

alter table campus.similarity_pairs enable row level security;
alter table campus.similarity_pairs force row level security;

revoke all on campus.similarity_pairs from public, anon, authenticated;
grant select, update on campus.similarity_pairs to authenticated;
grant all on campus.similarity_pairs to service_role;

drop policy if exists similarity_pairs_staff_select on campus.similarity_pairs;
create policy similarity_pairs_staff_select on campus.similarity_pairs
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'audit.view')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

drop policy if exists similarity_pairs_staff_update on campus.similarity_pairs;
create policy similarity_pairs_staff_update on campus.similarity_pairs
  for update to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  )
  with check (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );

-- ── 9. Immutable Answer Revision History (G7.07 — staff-only forensic log) ─
create table if not exists campus.answer_revisions (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references campus.organizations(id) on delete cascade,
  attempt_id       uuid not null,
  question_id      uuid not null references public.testseries_questions(id) on delete restrict,
  student_id       uuid not null references public.users(id) on delete restrict,
  content_kind     text not null check (content_kind in ('code', 'written', 'other')),
  content_hash     text not null check (content_hash ~ '^[a-f0-9]{64}$'),
  char_count       integer not null check (char_count >= 0),
  word_count       integer not null default 0 check (word_count >= 0),
  chars_added      integer not null default 0 check (chars_added >= 0),
  chars_removed    integer not null default 0 check (chars_removed >= 0),
  large_insert     boolean not null default false,
  content_snapshot text not null check (length(content_snapshot) <= 100000),
  created_at       timestamptz not null default now(),
  foreign key (attempt_id, org_id) references public.test_attempts(id, org_id) on delete restrict
);

create index if not exists idx_answer_revisions_attempt_q
  on campus.answer_revisions (attempt_id, question_id, created_at desc);
create index if not exists idx_answer_revisions_org_created
  on campus.answer_revisions (org_id, created_at desc);
create index if not exists idx_answer_revisions_question
  on campus.answer_revisions (question_id);
create index if not exists idx_answer_revisions_student
  on campus.answer_revisions (student_id, org_id);
create index if not exists idx_answer_revisions_large_insert
  on campus.answer_revisions (org_id, attempt_id)
  where large_insert;

create or replace function campus.check_answer_revision_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  select ta.user_id into v_user
    from public.test_attempts ta
   where ta.id = new.attempt_id
     and ta.org_id = new.org_id;
  if not found or v_user <> new.student_id then
    raise exception 'Answer revision student must match the attempt owner'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

revoke all on function campus.check_answer_revision_owner() from public, anon, authenticated;

drop trigger if exists trg_answer_revisions_owner on campus.answer_revisions;
create trigger trg_answer_revisions_owner
  before insert or update of org_id, attempt_id, student_id on campus.answer_revisions
  for each row execute function campus.check_answer_revision_owner();

drop trigger if exists trg_answer_revisions_immutable on campus.answer_revisions;
create trigger trg_answer_revisions_immutable
  before update or delete on campus.answer_revisions
  for each row execute function campus.block_mutation();

alter table campus.answer_revisions enable row level security;
alter table campus.answer_revisions force row level security;

revoke all on campus.answer_revisions from public, anon, authenticated;
grant select on campus.answer_revisions to authenticated;
grant all on campus.answer_revisions to service_role;

drop policy if exists answer_revisions_staff_select on campus.answer_revisions;
create policy answer_revisions_staff_select on campus.answer_revisions
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'assessments.invigilate')
      or campus.has_org_permission(org_id, 'reports.view')
      or campus.has_org_permission(org_id, 'audit.view')
      or campus.has_org_permission(org_id, 'org.manage')
    )
  );
