-- =============================================================================
-- W4 — Extended Question Types, Parametric Instances & Safe Audit Trigger
-- Migration: 20261227000500_w4_question_types.sql
--
-- Additive & backward-compatible with W1/W2/W3 and public.testseries_questions.
-- Keeps every extended question type `publishable = false` until explicitly
-- approved in campus.approved_extended_question_types (service_role only)
-- once student answering UI ships in apps/web.
-- =============================================================================

-- ── 1. Platform approval gate (empty by default: all extended types draft) ──
create table if not exists campus.approved_extended_question_types (
  extended_type text primary key,
  notes         text check (notes is null or length(notes) <= 500),
  approved_by   uuid references public.users(id) on delete set null,
  approved_at   timestamptz not null default now()
);

alter table campus.approved_extended_question_types enable row level security;
alter table campus.approved_extended_question_types force row level security;

revoke all on campus.approved_extended_question_types from public, anon, authenticated;
grant select on campus.approved_extended_question_types to authenticated;
grant all on campus.approved_extended_question_types to service_role;

drop policy if exists approved_ext_types_read on campus.approved_extended_question_types;
create policy approved_ext_types_read on campus.approved_extended_question_types
  for select to authenticated
  using ((select auth.uid()) is not null);

-- ── 2. Extended Question Specs (answer_key strictly staff-only via RLS) ──────
create table if not exists campus.extended_question_specs (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null references campus.organizations(id) on delete cascade,
  question_id         uuid not null references public.testseries_questions(id) on delete restrict,
  extended_type       text not null check (extended_type in (
    'yes_no', 'assertion_reason', 'matching', 'ordering',
    'dropdown_blanks', 'one_word', 'matrix_grid', 'multi_blank_fib',
    'short_answer', 'long_answer', 'maths_working', 'diagram_drawing',
    'debug_code', 'predict_output', 'complete_code', 'web_html_css_js',
    'regex', 'code_explanation',
    'image_hotspot', 'label_diagram', 'drag_drop', 'graph_plotting',
    'equation_editor', 'circuit_simulation', 'map_marking', 'case_study',
    'spreadsheet_task', 'virtual_lab'
  )),
  publishable         boolean not null default false,
  definition          jsonb not null default '{}'::jsonb check (jsonb_typeof(definition) = 'object'),
  answer_key          jsonb not null default '{}'::jsonb check (jsonb_typeof(answer_key) = 'object'),
  rubric_spec         jsonb check (rubric_spec is null or jsonb_typeof(rubric_spec) = 'object'),
  parametric_template jsonb check (parametric_template is null or jsonb_typeof(parametric_template) = 'object'),
  created_by          uuid references public.users(id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (question_id)
);

create index if not exists idx_ext_q_specs_org
  on campus.extended_question_specs (org_id);
create index if not exists idx_ext_q_specs_org_type
  on campus.extended_question_specs (org_id, extended_type);
create index if not exists idx_ext_q_specs_question
  on campus.extended_question_specs (question_id);
create index if not exists idx_ext_q_specs_created_by
  on campus.extended_question_specs (created_by) where created_by is not null;

drop trigger if exists trg_ext_q_specs_updated_at on campus.extended_question_specs;
create trigger trg_ext_q_specs_updated_at
  before update on campus.extended_question_specs
  for each row execute function public.update_updated_at();

-- Cross-org safety: parent question must belong to the same org_id
create or replace function campus.check_extended_question_org()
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
  if v_owner is null or v_owner <> new.org_id then
    raise exception 'Extended question spec org_id must match parent question owner_org_id'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

revoke all on function campus.check_extended_question_org() from public, anon, authenticated;

drop trigger if exists trg_check_ext_q_spec_org on campus.extended_question_specs;
create trigger trg_check_ext_q_spec_org
  before insert or update of org_id, question_id on campus.extended_question_specs
  for each row execute function campus.check_extended_question_org();

-- Enforce publishable = false unless explicitly approved in platform registry
create or replace function campus.guard_extended_publishable()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.publishable is true then
    if not exists (
      select 1 from campus.approved_extended_question_types a
       where a.extended_type = new.extended_type
    ) then
      raise exception 'Extended question type "%" is not yet approved for publishing (student player pending)', new.extended_type
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;

revoke all on function campus.guard_extended_publishable() from public, anon, authenticated;

drop trigger if exists trg_guard_ext_publishable on campus.extended_question_specs;
create trigger trg_guard_ext_publishable
  before insert or update of publishable, extended_type on campus.extended_question_specs
  for each row execute function campus.guard_extended_publishable();

alter table campus.extended_question_specs enable row level security;
alter table campus.extended_question_specs force row level security;

revoke all on campus.extended_question_specs from public, anon;
grant select, insert, update, delete on campus.extended_question_specs to authenticated;
grant all on campus.extended_question_specs to service_role;

drop policy if exists ext_q_specs_select on campus.extended_question_specs;
create policy ext_q_specs_select on campus.extended_question_specs
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and org_id <> '00000000-0000-0000-0000-00000000f0f0'
    and (
      campus.has_org_permission(org_id, 'content.create')
      or campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'assessments.grade')
      or campus.has_org_permission(org_id, 'reports.view')
    )
  );

