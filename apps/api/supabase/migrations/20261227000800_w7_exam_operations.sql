-- =============================================================================
-- W7: Exam Operations, Scheduling, Centres/Rooms, Attendance, Admit Cards,
--     Interruptions, Attempt Reopenings & Accommodations v2
-- Checklist IDs: A1.10, A2.07, A2.08, D5.03-D5.05, E4.01-E4.11, F1.01-F1.11,
--                F2.01, F2.03-F2.06, F2.08, F2.09, I3.06, I4.01-I4.12
--
-- DO NOT apply to any live/Supabase database without explicit owner approval.
-- =============================================================================

-- ── 1. Exam Centres ──────────────────────────────────────────────────────────
create table if not exists campus.exam_centres (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references campus.organizations(id) on delete cascade,
  campus_id   uuid,
  name        text not null check (length(btrim(name)) between 1 and 150),
  code        text not null check (length(btrim(code)) between 1 and 40),
  address     text check (address is null or length(address) <= 500),
  status      text not null default 'active' check (status in ('active', 'archived')),
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, org_id),
  unique (org_id, code),
  check ((status = 'archived') = (archived_at is not null)),
  foreign key (campus_id, org_id) references campus.campuses(id, org_id) on delete restrict
);

create index if not exists exam_centres_org_status_idx
  on campus.exam_centres (org_id, status);
create index if not exists exam_centres_campus_idx
  on campus.exam_centres (campus_id, org_id)
  where campus_id is not null;

-- ── 2. Exam Rooms & Labs ─────────────────────────────────────────────────────
create table if not exists campus.exam_rooms (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references campus.organizations(id) on delete cascade,
  centre_id         uuid not null,
  name              text not null check (length(btrim(name)) between 1 and 120),
  code              text not null check (length(btrim(code)) between 1 and 40),
  room_type         text not null check (room_type in ('hall', 'computer_lab', 'classroom', 'viva_room')),
  seating_capacity  integer not null check (seating_capacity > 0 and seating_capacity <= 5000),
  workstation_count integer not null default 0 check (workstation_count >= 0 and workstation_count <= 5000),
  status            text not null default 'active' check (status in ('active', 'maintenance', 'archived')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (id, org_id),
  unique (centre_id, code),
  foreign key (centre_id, org_id) references campus.exam_centres(id, org_id) on delete restrict
);

create index if not exists exam_rooms_org_status_idx
  on campus.exam_rooms (org_id, status);
create index if not exists exam_rooms_centre_idx
  on campus.exam_rooms (centre_id, org_id);

-- ── 3. Lab Workstations ──────────────────────────────────────────────────────
create table if not exists campus.exam_workstations (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references campus.organizations(id) on delete cascade,
  room_id    uuid not null,
  label      text not null check (length(btrim(label)) between 1 and 60),
  specs      jsonb not null default '{}'::jsonb
             check (jsonb_typeof(specs) = 'object' and length(specs::text) <= 4000),
  status     text not null default 'active' check (status in ('active', 'maintenance', 'offline')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, org_id),
  unique (id, room_id, org_id),
  unique (room_id, label),
  foreign key (room_id, org_id) references campus.exam_rooms(id, org_id) on delete cascade
);

create index if not exists exam_workstations_org_status_idx
  on campus.exam_workstations (org_id, status);
create index if not exists exam_workstations_room_idx
  on campus.exam_workstations (room_id, org_id);

-- ── 4. Exam Sessions (Schedule Slots) ────────────────────────────────────────
create table if not exists campus.exam_sessions (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references campus.organizations(id) on delete cascade,
  assignment_id      uuid not null,
  room_id            uuid,
  session_label      text not null check (length(btrim(session_label)) between 1 and 120),
  starts_at          timestamptz not null,
  ends_at            timestamptz not null,
  lab_practical      boolean not null default false,
  status             text not null default 'scheduled'
                     check (status in ('scheduled', 'delayed', 'active', 'paused', 'completed', 'cancelled')),
  delay_minutes      integer not null default 0 check (delay_minutes >= 0 and delay_minutes <= 1440),
  pause_reason       text check (pause_reason is null or length(pause_reason) <= 1000),
  paused_at          timestamptz,
  resumed_at         timestamptz,
  overdue_flagged_at timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, org_id),
  check (ends_at > starts_at),
  foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete cascade,
  foreign key (room_id, org_id) references campus.exam_rooms(id, org_id) on delete restrict
);

