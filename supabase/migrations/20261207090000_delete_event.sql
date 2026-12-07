-- =============================================================================
-- EXCLUIR EVENTO (ESCALA) DEFINITIVAMENTE (Fase K).
--
-- Até aqui o app só cancelava/reativava. Agora quem tem events.manage pode apagar de vez um evento
-- CANCELADO ou JÁ TERMINADO. Evento ativo que ainda vai acontecer (ou está acontecendo) precisa
-- ser cancelado antes: é o cancelamento que avisa a equipe.
--
-- Quem referencia public.events (todas com ON DELETE CASCADE):
--   event_assignments, event_songs, media_files (gravações de ensaio)
-- Triggers que disparam em DELETE nessa cascata:
--   event_assignments_notify → notify_assignment_change: procura o evento, que já saiu, e por isso
--   não avisa ninguém. events, event_songs e media_files não têm trigger de DELETE.
-- Fora das chaves estrangeiras: comunicados com público "quem está escalado no evento" guardam o
-- id dentro de audience_filter. Os já publicados mantêm os destinatários; os agendados ficariam
-- sem ninguém, por isso entram no impacto.
--
-- A exclusão passa SÓ pela RPC: o DELETE direto pela API deixa de existir, senão as regras acima
-- e a auditoria seriam contornadas.
--
-- Idempotente (o CI reaplica as migrations).
-- =============================================================================

-- 1. Fim do DELETE direto em events ---------------------------------------------------------
drop policy if exists "events: events.manage remove" on public.events;
revoke delete on public.events from authenticated;

-- 2. A regra, num lugar só (aviso e recusa) ---------------------------------------------------
-- null = pode excluir. Sem horário de término, o evento dura 3 horas.
create or replace function public.event_delete_block(
  p_status text,
  p_starts_at timestamptz,
  p_ends_at timestamptz
)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p_status = 'cancelled' or coalesce(p_ends_at, p_starts_at + interval '3 hours') < now()
      then null
    else 'Este evento ainda não terminou. Cancele o evento antes de excluir.'
  end;
$$;

-- Só as duas funções abaixo (security definer) usam.
revoke execute on function public.event_delete_block(text, timestamptz, timestamptz)
  from public, anon, authenticated;

-- 3. O que a exclusão vai levar (mostrado antes de confirmar) -------------------------------
create or replace function public.delete_event_impact(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_event public.events%rowtype;
  v_reason text;
begin
  if not public.has_permission('events.manage') then
    raise exception 'Você não tem permissão para excluir eventos.' using errcode = '42501';
  end if;
  select * into v_event from public.events e where e.id = p_event_id;
  if not found then
    raise exception 'Evento não encontrado. Ele pode já ter sido excluído.' using errcode = 'P0002';
  end if;
  v_reason := public.event_delete_block(v_event.status::text, v_event.starts_at, v_event.ends_at);

  return jsonb_build_object(
    -- Pessoas (quem tem duas funções conta uma vez).
    'assignments', (
      select count(distinct ea.user_id) from public.event_assignments ea
      where ea.event_id = p_event_id
    ),
    'songs', (select count(*) from public.event_songs es where es.event_id = p_event_id),
    'recordings', (select count(*) from public.media_files m where m.event_id = p_event_id),
    'scheduled_announcements', (
      select count(*) from public.announcements a
      where a.notified_at is null
        and a.audience_filter ->> 'type' = 'event'
        and a.audience_filter ->> 'event_id' = p_event_id::text
    ),
    'can_delete', v_reason is null,
    'reason', v_reason
  );
end;
$$;

revoke execute on function public.delete_event_impact(uuid) from public, anon;
grant execute on function public.delete_event_impact(uuid) to authenticated;

-- 4. Excluir ----------------------------------------------------------------------------------
create or replace function public.delete_event_permanently(p_event_id uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event public.events%rowtype;
  v_impact jsonb;
  v_paths text[];
begin
  if not public.has_permission('events.manage') then
    raise exception 'Você não tem permissão para excluir eventos.' using errcode = '42501';
  end if;

  -- FOR UPDATE: ninguém reativa o evento nem inclui gente, música ou gravação enquanto
  -- conferimos e apagamos (o INSERT nas filhas precisa travar a linha referenciada).
  select * into v_event from public.events e where e.id = p_event_id for update;
  if not found then
    raise exception 'Evento não encontrado. Ele pode já ter sido excluído.' using errcode = 'P0002';
  end if;

  v_impact := public.delete_event_impact(p_event_id);
  if not (v_impact ->> 'can_delete')::boolean then
    raise exception '%', v_impact ->> 'reason' using errcode = 'P0001';
  end if;

  -- Auditoria ANTES de apagar (mesma transação): fica o título e as contagens.
  insert into public.audit_logs (actor_id, action, entity, entity_id, details)
  values (
    (select auth.uid()), 'delete_event_permanently', 'event', p_event_id::text,
    jsonb_build_object(
      'title', v_event.title,
      'assignments', v_impact -> 'assignments',
      'songs', v_impact -> 'songs',
      'recordings', v_impact -> 'recordings'
    )
  );

  -- Arquivos que existem no bucket na pasta do evento (inclui envios que não terminaram).
  select coalesce(array_agg(o.name order by o.name), '{}')
  into v_paths
  from storage.objects o
  where o.bucket_id = 'audios' and o.name like 'rehearsal/' || p_event_id::text || '/%';

  -- Equipe, repertório e registros das gravações saem em cascata.
  delete from public.events e where e.id = p_event_id;

  return v_paths;
end;
$$;

revoke execute on function public.delete_event_permanently(uuid) from public, anon;
grant execute on function public.delete_event_permanently(uuid) to authenticated;

-- 5. Storage: remover as gravações de um evento que não existe mais --------------------------
-- A policy "audios: autor ou admin apaga" exige ser o autor ou ter media.manage. Quem excluiu o
-- evento (events.manage) precisa limpar os arquivos mesmo sem media.manage. Restrita à pasta
-- rehearsal/<evento>/ de evento JÁ APAGADO.
drop policy if exists "audios: limpeza de evento excluído" on storage.objects;
create policy "audios: limpeza de evento excluído"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'audios'
    and public.has_permission('events.manage')
    and (storage.foldername(objects.name))[1] = 'rehearsal'
    and (storage.foldername(objects.name))[2]
        ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and not exists (
      select 1 from public.events e where e.id::text = (storage.foldername(objects.name))[2]
    )
  );