drop policy if exists ext_q_specs_insert on campus.extended_question_specs;
create policy ext_q_specs_insert on campus.extended_question_specs
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and org_id <> '00000000-0000-0000-0000-00000000f0f0'
    and (
      campus.has_org_permission(org_id, 'content.create')
      or campus.has_org_permission(org_id, 'assessments.create')
    )
  );

drop policy if exists ext_q_specs_update on campus.extended_question_specs;
create policy ext_q_specs_update on campus.extended_question_specs
  for update to authenticated
  using (
    (select auth.uid()) is not null
    and org_id <> '00000000-0000-0000-0000-00000000f0f0'
    and (
      campus.has_org_permission(org_id, 'content.create')
      or campus.has_org_permission(org_id, 'assessments.create')
    )
  )
  with check (
    (select auth.uid()) is not null
    and org_id <> '00000000-0000-0000-0000-00000000f0f0'
    and (
      campus.has_org_permission(org_id, 'content.create')
      or campus.has_org_permission(org_id, 'assessments.create')
    )
  );

drop policy if exists ext_q_specs_delete on campus.extended_question_specs;
create policy ext_q_specs_delete on campus.extended_question_specs
  for delete to authenticated
  using (
    (select auth.uid()) is not null
    and org_id <> '00000000-0000-0000-0000-00000000f0f0'
    and (
      campus.has_org_permission(org_id, 'content.create')
      or campus.has_org_permission(org_id, 'assessments.create')
    )
  );

-- ── 3. Deterministic Parametric Instances (immutable, resolved_key staff-only) ─
create table if not exists campus.parametric_instances (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references campus.organizations(id) on delete cascade,
  attempt_id      uuid not null,
  question_id     uuid not null references public.testseries_questions(id) on delete restrict,
  seed            text not null check (length(seed) between 1 and 128),
  resolved_prompt text not null check (length(resolved_prompt) <= 20000),
  resolved_key    jsonb not null default '{}'::jsonb check (jsonb_typeof(resolved_key) = 'object'),
  created_at      timestamptz not null default now(),
  unique (attempt_id, question_id),
  foreign key (attempt_id, org_id) references public.test_attempts(id, org_id) on delete restrict
);

create index if not exists idx_parametric_instances_org
  on campus.parametric_instances (org_id);
create index if not exists idx_parametric_instances_attempt_org
  on campus.parametric_instances (attempt_id, org_id);
create index if not exists idx_parametric_instances_question
  on campus.parametric_instances (question_id);

drop trigger if exists trg_check_parametric_q_org on campus.parametric_instances;
create trigger trg_check_parametric_q_org
  before insert on campus.parametric_instances
  for each row execute function campus.check_extended_question_org();

