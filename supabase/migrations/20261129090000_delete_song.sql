-- =============================================================================
-- EXCLUIR MÚSICA DEFINITIVAMENTE (Fase J).
--
-- Até aqui "Excluir" só arquivava (songs.archived_at). Agora quem tem songs.delete pode apagar de
-- vez uma música JÁ ARQUIVADA, desde que ela não esteja no repertório de um evento que ainda vai
-- acontecer (ou está acontecendo).
--
-- Quem referencia public.songs (e o que acontece na exclusão):
--   song_lyrics, song_chords, song_versions, song_favorites, media_files → ON DELETE CASCADE
--   event_songs                                                        → ON DELETE RESTRICT
-- Nenhuma dessas tabelas, nem songs, tem trigger de DELETE (não há aviso gerado em cascata).
--
-- A exclusão passa SÓ pela RPC: o DELETE direto pela API deixa de existir, senão as regras acima
-- (arquivada, sem evento futuro, auditoria) seriam contornadas.
--
-- Arquivos no Storage: apagar as linhas não apaga os arquivos. A RPC devolve os caminhos e o app
-- remove depois, pela API do Storage. O que sobrar vira "arquivo sem registro" e a limpeza diária
-- (audio_files_to_purge) apaga.
--
-- Idempotente (o CI reaplica as migrations).
-- =============================================================================

-- 1. Fim do DELETE direto em songs ----------------------------------------------------------
drop policy if exists "songs: songs.delete remove" on public.songs;
revoke delete on public.songs from authenticated;

-- 2. Eventos que impedem a exclusão ---------------------------------------------------------
-- "Ainda não terminou": sem horário de término, considera 3 horas de duração. Uma única
-- definição para o aviso (impacto) e para a recusa (exclusão).
create or replace function public.song_future_events(p_song_id uuid)
returns table (id uuid, title text, starts_at timestamptz)
language sql
stable
set search_path = ''
as $$
  select e.id, e.title, e.starts_at
  from public.events e
  where e.status <> 'cancelled'
    and coalesce(e.ends_at, e.starts_at + interval '3 hours') >= now()
    and exists (
      select 1 from public.event_songs es where es.event_id = e.id and es.song_id = p_song_id
    )
  order by e.starts_at;
$$;

-- Só as duas funções abaixo (security definer) usam.
revoke execute on function public.song_future_events(uuid) from public, anon, authenticated;

-- 3. O que a exclusão vai levar (mostrado antes de confirmar) -------------------------------
create or replace function public.delete_song_impact(p_song_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_permission('songs.delete') then
    raise exception 'Você não tem permissão para excluir músicas.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.songs s where s.id = p_song_id) then
    raise exception 'Música não encontrada. Ela pode já ter sido excluída.' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'future_events', coalesce((
      select jsonb_agg(
        jsonb_build_object('id', f.id, 'title', f.title, 'starts_at', f.starts_at)
        order by f.starts_at
      )
      from public.song_future_events(p_song_id) f
    ), '[]'::jsonb),
    -- Eventos que já terminaram e perdem este item do repertório.
    'past_events', (
      select count(distinct e.id)
      from public.event_songs es
      join public.events e on e.id = es.event_id
      where es.song_id = p_song_id
        and coalesce(e.ends_at, e.starts_at + interval '3 hours') < now()
    ),
    -- Cancelados que ainda não passaram: não impedem, mas também perdem o item.
    'cancelled_events', (
      select count(distinct e.id)
      from public.event_songs es
      join public.events e on e.id = es.event_id
      where es.song_id = p_song_id
        and e.status = 'cancelled'
        and coalesce(e.ends_at, e.starts_at + interval '3 hours') >= now()
    ),
    'reference_audios', (
      select count(*) from public.media_files m where m.song_id = p_song_id
    )
  );
end;
$$;

revoke execute on function public.delete_song_impact(uuid) from public, anon;
grant execute on function public.delete_song_impact(uuid) to authenticated;

