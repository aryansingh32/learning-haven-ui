-- The admin API used to JSON.stringify values before writing them to the jsonb
-- column, which encoded them a second time: {"a":1} was stored as the string
-- "{\"a\":1}". Decode those. A plain string ("openrouter") is not valid JSON on
-- its own and is left as it is. Up to three passes for repeatedly saved values.
do $$
begin
  for pass in 1..3 loop
    update public.system_settings
       set value = (value #>> '{}')::jsonb
     where jsonb_typeof(value) = 'string'
       and btrim(value #>> '{}') ~ '^([\[{"]|(true|false|null|-?[0-9]+(\.[0-9]+)?)$)'
       and pg_input_is_valid(value #>> '{}', 'jsonb');
  end loop;
end $$;
