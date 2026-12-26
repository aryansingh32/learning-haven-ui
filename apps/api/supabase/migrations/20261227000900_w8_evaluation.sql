-- =============================================================================
-- W8: Evaluation, Rubrics, Multi-Evaluator, Moderation, Grade Lock & Scorecards
-- Checklist IDs: A2.09, A4.07, A4.08, G9.02-G9.05, H1.01-H1.15, H2.01,
--                H2.03-H2.10, H2.12-H2.14, H2.18, I3.09, I6.03
--
-- External provider notes (NOT mocked here):
--   - H1.11 SQL execution sandbox remains blocked on EXT-SANDBOXES (rule/metadata checks only).
--   - H1.12 File binary storage & antivirus scanning remain blocked on EXT-OBJECT-STORAGE.
--   - H2.18 AI rubric authoring remains blocked on EXT-AI-PROVIDER (deterministic templates only).
--
-- DO NOT apply to any live/Supabase database without explicit owner approval.
-- =============================================================================

-- ── Helper: Rubric criteria JSONB validator ──────────────────────────────────
create or replace function campus.valid_rubric_criteria(p_criteria jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_item jsonb;
  v_level jsonb;
  v_max numeric;
  v_score numeric;
begin
  if p_criteria is null or jsonb_typeof(p_criteria) <> 'array' then
    return false;
  end if;
  if jsonb_array_length(p_criteria) < 1 or jsonb_array_length(p_criteria) > 50 then
    return false;
  end if;

  for v_item in select jsonb_array_elements(p_criteria) loop
    if jsonb_typeof(v_item) <> 'object' then return false; end if;
    if length(btrim(coalesce(v_item->>'id', ''))) = 0 then return false; end if;
    if length(btrim(coalesce(v_item->>'title', ''))) = 0 then return false; end if;
    if jsonb_typeof(v_item->'maxMarks') <> 'number' then return false; end if;
    v_max := (v_item->>'maxMarks')::numeric;
    if v_max < 0 or v_max > 10000 then return false; end if;

    if v_item ? 'levels' then
      if jsonb_typeof(v_item->'levels') <> 'array' then return false; end if;
      for v_level in select jsonb_array_elements(v_item->'levels') loop
        if jsonb_typeof(v_level) <> 'object' then return false; end if;
        if length(btrim(coalesce(v_level->>'label', ''))) = 0 then return false; end if;
        if jsonb_typeof(v_level->'score') <> 'number' then return false; end if;
        v_score := (v_level->>'score')::numeric;
        if v_score < 0 or v_score > v_max then return false; end if;
      end loop;
    end if;
  end loop;

  return true;
end;
$$;

grant execute on function campus.valid_rubric_criteria(jsonb) to authenticated;

-- ── 1. Rubrics ───────────────────────────────────────────────────────────────
create table if not exists campus.rubrics (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references campus.organizations(id) on delete cascade,
  name             text not null check (length(btrim(name)) between 1 and 180),
  description      text check (description is null or length(description) <= 2000),
  kind             text not null check (kind in ('descriptive', 'project', 'practical', 'viva', 'peer')),
  criteria         jsonb not null check (campus.valid_rubric_criteria(criteria) and length(criteria::text) <= 32000),
  total_marks      numeric(8,2) not null check (total_marks >= 0 and total_marks <= 10000),
  created_by       uuid references public.users(id) on delete set null,
  is_template      boolean not null default false,
  generator_source text not null default 'manual' check (generator_source in ('manual', 'deterministic_template')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, org_id)
);

create index if not exists rubrics_org_kind_idx
  on campus.rubrics (org_id, kind);
create index if not exists rubrics_org_template_idx
  on campus.rubrics (org_id, is_template);
create index if not exists rubrics_created_by_idx
  on campus.rubrics (created_by)
  where created_by is not null;

-- ── 2. Assignment Evaluation Policies ────────────────────────────────────────
create table if not exists campus.assignment_eval_policies (
  assignment_id               uuid primary key,
  org_id                      uuid not null references campus.organizations(id) on delete cascade,
  enforce_blind               boolean not null default false,
  evaluators_required         integer not null default 1 check (evaluators_required between 1 and 3),
  variance_threshold          numeric(6,2) not null default 5 check (variance_threshold >= 0 and variance_threshold <= 1000),
  moderation_required         boolean not null default false,
  grade_locked                boolean not null default false,
  locked_by                   uuid references public.users(id) on delete set null,
  locked_at                   timestamptz,
  lock_reason                 text check (lock_reason is null or length(btrim(lock_reason)) <= 500),
  unlocked_by                 uuid references public.users(id) on delete set null,
  unlocked_at                 timestamptz,
  unlock_reason               text check (unlock_reason is null or length(btrim(unlock_reason)) <= 500),
  rubric_id                   uuid,
  sla_hours                   integer not null default 48 check (sla_hours between 1 and 720),
  scoring_rules               jsonb not null default '{}'::jsonb
                              check (jsonb_typeof(scoring_rules) = 'object' and length(scoring_rules::text) <= 8000),
  peer_review_enabled         boolean not null default false,
  peer_reviews_per_submission integer not null default 2 check (peer_reviews_per_submission between 1 and 5),
  updated_at                  timestamptz not null default now(),
  unique (assignment_id, org_id),
  check (grade_locked = false or locked_at is not null),
  foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete cascade,
  foreign key (rubric_id, org_id) references campus.rubrics(id, org_id) on delete set null (rubric_id)
);

create index if not exists assignment_eval_policies_org_locked_idx
  on campus.assignment_eval_policies (org_id, grade_locked);
create index if not exists assignment_eval_policies_rubric_idx
  on campus.assignment_eval_policies (rubric_id, org_id)
  where rubric_id is not null;

-- ── 3. Multi-Evaluator Assignments ───────────────────────────────────────────
create table if not exists campus.evaluator_assignments (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references campus.organizations(id) on delete cascade,
  assignment_id uuid not null,
  evaluator_id  uuid not null,
  attempt_id    uuid not null,
  pass_number   integer not null check (pass_number between 1 and 3),
  status        text not null default 'assigned'
                check (status in ('assigned', 'in_progress', 'submitted', 'reconciled')),
  due_at        timestamptz,
  assigned_by   uuid references public.users(id) on delete set null,
  assigned_at   timestamptz not null default now(),
  submitted_at  timestamptz,
  reconciled_at timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (id, org_id),
  unique (attempt_id, pass_number),
  foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete cascade,
  foreign key (attempt_id, org_id) references public.test_attempts(id, org_id) on delete cascade,
  foreign key (org_id, evaluator_id) references campus.org_memberships(org_id, user_id) on delete restrict
);

create index if not exists evaluator_assignments_org_assign_status_idx
  on campus.evaluator_assignments (org_id, assignment_id, status);
create index if not exists evaluator_assignments_org_eval_status_idx
  on campus.evaluator_assignments (org_id, evaluator_id, status);
create index if not exists evaluator_assignments_attempt_idx
  on campus.evaluator_assignments (attempt_id, org_id);
create index if not exists evaluator_assignments_due_pending_idx
  on campus.evaluator_assignments (org_id, due_at)
  where status in ('assigned', 'in_progress');

-- ── 4. Evaluation Scores (per attempt, question, pass) ───────────────────────
create table if not exists campus.evaluation_scores (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references campus.organizations(id) on delete cascade,
  assignment_id    uuid not null,
  attempt_id       uuid not null,
  question_id      uuid not null references public.testseries_questions(id) on delete restrict,
  evaluator_id     uuid not null,
  pass_number      integer not null check (pass_number between 1 and 3),
  marks            numeric(8,2) not null check (marks >= 0),
  max_marks        numeric(8,2) check (max_marks is null or (max_marks >= 0 and marks <= max_marks)),
  rubric_breakdown jsonb not null default '[]'::jsonb
                   check (jsonb_typeof(rubric_breakdown) = 'array' and length(rubric_breakdown::text) <= 16000),
  feedback         text check (feedback is null or length(feedback) <= 5000),
  reason           text check (reason is null or length(reason) <= 500),
  status           text not null default 'draft'
                   check (status in ('draft', 'submitted', 'moderated', 'approved', 'locked')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, org_id),
  unique (attempt_id, question_id, pass_number),
  foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete cascade,
  foreign key (attempt_id, org_id) references public.test_attempts(id, org_id) on delete cascade,
  foreign key (org_id, evaluator_id) references campus.org_memberships(org_id, user_id) on delete restrict
);

create index if not exists evaluation_scores_org_assign_status_idx
  on campus.evaluation_scores (org_id, assignment_id, status);
create index if not exists evaluation_scores_attempt_question_idx
  on campus.evaluation_scores (attempt_id, question_id);
create index if not exists evaluation_scores_evaluator_idx
  on campus.evaluation_scores (org_id, evaluator_id);
create index if not exists evaluation_scores_question_idx
  on campus.evaluation_scores (question_id);

-- ── 5. Evaluation Adjustments (immutable audit ledger) ───────────────────────
create table if not exists campus.evaluation_adjustments (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references campus.organizations(id) on delete cascade,
  assignment_id   uuid not null,
  attempt_id      uuid not null,
  question_id     uuid references public.testseries_questions(id) on delete restrict,
  old_marks       numeric(8,2),
  new_marks       numeric(8,2) not null check (new_marks >= 0),
  reason          text not null check (length(btrim(reason)) between 3 and 500),
  actor_id        uuid references public.users(id) on delete set null,
  approved_by     uuid references public.users(id) on delete set null,
  adjustment_kind text not null default 'manual'
                  check (adjustment_kind in ('manual', 'reconciliation', 'moderation', 'bulk_csv', 'grade_lock_unlock')),
  created_at      timestamptz not null default now(),
  foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete restrict,
  foreign key (attempt_id, org_id) references public.test_attempts(id, org_id) on delete restrict
);

create index if not exists evaluation_adjustments_org_assign_idx
  on campus.evaluation_adjustments (org_id, assignment_id, created_at desc);
create index if not exists evaluation_adjustments_attempt_idx
  on campus.evaluation_adjustments (attempt_id, created_at desc);
create index if not exists evaluation_adjustments_question_idx
  on campus.evaluation_adjustments (question_id)
  where question_id is not null;

-- ── 6. Peer Review Assignments ───────────────────────────────────────────────
create table if not exists campus.peer_review_assignments (
  id                    uuid primary key default gen_random_uuid(),
  org_id                uuid not null references campus.organizations(id) on delete cascade,
  assignment_id         uuid not null,
  submission_attempt_id uuid not null,
  reviewer_user_id      uuid not null,
  is_anonymous          boolean not null default true,
  marks                 numeric(8,2) check (marks is null or marks >= 0),
  rubric_breakdown      jsonb not null default '[]'::jsonb
                        check (jsonb_typeof(rubric_breakdown) = 'array' and length(rubric_breakdown::text) <= 16000),
  feedback              text check (feedback is null or length(feedback) <= 5000),
  status                text not null default 'assigned'
                        check (status in ('assigned', 'submitted', 'flagged')),
  assigned_by           uuid references public.users(id) on delete set null,
  submitted_at          timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (id, org_id),
  unique (submission_attempt_id, reviewer_user_id),
  foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete cascade,
  foreign key (submission_attempt_id, org_id) references public.test_attempts(id, org_id) on delete cascade,
  foreign key (org_id, reviewer_user_id) references campus.org_memberships(org_id, user_id) on delete cascade
);

create index if not exists peer_review_org_assign_status_idx
  on campus.peer_review_assignments (org_id, assignment_id, status);
create index if not exists peer_review_org_reviewer_status_idx
  on campus.peer_review_assignments (org_id, reviewer_user_id, status);
create index if not exists peer_review_attempt_idx
  on campus.peer_review_assignments (submission_attempt_id, org_id);

-- ── 7. Project / Practical / Viva Scorecards ─────────────────────────────────
create table if not exists campus.scorecards (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references campus.organizations(id) on delete cascade,
  assignment_id uuid,
  student_id    uuid not null,
  team_label    text check (team_label is null or length(btrim(team_label)) <= 120),
  kind          text not null check (kind in ('project', 'practical', 'viva')),
  title         text not null check (length(btrim(title)) between 1 and 180),
  rubric_id     uuid,
  scores        jsonb not null default '[]'::jsonb
                check (jsonb_typeof(scores) = 'array' and length(scores::text) <= 16000),
  total_marks   numeric(8,2) not null check (total_marks >= 0 and total_marks <= 10000),
  awarded_marks numeric(8,2) not null default 0 check (awarded_marks >= 0 and awarded_marks <= total_marks),
  remarks       text check (remarks is null or length(remarks) <= 4000),
  evaluator_id  uuid references public.users(id) on delete set null,
  status        text not null default 'draft'
                check (status in ('draft', 'submitted', 'approved', 'locked')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (id, org_id),
  foreign key (assignment_id, org_id) references campus.assignments(id, org_id) on delete set null (assignment_id),
  foreign key (org_id, student_id) references campus.org_memberships(org_id, user_id) on delete restrict,
  foreign key (rubric_id, org_id) references campus.rubrics(id, org_id) on delete set null (rubric_id)
);

create index if not exists scorecards_org_kind_status_idx
  on campus.scorecards (org_id, kind, status);
create index if not exists scorecards_org_student_idx
  on campus.scorecards (org_id, student_id);
create index if not exists scorecards_assignment_idx
  on campus.scorecards (assignment_id, org_id)
  where assignment_id is not null;
create index if not exists scorecards_rubric_idx
  on campus.scorecards (rubric_id, org_id)
  where rubric_id is not null;

-- ── Integrity & Grade-Lock Triggers ──────────────────────────────────────────

-- Require explicit reason when unlocking grades
create or replace function campus.guard_eval_policy_unlock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.grade_locked = true and new.grade_locked = false then
    if length(btrim(coalesce(new.unlock_reason, ''))) < 3 then
      raise exception 'An unlock reason (at least 3 characters) is required to unlock grades.'
        using errcode = 'check_violation';
    end if;
    new.unlocked_at := coalesce(new.unlocked_at, now());
  end if;
  if new.grade_locked = true and old.grade_locked = false then
    new.locked_at := coalesce(new.locked_at, now());
  end if;
  return new;
end;
$$;

-- Block mutations on evaluation_scores when grade_locked = true, and ensure attempt matches assignment
create or replace function campus.guard_evaluation_score_lock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assign uuid := coalesce(case when tg_op = 'DELETE' then old.assignment_id else new.assignment_id end, old.assignment_id);
  v_locked boolean;
  v_attempt_assign uuid;
begin
  select p.grade_locked into v_locked
    from campus.assignment_eval_policies p
   where p.assignment_id = v_assign;

  if coalesce(v_locked, false) then
    raise exception 'Grades are locked for this assignment; unlock with a reason before modifying evaluation scores.'
      using errcode = 'restrict_violation';
  end if;

  if tg_op <> 'DELETE' then
    select a.assignment_id into v_attempt_assign
      from public.test_attempts a
     where a.id = new.attempt_id and a.org_id = new.org_id;
    if v_attempt_assign is distinct from new.assignment_id then
      raise exception 'Attempt does not belong to the specified assignment.'
        using errcode = 'check_violation';
    end if;
    return new;
  end if;
  return old;
end;
$$;

-- Guard evaluator_assignments: same-assignment check, lock check, distinct evaluator across passes
create or replace function campus.guard_evaluator_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assign uuid := case when tg_op = 'DELETE' then old.assignment_id else new.assignment_id end;
  v_locked boolean;
  v_attempt_assign uuid;
  v_conflict boolean;
begin
  select p.grade_locked into v_locked
    from campus.assignment_eval_policies p
   where p.assignment_id = v_assign;

  if coalesce(v_locked, false) then
    raise exception 'Grades are locked for this assignment; evaluator assignments cannot be modified.'
      using errcode = 'restrict_violation';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  select a.assignment_id into v_attempt_assign
    from public.test_attempts a
   where a.id = new.attempt_id and a.org_id = new.org_id;
  if v_attempt_assign is distinct from new.assignment_id then
    raise exception 'Attempt does not belong to the specified assignment.'
      using errcode = 'check_violation';
  end if;

  select exists (
    select 1 from campus.evaluator_assignments ea
     where ea.attempt_id = new.attempt_id
       and ea.evaluator_id = new.evaluator_id
       and ea.pass_number <> new.pass_number
       and ea.id is distinct from new.id
  ) into v_conflict;

  if v_conflict then
    raise exception 'An evaluator cannot be assigned to multiple passes for the same attempt.'
      using errcode = 'unique_violation';
  end if;

  return new;
end;
$$;

-- Guard evaluation_adjustments: verify attempt matches assignment
create or replace function campus.guard_eval_adjustment_attempt()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attempt_assign uuid;
begin
  select a.assignment_id into v_attempt_assign
    from public.test_attempts a
   where a.id = new.attempt_id and a.org_id = new.org_id;
  if v_attempt_assign is distinct from new.assignment_id then
    raise exception 'Attempt does not belong to the specified assignment.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- Prevent peer self-review and verify same assignment
create or replace function campus.guard_peer_review_no_self()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_attempt_assign uuid;
begin
  select a.user_id, a.assignment_id into v_owner, v_attempt_assign
    from public.test_attempts a
   where a.id = new.submission_attempt_id and a.org_id = new.org_id;

  if v_owner is null then
    raise exception 'Referenced submission attempt does not exist in this organization.'
      using errcode = 'foreign_key_violation';
  end if;
  if v_attempt_assign is distinct from new.assignment_id then
    raise exception 'Submission attempt does not belong to the specified assignment.'
      using errcode = 'check_violation';
  end if;
  if v_owner = new.reviewer_user_id then
    raise exception 'Self-review is not allowed.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- Block scorecard mutations when linked assignment has grade_locked = true
create or replace function campus.guard_scorecard_lock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assign uuid := case when tg_op = 'DELETE' then old.assignment_id else new.assignment_id end;
  v_locked boolean;
begin
  if v_assign is not null then
    select p.grade_locked into v_locked
      from campus.assignment_eval_policies p
     where p.assignment_id = v_assign;
    if coalesce(v_locked, false) then
      raise exception 'Grades are locked for the linked assignment; scorecards cannot be modified.'
        using errcode = 'restrict_violation';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists trg_rubrics_updated_at on campus.rubrics;
create trigger trg_rubrics_updated_at before update on campus.rubrics
  for each row execute function public.update_updated_at();
drop trigger if exists audit_row on campus.rubrics;
create trigger audit_row after insert or update or delete on campus.rubrics
  for each row execute function campus.audit_row();

drop trigger if exists trg_assignment_eval_policies_updated_at on campus.assignment_eval_policies;
create trigger trg_assignment_eval_policies_updated_at before update on campus.assignment_eval_policies
  for each row execute function public.update_updated_at();
drop trigger if exists trg_guard_eval_policy_unlock on campus.assignment_eval_policies;
create trigger trg_guard_eval_policy_unlock before update on campus.assignment_eval_policies
  for each row execute function campus.guard_eval_policy_unlock();
drop trigger if exists audit_row on campus.assignment_eval_policies;
create trigger audit_row after insert or update or delete on campus.assignment_eval_policies
  for each row execute function campus.audit_row();

drop trigger if exists trg_evaluator_assignments_updated_at on campus.evaluator_assignments;
create trigger trg_evaluator_assignments_updated_at before update on campus.evaluator_assignments
  for each row execute function public.update_updated_at();
drop trigger if exists trg_guard_evaluator_assignment on campus.evaluator_assignments;
create trigger trg_guard_evaluator_assignment before insert or update or delete on campus.evaluator_assignments
  for each row execute function campus.guard_evaluator_assignment();
drop trigger if exists audit_row on campus.evaluator_assignments;
create trigger audit_row after insert or update or delete on campus.evaluator_assignments
  for each row execute function campus.audit_row();

drop trigger if exists trg_evaluation_scores_updated_at on campus.evaluation_scores;
create trigger trg_evaluation_scores_updated_at before update on campus.evaluation_scores
  for each row execute function public.update_updated_at();
drop trigger if exists trg_guard_evaluation_score_lock on campus.evaluation_scores;
create trigger trg_guard_evaluation_score_lock before insert or update or delete on campus.evaluation_scores
  for each row execute function campus.guard_evaluation_score_lock();
drop trigger if exists audit_row on campus.evaluation_scores;
create trigger audit_row after insert or update or delete on campus.evaluation_scores
  for each row execute function campus.audit_row();

drop trigger if exists trg_guard_eval_adjustment_attempt on campus.evaluation_adjustments;
create trigger trg_guard_eval_adjustment_attempt before insert on campus.evaluation_adjustments
  for each row execute function campus.guard_eval_adjustment_attempt();
drop trigger if exists trg_immutable on campus.evaluation_adjustments;
create trigger trg_immutable before update or delete on campus.evaluation_adjustments
  for each row execute function campus.block_mutation();
drop trigger if exists audit_row on campus.evaluation_adjustments;
create trigger audit_row after insert on campus.evaluation_adjustments
  for each row execute function campus.audit_row();

drop trigger if exists trg_peer_review_updated_at on campus.peer_review_assignments;
create trigger trg_peer_review_updated_at before update on campus.peer_review_assignments
  for each row execute function public.update_updated_at();
drop trigger if exists trg_guard_peer_review_no_self on campus.peer_review_assignments;
create trigger trg_guard_peer_review_no_self before insert or update on campus.peer_review_assignments
  for each row execute function campus.guard_peer_review_no_self();
drop trigger if exists audit_row on campus.peer_review_assignments;
create trigger audit_row after insert or update or delete on campus.peer_review_assignments
  for each row execute function campus.audit_row();

drop trigger if exists trg_scorecards_updated_at on campus.scorecards;
create trigger trg_scorecards_updated_at before update on campus.scorecards
  for each row execute function public.update_updated_at();
drop trigger if exists trg_guard_scorecard_lock on campus.scorecards;
create trigger trg_guard_scorecard_lock before insert or update or delete on campus.scorecards
  for each row execute function campus.guard_scorecard_lock();
drop trigger if exists audit_row on campus.scorecards;
create trigger audit_row after insert or update or delete on campus.scorecards
  for each row execute function campus.audit_row();

-- ── Row Level Security & Grants ──────────────────────────────────────────────
alter table campus.rubrics enable row level security;
alter table campus.rubrics force row level security;

alter table campus.assignment_eval_policies enable row level security;
alter table campus.assignment_eval_policies force row level security;

alter table campus.evaluator_assignments enable row level security;
alter table campus.evaluator_assignments force row level security;

alter table campus.evaluation_scores enable row level security;
alter table campus.evaluation_scores force row level security;

alter table campus.evaluation_adjustments enable row level security;
alter table campus.evaluation_adjustments force row level security;

alter table campus.peer_review_assignments enable row level security;
alter table campus.peer_review_assignments force row level security;

alter table campus.scorecards enable row level security;
alter table campus.scorecards force row level security;

grant select, insert, update, delete on
  campus.rubrics,
  campus.assignment_eval_policies,
  campus.evaluator_assignments,
  campus.evaluation_scores,
  campus.peer_review_assignments,
  campus.scorecards
to authenticated;

grant select, insert on campus.evaluation_adjustments to authenticated;
revoke update, delete on campus.evaluation_adjustments from authenticated, anon;

-- rubrics
drop policy if exists rubrics_select on campus.rubrics;
create policy rubrics_select on campus.rubrics for select to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'reports.view'))
    or (select campus.has_org_permission(org_id, 'audit.view'))
  );