-- 4. Excluir ----------------------------------------------------------------------------------
create or replace function public.delete_song_permanently(p_song_id uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_song public.songs%rowtype;
  v_impact jsonb;
  v_blocking text;
  v_events uuid[];
  v_paths text[];
begin
  if not public.has_permission('songs.delete') then
    raise exception 'Você não tem permissão para excluir músicas.' using errcode = '42501';
  end if;

  -- FOR UPDATE: ninguém inclui a música num repertório enquanto conferimos e apagamos (o INSERT
  -- em event_songs precisa travar a linha referenciada).
  select * into v_song from public.songs s where s.id = p_song_id for update;
  if not found then
    raise exception 'Música não encontrada. Ela pode já ter sido excluída.' using errcode = 'P0002';
  end if;
  if v_song.archived_at is null then
    raise exception 'Só é possível excluir definitivamente uma música arquivada.'
      using errcode = 'P0001';
  end if;

  select string_agg(
           f.title || ' (' || to_char(f.starts_at at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') || ')',
           ', ' order by f.starts_at
         )
  into v_blocking
  from public.song_future_events(p_song_id) f;
  if v_blocking is not null then
    raise exception 'Não é possível excluir: a música está no repertório de %. Tire-a desses eventos e tente de novo.', v_blocking
      using errcode = 'P0001';
  end if;

  v_impact := public.delete_song_impact(p_song_id);

  -- Auditoria ANTES de apagar (mesma transação): fica o título e as contagens.
  insert into public.audit_logs (actor_id, action, entity, entity_id, details)
  values (
    (select auth.uid()), 'delete_song_permanently', 'song', p_song_id::text,
    jsonb_build_object(
      'title', v_song.title,
      'past_events', v_impact -> 'past_events',
      'cancelled_events', v_impact -> 'cancelled_events',
      'reference_audios', v_impact -> 'reference_audios'
    )
  );

  -- Arquivos que existem no bucket na pasta da música (inclui envios que não terminaram).
  select coalesce(array_agg(o.name order by o.name), '{}')
  into v_paths
  from storage.objects o
  where o.bucket_id = 'audios' and o.name like 'reference/' || p_song_id::text || '/%';

  -- event_songs não tem cascata: sai aqui e a numeração dos repertórios é refeita (1..N).
  select coalesce(array_agg(distinct es.event_id), '{}')
  into v_events
  from public.event_songs es
  where es.song_id = p_song_id;

  delete from public.event_songs es where es.song_id = p_song_id;

  -- Em duas etapas (negativo, depois positivo) por causa do unique (event_id, position).
  update public.event_songs es set position = -es.position where es.event_id = any (v_events);
  update public.event_songs es set position = r.n
  from (
    select x.id, row_number() over (partition by x.event_id order by x.position desc) as n
    from public.event_songs x
    where x.event_id = any (v_events)
  ) r
  where es.id = r.id;

  -- Letra, cifra, histórico, favoritos e registros dos áudios saem em cascata.
  delete from public.songs s where s.id = p_song_id;

  return v_paths;
end;
$$;

revoke execute on function public.delete_song_permanently(uuid) from public, anon;
grant execute on function public.delete_song_permanently(uuid) to authenticated;

-- 5. Storage: remover os arquivos de uma música que não existe mais --------------------------
-- A policy "audios: autor ou admin apaga" exige ser o autor ou ter media.manage. Quem excluiu a
-- música (songs.delete) precisa limpar os arquivos mesmo sem media.manage. Restrita à pasta
-- reference/<música>/ de música JÁ APAGADA.
drop policy if exists "audios: limpeza de música excluída" on storage.objects;
create policy "audios: limpeza de música excluída"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'audios'
    and public.has_permission('songs.delete')
    and (storage.foldername(objects.name))[1] = 'reference'
    and (storage.foldername(objects.name))[2]
        ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and not exists (
      select 1 from public.songs s where s.id::text = (storage.foldername(objects.name))[2]
    )
  );
