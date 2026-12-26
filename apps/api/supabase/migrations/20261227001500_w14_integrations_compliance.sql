-- =============================================================================
-- W14: Integrations, Webhooks, API Keys, Plan Entitlements, Immutable Consent
--      & Evidence Access Ledgers, Data Requests, Accessibility Exceptions,
--      and Privacy Incident Register.
-- Migration range: 20261227001500..20261227001549
-- Checklist IDs: A6.03, F3.03, F3.04, L1.05, L1.06, L2.01-L2.11, M1.13, M1.15,
--                N4.02, N4.04, N4.05
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Helper trigger functions (security definer, locked search_path)
-- -----------------------------------------------------------------------------

-- Redacted audit logger for tables holding hashes, ciphertexts, or PII exports.
create or replace function campus.audit_w14_redacted_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  o jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  v_org uuid := (r->>'org_id')::uuid;
  v_changes jsonb;
  v_action text;
  v_skip text[] := array[
    'updated_at', 'created_at',
    'key_hash', 'secret_hash', 'secret_ciphertext', 'export_payload'
  ];
begin
  if v_org is null or not exists (select 1 from campus.organizations x where x.id = v_org) then
    return null;
  end if;

  if tg_op = 'INSERT' then
    v_action := 'create';
    select jsonb_object_agg(k, r->k) into v_changes
      from jsonb_object_keys(r) k
     where not (k = any(v_skip)) and r->k <> 'null'::jsonb;
  elsif tg_op = 'UPDATE' then
    v_action := 'update';
    select jsonb_object_agg(k, jsonb_build_object('from', o->k, 'to', r->k)) into v_changes
      from jsonb_object_keys(r) k
     where not (k = any(v_skip)) and (o->k) is distinct from (r->k);
    if v_changes is null then
      return null;
    end if;
  else
    v_action := 'delete';
    select jsonb_object_agg(k, o->k) into v_changes
      from jsonb_object_keys(o) k
     where not (k = any(v_skip)) and o->k <> 'null'::jsonb;
  end if;

  insert into campus.audit_log (org_id, actor_id, action, entity, entity_id, changes)
  values (
    v_org,
    (select auth.uid()),
    v_action,
    left(tg_table_name, 60),
    r->>'id',
    coalesce(v_changes, '{}'::jsonb)
  );
  return null;
end;
$$;

revoke all on function campus.audit_w14_redacted_row() from public;

-- Cross-org FK guard for optional links to public.test_attempts (no composite unique key).
create or replace function campus.check_w14_attempt_org()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.attempt_id is not null then
    if not exists (
      select 1 from public.test_attempts ta
       where ta.id = new.attempt_id and ta.org_id = new.org_id
    ) then
      raise exception 'Attempt does not belong to this college'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function campus.check_w14_attempt_org() from public;

-- Prevent changing immutable ownership columns on mutable W14 tables.
create or replace function campus.guard_w14_immutable_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.org_id is distinct from old.org_id then
    raise exception 'org_id cannot be changed' using errcode = 'restrict_violation';
  end if;
  return new;
end;
$$;

revoke all on function campus.guard_w14_immutable_owner() from public;

-- -----------------------------------------------------------------------------
-- 2. API Keys (L1.05, M1.13) — SHA-256 hash only, never raw key
-- -----------------------------------------------------------------------------

create table if not exists campus.org_api_keys (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references campus.organizations(id) on delete cascade,
  name         text not null check (length(btrim(name)) between 2 and 120),
  key_prefix   text not null check (length(key_prefix) between 8 and 24),
  key_hash     text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  scopes       text[] not null check (
    cardinality(scopes) >= 1 and
    scopes <@ array[
      'roster:read', 'roster:write',
      'assignments:read', 'assignments:write',
      'results:read', 'analytics:read',
      'webhooks:manage', 'exports:read'
    ]::text[]
  ),
  created_by   uuid references public.users(id) on delete set null,
  last_used_at timestamptz,
  expires_at   timestamptz,
  revoked_at   timestamptz,
  created_at   timestamptz not null default now(),
  check (expires_at is null or expires_at > created_at)
);

create index if not exists idx_org_api_keys_org_id on campus.org_api_keys(org_id, created_at desc);
create index if not exists idx_org_api_keys_created_by on campus.org_api_keys(created_by) where created_by is not null;