drop policy if exists rubrics_write on campus.rubrics;
create policy rubrics_write on campus.rubrics for all to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
    or (select campus.has_org_permission(org_id, 'assessments.grade'))
  )
  with check (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
    or (select campus.has_org_permission(org_id, 'assessments.grade'))
  );

-- assignment_eval_policies
drop policy if exists eval_policies_select on campus.assignment_eval_policies;
create policy eval_policies_select on campus.assignment_eval_policies for select to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'reports.view'))
    or (select campus.has_org_permission(org_id, 'audit.view'))
  );

drop policy if exists eval_policies_insert on campus.assignment_eval_policies;
create policy eval_policies_insert on campus.assignment_eval_policies for insert to authenticated
  with check (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

drop policy if exists eval_policies_update on campus.assignment_eval_policies;
create policy eval_policies_update on campus.assignment_eval_policies for update to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  )
  with check (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

drop policy if exists eval_policies_delete on campus.assignment_eval_policies;
create policy eval_policies_delete on campus.assignment_eval_policies for delete to authenticated
  using ((select campus.has_org_permission(org_id, 'org.manage')));

-- evaluator_assignments
drop policy if exists eval_assign_select on campus.evaluator_assignments;
create policy eval_assign_select on campus.evaluator_assignments for select to authenticated
  using (
    evaluator_id = (select auth.uid())
    or (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'reports.view'))
    or (select campus.has_org_permission(org_id, 'audit.view'))
  );

