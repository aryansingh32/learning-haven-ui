-- =============================================================================
-- W3 — Standalone Question Bank, Versioning, Review & Import/Export
-- Migration: 20261227000400_w3_question_bank.sql
--
-- Additive & backward-compatible with existing tests.ts, apps/api, and S1
-- public.test_attempt_questions immutable snapshots.
-- =============================================================================

-- ── 1. Fix public.question_groups (passages / reading comprehension) ─────────
alter table public.question_groups
  add column if not exists owner_org_id uuid not null default '00000000-0000-0000-0000-00000000f0f0' references campus.organizations(id),
  add column if not exists created_by uuid references public.users(id) on delete set null,
  add column if not exists title text check (title is null or length(title) <= 200),
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists archived_at timestamptz;

create index if not exists idx_question_groups_owner_org
  on public.question_groups (owner_org_id) where archived_at is null;
create index if not exists idx_question_groups_created_by
  on public.question_groups (created_by) where created_by is not null;

drop trigger if exists trg_question_groups_updated_at on public.question_groups;
create trigger trg_question_groups_updated_at
  before update on public.question_groups
  for each row execute function public.update_updated_at();

alter table public.question_groups enable row level security;
alter table public.question_groups force row level security;

revoke all on public.question_groups from public, anon;
grant select, insert, update, delete on public.question_groups to authenticated;
grant all on public.question_groups to service_role;

drop policy if exists question_groups_select on public.question_groups;
create policy question_groups_select on public.question_groups
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and owner_org_id <> '00000000-0000-0000-0000-00000000f0f0'
    and (
      campus.has_org_permission(owner_org_id, 'content.create')
      or campus.has_org_permission(owner_org_id, 'assessments.create')
      or campus.has_org_permission(owner_org_id, 'reports.view')
    )
  );

drop policy if exists question_groups_insert on public.question_groups;
create policy question_groups_insert on public.question_groups
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and owner_org_id <> '00000000-0000-0000-0000-00000000f0f0'
    and campus.has_org_permission(owner_org_id, 'content.create')
  );

drop policy if exists question_groups_update on public.question_groups;
create policy question_groups_update on public.question_groups
  for update to authenticated
  using (
    (select auth.uid()) is not null
    and owner_org_id <> '00000000-0000-0000-0000-00000000f0f0'
    and campus.has_org_permission(owner_org_id, 'content.create')
  )
  with check (
    (select auth.uid()) is not null
    and owner_org_id <> '00000000-0000-0000-0000-00000000f0f0'
    and campus.has_org_permission(owner_org_id, 'content.create')
  );

drop policy if exists question_groups_delete on public.question_groups;
create policy question_groups_delete on public.question_groups
  for delete to authenticated
  using (
    (select auth.uid()) is not null
    and owner_org_id <> '00000000-0000-0000-0000-00000000f0f0'
    and campus.has_org_permission(owner_org_id, 'content.create')
  );

-- ── 2. Org-scoped human-friendly bank_code generator (Q-00001…) ──────────────
create table if not exists campus.question_code_counters (
  org_id   uuid primary key references campus.organizations(id) on delete cascade,
  next_val integer not null default 1 check (next_val >= 1)
);

alter table campus.question_code_counters enable row level security;
alter table campus.question_code_counters force row level security;
revoke all on campus.question_code_counters from public, anon, authenticated;
grant all on campus.question_code_counters to service_role;