drop trigger if exists trg_org_api_keys_guard_org on campus.org_api_keys;
create trigger trg_org_api_keys_guard_org
  before update on campus.org_api_keys
  for each row execute function campus.guard_w14_immutable_owner();

drop trigger if exists trg_org_api_keys_audit on campus.org_api_keys;
create trigger trg_org_api_keys_audit
  after insert or update or delete on campus.org_api_keys
  for each row execute function campus.audit_w14_redacted_row();

alter table campus.org_api_keys enable row level security;
alter table campus.org_api_keys force row level security;

drop policy if exists org_api_keys_select on campus.org_api_keys;
create policy org_api_keys_select on campus.org_api_keys
  for select to authenticated
  using (
    (select auth.uid()) is not null and (
      campus.has_org_permission(org_id, 'org.manage') or
      campus.has_org_permission(org_id, 'audit.view')
    )
  );

drop policy if exists org_api_keys_insert on campus.org_api_keys;
create policy org_api_keys_insert on campus.org_api_keys
  for insert to authenticated
  with check (
    (select auth.uid()) is not null and
    created_by = (select auth.uid()) and
    campus.has_org_permission(org_id, 'org.manage')
  );

drop policy if exists org_api_keys_update on campus.org_api_keys;
create policy org_api_keys_update on campus.org_api_keys
  for update to authenticated
  using ((select auth.uid()) is not null and campus.has_org_permission(org_id, 'org.manage'))
  with check ((select auth.uid()) is not null and campus.has_org_permission(org_id, 'org.manage'));

-- Revoke rather than hard-delete keeps audit integrity; only platform admin may delete.
drop policy if exists org_api_keys_delete on campus.org_api_keys;
create policy org_api_keys_delete on campus.org_api_keys
  for delete to authenticated
  using ((select auth.uid()) is not null and campus.is_platform_admin());

-- -----------------------------------------------------------------------------
-- 3. Outbound Webhooks & Retries (L1.06, M1.15)
-- -----------------------------------------------------------------------------

