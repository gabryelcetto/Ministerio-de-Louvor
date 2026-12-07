-- =============================================================================
-- tour_progress (migration 20261129100000_tour_progress.sql): cada pessoa só mexe nas próprias
-- linhas, valores inválidos são recusados, reset_my_tours não toca nos outros e excluir a conta
-- continua funcionando.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(23);

select set_config('request.jwt.claims', '', true);

insert into auth.users (id, email, instance_id, aud, role) values
  ('e1000000-0000-4000-8000-000000000001', 'ana@tour.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('e1000000-0000-4000-8000-000000000002', 'isa@tour.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('e1000000-0000-4000-8000-000000000003', 'inativo@tour.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
update public.profiles set status = 'inactive' where id = 'e1000000-0000-4000-8000-000000000003';
insert into public.tour_progress (user_id, tour_key, version, outcome) values
  ('e1000000-0000-4000-8000-000000000001', 'inicio', 1, 'completed'),
  ('e1000000-0000-4000-8000-000000000003', 'inicio', 1, 'completed');

select ok(
  not has_function_privilege('anon', 'public.reset_my_tours()', 'execute'),
  'anon não executa reset_my_tours'
);

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$select tour_key from public.tour_progress$$, '42501', null, 'anon não lê');
select throws_ok(
  $$insert into public.tour_progress (tour_key, version, outcome) values ('mais', 1, 'skipped')$$,
  '42501', null, 'anon não grava'
);

-- ---------------------------------------------------------------------------
-- Isa
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"e1000000-0000-4000-8000-000000000002","role":"authenticated"}', true);

select is_empty($$select 1 from public.tour_progress$$, 'não vê as linhas dos outros');
select lives_ok(
  $$insert into public.tour_progress (tour_key, version, outcome) values ('inicio', 1, 'skipped')$$,
  'grava o próprio progresso'
);
select lives_ok(
  $$insert into public.tour_progress (tour_key, version, outcome) values ('inicio', 2, 'completed')
    on conflict (user_id, tour_key)
    do update set tour_key = excluded.tour_key, version = excluded.version, outcome = excluded.outcome$$,
  'atualiza pelo upsert (como a API)'
);
select is(
  (select user_id::text || ' ' || version || ' ' || outcome from public.tour_progress),
  'e1000000-0000-4000-8000-000000000002 2 completed',
  'a linha é dela e foi atualizada'
);
select throws_ok(
  $$insert into public.tour_progress (user_id, tour_key, version, outcome)
    values ('e1000000-0000-4000-8000-000000000001', 'agenda', 1, 'completed')$$,
  '42501', null, 'não grava com user_id de outra pessoa'
);
select throws_ok(
  $$update public.tour_progress set user_id = 'e1000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'não passa a linha para outra pessoa'
);
select throws_ok(
  $$insert into public.tour_progress (tour_key, version, outcome) values ('Inicio!', 1, 'completed')$$,
  '23514', null, 'chave em formato inválido é recusada'
);
select throws_ok(
  $$insert into public.tour_progress (tour_key, version, outcome) values ('agenda', 0, 'completed')$$,
  '23514', null, 'versão menor que 1 é recusada'
);
select throws_ok(
  $$insert into public.tour_progress (tour_key, version, outcome) values ('agenda', 1, 'visto')$$,
  '23514', null, 'desfecho desconhecido é recusado'
);
select throws_ok(
  $$delete from public.tour_progress$$, '42501', null, 'sem DELETE direto'
);
update public.tour_progress set version = 9 where tour_key = 'inicio';

reset role;
select is(
  (select version from public.tour_progress
   where user_id = 'e1000000-0000-4000-8000-000000000001' and tour_key = 'inicio'),
  1,
  'o UPDATE dela não alcança a linha de outra pessoa'
);

-- ---------------------------------------------------------------------------
-- Conta inativa
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"e1000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is_empty($$select 1 from public.tour_progress$$, 'inativo não lê nem as próprias');
select throws_ok(
  $$insert into public.tour_progress (tour_key, version, outcome) values ('mais', 1, 'skipped')$$,
  '42501', null, 'inativo não grava'
);
select throws_ok($$select public.reset_my_tours()$$, '42501', null, 'inativo não reinicia');

-- ---------------------------------------------------------------------------
-- reset_my_tours só apaga as próprias linhas
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"e1000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select lives_ok($$select public.reset_my_tours()$$, 'Isa reinicia os tutoriais');
select is_empty($$select 1 from public.tour_progress$$, 'as linhas dela saíram');

reset role;
select is(
  (select count(*)::int from public.tour_progress
   where user_id in ('e1000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000003')),
  2,
  'as dos outros continuam'
);

-- ---------------------------------------------------------------------------
-- Excluir a conta com progresso gravado
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '', true);
select lives_ok(
  $$delete from auth.users where id = 'e1000000-0000-4000-8000-000000000001'$$,
  'excluir a conta funciona'
);
select is_empty(
  $$select 1 from public.tour_progress where user_id = 'e1000000-0000-4000-8000-000000000001'$$,
  'o progresso vai junto'
);
select is_empty(
  $$select 1 from public.profiles where id = 'e1000000-0000-4000-8000-000000000001'$$,
  'o perfil saiu'
);

select * from finish();
rollback;
