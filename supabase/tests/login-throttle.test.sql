-- =============================================================================
-- Limite de tentativas de login: escalonamento, bloqueio, reinício, reserva de chamadas em
-- paralelo e quem pode executar. Sem sleep: o tempo "passa" mexendo nas colunas.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(38);

-- Uma tentativa errada completa (gate + falha), como a Edge Function faz.
create function pg_temp.err(p_key text) returns text language sql as $$
  select public.login_gate(p_key);
  select wait_seconds || '/' || attempts_left from public.login_register_failure(p_key);
$$;
-- "O bloqueio acabou" (sem esperar).
create function pg_temp.unlock(p_key text) returns void language sql as $$
  update public.login_attempts set locked_until = now() - interval '1 second' where key_hash = p_key;
$$;
-- Três erros seguidos e fim do bloqueio: devolve a espera aplicada.
create function pg_temp.round(p_key text) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.err(p_key);
  perform pg_temp.err(p_key);
  v := pg_temp.err(p_key);
  perform pg_temp.unlock(p_key);
  return v;
end;
$$;

select is((select count(*)::int from cron.job where jobname = 'login-attempts-purge'), 1,
  'limpeza horária agendada');

-- 3 erros bloqueiam; o 4º é barrado -----------------------------------------------------------
select is(public.login_gate('k1'), 0, 'chave nova: liberada');
select public.login_release('k1');
select is(pg_temp.err('k1'), '0/2', '1º erro: restam 2');
select is(pg_temp.err('k1'), '0/1', '2º erro: resta 1');
select is(pg_temp.err('k1'), '15/0', '3º erro: espera de 15 s');
select is(public.login_gate('k1'), 15, '4ª tentativa é barrada');

-- Erro durante o bloqueio não conta nem estende -----------------------------------------------
update public.login_attempts set locked_until = now() + interval '7 seconds' where key_hash = 'k1';
select is(
  (select wait_seconds || '/' || attempts_left from public.login_register_failure('k1')),
  '7/0', 'erro durante o bloqueio devolve o tempo que falta');
select results_eq(
  $$ select failures, blocks, locked_until from public.login_attempts where key_hash = 'k1' $$,
  $$ values (0, 1, now() + interval '7 seconds') $$,
  'não contou nem estendeu');

-- Escalonamento -------------------------------------------------------------------------------
select is(pg_temp.round('k2'), '15/0', '1ª rodada: 15 s');
select is(pg_temp.round('k2'), '30/0', '2ª rodada: 30 s');
select is(pg_temp.round('k2'), '60/0', '3ª rodada: 60 s');
select is(pg_temp.round('k2'), '120/0', '4ª rodada: 120 s');
select is(pg_temp.round('k2'), '240/0', '5ª rodada: 240 s');
select is(pg_temp.round('k2'), '480/0', '6ª rodada: 480 s');
select is(pg_temp.round('k2'), '900/0', '7ª rodada: teto de 900 s');
select is(pg_temp.round('k2'), '900/0', '8ª rodada: continua no teto');

-- Sucesso zera --------------------------------------------------------------------------------
select public.login_register_success('k2');
select is_empty($$ select 1 from public.login_attempts where key_hash = 'k2' $$,
  'login certo apaga o histórico');
select is(pg_temp.round('k2'), '15/0', 'depois do sucesso, volta aos 15 s');

-- 30 min sem erro zera ------------------------------------------------------------------------
select pg_temp.round('k3');
update public.login_attempts set last_failure_at = now() - interval '29 minutes' where key_hash = 'k3';
select is(pg_temp.round('k3'), '30/0', '29 min depois ainda escala');
update public.login_attempts set last_failure_at = now() - interval '30 minutes' where key_hash = 'k3';
select is(pg_temp.round('k3'), '15/0', '30 min sem erro: volta aos 15 s');
select pg_temp.err('k4');
update public.login_attempts set last_failure_at = now() - interval '31 minutes' where key_hash = 'k4';
select is(pg_temp.err('k4'), '0/2', '30 min sem erro: a contagem das 3 também zera');
update public.login_attempts
set last_failure_at = now() - interval '31 minutes', locked_until = now() + interval '1 minute'
where key_hash = 'k4';
select is(public.login_gate('k4'), 60, 'bloqueio ativo não é zerado pelo tempo sem erro');

-- Rajada em paralelo: só passam 3 -------------------------------------------------------------
select is(public.login_gate('k5'), 0, 'paralelo 1 passa');
select is(public.login_gate('k5'), 0, 'paralelo 2 passa');
select is(public.login_gate('k5'), 0, 'paralelo 3 passa');
select is(public.login_gate('k5'), 5, 'paralelo 4 espera');
select public.login_release('k5');
select is(public.login_gate('k5'), 0, 'Auth falhou por outro motivo: a vaga volta, sem contar erro');
select is((select failures from public.login_attempts where key_hash = 'k5'), 0,
  'nenhum erro contado');
update public.login_attempts set pending_at = now() - interval '31 seconds' where key_hash = 'k5';
select is(public.login_gate('k5'), 0, 'reserva abandonada vence sozinha');

-- Quem pode: só a service_role ----------------------------------------------------------------
set local role anon;
select throws_ok($$ select public.login_gate('x') $$, '42501', null, 'anon não consulta');
select throws_ok($$ select * from public.login_register_failure('x') $$, '42501', null,
  'anon não registra erro');
select throws_ok($$ select 1 from public.login_attempts $$, '42501', null, 'anon não lê a tabela');

set local role authenticated;
select throws_ok($$ select public.login_gate('x') $$, '42501', null, 'autenticado não consulta');
select throws_ok($$ select public.login_register_success('x') $$, '42501', null,
  'autenticado não apaga o histórico');
select throws_ok($$ select public.login_release('x') $$, '42501', null,
  'autenticado não mexe nas reservas');
select throws_ok($$ select 1 from public.login_attempts $$, '42501', null,
  'autenticado não lê a tabela');

set local role service_role;
select throws_ok($$ select public.login_lock_row('x') $$, '42501', null,
  'a função interna não é chamada nem pelo servidor');
select is(public.login_gate('servidor'), 0, 'service_role consulta');

reset role;
select * from finish();
rollback;