create index if not exists exam_sessions_org_window_idx
  on campus.exam_sessions (org_id, starts_at, ends_at);
create index if not exists exam_sessions_org_status_idx
  on campus.exam_sessions (org_id, status);
create index if not exists exam_sessions_assignment_idx
  on campus.exam_sessions (assignment_id, org_id);
create index if not exists exam_sessions_room_window_idx
  on campus.exam_sessions (room_id, starts_at, ends_at)
  where room_id is not null;

-- ── 5. Exam Seating ──────────────────────────────────────────────────────────
create table if not exists campus.exam_seating (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references campus.organizations(id) on delete cascade,
  session_id     uuid not null,
  user_id        uuid not null,
  room_id        uuid,
  workstation_id uuid,
  seat_number    text not null check (length(btrim(seat_number)) between 1 and 40),
  created_at     timestamptz not null default now(),
  unique (session_id, user_id),
  unique (session_id, seat_number),
  foreign key (session_id, org_id) references campus.exam_sessions(id, org_id) on delete cascade,
  foreign key (org_id, user_id) references campus.org_memberships(org_id, user_id) on delete cascade,
  foreign key (room_id, org_id) references campus.exam_rooms(id, org_id) on delete restrict,
  foreign key (workstation_id, org_id) references campus.exam_workstations(id, org_id) on delete restrict
);

create unique index if not exists uq_exam_seating_session_workstation
  on campus.exam_seating (session_id, workstation_id)
  where workstation_id is not null;
create index if not exists exam_seating_org_user_idx
  on campus.exam_seating (org_id, user_id);
create index if not exists exam_seating_session_idx
  on campus.exam_seating (session_id, org_id);
create index if not exists exam_seating_room_idx
  on campus.exam_seating (room_id, org_id)
  where room_id is not null;
create index if not exists exam_seating_workstation_idx
  on campus.exam_seating (workstation_id, org_id)
  where workstation_id is not null;

-- ── 6. Exam Invigilators (Staff-Only) ────────────────────────────────────────
create table if not exists campus.exam_invigilators (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references campus.organizations(id) on delete cascade,
  session_id  uuid not null,
  user_id     uuid not null,
  role_label  text not null default 'invigilator' check (length(btrim(role_label)) between 1 and 60),
  assigned_by uuid references public.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  unique (session_id, user_id),
  foreign key (session_id, org_id) references campus.exam_sessions(id, org_id) on delete cascade,
  foreign key (org_id, user_id) references campus.org_memberships(org_id, user_id) on delete cascade
);

create index if not exists exam_invigilators_org_user_idx
  on campus.exam_invigilators (org_id, user_id);
create index if not exists exam_invigilators_session_idx
  on campus.exam_invigilators (session_id, org_id);
create index if not exists exam_invigilators_assigned_by_idx
  on campus.exam_invigilators (assigned_by)
  where assigned_by is not null;

-- ── 7. Exam Attendance, Identity Verification & Start Authorisation ──────────
create table if not exists campus.exam_attendance (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references campus.organizations(id) on delete cascade,
  assignment_id     uuid not null,
  session_id        uuid,
  user_id           uuid not null,
  status            text not null default 'expected'
                    check (status in ('expected', 'checked_in', 'present', 'absent', 'late', 'excused')),
  checked_in_at     timestamptz,
  identity_verified boolean not null default false,
  verified_by       uuid references public.users(id) on delete set null,
  identity_note     text check (identity_note is null or length(identity_note) <= 500),
  start_authorized  boolean not null default false,
  authorized_by     uuid references public.users(id) on delete set null,
  authorized_at     timestamptz,
  late_reason       text check (late_reason is null or length(late_reason) <= 500),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (assignment_id, user_id),
  foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete cascade,
  foreign key (session_id, org_id) references campus.exam_sessions(id, org_id) on delete set null (session_id),
  foreign key (org_id, user_id) references campus.org_memberships(org_id, user_id) on delete cascade
);

create index if not exists exam_attendance_org_assignment_status_idx
  on campus.exam_attendance (org_id, assignment_id, status);
create index if not exists exam_attendance_session_idx
  on campus.exam_attendance (session_id, org_id)
  where session_id is not null;
create index if not exists exam_attendance_org_user_idx
  on campus.exam_attendance (org_id, user_id);
