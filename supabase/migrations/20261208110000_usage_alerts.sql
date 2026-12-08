-- =============================================================================
-- Aviso de uso do plano gratuito (08/12/2026).
--
-- O plano gratuito do Supabase trava sem aviso dentro do app: banco acima de 500 MB fica em
-- somente leitura; o Storage tem 1 GB. Aqui:
--   1. usage_limits: limite, limiar de aviso (85%) e de rearme (80%) de cada recurso, e se já
--      avisou. É a ÚNICA fonte desses números (funções, tela e teste leem daqui).
--   2. usage_measure(): uso atual de cada recurso (interna).
--   3. usage_snapshot(): o mesmo, em jsonb, para a tela de Configurações (permissions.manage).
--   4. check_usage_alerts(): só o pg_cron chama. Ao cruzar o limiar, uma notificação por
--      administrador ativo e uma linha em audit_logs. Não repete enquanto continuar acima; só
--      volta a avisar depois de cair abaixo do rearme e subir de novo.
--   5. Job diário "aviso-uso-do-plano".
--
-- Idempotente. Nada externo: sem e-mail, sem serviço pago.
-- =============================================================================

create extension if not exists pg_cron with schema pg_catalog;

-- 1. Limites e estado do aviso ---------------------------------------------------------------------
create table if not exists public.usage_limits (
  resource text primary key check (resource in ('database', 'storage')),
  limit_bytes bigint not null check (limit_bytes > 0),
  -- Avisa ao chegar aqui...
  alert_percent smallint not null default 85 check (alert_percent between 1 and 100),
  -- ...e só volta a poder avisar depois de cair abaixo daqui.
  rearm_percent smallint not null default 80 check (rearm_percent >= 0),
  -- Preenchido = já avisou e o uso ainda não voltou abaixo do rearme.
  alerted_at timestamptz,
  constraint usage_limits_rearm_below_alert check (rearm_percent < alert_percent)
);

-- Limites do plano gratuito. Quem mudar de plano altera a linha; a migration não sobrescreve.
insert into public.usage_limits (resource, limit_bytes) values
  ('database', 524288000), -- 500 MB: acima disso o banco fica somente leitura
  ('storage', 1073741824) -- 1 GB de arquivos
on conflict (resource) do nothing;

alter table public.usage_limits enable row level security;
revoke all on public.usage_limits from anon, authenticated;
-- Leitura só para a administração; escrita só pelas funções abaixo (e pelo SQL Editor).
grant select on public.usage_limits to authenticated;

drop policy if exists "usage_limits: administração lê" on public.usage_limits;
create policy "usage_limits: administração lê"
  on public.usage_limits for select to authenticated
  using (public.has_permission('permissions.manage'));

-- 2. Uso atual (interna) ---------------------------------------------------------------------------
-- Banco: o tamanho que o Supabase conta (pg_database_size). Áudios: a mesma conta do bloqueio de
-- envios (audio_used_bytes), sem repetir a consulta.
create or replace function public.usage_measure()
returns table (
  resource text,
  used_bytes bigint,
  limit_bytes bigint,
  percent numeric,
  alert_percent smallint,
  rearm_percent smallint,
  alerted_at timestamptz
)
language sql
security definer
set search_path = ''
as $$
  select l.resource,
         u.used_bytes,
         l.limit_bytes,
         round(u.used_bytes * 100.0 / l.limit_bytes, 1),
         l.alert_percent,
         l.rearm_percent,
         l.alerted_at
  from public.usage_limits l
  cross join lateral (
    select case l.resource
             when 'database' then pg_catalog.pg_database_size(pg_catalog.current_database())
             else public.audio_used_bytes(null)
           end as used_bytes
  ) u
  order by l.resource;
$$;
revoke execute on function public.usage_measure() from public, anon, authenticated;

-- 3. Para a tela de Configurações ------------------------------------------------------------------
create or replace function public.usage_snapshot()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_permission('permissions.manage') then
    raise exception 'Sem permissão para ver o uso do plano.' using errcode = '42501';
  end if;
  return (
    select coalesce(
      jsonb_object_agg(
        m.resource,
        jsonb_build_object(
          'used_bytes', m.used_bytes,
          'limit_bytes', m.limit_bytes,
          'percent', m.percent,
          'alert_percent', m.alert_percent,
          'alerting', m.percent >= m.alert_percent
        )
      ),
      '{}'::jsonb
    )
    from public.usage_measure() m
  );
end;
$$;
revoke execute on function public.usage_snapshot() from public, anon;
grant execute on function public.usage_snapshot() to authenticated;

-- 4. Aviso (só o job chama) ------------------------------------------------------------------------
-- Devolve quantas notificações criou.
create or replace function public.check_usage_alerts()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m record;
  v_crossed jsonb := '[]'::jsonb;
  v_lines text[] := '{}';
  v_count integer := 0;
begin
  -- Uma execução por vez (duas ao mesmo tempo avisariam em dobro).
  perform 1 from public.usage_limits for update;

  for v_m in select * from public.usage_measure() loop
    if v_m.alerted_at is null and v_m.percent >= v_m.alert_percent then
      update public.usage_limits set alerted_at = now() where resource = v_m.resource;
      v_crossed := v_crossed || jsonb_build_object(
        'resource', v_m.resource,
        'used_bytes', v_m.used_bytes,
        'limit_bytes', v_m.limit_bytes,
        'percent', v_m.percent
      );
      v_lines := v_lines || (
        case v_m.resource when 'database' then 'Banco de dados' else 'Áudios' end
        || ' em ' || replace(v_m.percent::text, '.', ',') || '%'
      );
    elsif v_m.alerted_at is not null and v_m.percent < v_m.rearm_percent then
      update public.usage_limits set alerted_at = null where resource = v_m.resource;
    end if;
  end loop;

  if jsonb_array_length(v_crossed) = 0 then
    return 0;
  end if;

  -- Uma notificação por pessoa, mesmo que os dois recursos tenham cruzado juntos.
  insert into public.notifications (user_id, type, title, body, link)
  select p.id,
         'usage_alert',
         'O plano gratuito está perto do limite',
         array_to_string(v_lines, ' · ') || '. Veja em Configurações o que fazer.',
         '/configuracoes#uso-do-plano'
  from public.profiles p
  where p.status = 'active'
    and public.member_has_permission(p.id, 'permissions.manage');
  get diagnostics v_count = row_count;

  insert into public.audit_logs (actor_id, action, entity, details)
  values (
    null, 'usage_alert', 'usage',
    jsonb_build_object('resources', v_crossed, 'notified', v_count)
  );
  return v_count;
end;
$$;
revoke execute on function public.check_usage_alerts() from public, anon, authenticated;

-- 5. Job diário ------------------------------------------------------------------------------------
-- 05:07 em Brasília (08:07 UTC): depois do backup (03:17) e da limpeza de gravações (04:23), para
-- medir o espaço já liberado. cron.schedule com o mesmo nome substitui o anterior.
select cron.schedule(
  'aviso-uso-do-plano',
  '7 8 * * *',
  'select public.check_usage_alerts()'
);
