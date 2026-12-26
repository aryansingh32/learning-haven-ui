-- =============================================================================
-- S2 Module Manifest, Per-College Flags, Limits, Defaults & Usage Metering
-- DO NOT apply to any live database without explicit owner approval.
--
-- Global kill switches live in public.feature_flags (enabled=true by default).
-- Per-college attach/detach overrides, limits, and defaults live in
-- campus.org_module_settings. Core modules (core-tenancy, exam-delivery,
-- compliance) can never be disabled. Switching a module off never deletes data.
-- =============================================================================

insert into public.feature_flags (key, kind, enabled, rollout_percentage, description) values
  ('module.question_bank', 'kill_switch', true, 100, 'Standalone question bank, versions, and workflow'),
  ('module.exams',         'kill_switch', true, 100, 'Exam builder and new assignments (running attempts finish)'),
  ('module.exam_ops',      'kill_switch', true, 100, 'Exam calendar, rooms, invigilators, attendance, admit cards'),
  ('module.proctoring',    'kill_switch', true, 100, 'Proctoring controls, live board, incidents, appeals'),
  ('module.integrity',     'kill_switch', true, 100, 'Code and written similarity analysis'),
  ('module.evaluation',    'kill_switch', true, 100, 'Manual marking, rubrics, moderation, grade lock'),
  ('module.results',       'kill_switch', true, 100, 'Results rollups, GPA, marksheets, objections'),
  ('module.analytics',     'kill_switch', true, 100, 'Student, faculty, institution, and psychometric analytics'),
  ('module.placement',     'kill_switch', true, 100, 'Placement templates, drives, rounds, readiness profiles'),
  ('module.notifications', 'kill_switch', true, 100, 'College announcements and exam notifications'),
  ('module.integrations',  'kill_switch', true, 100, 'API keys, webhooks, and external integrations')
on conflict (key) do nothing;

create table if not exists campus.org_module_settings (
  org_id      uuid not null references campus.organizations(id) on delete cascade,
  module_id   text not null check (module_id in (
                'core-tenancy', 'question-bank', 'exam-builder', 'exam-delivery',
                'exam-ops', 'proctoring', 'integrity', 'evaluation', 'results',
                'analytics', 'placement', 'notifications', 'integrations',
                'compliance', 'ai-assist'
              )),
  enabled     boolean not null default true,
  limits      jsonb not null default '{}'::jsonb check (jsonb_typeof(limits) = 'object'),
  defaults    jsonb not null default '{}'::jsonb check (jsonb_typeof(defaults) = 'object'),
  updated_by  uuid references public.users(id) on delete set null,
  updated_at  timestamptz not null default now(),
  primary key (org_id, module_id),
  constraint org_module_always_on check (
    enabled = true or module_id not in ('core-tenancy', 'exam-delivery', 'compliance')
  )
);

alter table campus.org_module_settings enable row level security;
alter table campus.org_module_settings force row level security;

drop policy if exists org_module_settings_select on campus.org_module_settings;
create policy org_module_settings_select on campus.org_module_settings for select to authenticated
  using (campus.is_org_member(org_id) or campus.is_platform_admin());

drop policy if exists org_module_settings_admin_write on campus.org_module_settings;
create policy org_module_settings_admin_write on campus.org_module_settings for all to authenticated
  using (campus.is_platform_admin())
  with check (campus.is_platform_admin());

revoke all on campus.org_module_settings from public, anon, authenticated;
grant select on campus.org_module_settings to authenticated;
grant all on campus.org_module_settings to service_role;

create table if not exists campus.module_usage_events (
  org_id      uuid not null references campus.organizations(id) on delete cascade,
  module_id   text not null,
  metric      text not null check (length(metric) between 1 and 60),
  period_date date not null default current_date,
  count       bigint not null default 0 check (count >= 0),
  primary key (org_id, module_id, metric, period_date)
);

alter table campus.module_usage_events enable row level security;
alter table campus.module_usage_events force row level security;

drop policy if exists module_usage_select on campus.module_usage_events;
create policy module_usage_select on campus.module_usage_events for select to authenticated
  using (campus.is_platform_admin() or campus.has_org_permission(org_id, 'org.manage'));

revoke all on campus.module_usage_events from public, anon, authenticated;
grant select on campus.module_usage_events to authenticated;
grant all on campus.module_usage_events to service_role;

-- Returns whether a module is effectively enabled for an org:
--   always-on modules -> always true
--   global kill switch off -> false
--   otherwise org_module_settings.enabled (default true when unset)
create or replace function campus.effective_module_enabled(p_org uuid, p_module_id text, p_flag text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when p_module_id in ('core-tenancy', 'exam-delivery', 'compliance') then true
    when p_flag is not null and exists (
      select 1 from public.feature_flags f where f.key = p_flag and f.kind = 'kill_switch' and f.enabled = false
    ) then false
    else coalesce(
      (select s.enabled from campus.org_module_settings s where s.org_id = p_org and s.module_id = p_module_id),
      true
    )
  end;
$$;
revoke all on function campus.effective_module_enabled(uuid, text, text) from public;
grant execute on function campus.effective_module_enabled(uuid, text, text) to authenticated, service_role;
