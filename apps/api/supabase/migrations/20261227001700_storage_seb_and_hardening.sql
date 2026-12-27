-- Migration 20261227001700: Private Supabase Storage file metadata + Safe Exam Browser (SEB) per-exam config.
-- Additive, idempotent, RLS-enforced, tenant-isolated.

create table if not exists campus.stored_files (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references campus.organizations(id) on delete restrict,
  owner_user_id     uuid not null references auth.users(id) on delete restrict,
  purpose           text not null check (purpose in (
                      'question_image',
                      'question_video',
                      'question_attachment',
                      'question_audio',
                      'answer_file',
                      'answer_pdf',
                      'answer_image',
                      'answer_handwritten',
                      'answer_audio',
                      'answer_video',
                      'lab_record',
                      'project_report',
                      'viva_recording',
                      'objection_evidence',
                      'incident_evidence'
                    )),
  entity_type       text not null check (entity_type in (
                      'question', 'attempt_answer', 'assignment', 'objection', 'incident', 'scorecard'
                    )),
  entity_id         uuid,
  bucket            text not null default 'campus-assessment-files',
  object_key        text not null,
  original_name     text not null check (char_length(original_name) between 1 and 255),
  mime_type         text not null check (char_length(mime_type) between 3 and 120),
  size_bytes        bigint not null check (size_bytes > 0 and size_bytes <= 104857600),
  sha256_hex        text not null check (sha256_hex ~ '^[a-f0-9]{64}$'),
  storage_provider  text not null check (storage_provider in ('supabase', 'local_dev')),
  status            text not null default 'active' check (status in ('pending_upload', 'active', 'quarantined', 'deleted')),
  retention_until   timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz,
  unique (bucket, object_key)
);

create index if not exists idx_stored_files_org_purpose on campus.stored_files (org_id, purpose, created_at desc);
create index if not exists idx_stored_files_entity on campus.stored_files (org_id, entity_type, entity_id);
create index if not exists idx_stored_files_owner on campus.stored_files (owner_user_id, created_at desc);

alter table campus.stored_files enable row level security;

drop policy if exists stored_files_select_scoped on campus.stored_files;
create policy stored_files_select_scoped on campus.stored_files
  for select to authenticated
  using (
    status <> 'deleted'
    and (
      owner_user_id = (select auth.uid())
      or campus.is_platform_admin()
      or (
        campus.has_org_permission(org_id, 'assessments.create')
        or campus.has_org_permission(org_id, 'content.create')
        or campus.has_org_permission(org_id, 'assessments.grade')
        or campus.has_org_permission(org_id, 'assessments.invigilate')
        or campus.has_org_permission(org_id, 'audit.view')
        or campus.has_org_permission(org_id, 'org.manage')
      )
    )
  );

-- Authenticated writes are denied; uploads/deletes go through Campus API validation + asSystem after access check.
drop policy if exists stored_files_no_direct_write on campus.stored_files;
revoke insert, update, delete on campus.stored_files from anon, authenticated;
grant select on campus.stored_files to authenticated;

-- ── Safe Exam Browser (SEB) per-assignment configuration ────────────────────

create table if not exists campus.assignment_seb_configs (
  assignment_id         uuid primary key references campus.assignments(id) on delete cascade,
  org_id                uuid not null references campus.organizations(id) on delete restrict,
  enabled               boolean not null default false,
  start_url             text not null,
  allowed_url_patterns  text[] not null default '{}',
  prohibited_processes  text[] not null default array['AnyDesk','TeamViewer','Discord','Slack','Zoom','mstsc','OBS'],
  permitted_processes   text[] not null default '{}',
  allow_quit            boolean not null default true,
  quit_password_hash    text check (quit_password_hash is null or quit_password_hash ~ '^[a-f0-9]{64}$'),
  allow_screen_capture  boolean not null default false,
  allow_virtual_machine boolean not null default false,
  enable_print_screen   boolean not null default false,
  browser_view_mode     text not null default 'fullscreen' check (browser_view_mode in ('fullscreen', 'window')),
  send_browser_exam_key boolean not null default true,
  exam_key_salt         text not null check (exam_key_salt ~ '^[a-f0-9]{32,128}$'),
  config_key            text not null check (config_key ~ '^[a-f0-9]{64}$'),
  certificate_pins      text[] not null default '{}',
  updated_by            uuid references auth.users(id),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create index if not exists idx_assignment_seb_org on campus.assignment_seb_configs (org_id);

alter table campus.assignment_seb_configs enable row level security;

drop policy if exists assignment_seb_select_staff on campus.assignment_seb_configs;
create policy assignment_seb_select_staff on campus.assignment_seb_configs
  for select to authenticated
  using (
    campus.is_platform_admin()
    or campus.has_org_permission(org_id, 'assessments.create')
    or campus.has_org_permission(org_id, 'assessments.invigilate')
    or campus.has_org_permission(org_id, 'reports.view')
    or campus.has_org_permission(org_id, 'audit.view')
    or campus.has_org_permission(org_id, 'org.manage')
  );

revoke insert, update, delete on campus.assignment_seb_configs from anon, authenticated;
grant select on campus.assignment_seb_configs to authenticated;

-- Allow native 'seb' delivery mode alongside legacy 'seb_pending_ext' (no breaking change).
do $$
declare
  cname text;
begin
  select con.conname into cname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
   where nsp.nspname = 'campus'
     and rel.relname = 'assignment_security_settings'
     and con.contype = 'c'
     and pg_get_constraintdef(con.oid) like '%delivery_mode%';
  if cname is not null then
    execute format('alter table campus.assignment_security_settings drop constraint %I', cname);
  end if;
  alter table campus.assignment_security_settings
    add constraint assignment_security_settings_delivery_mode_check
    check (delivery_mode in ('standard', 'monitored', 'computer_lab', 'seb', 'seb_pending_ext'));
end $$;