create index if not exists exam_attendance_verified_by_idx
  on campus.exam_attendance (verified_by)
  where verified_by is not null;
create index if not exists exam_attendance_authorized_by_idx
  on campus.exam_attendance (authorized_by)
  where authorized_by is not null;

-- ── 8. Admit Cards ───────────────────────────────────────────────────────────
create table if not exists campus.admit_cards (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references campus.organizations(id) on delete cascade,
  assignment_id     uuid not null,
  user_id           uuid not null,
  card_number       text not null check (length(btrim(card_number)) between 4 and 64),
  verification_code text not null check (length(btrim(verification_code)) between 6 and 64),
  room_label        text check (room_label is null or length(room_label) <= 160),
  seat_number       text check (seat_number is null or length(seat_number) <= 40),
  issued_at         timestamptz not null default now(),
  issued_by         uuid references public.users(id) on delete set null,
  revoked_at        timestamptz,
  unique (assignment_id, user_id),
  unique (org_id, card_number),
  unique (verification_code),
  foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete cascade,
  foreign key (org_id, user_id) references campus.org_memberships(org_id, user_id) on delete cascade
);

create index if not exists admit_cards_org_assignment_idx
  on campus.admit_cards (org_id, assignment_id);
create index if not exists admit_cards_org_user_idx
  on campus.admit_cards (org_id, user_id);
create index if not exists admit_cards_issued_by_idx
  on campus.admit_cards (issued_by)
  where issued_by is not null;

-- ── 9. Exam Interruptions & Live Incidents ───────────────────────────────────
create table if not exists campus.exam_interruptions (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references campus.organizations(id) on delete cascade,
  assignment_id   uuid,
  session_id      uuid,
  kind            text not null
                  check (kind in ('delayed_start', 'emergency_pause', 'reschedule', 'technical_issue', 'network_outage', 'reopen')),
  severity        text not null default 'medium'
                  check (severity in ('low', 'medium', 'high', 'critical')),
  reason          text not null check (length(btrim(reason)) between 3 and 2000),
  started_at      timestamptz not null default now(),
  resolved_at     timestamptz,
  resolution_note text check (resolution_note is null or length(resolution_note) <= 2000),
  actor_id        uuid references public.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (resolved_at is null or resolved_at >= started_at),
  foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete cascade,
  foreign key (session_id, org_id) references campus.exam_sessions(id, org_id) on delete set null (session_id)
);

create index if not exists exam_interruptions_org_created_idx
  on campus.exam_interruptions (org_id, created_at desc);
create index if not exists exam_interruptions_org_open_idx
  on campus.exam_interruptions (org_id, severity)
  where resolved_at is null;
create index if not exists exam_interruptions_assignment_idx
  on campus.exam_interruptions (assignment_id, org_id)
  where assignment_id is not null;
create index if not exists exam_interruptions_session_idx
  on campus.exam_interruptions (session_id, org_id)
  where session_id is not null;
create index if not exists exam_interruptions_actor_idx
  on campus.exam_interruptions (actor_id)
  where actor_id is not null;

-- ── 10. Attempt Reopenings (Immutable Audit) ─────────────────────────────────
create table if not exists campus.attempt_reopenings (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references campus.organizations(id) on delete cascade,
  assignment_id  uuid not null,
  attempt_id     uuid not null,
  user_id        uuid not null references public.users(id) on delete cascade,
  reason         text not null check (length(btrim(reason)) between 5 and 2000),
  extra_minutes  integer not null default 0 check (extra_minutes >= 0 and extra_minutes <= 360),
  reopened_until timestamptz,
  authorized_by  uuid references public.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete restrict,
  foreign key (attempt_id, org_id) references public.test_attempts(id, org_id) on delete restrict
);

create index if not exists attempt_reopenings_org_created_idx
  on campus.attempt_reopenings (org_id, created_at desc);
create index if not exists attempt_reopenings_assignment_idx
  on campus.attempt_reopenings (assignment_id, org_id);
create index if not exists attempt_reopenings_attempt_idx
  on campus.attempt_reopenings (attempt_id, org_id);
create index if not exists attempt_reopenings_user_idx
  on campus.attempt_reopenings (user_id);
create index if not exists attempt_reopenings_authorized_by_idx
  on campus.attempt_reopenings (authorized_by)
  where authorized_by is not null;

