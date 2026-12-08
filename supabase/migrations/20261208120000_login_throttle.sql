-- =============================================================================
-- Limite de tentativas de login (bloqueio progressivo por e-mail), decidido no servidor.
-- Quem usa é só a service_role, pelas Edge Functions `login` e `change-password`.
--
-- Regra: a cada 3 senhas erradas seguidas, espera de 15 s, 30 s, 60 s, 120 s, 240 s, 480 s e, no
-- teto, 900 s. Zera no login certo ou depois de 30 min sem erro (e sem bloqueio ativo). Tentativa
-- durante o bloqueio não conta nem estende.
--
-- A chave é o sha256 do e-mail (ou "cp:<id>" na troca de senha): nada de e-mail ou senha aqui.
--
-- `pending` = chamadas que passaram pelo login_gate e ainda não voltaram do Auth. Sem isso, uma
-- rajada em paralelo passaria inteira pelo gate antes de o primeiro erro ser contado.
--
-- Idempotente.
-- =============================================================================

create extension if not exists pg_cron with schema pg_catalog;

-- 1. Estado por chave ------------------------------------------------------------------------------
create table if not exists public.login_attempts (
  key_hash text primary key check (char_length(key_hash) between 1 and 80),
  failures integer not null default 0,
  blocks integer not null default 0,
  locked_until timestamptz,
  last_failure_at timestamptz,
  updated_at timestamptz not null default now(),
  pending integer not null default 0,
  pending_at timestamptz
);

alter table public.login_attempts enable row level security;
-- sem-grant: public.login_attempts — só o servidor (service_role); nada para o app nem para anon.
revoke all on public.login_attempts from public, anon, authenticated;
grant select, insert, update, delete on public.login_attempts to service_role;

-- 2. Interna: cria/trava a linha da chave e aplica os vencimentos -----------------------------------
create or replace function public.login_lock_row(p_key text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- O DO UPDATE trava a linha até o fim da transação (e não perde a corrida com um DELETE).
  insert into public.login_attempts as a (key_hash) values (p_key)
  on conflict (key_hash) do update set key_hash = a.key_hash;

  -- 30 min sem nenhum erro e sem bloqueio ativo: começa de novo.
  update public.login_attempts
  set failures = 0, blocks = 0, locked_until = null, last_failure_at = null
  where key_hash = p_key
    and last_failure_at <= now() - interval '30 minutes'
    and (locked_until is null or locked_until <= now());

  -- Reserva de uma chamada que nunca voltou (função derrubada) vence sozinha.
  update public.login_attempts
  set pending = 0
  where key_hash = p_key and pending_at <= now() - interval '30 seconds';
end;
$$;
revoke execute on function public.login_lock_row(text) from public, anon, authenticated, service_role;

-- 3. Antes de chamar o Auth: segundos de espera (0 = liberado, e reserva a vaga) ---------------------
create or replace function public.login_gate(p_key text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.login_attempts;
begin
  perform public.login_lock_row(p_key);
  select * into v from public.login_attempts where key_hash = p_key;

  if v.locked_until > now() then
    return ceil(extract(epoch from (v.locked_until - now())))::integer;
  end if;
  -- Já há chamadas em andamento ocupando o que restava antes do bloqueio.
  if v.failures + v.pending >= 3 then
    return 5;
  end if;

  update public.login_attempts
  set pending = pending + 1, pending_at = now(), updated_at = now()
  where key_hash = p_key;
  return 0;
end;
$$;

-- 4. Senha errada ----------------------------------------------------------------------------------
create or replace function public.login_register_failure(p_key text)
returns table (wait_seconds integer, attempts_left integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.login_attempts;
  v_wait integer := 0;
begin
  perform public.login_lock_row(p_key);
  select * into v from public.login_attempts where key_hash = p_key;

  -- Já bloqueado: não conta nem estende.
  if v.locked_until > now() then
    update public.login_attempts set pending = greatest(pending - 1, 0) where key_hash = p_key;
    return query select ceil(extract(epoch from (v.locked_until - now())))::integer, 0;
    return;
  end if;

  v.failures := v.failures + 1;
  if v.failures >= 3 then
    v_wait := least(15 * (2 ^ least(v.blocks, 6))::integer, 900);
    v.blocks := v.blocks + 1;
    v.failures := 0;
    v.locked_until := now() + make_interval(secs => v_wait);
  end if;

  update public.login_attempts
  set failures = v.failures,
      blocks = v.blocks,
      locked_until = v.locked_until,
      last_failure_at = now(),
      pending = greatest(pending - 1, 0),
      updated_at = now()
  where key_hash = p_key;

  return query select v_wait, case when v_wait > 0 then 0 else 3 - v.failures end;
end;
$$;

-- 5. Senha certa: apaga o histórico ----------------------------------------------------------------
create or replace function public.login_register_success(p_key text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.login_attempts where key_hash = p_key;
$$;

-- 6. O Auth falhou por outro motivo: devolve a vaga sem contar erro ---------------------------------
create or replace function public.login_release(p_key text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.login_attempts set pending = greatest(pending - 1, 0) where key_hash = p_key;
$$;

revoke execute on function public.login_gate(text) from public, anon, authenticated;
revoke execute on function public.login_register_failure(text) from public, anon, authenticated;
revoke execute on function public.login_register_success(text) from public, anon, authenticated;
revoke execute on function public.login_release(text) from public, anon, authenticated;
grant execute on function public.login_gate(text) to service_role;
grant execute on function public.login_register_failure(text) to service_role;
grant execute on function public.login_register_success(text) to service_role;
grant execute on function public.login_release(text) to service_role;

-- 7. Limpeza de hora em hora -----------------------------------------------------------------------
-- cron.schedule com o mesmo nome substitui o anterior.
select cron.schedule(
  'login-attempts-purge',
  '19 * * * *',
  $job$delete from public.login_attempts where updated_at < now() - interval '1 day'$job$
);
