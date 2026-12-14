-- =============================================================================
-- Sugestões de links: cache de 7 dias (lookup_cache) e teto de buscas novas por pessoa por dia
-- (lookup_usage). As duas tabelas e as três funções são só da service_role: anon e authenticated
-- não leem, não gravam e não executam nada. Sem sleep: o tempo "passa" mexendo nas colunas.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(36);

-- Limpeza e RLS ---------------------------------------------------------------------------------
select is((select count(*)::int from cron.job where jobname = 'lookup-cache-purge'), 1,
  'limpeza horária do cache agendada');
select is((select count(*)::int from cron.job where jobname = 'lookup-usage-purge'), 1,
  'limpeza horária do uso agendada');
select ok((select relrowsecurity from pg_class where oid = 'public.lookup_cache'::regclass),
  'lookup_cache: RLS ligado');
select ok((select relrowsecurity from pg_class where oid = 'public.lookup_usage'::regclass),
  'lookup_usage: RLS ligado');
select is(
  (select count(*)::int from pg_policies
   where schemaname = 'public' and tablename in ('lookup_cache', 'lookup_usage')),
  0, 'nenhuma policy: só a service_role (que ignora o RLS) chega nas tabelas');

-- Cache -----------------------------------------------------------------------------------------
select is(public.lookup_cache_get('a'), null, 'chave que não existe: nulo');
select public.lookup_cache_put('a', '{"youtube": []}');
select is(public.lookup_cache_get('a'), '{"youtube": []}'::jsonb, 'guardou e devolveu');
select is((select expires_at from public.lookup_cache where key = 'a'), now() + interval '7 days',
  'vale por 7 dias');
update public.lookup_cache set expires_at = now() - interval '1 second' where key = 'a';
select is(public.lookup_cache_get('a'), null, 'vencido: nulo');
select public.lookup_cache_put('a', '{"youtube": [{"videoId": "x"}]}');
select is(public.lookup_cache_get('a'), '{"youtube": [{"videoId": "x"}]}'::jsonb,
  'guardar de novo substitui e renova o prazo');
select is((select count(*)::int from public.lookup_cache where key = 'a'), 1,
  'continua uma linha só por chave');
select throws_ok($$ select public.lookup_cache_put('grande', to_jsonb(repeat('x', 20000))) $$,
  '23514', null, 'resposta grande demais é recusada');

-- Teto de buscas novas por dia ------------------------------------------------------------------
select is(public.lookup_usage_take('00000000-0000-0000-0000-0000000000a1', 3), true, '1ª busca do dia');
select is(public.lookup_usage_take('00000000-0000-0000-0000-0000000000a1', 3), true, '2ª busca do dia');
select is(public.lookup_usage_take('00000000-0000-0000-0000-0000000000a1', 3), true, '3ª busca do dia');
select is(public.lookup_usage_take('00000000-0000-0000-0000-0000000000a1', 3), false,
  '4ª busca: teto atingido');
select is(
  (select count from public.lookup_usage where user_id = '00000000-0000-0000-0000-0000000000a1'),
  3, 'a contagem parou no teto');
select is(public.lookup_usage_take('00000000-0000-0000-0000-0000000000a2', 3), true,
  'cada pessoa tem o seu teto');
select is(
  (select day from public.lookup_usage where user_id = '00000000-0000-0000-0000-0000000000a2'),
  (now() at time zone 'America/Sao_Paulo')::date, 'o dia é o de America/Sao_Paulo');
select throws_ok($$ select public.lookup_usage_take('00000000-0000-0000-0000-0000000000a3', 0) $$,
  '22023', null, 'teto inválido é recusado');
select throws_ok($$ select public.lookup_usage_take(null, 3) $$, '22023', null,
  'sem pessoa é recusado');

-- Quem pode: só a service_role --------------------------------------------------------------------
set local role anon;
select throws_ok($$ select 1 from public.lookup_cache $$, '42501', null, 'anon não lê o cache');
select throws_ok($$ select 1 from public.lookup_usage $$, '42501', null, 'anon não lê o uso');
select throws_ok($$ select public.lookup_cache_get('a') $$, '42501', null, 'anon não consulta o cache');
select throws_ok($$ select public.lookup_cache_put('z', '{}') $$, '42501', null,
  'anon não grava no cache');
select throws_ok(
  $$ select public.lookup_usage_take('00000000-0000-0000-0000-0000000000a4', 40) $$,
  '42501', null, 'anon não gasta busca de ninguém');

set local role authenticated;
select throws_ok($$ select 1 from public.lookup_cache $$, '42501', null,
  'autenticado não lê o cache');
select throws_ok($$ select 1 from public.lookup_usage $$, '42501', null,
  'autenticado não lê o uso');
select throws_ok($$ select public.lookup_cache_get('a') $$, '42501', null,
  'autenticado não consulta o cache');
select throws_ok($$ select public.lookup_cache_put('z', '{}') $$, '42501', null,
  'autenticado não grava no cache');
select throws_ok(
  $$ select public.lookup_usage_take('00000000-0000-0000-0000-0000000000a4', 40) $$,
  '42501', null, 'autenticado não mexe no teto');
select throws_ok(
  $$ insert into public.lookup_usage (user_id, day, count)
     values ('00000000-0000-0000-0000-0000000000a4', current_date, 0) $$,
  '42501', null, 'autenticado não zera o próprio uso');

set local role service_role;
select lives_ok($$ select 1 from public.lookup_cache $$, 'service_role lê o cache');
select lives_ok($$ select 1 from public.lookup_usage $$, 'service_role lê o uso');
select is(public.lookup_usage_take('00000000-0000-0000-0000-0000000000a5', 40), true,
  'service_role gasta uma busca');
select is(public.lookup_cache_get('a'), '{"youtube": [{"videoId": "x"}]}'::jsonb,
  'service_role consulta o cache');

reset role;
select * from finish();
rollback;