create or replace function campus.next_question_bank_code(p_org_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_num integer;
begin
  insert into campus.question_code_counters (org_id, next_val)
  values (p_org_id, 2)
  on conflict (org_id)
  do update set next_val = campus.question_code_counters.next_val + 1
  returning next_val - 1 into v_num;

  return 'Q-' || lpad(v_num::text, 5, '0');
end $$;

revoke all on function campus.next_question_bank_code(uuid) from public, anon, authenticated;
grant execute on function campus.next_question_bank_code(uuid) to service_role;

-- ── 3. Extend public.testseries_questions backward-compatibly ────────────────
alter table public.testseries_questions
  add column if not exists bank_code text,
  add column if not exists title text,
  add column if not exists instructions text,
  add column if not exists solution_text text,
  add column if not exists subtopic text,
  add column if not exists unit text,
  add column if not exists chapter text,
  add column if not exists subject_id uuid,
  add column if not exists semester_number integer,
  add column if not exists course_id uuid,
  add column if not exists bloom_level text,
  add column if not exists expected_time_seconds integer,
  add column if not exists keywords text[] not null default '{}',
  add column if not exists partial_credit_config jsonb,
  add column if not exists author_id uuid references public.users(id) on delete set null,
  add column if not exists reviewer_id uuid references public.users(id) on delete set null,
  add column if not exists review_status text not null default 'draft',
  add column if not exists reviewed_at timestamptz,
  add column if not exists review_notes text,
  add column if not exists archived_at timestamptz,
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists visibility_scope text not null default 'org',
  add column if not exists department_id uuid,
  add column if not exists language text not null default 'en',
  add column if not exists translation_group_id uuid,
  add column if not exists variant_group_id uuid,
  add column if not exists has_latex boolean not null default false,
  add column if not exists content_hash text;

-- Expand difficulty CHECK to include 'expert'
alter table public.testseries_questions
  drop constraint if exists testseries_questions_difficulty_check,
  add constraint testseries_questions_difficulty_check
    check (difficulty is null or difficulty in ('easy', 'medium', 'hard', 'expert'));

-- Add CHECK constraints safely (idempotent)
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'testseries_questions_title_check') then
    alter table public.testseries_questions
      add constraint testseries_questions_title_check check (title is null or length(title) <= 300);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'testseries_questions_instructions_check') then
    alter table public.testseries_questions
      add constraint testseries_questions_instructions_check check (instructions is null or length(instructions) <= 5000);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'testseries_questions_solution_text_check') then
    alter table public.testseries_questions
      add constraint testseries_questions_solution_text_check check (solution_text is null or length(solution_text) <= 20000);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'testseries_questions_subtopic_check') then
    alter table public.testseries_questions
      add constraint testseries_questions_subtopic_check check (subtopic is null or length(subtopic) <= 120);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'testseries_questions_unit_check') then
    alter table public.testseries_questions
      add constraint testseries_questions_unit_check check (unit is null or length(unit) <= 120);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'testseries_questions_chapter_check') then
    alter table public.testseries_questions
      add constraint testseries_questions_chapter_check check (chapter is null or length(chapter) <= 120);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'testseries_questions_semester_check') then
    alter table public.testseries_questions
      add constraint testseries_questions_semester_check check (semester_number is null or semester_number between 1 and 16);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'testseries_questions_bloom_level_check') then
    alter table public.testseries_questions
      add constraint testseries_questions_bloom_level_check
      check (bloom_level is null or bloom_level in ('remember', 'understand', 'apply', 'analyze', 'evaluate', 'create'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'testseries_questions_expected_time_check') then
    alter table public.testseries_questions
      add constraint testseries_questions_expected_time_check
      check (expected_time_seconds is null or expected_time_seconds > 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'testseries_questions_keywords_check') then
    alter table public.testseries_questions
      add constraint testseries_questions_keywords_check check (cardinality(keywords) <= 30);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'testseries_questions_partial_credit_check') then
    alter table public.testseries_questions
      add constraint testseries_questions_partial_credit_check
      check (partial_credit_config is null or jsonb_typeof(partial_credit_config) = 'object');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'testseries_questions_review_status_check') then
    alter table public.testseries_questions
      add constraint testseries_questions_review_status_check
      check (review_status in ('draft', 'in_review', 'approved', 'rejected', 'archived'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'testseries_questions_review_notes_check') then
    alter table public.testseries_questions
      add constraint testseries_questions_review_notes_check check (review_notes is null or length(review_notes) <= 5000);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'testseries_questions_visibility_scope_check') then
    alter table public.testseries_questions
      add constraint testseries_questions_visibility_scope_check
      check (visibility_scope in ('private', 'department', 'org'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'testseries_questions_language_check') then
    alter table public.testseries_questions
      add constraint testseries_questions_language_check check (length(language) between 2 and 16);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'testseries_questions_bank_code_check') then
    alter table public.testseries_questions
      add constraint testseries_questions_bank_code_check check (bank_code is null or length(bank_code) between 2 and 40);
  end if;
  -- Ensure marks & negative_marks non-negative constraints exist (NOT VALID safe)
  if not exists (select 1 from pg_constraint where conname = 'testseries_questions_marks_nonneg') then
    alter table public.testseries_questions
      add constraint testseries_questions_marks_nonneg check (marks >= 0) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'testseries_questions_negative_marks_nonneg') then
    alter table public.testseries_questions
      add constraint testseries_questions_negative_marks_nonneg check (negative_marks >= 0) not valid;
  end if;
  -- Sanity check for mcq/msq options & correct_options shape (tf check already exists)
  if not exists (select 1 from pg_constraint where conname = 'testseries_questions_mcq_msq_sanity') then
    alter table public.testseries_questions
      add constraint testseries_questions_mcq_msq_sanity check (
        (question_type <> 'mcq' or (
          jsonb_typeof(options) = 'array'
          and jsonb_array_length(options) >= 2
          and jsonb_typeof(correct_options) = 'array'
          and jsonb_array_length(correct_options) = 1
        ))
        and (question_type <> 'msq' or (
          jsonb_typeof(options) = 'array'
          and jsonb_array_length(options) >= 2
          and jsonb_typeof(correct_options) = 'array'
          and jsonb_array_length(correct_options) >= 1
        ))
      ) not valid;
  end if;
  -- Composite FK binds department_id to the same owner_org_id
  if not exists (select 1 from pg_constraint where conname = 'testseries_questions_department_org_fk') then
    alter table public.testseries_questions
      add constraint testseries_questions_department_org_fk
      foreign key (department_id, owner_org_id)
      references campus.departments(id, org_id)
      on delete set null (department_id);
  end if;
