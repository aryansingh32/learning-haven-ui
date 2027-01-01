-- 20270101000300: values the admin API double-encoded are decoded; plain strings stay.
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

begin;

insert into public.system_settings (key, value) values
  ('t.object', to_jsonb('{"a":1}'::text)),
  ('t.string', to_jsonb('"Hello"'::text)),
  ('t.number', to_jsonb('50'::text)),
  ('t.bool', to_jsonb('false'::text)),
  ('t.twice', to_jsonb(to_jsonb('[1,2]'::text)::text)),
  ('t.plain', to_jsonb('openrouter'::text)),
  ('t.broken', to_jsonb('{not json'::text));

\ir ../migrations/20270101000300_decode_double_encoded_settings.sql

do $$
declare
  want jsonb := '{"t.object":{"a":1},"t.string":"Hello","t.number":50,"t.bool":false,"t.twice":[1,2],"t.plain":"openrouter","t.broken":"{not json"}';
  got jsonb;
begin
  select jsonb_object_agg(key, value) into got from public.system_settings where key like 't.%';
  if got is distinct from want then raise exception 'FAIL: decoded settings, got %', got; end if;
  raise notice 'ok  double-encoded settings decoded, plain strings kept';
end $$;

rollback;