-- ── 11. Extend Assignment Accommodations (Fixed/%/Separate Attempt) ──────────
alter table campus.assignment_accommodations
  add column if not exists extra_minutes_fixed integer not null default 0,
  add column if not exists separate_attempt_allowed boolean not null default false,
  add column if not exists alt_arrangement_note text,
  add column if not exists updated_at timestamptz not null default now();

alter table campus.assignment_accommodations
  drop constraint if exists assignment_accommodations_extra_percent_check;
alter table campus.assignment_accommodations
  add constraint assignment_accommodations_extra_percent_check
  check (extra_percent >= 0 and extra_percent <= 100);

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'campus.assignment_accommodations'::regclass
       and conname = 'assignment_accommodations_extra_minutes_fixed_check'
  ) then
    alter table campus.assignment_accommodations
      add constraint assignment_accommodations_extra_minutes_fixed_check
      check (extra_minutes_fixed >= 0 and extra_minutes_fixed <= 360);
  end if;

  if not exists (
    select 1 from pg_constraint
     where conrelid = 'campus.assignment_accommodations'::regclass
       and conname = 'assignment_accommodations_alt_arrangement_note_check'
  ) then
    alter table campus.assignment_accommodations
      add constraint assignment_accommodations_alt_arrangement_note_check
      check (alt_arrangement_note is null or length(alt_arrangement_note) <= 1000);
  end if;
end $$;

create index if not exists assignment_accommodations_org_user_idx
  on campus.assignment_accommodations (org_id, user_id);
create index if not exists assignment_accommodations_created_by_idx
  on campus.assignment_accommodations (created_by)
  where created_by is not null;

-- ── 12. Integrity Triggers (Same-org, Staff-only, Capacity, Immutability) ────

create or replace function campus.check_exam_invigilator_staff() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_role campus.org_role;
  v_status text;
begin
  select m.role, m.status::text
    into v_role, v_status
    from campus.org_memberships m
   where m.org_id = new.org_id
     and m.user_id = new.user_id;

  if not found then
    raise exception 'Invigilator must be an active member of this college'
      using errcode = 'foreign_key_violation';
  end if;

  if v_status <> 'active' then
    raise exception 'Invigilator membership must be active'
      using errcode = 'check_violation';
  end if;

  if v_role = 'student' then
    raise exception 'Students cannot be assigned as exam invigilators'
      using errcode = 'check_violation';
  end if;

  return new;
end $$;

revoke all on function campus.check_exam_invigilator_staff() from public, anon, authenticated;

drop trigger if exists trg_exam_invigilator_staff on campus.exam_invigilators;
create trigger trg_exam_invigilator_staff
  before insert or update of org_id, user_id on campus.exam_invigilators
  for each row execute function campus.check_exam_invigilator_staff();

create or replace function campus.check_exam_seating_integrity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_role campus.org_role;
  v_session_room uuid;
  v_ws_room uuid;
  v_capacity integer;
  v_count integer;
begin
  select m.role into v_role
    from campus.org_memberships m
   where m.org_id = new.org_id
     and m.user_id = new.user_id
     and m.status = 'active';

  if not found or v_role <> 'student' then
    raise exception 'Only active students of this college can be assigned exam seats'
      using errcode = 'check_violation';
  end if;

  select s.room_id into v_session_room
    from campus.exam_sessions s
   where s.id = new.session_id
     and s.org_id = new.org_id;

  if not found then
    raise exception 'Exam session not found in this college'
      using errcode = 'foreign_key_violation';
  end if;

  if new.room_id is null then
    new.room_id := v_session_room;
  elsif v_session_room is not null and new.room_id <> v_session_room then
    raise exception 'Seated room must match the exam session room'
      using errcode = 'check_violation';
  end if;

  if new.workstation_id is not null then
    select w.room_id into v_ws_room
      from campus.exam_workstations w
     where w.id = new.workstation_id
       and w.org_id = new.org_id;

    if not found then
      raise exception 'Workstation not found in this college'
        using errcode = 'foreign_key_violation';
    end if;

    if new.room_id is null or v_ws_room <> new.room_id then
      raise exception 'Workstation must belong to the assigned exam room'
        using errcode = 'check_violation';
    end if;
  end if;

  if new.room_id is not null then
    select r.seating_capacity into v_capacity
      from campus.exam_rooms r
     where r.id = new.room_id
       and r.org_id = new.org_id
       for update;

    select count(*)::integer into v_count
      from campus.exam_seating es
     where es.session_id = new.session_id
       and es.room_id = new.room_id
       and (tg_op = 'INSERT' or es.id <> new.id);

    if v_count >= v_capacity then
      raise exception 'Exam room seating capacity (%) exceeded', v_capacity
        using errcode = 'check_violation';
    end if;
  end if;

  return new;