drop policy if exists eval_assign_write on campus.evaluator_assignments;
create policy eval_assign_write on campus.evaluator_assignments for all to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  )
  with check (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

-- evaluation_scores
drop policy if exists eval_scores_select on campus.evaluation_scores;
create policy eval_scores_select on campus.evaluation_scores for select to authenticated
  using (
    evaluator_id = (select auth.uid())
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
    or (select campus.has_org_permission(org_id, 'reports.view'))
    or (select campus.has_org_permission(org_id, 'audit.view'))
  );

drop policy if exists eval_scores_insert on campus.evaluation_scores;
create policy eval_scores_insert on campus.evaluation_scores for insert to authenticated
  with check (
    (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

drop policy if exists eval_scores_update on campus.evaluation_scores;
create policy eval_scores_update on campus.evaluation_scores for update to authenticated
  using (
    (evaluator_id = (select auth.uid()) and (select campus.has_org_permission(org_id, 'assessments.grade')))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  )
  with check (
    (evaluator_id = (select auth.uid()) and (select campus.has_org_permission(org_id, 'assessments.grade')))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

drop policy if exists eval_scores_delete on campus.evaluation_scores;
create policy eval_scores_delete on campus.evaluation_scores for delete to authenticated
  using ((select campus.has_org_permission(org_id, 'org.manage')));

-- evaluation_adjustments (append-only immutable ledger)
drop policy if exists eval_adj_select on campus.evaluation_adjustments;
create policy eval_adj_select on campus.evaluation_adjustments for select to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'reports.view'))
    or (select campus.has_org_permission(org_id, 'audit.view'))
  );

drop policy if exists eval_adj_insert on campus.evaluation_adjustments;
create policy eval_adj_insert on campus.evaluation_adjustments for insert to authenticated
  with check (
    (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

-- peer_review_assignments
drop policy if exists peer_review_select on campus.peer_review_assignments;
create policy peer_review_select on campus.peer_review_assignments for select to authenticated
  using (
    reviewer_user_id = (select auth.uid())
    or (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'reports.view'))
    or (select campus.has_org_permission(org_id, 'audit.view'))
  );

drop policy if exists peer_review_insert on campus.peer_review_assignments;
create policy peer_review_insert on campus.peer_review_assignments for insert to authenticated
  with check (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

drop policy if exists peer_review_update on campus.peer_review_assignments;
create policy peer_review_update on campus.peer_review_assignments for update to authenticated
  using (
    reviewer_user_id = (select auth.uid())
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  )
  with check (
    reviewer_user_id = (select auth.uid())
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

drop policy if exists peer_review_delete on campus.peer_review_assignments;
create policy peer_review_delete on campus.peer_review_assignments for delete to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

-- scorecards
drop policy if exists scorecards_select on campus.scorecards;
create policy scorecards_select on campus.scorecards for select to authenticated
  using (
    (student_id = (select auth.uid()) and status in ('approved', 'locked'))
    or (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'reports.view'))
    or (select campus.has_org_permission(org_id, 'audit.view'))
  );

drop policy if exists scorecards_insert on campus.scorecards;
create policy scorecards_insert on campus.scorecards for insert to authenticated
  with check (
    (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

drop policy if exists scorecards_update on campus.scorecards;
create policy scorecards_update on campus.scorecards for update to authenticated
  using (
    (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  )
  with check (
    (select campus.has_org_permission(org_id, 'assessments.grade'))
    or (select campus.has_org_permission(org_id, 'assessments.create'))
    or (select campus.has_org_permission(org_id, 'org.manage'))
  );

drop policy if exists scorecards_delete on campus.scorecards;
create policy scorecards_delete on campus.scorecards for delete to authenticated
  using ((select campus.has_org_permission(org_id, 'org.manage')));