end $$;

-- Unique org-scoped bank_code
create unique index if not exists uq_testseries_questions_org_bank_code
  on public.testseries_questions (owner_org_id, bank_code)
  where bank_code is not null;

-- Indexes on every FK, filter, and RLS predicate column
create index if not exists idx_testseries_questions_org_review
  on public.testseries_questions (owner_org_id, review_status) where archived_at is null;
create index if not exists idx_testseries_questions_org_archived
  on public.testseries_questions (owner_org_id, archived_at);
create index if not exists idx_testseries_questions_org_hash
  on public.testseries_questions (owner_org_id, content_hash) where content_hash is not null;
create index if not exists idx_testseries_questions_org_filters
  on public.testseries_questions (owner_org_id, question_type, difficulty, bloom_level);
create index if not exists idx_testseries_questions_author
  on public.testseries_questions (author_id) where author_id is not null;
create index if not exists idx_testseries_questions_reviewer
  on public.testseries_questions (reviewer_id) where reviewer_id is not null;
create index if not exists idx_testseries_questions_department
  on public.testseries_questions (department_id, owner_org_id) where department_id is not null;
create index if not exists idx_testseries_questions_group
  on public.testseries_questions (question_group_id) where question_group_id is not null;
create index if not exists idx_testseries_questions_subject
  on public.testseries_questions (subject_id) where subject_id is not null;
create index if not exists idx_testseries_questions_course
  on public.testseries_questions (course_id) where course_id is not null;
create index if not exists idx_testseries_questions_translation_group
  on public.testseries_questions (translation_group_id) where translation_group_id is not null;
create index if not exists idx_testseries_questions_variant_group
  on public.testseries_questions (variant_group_id) where variant_group_id is not null;
create index if not exists idx_testseries_questions_keywords
  on public.testseries_questions using gin (keywords);

-- Ensure updated_at trigger exists
drop trigger if exists trg_testseries_questions_updated_at on public.testseries_questions;
create trigger trg_testseries_questions_updated_at
  before update on public.testseries_questions
  for each row execute function public.update_updated_at();

