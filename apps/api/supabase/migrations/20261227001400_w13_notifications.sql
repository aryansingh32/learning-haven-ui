-- =============================================================================
-- W13 — Notifications, Announcements, Reminders, Preferences & Job Queue
-- Migration: 20261227001400_w13_notifications.sql
--
-- Checklist IDs:
--   I5.01–I5.08, L3.01–L3.06, M1.05
--
-- Notes:
--   * Adds org-scoped campus.announcements, campus.notification_jobs, and
--     campus.notification_preferences alongside legacy public.notifications.
--   * Strict RLS (to authenticated, (select auth.uid())), FK indexes,
--     security definer helpers with set search_path = ''.
--   * Never fakes email sends: jobs carry explicit 'skipped_unconfigured' and
--     'skipped_preference' states.
--   * DO NOT apply to any live/Supabase DB without explicit approval.
-- =============================================================================

-- ── 1. Permission helper ────────────────────────────────────────────────────
create or replace function campus.can_manage_notifications(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select campus.has_org_permission(p_org_id, 'org.manage')
      or campus.has_org_permission(p_org_id, 'members.manage')
      or campus.has_org_permission(p_org_id, 'assessments.create');
$$;

revoke all on function campus.can_manage_notifications(uuid) from public, anon;
grant execute on function campus.can_manage_notifications(uuid) to authenticated, service_role;

-- ── 2. campus.announcements ─────────────────────────────────────────────────
create table if not exists campus.announcements (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references campus.organizations(id) on delete cascade,
  title         text not null check (length(btrim(title)) between 1 and 200),
  body          text not null check (length(btrim(body)) between 1 and 10000),
  audience_type text not null check (audience_type in ('all', 'batch', 'department', 'staff', 'students')),
  audience_id   uuid,
  pinned        boolean not null default false,
  published_at  timestamptz,
  expires_at    timestamptz,
  created_by    uuid references public.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (id, org_id),
  check (
    (audience_type in ('batch', 'department') and audience_id is not null)
    or (audience_type in ('all', 'staff', 'students') and audience_id is null)
  ),
  check (expires_at is null or published_at is null or expires_at > published_at)
);

create index if not exists idx_announcements_org_feed
  on campus.announcements (org_id, pinned desc, published_at desc nulls last, created_at desc);
create index if not exists idx_announcements_org_audience
  on campus.announcements (org_id, audience_type, audience_id)
  where audience_id is not null;
create index if not exists idx_announcements_created_by
  on campus.announcements (created_by)
  where created_by is not null;

create or replace function campus.check_announcement_audience()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.audience_type = 'batch' then
    if not exists (
      select 1 from campus.batches b
       where b.id = new.audience_id and b.org_id = new.org_id
    ) then
      raise exception 'Target batch does not exist in this college.'
        using errcode = '23514';
    end if;
  elsif new.audience_type = 'department' then
    if not exists (
      select 1 from campus.departments d
       where d.id = new.audience_id and d.org_id = new.org_id
    ) then
      raise exception 'Target department does not exist in this college.'
        using errcode = '23514';
    end if;
  end if;
  return new;
end $$;

revoke all on function campus.check_announcement_audience() from public, anon, authenticated;

drop trigger if exists announcements_audience_check on campus.announcements;
create trigger announcements_audience_check
  before insert or update of org_id, audience_type, audience_id
  on campus.announcements
  for each row execute function campus.check_announcement_audience();

drop trigger if exists announcements_updated_at on campus.announcements;
create trigger announcements_updated_at
  before update on campus.announcements
  for each row execute function public.update_updated_at();

drop trigger if exists audit_row on campus.announcements;
create trigger audit_row
  after insert or update or delete on campus.announcements
  for each row execute function campus.audit_row();

create or replace function campus.can_view_announcement(
  p_org_id        uuid,
  p_audience_type text,
  p_audience_id   uuid,
  p_published_at  timestamptz,
  p_expires_at    timestamptz
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    campus.can_manage_notifications(p_org_id)
    or campus.is_platform_admin()
    or (
      p_published_at is not null
      and p_published_at <= now()
      and (p_expires_at is null or p_expires_at > now())
      and campus.org_is_active(p_org_id)
      and exists (
        select 1
          from campus.org_memberships m
         where m.org_id = p_org_id
           and m.user_id = (select auth.uid())
           and m.status = 'active'
           and (
             p_audience_type = 'all'
             or (p_audience_type = 'students' and m.role = 'student')
             or (p_audience_type = 'staff' and m.role <> 'student')
             or (
               p_audience_type = 'department'
               and p_audience_id is not null
               and m.department_id = p_audience_id
             )
             or (
               p_audience_type = 'batch'
               and p_audience_id is not null
               and (
                 exists (
                   select 1 from campus.batch_members bm
                    where bm.org_id = p_org_id
                      and bm.batch_id = p_audience_id
                      and bm.user_id = m.user_id
                 )
                 or exists (
                   select 1 from campus.batch_faculty bf
                    where bf.org_id = p_org_id
                      and bf.batch_id = p_audience_id
                      and bf.user_id = m.user_id
                 )
               )
             )
           )
      )
    );
$$;

revoke all on function campus.can_view_announcement(uuid, text, uuid, timestamptz, timestamptz) from public, anon;
grant execute on function campus.can_view_announcement(uuid, text, uuid, timestamptz, timestamptz) to authenticated, service_role;

-- ── 3. campus.notification_jobs ─────────────────────────────────────────────
create table if not exists campus.notification_jobs (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references campus.organizations(id) on delete cascade,
  channel           text not null check (channel in ('in_app', 'email')),
  event_kind        text not null check (event_kind in (
                      'announcement',
                      'exam_reminder',
                      'faculty_reminder',
                      'schedule_change',
                      'admit_card',
                      'exam_start',
                      'submission_receipt',
                      'result_published',
                      'reeval_deadline',
                      'drive_announcement',
                      'bulk_broadcast'
                    )),
  recipient_user_id uuid references public.users(id) on delete set null,
  recipient_email   text check (
                      recipient_email is null
                      or (length(btrim(recipient_email)) between 3 and 320 and position('@' in recipient_email) > 1)
                    ),
  subject           text not null check (length(btrim(subject)) between 1 and 240),
  body              text not null check (length(body) <= 20000),
  template_data     jsonb not null default '{}'::jsonb check (jsonb_typeof(template_data) = 'object'),
  scheduled_for     timestamptz not null default now(),
  status            text not null default 'queued' check (status in (
                      'scheduled',
                      'queued',
                      'sending',
                      'sent',
                      'failed',
                      'skipped_unconfigured',
                      'skipped_preference'
                    )),
  attempts          integer not null default 0 check (attempts >= 0 and attempts <= 100),
  max_attempts      integer not null default 5 check (max_attempts >= 1 and max_attempts <= 20),
  next_run_at       timestamptz not null default now(),
  last_error        text check (last_error is null or length(last_error) <= 2000),
  created_by        uuid references public.users(id) on delete set null,
  created_at        timestamptz not null default now(),
  sent_at           timestamptz,
  updated_at        timestamptz not null default now(),
  check (channel <> 'in_app' or recipient_user_id is not null),
  check (channel <> 'email' or recipient_email is not null or recipient_user_id is not null)
);

create index if not exists idx_notification_jobs_status_next_run
  on campus.notification_jobs (status, next_run_at);
create index if not exists idx_notification_jobs_org_created
  on campus.notification_jobs (org_id, created_at desc);
create index if not exists idx_notification_jobs_org_event_status
  on campus.notification_jobs (org_id, event_kind, status);
create index if not exists idx_notification_jobs_recipient_user
  on campus.notification_jobs (recipient_user_id, org_id)
  where recipient_user_id is not null;
create index if not exists idx_notification_jobs_created_by
  on campus.notification_jobs (created_by)
  where created_by is not null;

drop trigger if exists notification_jobs_updated_at on campus.notification_jobs;
create trigger notification_jobs_updated_at
  before update on campus.notification_jobs
  for each row execute function public.update_updated_at();

-- ── 4. campus.notification_preferences ──────────────────────────────────────
create table if not exists campus.notification_preferences (
  org_id           uuid not null references campus.organizations(id) on delete cascade,
  user_id          uuid not null references public.users(id) on delete cascade,
  email_enabled    boolean not null default true,
  in_app_enabled   boolean not null default true,
  muted_categories text[] not null default '{}'::text[],
  updated_at       timestamptz not null default now(),
  primary key (org_id, user_id),
  check (
    muted_categories <@ array[
      'announcement',
      'exam_reminder',
      'faculty_reminder',
      'schedule_change',
      'admit_card',
      'exam_start',
      'submission_receipt',
      'result_published',
      'reeval_deadline',
      'drive_announcement',
      'bulk_broadcast'
    ]::text[]
  )
);

create index if not exists idx_notification_preferences_user
  on campus.notification_preferences (user_id);

drop trigger if exists notification_preferences_updated_at on campus.notification_preferences;
create trigger notification_preferences_updated_at
  before update on campus.notification_preferences
  for each row execute function public.update_updated_at();

-- ── 5. Audience resolution helper (service_role / owner only) ───────────────
create or replace function campus.resolve_notification_audience(
  p_org_id        uuid,
  p_audience_type text,
  p_audience_id   uuid default null
)
returns table (
  user_id   uuid,
  email     text,
  full_name text
)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct m.user_id, u.email, u.full_name
    from campus.org_memberships m
    join public.users u on u.id = m.user_id
   where m.org_id = p_org_id
     and m.status = 'active'
     and campus.org_is_active(p_org_id)
     and (
       p_audience_type = 'all'
       or (p_audience_type = 'students' and m.role = 'student')
       or (p_audience_type = 'staff' and m.role <> 'student')
       or (
         p_audience_type = 'department'
         and p_audience_id is not null
         and m.department_id = p_audience_id
       )
       or (
         p_audience_type = 'batch'
         and p_audience_id is not null
         and (
           exists (
             select 1 from campus.batch_members bm
              where bm.org_id = p_org_id
                and bm.batch_id = p_audience_id
                and bm.user_id = m.user_id
           )
           or exists (
             select 1 from campus.batch_faculty bf
              where bf.org_id = p_org_id
                and bf.batch_id = p_audience_id
                and bf.user_id = m.user_id
           )
         )
       )
     )
   order by u.full_name, m.user_id;
$$;

revoke all on function campus.resolve_notification_audience(uuid, text, uuid) from public, anon, authenticated;
grant execute on function campus.resolve_notification_audience(uuid, text, uuid) to service_role;

-- ── 6. Strict RLS & Privileges ──────────────────────────────────────────────
alter table campus.announcements enable row level security;
alter table campus.announcements force row level security;
alter table campus.notification_jobs enable row level security;
alter table campus.notification_jobs force row level security;
alter table campus.notification_preferences enable row level security;
alter table campus.notification_preferences force row level security;

revoke all on campus.announcements, campus.notification_jobs, campus.notification_preferences from public, anon;
grant select, insert, update, delete on campus.announcements, campus.notification_jobs, campus.notification_preferences to authenticated;
grant all on campus.announcements, campus.notification_jobs, campus.notification_preferences to service_role;

-- campus.announcements policies
drop policy if exists announcements_select on campus.announcements;
create policy announcements_select
  on campus.announcements
  for select
  to authenticated
  using (campus.can_view_announcement(org_id, audience_type, audience_id, published_at, expires_at));

drop policy if exists announcements_insert on campus.announcements;
create policy announcements_insert
  on campus.announcements
  for insert
  to authenticated
  with check (campus.can_manage_notifications(org_id));

drop policy if exists announcements_update on campus.announcements;
create policy announcements_update
  on campus.announcements
  for update
  to authenticated
  using (campus.can_manage_notifications(org_id))
  with check (campus.can_manage_notifications(org_id));

drop policy if exists announcements_delete on campus.announcements;
create policy announcements_delete
  on campus.announcements
  for delete
  to authenticated
  using (campus.can_manage_notifications(org_id));

-- campus.notification_jobs policies (staff manage & view delivery logs; users read own inbox via public.notifications)
drop policy if exists notification_jobs_select on campus.notification_jobs;
create policy notification_jobs_select
  on campus.notification_jobs
  for select
  to authenticated
  using (campus.can_manage_notifications(org_id) or campus.is_platform_admin());

drop policy if exists notification_jobs_insert on campus.notification_jobs;
create policy notification_jobs_insert
  on campus.notification_jobs
  for insert
  to authenticated
  with check (campus.can_manage_notifications(org_id));

drop policy if exists notification_jobs_update on campus.notification_jobs;
create policy notification_jobs_update
  on campus.notification_jobs
  for update
  to authenticated
  using (campus.can_manage_notifications(org_id))
  with check (campus.can_manage_notifications(org_id));

drop policy if exists notification_jobs_delete on campus.notification_jobs;
create policy notification_jobs_delete
  on campus.notification_jobs
  for delete
  to authenticated
  using (campus.can_manage_notifications(org_id));

-- campus.notification_preferences policies (users manage ONLY own org-scoped preferences)
drop policy if exists notification_prefs_select on campus.notification_preferences;
create policy notification_prefs_select
  on campus.notification_preferences
  for select
  to authenticated
  using (user_id = (select auth.uid()) and campus.is_org_member(org_id));

drop policy if exists notification_prefs_insert on campus.notification_preferences;
create policy notification_prefs_insert
  on campus.notification_preferences
  for insert
  to authenticated
  with check (user_id = (select auth.uid()) and campus.is_org_member(org_id));

drop policy if exists notification_prefs_update on campus.notification_preferences;
create policy notification_prefs_update
  on campus.notification_preferences
  for update
  to authenticated
  using (user_id = (select auth.uid()) and campus.is_org_member(org_id))
  with check (user_id = (select auth.uid()) and campus.is_org_member(org_id));

drop policy if exists notification_prefs_delete on campus.notification_preferences;
create policy notification_prefs_delete
  on campus.notification_preferences
  for delete
  to authenticated
  using (user_id = (select auth.uid()) and campus.is_org_member(org_id));