end $$;

revoke all on function campus.check_exam_seating_integrity() from public, anon, authenticated;

drop trigger if exists trg_exam_seating_integrity on campus.exam_seating;
create trigger trg_exam_seating_integrity
  before insert or update of org_id, session_id, user_id, room_id, workstation_id on campus.exam_seating
  for each row execute function campus.check_exam_seating_integrity();

create or replace function campus.check_exam_session_assignment_match() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_session_assignment uuid;
begin
  if new.session_id is not null then
    select s.assignment_id into v_session_assignment
      from campus.exam_sessions s
     where s.id = new.session_id
       and s.org_id = new.org_id;

    if not found then
      raise exception 'Exam session not found in this college'
        using errcode = 'foreign_key_violation';
    end if;

    if new.assignment_id is not null and v_session_assignment <> new.assignment_id then
      raise exception 'Exam session does not belong to this assignment'
        using errcode = 'check_violation';
    end if;
  end if;

  return new;
end $$;

revoke all on function campus.check_exam_session_assignment_match() from public, anon, authenticated;

drop trigger if exists trg_exam_attendance_session_match on campus.exam_attendance;
create trigger trg_exam_attendance_session_match
  before insert or update of org_id, assignment_id, session_id on campus.exam_attendance
  for each row execute function campus.check_exam_session_assignment_match();

drop trigger if exists trg_exam_interruptions_session_match on campus.exam_interruptions;
create trigger trg_exam_interruptions_session_match
  before insert or update of org_id, assignment_id, session_id on campus.exam_interruptions
  for each row execute function campus.check_exam_session_assignment_match();

create or replace function campus.check_attempt_reopening_integrity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_assignment uuid;
  v_user uuid;
begin
  select a.assignment_id, a.user_id
    into v_assignment, v_user
    from public.test_attempts a
   where a.id = new.attempt_id
     and a.org_id = new.org_id;

  if not found then
    raise exception 'Attempt not found in this college'
      using errcode = 'foreign_key_violation';
  end if;

  if v_assignment is distinct from new.assignment_id then
    raise exception 'Attempt does not belong to the specified assignment'
      using errcode = 'check_violation';
  end if;

  if v_user is distinct from new.user_id then
    raise exception 'Attempt does not belong to the specified student'
      using errcode = 'check_violation';
  end if;

  return new;
end $$;

revoke all on function campus.check_attempt_reopening_integrity() from public, anon, authenticated;

drop trigger if exists trg_attempt_reopening_integrity on campus.attempt_reopenings;
create trigger trg_attempt_reopening_integrity
  before insert on campus.attempt_reopenings
  for each row execute function campus.check_attempt_reopening_integrity();

drop trigger if exists trg_immutable on campus.attempt_reopenings;
create trigger trg_immutable
  before update or delete on campus.attempt_reopenings
  for each row execute function campus.block_mutation();

-- ── 13. updated_at & Audit Triggers ──────────────────────────────────────────
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'exam_centres',
    'exam_rooms',
    'exam_workstations',
    'exam_sessions',
    'exam_attendance',
    'exam_interruptions',
    'assignment_accommodations'
  ] loop
    execute format('drop trigger if exists %I_updated_at on campus.%I', tbl, tbl);
    execute format(
      'create trigger %I_updated_at before update on campus.%I for each row execute function update_updated_at()',
      tbl, tbl
    );
  end loop;

  foreach tbl in array array[
    'exam_centres',
    'exam_rooms',
    'exam_workstations',
    'exam_sessions',
    'exam_seating',
    'exam_invigilators',
    'exam_attendance',
    'admit_cards',
    'exam_interruptions'
  ] loop
    execute format('drop trigger if exists audit_row on campus.%I', tbl);
    execute format(
      'create trigger audit_row after insert or update or delete on campus.%I for each row execute function campus.audit_row()',
      tbl, tbl
    );
  end loop;

  -- Immutable audit table: audit on INSERT only
  execute 'drop trigger if exists audit_row on campus.attempt_reopenings';
  execute 'create trigger audit_row after insert on campus.attempt_reopenings for each row execute function campus.audit_row()';
