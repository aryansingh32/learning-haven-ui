-- =============================================================================
-- Forge routes (20270101000100): no public table without RLS, the browser roles
-- can't reach route content or Pattern Cards, server-only functions stay locked,
-- and the route map seed waits for the rows it links to.
-- Runs inside a rolled-back transaction.
-- =============================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

begin;

create function pg_temp.check_true(actual boolean, label text) returns void
language plpgsql as $$
begin
  if actual is not true then
    raise exception 'FAIL: % (got %)', label, actual;
  end if;
  raise notice 'ok  %', label;
end $$;

create function pg_temp.check_denied(stmt text, label text) returns void
language plpgsql as $$
begin
  execute stmt;
  raise exception 'FAIL: % (statement was allowed)', label;
exception
  when insufficient_privilege then
    raise notice 'ok  % (denied)', label;
end $$;

select pg_temp.check_true(
  not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
              where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity),
  'every public table has row level security');

select pg_temp.check_true(
  not exists (
    select 1
    from unnest(array['anon', 'authenticated']) r,
         unnest(array['learning_route_projects', 'learning_route_banners', 'learning_route_nodes',
                      'user_route_node_progress', 'spellbook_cards']) t
    where has_table_privilege(r, 'public.' || t, 'select, insert, update, delete, truncate')),
  'browser roles hold no privilege on route tables or Pattern Cards');

select pg_temp.check_true(
  not exists (
    select 1
    from unnest(array['anon', 'authenticated']) r,
         unnest(array['public.update_streak(uuid)', 'public.consume_skip_token(uuid)',
                      'public.seed_forge_backend_route_map()']) f
    where has_function_privilege(r, f, 'execute')),
  'browser roles cannot run the streak, skip token or seed functions');

set local role anon;
select pg_temp.check_denied('select summary_md from public.spellbook_cards', 'anon reads Pattern Cards');
select pg_temp.check_denied(
  $q$insert into public.learning_route_banners (route_id, title, cta_action_type, cta_target)
     values (gen_random_uuid(), 'x', 'url', 'https://example.com')$q$,
  'anon plants a route banner');
select pg_temp.check_denied('delete from public.learning_route_nodes', 'anon deletes route nodes');
reset role;

set local role authenticated;
select pg_temp.check_denied('select status from public.user_route_node_progress', 'learner reads node progress directly');
reset role;

-- The API role still reads and writes.
set local role service_role;
select pg_temp.check_true(
  (select count(*) >= 0 from public.spellbook_cards, public.learning_route_nodes),
  'server role reads cards and nodes');
reset role;

-- Seed: nothing to link to yet.
delete from public.learning_routes where slug = 'backend';
select pg_temp.check_true(not public.seed_forge_backend_route_map(), 'seed skips a missing route');

insert into public.learning_routes (slug, title, status) values ('backend', 'Backend', 'active');
select pg_temp.check_true(not public.seed_forge_backend_route_map(), 'seed skips a route without its course');
select pg_temp.check_true((select count(*) = 0 from public.learning_route_nodes), 'no nodes while skipped');

insert into public.courses (id, title, slug)
values ('30000000-0000-4000-8000-000000000301', 'Backend course', 'forge-routes-test');
insert into public.chapters (id, course_id, chapter_number, title)
select ('31000000-0000-4000-8000-00000000000' || n)::uuid,
       '30000000-0000-4000-8000-000000000301', n, 'Chapter ' || n
from generate_series(1, 3) n;
insert into public.apprenticeship_programs (id, title, slug, duration_days, price_inr)
values ('20000000-0000-4000-8000-000000000201', 'Payments', 'forge-routes-test', 30, 0);

select pg_temp.check_true(public.seed_forge_backend_route_map(), 'seed runs once the linked rows exist');
select pg_temp.check_true(public.seed_forge_backend_route_map(), 'seed can be rerun');
select pg_temp.check_true(
  (select count(*) = 2 from public.learning_route_banners) and
  (select count(*) = 6 from public.learning_route_nodes),
  'two banners and six nodes, not duplicated');
select pg_temp.check_true(
  (select ui_config ->> 'default_path_view' = 'stepping' and badge_label is not null
   from public.learning_routes where slug = 'backend'),
  'route presentation defaults filled');

\o
\echo 'forge_routes: PASSED'
rollback;