-- Immutable once generated for an attempt
drop trigger if exists trg_immutable on campus.parametric_instances;
create trigger trg_immutable
  before update or delete on campus.parametric_instances
  for each row execute function campus.block_mutation();

alter table campus.parametric_instances enable row level security;
alter table campus.parametric_instances force row level security;

revoke all on campus.parametric_instances from public, anon;
grant select, insert on campus.parametric_instances to authenticated;
grant all on campus.parametric_instances to service_role;

drop policy if exists parametric_instances_select on campus.parametric_instances;
create policy parametric_instances_select on campus.parametric_instances
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'content.create')
      or campus.has_org_permission(org_id, 'assessments.create')
      or campus.has_org_permission(org_id, 'assessments.grade')
      or campus.has_org_permission(org_id, 'reports.view')
    )
  );

drop policy if exists parametric_instances_insert on campus.parametric_instances;
create policy parametric_instances_insert on campus.parametric_instances
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and (
      campus.has_org_permission(org_id, 'content.create')
      or campus.has_org_permission(org_id, 'assessments.create')
    )
  );

-- ── 4. Dedicated redacting audit trigger (does NOT clobber campus.audit_row) ─
create or replace function campus.audit_extended_question()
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
  v_summary text;
  skip text[] := array[
    'updated_at', 'created_at', 'answer_key', 'resolved_key',
    'rubric_spec', 'parametric_template', 'definition'
  ];
begin
  if v_org is null or v_org = '00000000-0000-0000-0000-00000000f0f0'
     or not exists (select 1 from campus.organizations x where x.id = v_org) then
    return null;
  end if;

  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, jsonb_build_object('from', o->k, 'to', r->k)) into v_changes
      from jsonb_object_keys(r) k
     where not (k = any(skip)) and (o->k) is distinct from (r->k);
    -- Record redacted key change marker without leaking key contents
    if (o->'answer_key') is distinct from (r->'answer_key') then
      v_changes := coalesce(v_changes, '{}'::jsonb) || jsonb_build_object('answer_key', '[REDACTED]');
    end if;
    if (o->'definition') is distinct from (r->'definition') then
      v_changes := coalesce(v_changes, '{}'::jsonb) || jsonb_build_object('definition', '[UPDATED]');
    end if;
    if v_changes is null then return null; end if;
  elsif tg_op = 'INSERT' then
    select jsonb_object_agg(k, r->k) into v_changes
      from jsonb_object_keys(r) k
     where not (k = any(skip)) and r->k <> 'null'::jsonb;
    if r ? 'answer_key' then
      v_changes := coalesce(v_changes, '{}'::jsonb) || jsonb_build_object('answer_key', '[REDACTED]');
    end if;
    if r ? 'resolved_key' then
      v_changes := coalesce(v_changes, '{}'::jsonb) || jsonb_build_object('resolved_key', '[REDACTED]');
    end if;
  end if;

  v_summary := coalesce(
    case when r ? 'extended_type' then 'extended:' || (r->>'extended_type') else null end,
    case when r ? 'seed' then 'parametric seed:' || left(r->>'seed', 40) else null end,
    tg_table_name
  );

  insert into campus.audit_log (org_id, actor_id, action, entity, entity_id, summary, changes)
  values (
    v_org,
    (select auth.uid()),
    case tg_op when 'INSERT' then 'create' else lower(tg_op) end,
    tg_table_name,
    coalesce(r->>'id', r->>'question_id'),
    left(v_summary, 300),
    v_changes
  );
  return null;
end $$;

revoke all on function campus.audit_extended_question() from public, anon, authenticated;

drop trigger if exists audit_extended_question on campus.extended_question_specs;
create trigger audit_extended_question
  after insert or update or delete on campus.extended_question_specs
  for each row execute function campus.audit_extended_question();

drop trigger if exists audit_extended_question on campus.parametric_instances;
create trigger audit_extended_question
  after insert on campus.parametric_instances
  for each row execute function campus.audit_extended_question();