create table if not exists campus.webhook_endpoints (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references campus.organizations(id) on delete cascade,
  name              text not null default 'Webhook endpoint' check (length(btrim(name)) between 2 and 120),
  url               text not null check (length(url) <= 2048 and url ~ '^https?://'),
  secret_prefix     text not null check (length(secret_prefix) between 6 and 20),
  secret_hash       text not null check (secret_hash ~ '^[0-9a-f]{64}$'),
  secret_ciphertext text not null check (length(secret_ciphertext) between 24 and 1024),
  events            text[] not null check (
    cardinality(events) >= 1 and
    events <@ array[
      'webhook.test',
      'assignment.published',
      'attempt.submitted',
      'result.published',
      'incident.opened',
      'incident.resolved',
      'roster.updated',
      'data_request.completed'
    ]::text[]
  ),
  active            boolean not null default true,
  created_by        uuid references public.users(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (id, org_id)
);

create index if not exists idx_webhook_endpoints_org_id on campus.webhook_endpoints(org_id, created_at desc);
create index if not exists idx_webhook_endpoints_created_by on campus.webhook_endpoints(created_by) where created_by is not null;

drop trigger if exists trg_webhook_endpoints_updated_at on campus.webhook_endpoints;
create trigger trg_webhook_endpoints_updated_at
  before update on campus.webhook_endpoints
  for each row execute function public.update_updated_at();

drop trigger if exists trg_webhook_endpoints_guard_org on campus.webhook_endpoints;
create trigger trg_webhook_endpoints_guard_org
  before update on campus.webhook_endpoints
  for each row execute function campus.guard_w14_immutable_owner();

drop trigger if exists trg_webhook_endpoints_audit on campus.webhook_endpoints;
create trigger trg_webhook_endpoints_audit
  after insert or update or delete on campus.webhook_endpoints
  for each row execute function campus.audit_w14_redacted_row();

alter table campus.webhook_endpoints enable row level security;
alter table campus.webhook_endpoints force row level security;

drop policy if exists webhook_endpoints_select on campus.webhook_endpoints;
create policy webhook_endpoints_select on campus.webhook_endpoints
  for select to authenticated
  using (
    (select auth.uid()) is not null and (
      campus.has_org_permission(org_id, 'org.manage') or
      campus.has_org_permission(org_id, 'audit.view')
    )
  );

drop policy if exists webhook_endpoints_insert on campus.webhook_endpoints;
create policy webhook_endpoints_insert on campus.webhook_endpoints
  for insert to authenticated
  with check (
    (select auth.uid()) is not null and
    created_by = (select auth.uid()) and
    campus.has_org_permission(org_id, 'org.manage')
  );

drop policy if exists webhook_endpoints_update on campus.webhook_endpoints;
create policy webhook_endpoints_update on campus.webhook_endpoints
  for update to authenticated
  using ((select auth.uid()) is not null and campus.has_org_permission(org_id, 'org.manage'))
  with check ((select auth.uid()) is not null and campus.has_org_permission(org_id, 'org.manage'));

drop policy if exists webhook_endpoints_delete on campus.webhook_endpoints;
create policy webhook_endpoints_delete on campus.webhook_endpoints
  for delete to authenticated
  using ((select auth.uid()) is not null and campus.has_org_permission(org_id, 'org.manage'));

create table if not exists campus.webhook_deliveries (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references campus.organizations(id) on delete cascade,
  endpoint_id  uuid not null,
  event_type   text not null check (length(btrim(event_type)) between 2 and 80),
  payload      jsonb not null check (jsonb_typeof(payload) = 'object'),
  status       text not null default 'queued' check (status in ('queued', 'delivered', 'retrying', 'failed')),
  attempts     integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 5 check (max_attempts between 1 and 10),
  next_run_at  timestamptz not null default now(),
  http_status  integer check (http_status is null or http_status between 100 and 599),
  last_error   text check (last_error is null or length(last_error) <= 1000),
  created_at   timestamptz not null default now(),
  delivered_at timestamptz,
  foreign key (endpoint_id, org_id) references campus.webhook_endpoints(id, org_id) on delete cascade
);

create index if not exists idx_webhook_deliveries_org_created on campus.webhook_deliveries(org_id, created_at desc);
create index if not exists idx_webhook_deliveries_endpoint_org on campus.webhook_deliveries(endpoint_id, org_id, created_at desc);
create index if not exists idx_webhook_deliveries_due on campus.webhook_deliveries(next_run_at) where status in ('queued', 'retrying');

drop trigger if exists trg_webhook_deliveries_guard_org on campus.webhook_deliveries;
create trigger trg_webhook_deliveries_guard_org
  before update on campus.webhook_deliveries
  for each row execute function campus.guard_w14_immutable_owner();

alter table campus.webhook_deliveries enable row level security;
alter table campus.webhook_deliveries force row level security;

drop policy if exists webhook_deliveries_select on campus.webhook_deliveries;
create policy webhook_deliveries_select on campus.webhook_deliveries
  for select to authenticated
  using (
    (select auth.uid()) is not null and (
      campus.has_org_permission(org_id, 'org.manage') or
      campus.has_org_permission(org_id, 'audit.view')
    )
  );

drop policy if exists webhook_deliveries_insert on campus.webhook_deliveries;
create policy webhook_deliveries_insert on campus.webhook_deliveries
  for insert to authenticated
  with check ((select auth.uid()) is not null and campus.has_org_permission(org_id, 'org.manage'));

drop policy if exists webhook_deliveries_update on campus.webhook_deliveries;
create policy webhook_deliveries_update on campus.webhook_deliveries
  for update to authenticated
  using ((select auth.uid()) is not null and campus.has_org_permission(org_id, 'org.manage'))
  with check ((select auth.uid()) is not null and campus.has_org_permission(org_id, 'org.manage'));

-- -----------------------------------------------------------------------------
-- 4. Immutable Consent Ledger (F3.04, L2.07)
-- -----------------------------------------------------------------------------

create table if not exists campus.consent_records (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null references campus.organizations(id) on delete cascade,
  user_id             uuid not null references public.users(id) on delete cascade,
  attempt_id          uuid references public.test_attempts(id) on delete set null,
  consent_type        text not null check (consent_type in (
    'exam_rules', 'webcam_snapshots', 'screen_share_perm', 'privacy_notice', 'audio_deferred'
  )),
  policy_version      text not null check (length(btrim(policy_version)) between 1 and 40),
  granted             boolean not null,
  disclosure_snapshot text not null check (length(btrim(disclosure_snapshot)) between 1 and 4000),
  ip_address          inet,
  created_at          timestamptz not null default now()
);

create index if not exists idx_consent_records_org_created on campus.consent_records(org_id, created_at desc);
create index if not exists idx_consent_records_user_org on campus.consent_records(user_id, org_id, created_at desc);
create index if not exists idx_consent_records_attempt on campus.consent_records(attempt_id) where attempt_id is not null;

drop trigger if exists trg_consent_records_attempt_org on campus.consent_records;
create trigger trg_consent_records_attempt_org
  before insert on campus.consent_records
  for each row execute function campus.check_w14_attempt_org();

drop trigger if exists trg_consent_records_immutable on campus.consent_records;
create trigger trg_consent_records_immutable
  before update or delete on campus.consent_records
  for each row execute function campus.block_mutation();

alter table campus.consent_records enable row level security;
alter table campus.consent_records force row level security;

drop policy if exists consent_records_select on campus.consent_records;
create policy consent_records_select on campus.consent_records
  for select to authenticated
  using (
    (select auth.uid()) is not null and (
      (user_id = (select auth.uid()) and campus.is_org_member(org_id)) or
      campus.has_org_permission(org_id, 'org.manage') or
      campus.has_org_permission(org_id, 'audit.view') or
      campus.has_org_permission(org_id, 'reports.view')
    )
  );

drop policy if exists consent_records_insert on campus.consent_records;
create policy consent_records_insert on campus.consent_records
  for insert to authenticated
  with check (
    (select auth.uid()) is not null and
    user_id = (select auth.uid()) and
    campus.is_org_member(org_id)
  );

-- -----------------------------------------------------------------------------
-- 5. Immutable Evidence Access Log (L2.08, N4.02)
-- -----------------------------------------------------------------------------

create table if not exists campus.evidence_access_logs (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references campus.organizations(id) on delete cascade,
  actor_id        uuid references public.users(id) on delete set null,
  target_type     text not null check (target_type in (
    'snapshot', 'proctoring_event', 'recording', 'incident_bundle', 'answer_script', 'similarity_report', 'data_export'
  )),
  target_id       text not null check (length(btrim(target_id)) between 1 and 120),
  subject_user_id uuid references public.users(id) on delete set null,
  action          text not null check (action in ('view', 'download', 'export', 'share')),
  reason          text not null check (length(btrim(reason)) between 3 and 500),
  ip_address      inet,
  created_at      timestamptz not null default now()
);

create index if not exists idx_evidence_access_org_created on campus.evidence_access_logs(org_id, created_at desc);
create index if not exists idx_evidence_access_actor on campus.evidence_access_logs(actor_id) where actor_id is not null;
create index if not exists idx_evidence_access_subject on campus.evidence_access_logs(subject_user_id) where subject_user_id is not null;

drop trigger if exists trg_evidence_access_immutable on campus.evidence_access_logs;
create trigger trg_evidence_access_immutable
  before update or delete on campus.evidence_access_logs
  for each row execute function campus.block_mutation();

alter table campus.evidence_access_logs enable row level security;
alter table campus.evidence_access_logs force row level security;

drop policy if exists evidence_access_select on campus.evidence_access_logs;
create policy evidence_access_select on campus.evidence_access_logs
  for select to authenticated
  using (
    (select auth.uid()) is not null and (
      campus.has_org_permission(org_id, 'org.manage') or
      campus.has_org_permission(org_id, 'audit.view')
    )
  );

drop policy if exists evidence_access_insert on campus.evidence_access_logs;
create policy evidence_access_insert on campus.evidence_access_logs
  for insert to authenticated
  with check (
    (select auth.uid()) is not null and
    actor_id = (select auth.uid()) and (
      campus.has_org_permission(org_id, 'assessments.invigilate') or
      campus.has_org_permission(org_id, 'assessments.grade') or
      campus.has_org_permission(org_id, 'reports.view') or
      campus.has_org_permission(org_id, 'audit.view') or
      campus.has_org_permission(org_id, 'org.manage')
    )
  );

-- -----------------------------------------------------------------------------
-- 6. Data Export, Erasure & Rectification Requests (L2.09, L2.10)
-- -----------------------------------------------------------------------------

create table if not exists campus.data_requests (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references campus.organizations(id) on delete cascade,
  user_id        uuid not null references public.users(id) on delete cascade,
  kind           text not null check (kind in ('export', 'erasure', 'rectification')),
  scope          jsonb not null default '{}'::jsonb check (jsonb_typeof(scope) = 'object'),
  status         text not null default 'requested' check (status in ('requested', 'approved', 'processing', 'completed', 'rejected')),
  export_payload jsonb check (export_payload is null or jsonb_typeof(export_payload) = 'object'),
  reason         text not null default '' check (length(reason) <= 1000),
  handled_by     uuid references public.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  completed_at   timestamptz
);

create index if not exists idx_data_requests_org_created on campus.data_requests(org_id, created_at desc);
create index if not exists idx_data_requests_user_org on campus.data_requests(user_id, org_id, created_at desc);
create index if not exists idx_data_requests_handled_by on campus.data_requests(handled_by) where handled_by is not null;
create index if not exists idx_data_requests_status on campus.data_requests(org_id, status) where status in ('requested', 'approved', 'processing');

drop trigger if exists trg_data_requests_updated_at on campus.data_requests;
create trigger trg_data_requests_updated_at
  before update on campus.data_requests
  for each row execute function public.update_updated_at();

drop trigger if exists trg_data_requests_guard_org on campus.data_requests;
create trigger trg_data_requests_guard_org
  before update on campus.data_requests
  for each row execute function campus.guard_w14_immutable_owner();

drop trigger if exists trg_data_requests_audit on campus.data_requests;
create trigger trg_data_requests_audit
  after insert or update or delete on campus.data_requests
  for each row execute function campus.audit_w14_redacted_row();

alter table campus.data_requests enable row level security;
alter table campus.data_requests force row level security;

drop policy if exists data_requests_select on campus.data_requests;
create policy data_requests_select on campus.data_requests
  for select to authenticated
  using (
    (select auth.uid()) is not null and (
      (user_id = (select auth.uid()) and campus.is_org_member(org_id)) or
      campus.has_org_permission(org_id, 'org.manage') or
      campus.has_org_permission(org_id, 'audit.view')
    )
  );

drop policy if exists data_requests_insert on campus.data_requests;
create policy data_requests_insert on campus.data_requests
  for insert to authenticated
  with check (
    (select auth.uid()) is not null and
    status = 'requested' and
    handled_by is null and
    export_payload is null and (
      (user_id = (select auth.uid()) and campus.is_org_member(org_id)) or
      campus.has_org_permission(org_id, 'org.manage') or
      campus.has_org_permission(org_id, 'audit.view')
    )
  );

drop policy if exists data_requests_update on campus.data_requests;
create policy data_requests_update on campus.data_requests
  for update to authenticated
  using (
    (select auth.uid()) is not null and (
      campus.has_org_permission(org_id, 'org.manage') or
      campus.has_org_permission(org_id, 'audit.view')
    )
  )
  with check (
    (select auth.uid()) is not null and (
      campus.has_org_permission(org_id, 'org.manage') or
      campus.has_org_permission(org_id, 'audit.view')
    )
  );

-- -----------------------------------------------------------------------------
-- 7. Accessibility Exceptions Registry (L2.11)
-- -----------------------------------------------------------------------------

create table if not exists campus.accessibility_exceptions (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references campus.organizations(id) on delete cascade,
  user_id        uuid not null references public.users(id) on delete cascade,
  assignment_id  uuid,
  exception_type text not null check (exception_type in (
    'webcam_exempt', 'fullscreen_exempt', 'screen_share_exempt',
    'scribe_approved', 'assistive_tech', 'extra_breaks', 'alternative_format'
  )),
  justification  text not null check (length(btrim(justification)) between 5 and 1000),
  valid_from     timestamptz not null default now(),
  valid_until    timestamptz,
  approved_by    uuid references public.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (valid_until is null or valid_until > valid_from),
  foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete cascade
);

create index if not exists idx_a11y_exceptions_org_created on campus.accessibility_exceptions(org_id, created_at desc);
create index if not exists idx_a11y_exceptions_user_org on campus.accessibility_exceptions(user_id, org_id);
create index if not exists idx_a11y_exceptions_assignment_org on campus.accessibility_exceptions(assignment_id, org_id) where assignment_id is not null;
create index if not exists idx_a11y_exceptions_approved_by on campus.accessibility_exceptions(approved_by) where approved_by is not null;

drop trigger if exists trg_a11y_exceptions_updated_at on campus.accessibility_exceptions;
create trigger trg_a11y_exceptions_updated_at
  before update on campus.accessibility_exceptions
  for each row execute function public.update_updated_at();

drop trigger if exists trg_a11y_exceptions_guard_org on campus.accessibility_exceptions;
create trigger trg_a11y_exceptions_guard_org
  before update on campus.accessibility_exceptions
  for each row execute function campus.guard_w14_immutable_owner();

drop trigger if exists trg_a11y_exceptions_audit on campus.accessibility_exceptions;
create trigger trg_a11y_exceptions_audit
  after insert or update or delete on campus.accessibility_exceptions
  for each row execute function campus.audit_row();

alter table campus.accessibility_exceptions enable row level security;
alter table campus.accessibility_exceptions force row level security;

drop policy if exists a11y_exceptions_select on campus.accessibility_exceptions;
create policy a11y_exceptions_select on campus.accessibility_exceptions
  for select to authenticated
  using (
    (select auth.uid()) is not null and (
      (user_id = (select auth.uid()) and campus.is_org_member(org_id)) or
      campus.has_org_permission(org_id, 'org.manage') or
      campus.has_org_permission(org_id, 'audit.view') or
      campus.has_org_permission(org_id, 'assessments.invigilate') or
      campus.has_org_permission(org_id, 'assessments.create')
    )
  );

drop policy if exists a11y_exceptions_insert on campus.accessibility_exceptions;
create policy a11y_exceptions_insert on campus.accessibility_exceptions
  for insert to authenticated
  with check (
    (select auth.uid()) is not null and
    approved_by = (select auth.uid()) and (
      campus.has_org_permission(org_id, 'org.manage') or
      campus.has_org_permission(org_id, 'audit.view') or
      campus.has_org_permission(org_id, 'assessments.create')
    )
  );

drop policy if exists a11y_exceptions_delete on campus.accessibility_exceptions;
create policy a11y_exceptions_delete on campus.accessibility_exceptions
  for delete to authenticated
  using (
    (select auth.uid()) is not null and (
      campus.has_org_permission(org_id, 'org.manage') or
      campus.has_org_permission(org_id, 'audit.view')
    )
  );

-- -----------------------------------------------------------------------------
-- 8. Privacy Incident Register (N4.04)
-- -----------------------------------------------------------------------------

create table if not exists campus.privacy_incidents (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references campus.organizations(id) on delete cascade,
  title            text not null check (length(btrim(title)) between 3 and 200),
  severity         text not null check (severity in ('low', 'medium', 'high', 'critical')),
  affected_count   integer not null default 0 check (affected_count >= 0),
  summary          text not null check (length(btrim(summary)) between 5 and 2000),
  containment_note text not null default '' check (length(containment_note) <= 2000),
  status           text not null default 'open' check (status in ('open', 'investigating', 'notified', 'closed')),
  reported_by      uuid references public.users(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  closed_at        timestamptz,
  check (status <> 'closed' or closed_at is not null)
);

create index if not exists idx_privacy_incidents_org_created on campus.privacy_incidents(org_id, created_at desc);
create index if not exists idx_privacy_incidents_reported_by on campus.privacy_incidents(reported_by) where reported_by is not null;
create index if not exists idx_privacy_incidents_open on campus.privacy_incidents(org_id, status) where status <> 'closed';

drop trigger if exists trg_privacy_incidents_updated_at on campus.privacy_incidents;
create trigger trg_privacy_incidents_updated_at
  before update on campus.privacy_incidents
  for each row execute function public.update_updated_at();

drop trigger if exists trg_privacy_incidents_guard_org on campus.privacy_incidents;
create trigger trg_privacy_incidents_guard_org
  before update on campus.privacy_incidents
  for each row execute function campus.guard_w14_immutable_owner();

drop trigger if exists trg_privacy_incidents_audit on campus.privacy_incidents;
create trigger trg_privacy_incidents_audit
  after insert or update or delete on campus.privacy_incidents
  for each row execute function campus.audit_row();

alter table campus.privacy_incidents enable row level security;
alter table campus.privacy_incidents force row level security;

drop policy if exists privacy_incidents_select on campus.privacy_incidents;
create policy privacy_incidents_select on campus.privacy_incidents
  for select to authenticated
  using (
    (select auth.uid()) is not null and (
      campus.has_org_permission(org_id, 'org.manage') or
      campus.has_org_permission(org_id, 'audit.view')
    )
  );

drop policy if exists privacy_incidents_insert on campus.privacy_incidents;
create policy privacy_incidents_insert on campus.privacy_incidents
  for insert to authenticated
  with check (
    (select auth.uid()) is not null and
    reported_by = (select auth.uid()) and (
      campus.has_org_permission(org_id, 'org.manage') or
      campus.has_org_permission(org_id, 'audit.view')
    )
  );

drop policy if exists privacy_incidents_update on campus.privacy_incidents;
create policy privacy_incidents_update on campus.privacy_incidents
  for update to authenticated
  using (
    (select auth.uid()) is not null and (
      campus.has_org_permission(org_id, 'org.manage') or
      campus.has_org_permission(org_id, 'audit.view')
    )
  )
  with check (
    (select auth.uid()) is not null and (
      campus.has_org_permission(org_id, 'org.manage') or
      campus.has_org_permission(org_id, 'audit.view')
    )
  );

-- -----------------------------------------------------------------------------
-- 9. Plan-tier Entitlement & Retention Policy Linkage (A6.03, L2.06)
-- -----------------------------------------------------------------------------

create table if not exists campus.org_plans (
  org_id         uuid primary key references campus.organizations(id) on delete cascade,
  plan_code      text not null check (plan_code in ('pilot', 'standard', 'pro', 'enterprise')),
  seat_limit     integer check (seat_limit is null or seat_limit >= 1),
  module_bundle  text[] not null default array[
    'core-tenancy', 'question-bank', 'exam-builder', 'exam-delivery', 'compliance'
  ]::text[],
  retention_days integer not null default 90 check (retention_days between 30 and 3650),
  legal_hold     boolean not null default false,
  valid_until    timestamptz,
  updated_by     uuid references public.users(id) on delete set null,
  updated_at     timestamptz not null default now()
);

create index if not exists idx_org_plans_updated_by on campus.org_plans(updated_by) where updated_by is not null;

drop trigger if exists trg_org_plans_updated_at on campus.org_plans;
create trigger trg_org_plans_updated_at
  before update on campus.org_plans
  for each row execute function public.update_updated_at();

drop trigger if exists trg_org_plans_guard_org on campus.org_plans;
create trigger trg_org_plans_guard_org
  before update on campus.org_plans
  for each row execute function campus.guard_w14_immutable_owner();

drop trigger if exists trg_org_plans_audit on campus.org_plans;
create trigger trg_org_plans_audit
  after insert or update or delete on campus.org_plans
  for each row execute function campus.audit_row();

alter table campus.org_plans enable row level security;
alter table campus.org_plans force row level security;

drop policy if exists org_plans_select on campus.org_plans;
create policy org_plans_select on campus.org_plans
  for select to authenticated
  using (
    (select auth.uid()) is not null and (
      campus.is_platform_admin() or
      campus.has_org_permission(org_id, 'org.manage') or
      campus.has_org_permission(org_id, 'org.billing') or
      campus.has_org_permission(org_id, 'audit.view')
    )
  );

drop policy if exists org_plans_insert on campus.org_plans;
create policy org_plans_insert on campus.org_plans
  for insert to authenticated
  with check ((select auth.uid()) is not null and campus.is_platform_admin());

drop policy if exists org_plans_update on campus.org_plans;
create policy org_plans_update on campus.org_plans
  for update to authenticated
  using ((select auth.uid()) is not null and campus.is_platform_admin())
  with check ((select auth.uid()) is not null and campus.is_platform_admin());

drop policy if exists org_plans_delete on campus.org_plans;
create policy org_plans_delete on campus.org_plans
  for delete to authenticated
  using ((select auth.uid()) is not null and campus.is_platform_admin());

-- -----------------------------------------------------------------------------
-- 10. Least-privilege grants (RLS enforces exact row & role boundaries)
-- -----------------------------------------------------------------------------

grant usage on schema campus to authenticated;
grant select, insert, update, delete on campus.org_api_keys to authenticated;
grant select, insert, update, delete on campus.webhook_endpoints to authenticated;
grant select, insert, update on campus.webhook_deliveries to authenticated;
grant select, insert on campus.consent_records to authenticated;
grant select, insert on campus.evidence_access_logs to authenticated;
grant select, insert, update on campus.data_requests to authenticated;
grant select, insert, delete on campus.accessibility_exceptions to authenticated;
grant select, insert, update on campus.privacy_incidents to authenticated;
grant select, insert, update, delete on campus.org_plans to authenticated;

commit;