-- Auto-assign bank_code on insert when omitted
create or replace function campus.assign_question_bank_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.bank_code is null and new.owner_org_id is not null then
    new.bank_code := campus.next_question_bank_code(new.owner_org_id);
  end if;
  return new;
end $$;

revoke all on function campus.assign_question_bank_code() from public, anon, authenticated;

drop trigger if exists trg_assign_question_bank_code on public.testseries_questions;
create trigger trg_assign_question_bank_code
  before insert on public.testseries_questions
  for each row execute function campus.assign_question_bank_code();

-- Tighten anon privilege on testseries_questions and add org-scoped reviewer/report read policy
revoke all on public.testseries_questions from public, anon;

drop policy if exists "Campus staff read college questions" on public.testseries_questions;
create policy "Campus staff read college questions" on public.testseries_questions
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and owner_org_id <> '00000000-0000-0000-0000-00000000f0f0'
    and (
      campus.has_org_permission(owner_org_id, 'assessments.create')
      or campus.has_org_permission(owner_org_id, 'reports.view')
    )
  );

-- ── 4. Immutable question version history ────────────────────────────────────
create table if not exists public.question_versions (
  id             uuid primary key default gen_random_uuid(),
  question_id    uuid not null references public.testseries_questions(id) on delete restrict,
  owner_org_id   uuid not null references campus.organizations(id) on delete restrict,
  version_number integer not null check (version_number >= 1),
  snapshot       jsonb not null,
  change_note    text check (change_note is null or length(change_note) <= 1000),
  created_by     uuid references public.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  unique (question_id, version_number)
);

create index if not exists idx_question_versions_question
  on public.question_versions (question_id, version_number desc);
create index if not exists idx_question_versions_owner_org
  on public.question_versions (owner_org_id);
create index if not exists idx_question_versions_created_by
  on public.question_versions (created_by) where created_by is not null;

-- Keep version owner_org_id aligned with parent question
create or replace function campus.check_question_version_org()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  select q.owner_org_id into v_owner
    from public.testseries_questions q
   where q.id = new.question_id;
  if v_owner is null or v_owner <> new.owner_org_id then
    raise exception 'Question version owner_org_id must match the question owner'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

revoke all on function campus.check_question_version_org() from public, anon, authenticated;

drop trigger if exists trg_check_question_version_org on public.question_versions;
create trigger trg_check_question_version_org
  before insert on public.question_versions
  for each row execute function campus.check_question_version_org();

-- Reuse S1 immutability trigger (blocks UPDATE and DELETE)
drop trigger if exists trg_immutable on public.question_versions;
create trigger trg_immutable
  before update or delete on public.question_versions
  for each row execute function campus.block_mutation();

alter table public.question_versions enable row level security;
alter table public.question_versions force row level security;

revoke all on public.question_versions from public, anon;
grant select, insert on public.question_versions to authenticated;
grant all on public.question_versions to service_role;

drop policy if exists question_versions_select on public.question_versions;
create policy question_versions_select on public.question_versions
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and owner_org_id <> '00000000-0000-0000-0000-00000000f0f0'
    and (
      campus.has_org_permission(owner_org_id, 'content.create')
      or campus.has_org_permission(owner_org_id, 'assessments.create')
      or campus.has_org_permission(owner_org_id, 'reports.view')
    )
  );

drop policy if exists question_versions_insert on public.question_versions;
create policy question_versions_insert on public.question_versions
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and owner_org_id <> '00000000-0000-0000-0000-00000000f0f0'
    and campus.has_org_permission(owner_org_id, 'content.create')
  );

-- ── 5. Department sharing (campus.question_shares) ───────────────────────────
create table if not exists campus.question_shares (
  id            uuid primary key default gen_random_uuid(),
  question_id   uuid not null references public.testseries_questions(id) on delete cascade,
  org_id        uuid not null references campus.organizations(id) on delete cascade,
  department_id uuid not null,
  shared_by     uuid references public.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  unique (question_id, department_id),
  foreign key (department_id, org_id) references campus.departments(id, org_id) on delete cascade
);

create index if not exists idx_question_shares_question
  on campus.question_shares (question_id);
create index if not exists idx_question_shares_org_dept
  on campus.question_shares (org_id, department_id);