end $$;

-- ── 14. Strict RLS Policies (to authenticated, (select auth.uid())) ──────────
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'exam_centres',
    'exam_rooms',
    'exam_workstations',
    'exam_sessions',
    'exam_seating',
    'exam_invigilators',
    'exam_attendance',
    'admit_cards',
    'exam_interruptions',
    'attempt_reopenings'
  ] loop
    execute format('alter table campus.%I enable row level security', tbl);
    execute format('revoke all on table campus.%I from public, anon', tbl);
    execute format('grant all on table campus.%I to service_role', tbl);
  end loop;
end $$;

grant select, insert, update, delete on
  campus.exam_centres,
  campus.exam_rooms,
  campus.exam_workstations,
  campus.exam_sessions,
  campus.exam_seating,
  campus.exam_invigilators,
  campus.exam_attendance,
  campus.admit_cards,
  campus.exam_interruptions
to authenticated;

grant select, insert on campus.attempt_reopenings to authenticated;
alter table campus.attempt_reopenings force row level security;

-- exam_centres
drop policy if exists exam_centres_select on campus.exam_centres;
create policy exam_centres_select on campus.exam_centres for select to authenticated
  using (
    (select campus.is_org_member(org_id))
    or (select campus.is_platform_admin())
  );

drop policy if exists exam_centres_write on campus.exam_centres;
create policy exam_centres_write on campus.exam_centres for all to authenticated
  using (
    (select campus.has_org_permission(org_id, 'org.manage'))
    or (select campus.has_org_permission(org_id, 'batches.manage'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
  )
  with check (
    (select campus.has_org_permission(org_id, 'org.manage'))
    or (select campus.has_org_permission(org_id, 'batches.manage'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
  );

-- exam_rooms
drop policy if exists exam_rooms_select on campus.exam_rooms;
create policy exam_rooms_select on campus.exam_rooms for select to authenticated
  using (
    (select campus.is_org_member(org_id))
    or (select campus.is_platform_admin())
  );

drop policy if exists exam_rooms_write on campus.exam_rooms;
create policy exam_rooms_write on campus.exam_rooms for all to authenticated
  using (
    (select campus.has_org_permission(org_id, 'org.manage'))
    or (select campus.has_org_permission(org_id, 'batches.manage'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
  )
  with check (
    (select campus.has_org_permission(org_id, 'org.manage'))
    or (select campus.has_org_permission(org_id, 'batches.manage'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
  );

-- exam_workstations
drop policy if exists exam_workstations_select on campus.exam_workstations;
create policy exam_workstations_select on campus.exam_workstations for select to authenticated
  using (
    (select campus.is_org_member(org_id))
    or (select campus.is_platform_admin())
  );

drop policy if exists exam_workstations_write on campus.exam_workstations;
create policy exam_workstations_write on campus.exam_workstations for all to authenticated
  using (
    (select campus.has_org_permission(org_id, 'org.manage'))
    or (select campus.has_org_permission(org_id, 'batches.manage'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
  )
  with check (
    (select campus.has_org_permission(org_id, 'org.manage'))
    or (select campus.has_org_permission(org_id, 'batches.manage'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
  );

-- exam_sessions
drop policy if exists exam_sessions_select on campus.exam_sessions;
create policy exam_sessions_select on campus.exam_sessions for select to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.invigilate'))
    or (select campus.has_org_permission(org_id, 'reports.view'))
    or (select campus.has_org_permission(org_id, 'audit.view'))
    or (select campus.is_assignment_target(assignment_id))
    or exists (
      select 1 from campus.exam_seating es
       where es.session_id = exam_sessions.id
         and es.user_id = (select auth.uid())
    )
    or exists (
      select 1 from campus.exam_invigilators ei
       where ei.session_id = exam_sessions.id
         and ei.user_id = (select auth.uid())
    )
  );

drop policy if exists exam_sessions_insert on campus.exam_sessions;
create policy exam_sessions_insert on campus.exam_sessions for insert to authenticated
  with check (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.invigilate'))
  );

drop policy if exists exam_sessions_update on campus.exam_sessions;
create policy exam_sessions_update on campus.exam_sessions for update to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.invigilate'))
  )
  with check (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.invigilate'))
  );

drop policy if exists exam_sessions_delete on campus.exam_sessions;
create policy exam_sessions_delete on campus.exam_sessions for delete to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

-- exam_seating
drop policy if exists exam_seating_select on campus.exam_seating;
create policy exam_seating_select on campus.exam_seating for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.invigilate'))
    or (select campus.has_org_permission(org_id, 'reports.view'))
    or (select campus.has_org_permission(org_id, 'audit.view'))
  );

drop policy if exists exam_seating_write on campus.exam_seating;
create policy exam_seating_write on campus.exam_seating for all to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.invigilate'))
  )
  with check (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.invigilate'))
  );

-- exam_invigilators
drop policy if exists exam_invigilators_select on campus.exam_invigilators;
create policy exam_invigilators_select on campus.exam_invigilators for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.invigilate'))
    or (select campus.has_org_permission(org_id, 'reports.view'))
    or (select campus.has_org_permission(org_id, 'audit.view'))
  );

drop policy if exists exam_invigilators_write on campus.exam_invigilators;
create policy exam_invigilators_write on campus.exam_invigilators for all to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'batches.manage'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  )
  with check (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'batches.manage'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

-- exam_attendance
drop policy if exists exam_attendance_select on campus.exam_attendance;
create policy exam_attendance_select on campus.exam_attendance for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.invigilate'))
    or (select campus.has_org_permission(org_id, 'reports.view'))
    or (select campus.has_org_permission(org_id, 'audit.view'))
  );

drop policy if exists exam_attendance_insert on campus.exam_attendance;
create policy exam_attendance_insert on campus.exam_attendance for insert to authenticated
  with check (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.invigilate'))
  );

drop policy if exists exam_attendance_update on campus.exam_attendance;
create policy exam_attendance_update on campus.exam_attendance for update to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.invigilate'))
  )
  with check (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.invigilate'))
  );

drop policy if exists exam_attendance_delete on campus.exam_attendance;
create policy exam_attendance_delete on campus.exam_attendance for delete to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

-- admit_cards
drop policy if exists admit_cards_select on campus.admit_cards;
create policy admit_cards_select on campus.admit_cards for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.invigilate'))
    or (select campus.has_org_permission(org_id, 'reports.view'))
    or (select campus.has_org_permission(org_id, 'audit.view'))
  );

drop policy if exists admit_cards_insert on campus.admit_cards;
create policy admit_cards_insert on campus.admit_cards for insert to authenticated
  with check (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.invigilate'))
  );

drop policy if exists admit_cards_update on campus.admit_cards;
create policy admit_cards_update on campus.admit_cards for update to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.invigilate'))
  )
  with check (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.invigilate'))
  );

drop policy if exists admit_cards_delete on campus.admit_cards;
create policy admit_cards_delete on campus.admit_cards for delete to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

-- exam_interruptions
drop policy if exists exam_interruptions_select on campus.exam_interruptions;
create policy exam_interruptions_select on campus.exam_interruptions for select to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.invigilate'))
    or (select campus.has_org_permission(org_id, 'reports.view'))
    or (select campus.has_org_permission(org_id, 'audit.view'))
  );

drop policy if exists exam_interruptions_insert on campus.exam_interruptions;
create policy exam_interruptions_insert on campus.exam_interruptions for insert to authenticated
  with check (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.invigilate'))
  );

drop policy if exists exam_interruptions_update on campus.exam_interruptions;
create policy exam_interruptions_update on campus.exam_interruptions for update to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.invigilate'))
  )
  with check (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.invigilate'))
  );

drop policy if exists exam_interruptions_delete on campus.exam_interruptions;
create policy exam_interruptions_delete on campus.exam_interruptions for delete to authenticated
  using ((select campus.has_org_permission(org_id, 'org.manage')));

-- attempt_reopenings (append-only immutable audit)
drop policy if exists attempt_reopenings_select on campus.attempt_reopenings;
create policy attempt_reopenings_select on campus.attempt_reopenings for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.invigilate'))
    or (select campus.has_org_permission(org_id, 'reports.view'))
    or (select campus.has_org_permission(org_id, 'audit.view'))
  );

drop policy if exists attempt_reopenings_insert on campus.attempt_reopenings;
create policy attempt_reopenings_insert on campus.attempt_reopenings for insert to authenticated
  with check (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.invigilate'))
  );
