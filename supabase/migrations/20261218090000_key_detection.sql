-- =============================================================================
-- TOM AUTOMÁTICO (PR visual + tom + ensaio): o app descobre o tom (e o BPM) de um áudio e o
-- tom de um vídeo ouvido pelo microfone, e guarda o resultado.
--
--   media_files: detected_key, key_confidence, key_source (auto|manual), bpm
--   song_links:  detected_key, key_source (auto|manual)
--
-- Quem grava: o dono do áudio ou quem tem songs.manage (áudio); quem edita links, songs.manage
-- (link). A escrita é por RPC (security definer + auth.uid() + has_permission): o cliente não ganha
-- UPDATE nas colunas, então não escolhe quem é o dono nem mexe no resto da linha.
--
-- Idempotente (o CI reaplica as migrations).
-- =============================================================================

-- 1. media_files -------------------------------------------------------------------------------
alter table public.media_files
  add column if not exists detected_key text,
  add column if not exists key_confidence real,
  add column if not exists key_source text,
  add column if not exists bpm smallint;

alter table public.media_files drop constraint if exists media_files_detected_key_check;
alter table public.media_files add constraint media_files_detected_key_check
  check (detected_key is null or detected_key ~ '^[A-G][#b]?m?$');
alter table public.media_files drop constraint if exists media_files_key_confidence_check;
alter table public.media_files add constraint media_files_key_confidence_check
  check (key_confidence is null or (key_confidence >= 0 and key_confidence <= 1));
alter table public.media_files drop constraint if exists media_files_key_source_check;
alter table public.media_files add constraint media_files_key_source_check
  check (key_source is null or key_source in ('auto', 'manual'));
alter table public.media_files drop constraint if exists media_files_key_group_check;
alter table public.media_files add constraint media_files_key_group_check
  check ((detected_key is null) = (key_source is null));
alter table public.media_files drop constraint if exists media_files_bpm_check;
alter table public.media_files add constraint media_files_bpm_check
  check (bpm is null or (bpm >= 30 and bpm <= 300));

comment on column public.media_files.detected_key is
  'Tom em que o áudio está (descoberto pelo app ou corrigido por uma pessoa). Ex.: G, Bb, F#m.';
comment on column public.media_files.key_source is 'auto = detectado pelo app; manual = confirmado ou corrigido por uma pessoa.';

-- 2. song_links --------------------------------------------------------------------------------
alter table public.song_links
  add column if not exists detected_key text,
  add column if not exists key_source text;

alter table public.song_links drop constraint if exists song_links_detected_key_check;
alter table public.song_links add constraint song_links_detected_key_check
  check (detected_key is null or detected_key ~ '^[A-G][#b]?m?$');
alter table public.song_links drop constraint if exists song_links_key_source_check;
alter table public.song_links add constraint song_links_key_source_check
  check (key_source is null or key_source in ('auto', 'manual'));
alter table public.song_links drop constraint if exists song_links_key_group_check;
alter table public.song_links add constraint song_links_key_group_check
  check ((detected_key is null) = (key_source is null));

comment on column public.song_links.detected_key is
  'Tom do vídeo/faixa, descoberto ouvindo (microfone) por quem edita links. O player não muda de tom.';

-- 3. RPCs de escrita ---------------------------------------------------------------------------
create or replace function public.set_media_key(
  p_media_id uuid,
  p_key text,
  p_confidence real,
  p_source text,
  p_bpm integer default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_key text := nullif(btrim(p_key), '');
begin
  if (select auth.uid()) is null or not public.is_active_member() then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  select created_by into v_owner from public.media_files where id = p_media_id;
  if not found then
    raise exception 'Áudio não encontrado.' using errcode = 'P0002';
  end if;
  if v_owner is distinct from (select auth.uid()) and not public.has_permission('songs.manage') then
    raise exception 'Sem permissão para este áudio.' using errcode = '42501';
  end if;
  if v_key is not null and (p_source is null or p_source not in ('auto', 'manual')) then
    raise exception 'Origem inválida.' using errcode = '22023';
  end if;
  update public.media_files
     set detected_key = v_key,
         key_confidence = case when v_key is null then null else p_confidence end,
         key_source = case when v_key is null then null else p_source end,
         bpm = coalesce(p_bpm, bpm)
   where id = p_media_id;
end;
$$;

create or replace function public.set_link_key(p_link_id uuid, p_key text, p_source text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text := nullif(btrim(p_key), '');
begin
  if (select auth.uid()) is null or not public.has_permission('songs.manage') then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  if v_key is not null and (p_source is null or p_source not in ('auto', 'manual')) then
    raise exception 'Origem inválida.' using errcode = '22023';
  end if;
  update public.song_links
     set detected_key = v_key,
         key_source = case when v_key is null then null else p_source end
   where id = p_link_id;
  if not found then
    raise exception 'Link não encontrado.' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.set_media_key(uuid, text, real, text, integer) from public, anon;
revoke all on function public.set_link_key(uuid, text, text) from public, anon;
grant execute on function public.set_media_key(uuid, text, real, text, integer) to authenticated;
grant execute on function public.set_link_key(uuid, text, text) to authenticated;