create index if not exists idx_question_shares_shared_by
  on campus.question_shares (shared_by) where shared_by is not null;

create or replace function campus.check_question_share()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.testseries_questions q
     where q.id = new.question_id and q.owner_org_id = new.org_id
  ) then
    raise exception 'Only questions owned by this college can be shared with its departments'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

revoke all on function campus.check_question_share() from public, anon, authenticated;

drop trigger if exists trg_check_question_share on campus.question_shares;
create trigger trg_check_question_share
  before insert or update on campus.question_shares
  for each row execute function campus.check_question_share();

alter table campus.question_shares enable row level security;
alter table campus.question_shares force row level security;

revoke all on campus.question_shares from public, anon;
grant select, insert, delete on campus.question_shares to authenticated;
grant all on campus.question_shares to service_role;

drop policy if exists question_shares_select on campus.question_shares;
create policy question_shares_select on campus.question_shares
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'content.create')
      or campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'reports.view')
    )
  );

drop policy if exists question_shares_insert on campus.question_shares;
create policy question_shares_insert on campus.question_shares
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and campus.has_org_permission(org_id, 'content.create')
  );

drop policy if exists question_shares_delete on campus.question_shares;
create policy question_shares_delete on campus.question_shares
  for delete to authenticated
  using (
    (select auth.uid()) is not null
    and campus.has_org_permission(org_id, 'content.create')
  );

-- ── 6. Per-test marks override on public.test_questions ──────────────────────
alter table public.test_questions
  add column if not exists marks_override numeric(6,2);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'test_questions_marks_override_nonneg') then
    alter table public.test_questions
      add constraint test_questions_marks_override_nonneg
      check (marks_override is null or marks_override >= 0);
  end if;
end $$;

-- ── 7. Audit trigger coverage & solution_text redaction ──────────────────────
create or replace function campus.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  o jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  v_org uuid;
  v_changes jsonb;
  v_summary text;
  skip text[] := array[
    'updated_at', 'created_at', 'answers', 'starter_code', 'search_vector',
    'correct_options', 'nat_answer', 'text_answers', 'rubric', 'expected_output',
    'solution_code', 'solution_text'
  ];
begin
  if tg_table_schema = 'campus' and tg_table_name = 'organizations' then
    v_org := (r->>'id')::uuid;
  else
    v_org := coalesce((r->>'org_id')::uuid, (r->>'owner_org_id')::uuid);
  end if;

  if v_org is null and r ? 'test_id' then
    select t.owner_org_id into v_org from public.tests t where t.id = (r->>'test_id')::uuid;
  end if;
  if v_org is null or v_org = '00000000-0000-0000-0000-00000000f0f0'
     or not exists (select 1 from campus.organizations x where x.id = v_org) then
    return null;
  end if;

  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, jsonb_build_object('from', o->k, 'to', r->k)) into v_changes
      from jsonb_object_keys(r) k
     where not (k = any(skip)) and (o->k) is distinct from (r->k);
    if v_changes is null then return null; end if;
  elsif tg_op = 'INSERT' then
    select jsonb_object_agg(k, r->k) into v_changes from jsonb_object_keys(r) k
     where not (k = any(skip)) and r->k <> 'null'::jsonb;
  end if;

  v_summary := coalesce(r->>'title', r->>'name', left(r->>'body', 120), r->>'email', r->>'user_id');
  insert into campus.audit_log (org_id, actor_id, action, entity, entity_id, summary, changes)
  values (v_org, (select auth.uid()), case tg_op when 'INSERT' then 'create' else lower(tg_op) end, tg_table_name,
          coalesce(r->>'id', r->>'user_id', r->>'question_id'), left(v_summary, 300), v_changes);
  return null;
end $$;
revoke all on function campus.audit_row() from public;

drop trigger if exists audit_row on public.question_groups;
create trigger audit_row after insert or update or delete on public.question_groups
  for each row execute function campus.audit_row();

drop trigger if exists audit_row on campus.question_shares;
create trigger audit_row after insert or delete on campus.question_shares
  for each row execute function campus.audit_row();
