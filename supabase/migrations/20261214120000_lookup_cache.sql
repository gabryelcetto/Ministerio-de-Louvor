-- =============================================================================
-- Sugestões de links do YouTube (Edge Function `song-lookup`, ação `links`):
--   lookup_cache  resposta guardada por 7 dias (acerto não gasta cota do YouTube);
--   lookup_usage  quantas buscas novas cada pessoa fez no dia (teto de 40, decidido no servidor).
--
-- Quem usa é só a service_role, pela Edge Function: as duas tabelas têm RLS ligado e NENHUMA
-- policy, e nenhum privilégio para anon nem authenticated. O app nunca lê nem grava nelas.
--
-- Prazo do cache: a política de dados do YouTube deixa guardar respostas da API por até 30 dias;
-- usamos 7 (o menor). A chave do cache é um hash (sha-256) da busca: nada de título, artista nem
-- texto digitado aqui. `lookup_usage` guarda só o ID da pessoa, o dia e a contagem.
--
-- Idempotente.
-- =============================================================================

create extension if not exists pg_cron with schema pg_catalog;

-- 1. Cache ----------------------------------------------------------------------------------------
create table if not exists public.lookup_cache (
  key text primary key check (char_length(key) between 1 and 100),
  payload jsonb not null check (octet_length(payload::text) <= 16384),
  expires_at timestamptz not null
);
create index if not exists lookup_cache_expires_at_idx on public.lookup_cache (expires_at);

alter table public.lookup_cache enable row level security;
-- sem-grant: public.lookup_cache — só o servidor (service_role); nada para o app nem para anon.
revoke all on public.lookup_cache from public, anon, authenticated;
grant select, insert, update, delete on public.lookup_cache to service_role;

-- 2. Buscas novas por pessoa por dia --------------------------------------------------------------
-- Sem FK para auth.users: a linha vive 2 dias e some pela limpeza; o ID vem sempre do JWT validado.
create table if not exists public.lookup_usage (
  user_id uuid not null,
  day date not null,
  count integer not null check (count >= 0),
  primary key (user_id, day)
);

alter table public.lookup_usage enable row level security;
-- sem-grant: public.lookup_usage — só o servidor (service_role); nada para o app nem para anon.
revoke all on public.lookup_usage from public, anon, authenticated;
grant select, insert, update, delete on public.lookup_usage to service_role;

-- 3. Resposta guardada (null se não houver ou se venceu) -------------------------------------------
create or replace function public.lookup_cache_get(p_key text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select c.payload from public.lookup_cache c where c.key = p_key and c.expires_at > now();
$$;

-- 4. Guarda a resposta por 7 dias (substitui a anterior da mesma chave) ----------------------------
create or replace function public.lookup_cache_put(p_key text, p_payload jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.lookup_cache as c (key, payload, expires_at)
  values (p_key, p_payload, now() + interval '7 days')
  on conflict (key) do update set payload = excluded.payload, expires_at = excluded.expires_at;
$$;

-- 5. Reserva uma busca nova do dia: true = pode buscar; false = já chegou ao teto ------------------
-- O dia é o de America/Sao_Paulo (o mesmo do app). O UPDATE só acontece abaixo do teto, e a linha
-- fica travada durante o comando: duas chamadas em paralelo nunca passam do teto.
create or replace function public.lookup_usage_take(p_user uuid, p_cap integer default 40)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if p_user is null or p_cap is null or p_cap < 1 or p_cap > 1000 then
    raise exception 'parâmetros inválidos' using errcode = '22023';
  end if;

  insert into public.lookup_usage as u (user_id, day, count)
  values (p_user, (now() at time zone 'America/Sao_Paulo')::date, 1)
  on conflict (user_id, day) do update set count = u.count + 1 where u.count < p_cap
  returning u.count into v_count;

  return v_count is not null;
end;
$$;

revoke execute on function public.lookup_cache_get(text) from public, anon, authenticated;
revoke execute on function public.lookup_cache_put(text, jsonb) from public, anon, authenticated;
revoke execute on function public.lookup_usage_take(uuid, integer) from public, anon, authenticated;
grant execute on function public.lookup_cache_get(text) to service_role;
grant execute on function public.lookup_cache_put(text, jsonb) to service_role;
grant execute on function public.lookup_usage_take(uuid, integer) to service_role;

-- 6. Limpeza de hora em hora (como a de login_attempts) --------------------------------------------
-- cron.schedule com o mesmo nome substitui o anterior.
select cron.schedule(
  'lookup-cache-purge',
  '37 * * * *',
  $job$delete from public.lookup_cache where expires_at < now()$job$
);
select cron.schedule(
  'lookup-usage-purge',
  '41 * * * *',
  $job$delete from public.lookup_usage where day < (now() at time zone 'America/Sao_Paulo')::date - 1$job$
);
