-- =============================================================================
-- VÁRIOS LINKS POR MÚSICA (Fase P): YouTube, Spotify, Deezer ou outro, até 5 por música.
--
-- Quem lê: integrante ativo. Quem inclui, edita e apaga: quem pode editar os dados da música
-- (songs.manage, a mesma regra de songs.title/media_url). A plataforma sai do endereço (trigger),
-- e created_by é sempre auth.uid(): o cliente não tem GRANT nessas colunas.
--
-- songs.media_url continua existindo por compatibilidade. O app novo não lê nem grava nela; um
-- app antigo que ainda grave tem o link copiado para song_links por um trigger.
--
-- Idempotente (o CI reaplica as migrations).
-- =============================================================================

create table if not exists public.song_links (
  id uuid primary key default gen_random_uuid(),
  song_id uuid not null references public.songs (id) on delete cascade,
  platform text not null default 'other'
    check (platform in ('youtube', 'spotify', 'deezer', 'other')),
  url text not null check (char_length(url) <= 500 and url ~* '^https?://[^[:space:]]+$'),
  position int not null default 0,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (song_id, url)
);
comment on table public.song_links is 'Onde ouvir: até 5 links por música.';

revoke all on public.song_links from anon, authenticated;
grant select, delete on public.song_links to authenticated;
grant insert (song_id, url, position) on public.song_links to authenticated;
grant update (url, position) on public.song_links to authenticated;

alter table public.song_links enable row level security;

drop policy if exists "song_links: integrantes ativos leem" on public.song_links;
drop policy if exists "song_links: songs.manage insere" on public.song_links;
drop policy if exists "song_links: songs.manage edita" on public.song_links;
drop policy if exists "song_links: songs.manage remove" on public.song_links;

create policy "song_links: integrantes ativos leem"
  on public.song_links for select to authenticated
  using (public.is_active_member());

create policy "song_links: songs.manage insere"
  on public.song_links for insert to authenticated
  with check (public.has_permission('songs.manage'));

create policy "song_links: songs.manage edita"
  on public.song_links for update to authenticated
  using (public.has_permission('songs.manage'))
  with check (public.has_permission('songs.manage'));

create policy "song_links: songs.manage remove"
  on public.song_links for delete to authenticated
  using (public.has_permission('songs.manage'));

-- Plataforma pelo host exato. "youtube.com.site.com" ou "youtube.com@site.com" são "other".
create or replace function public.song_link_platform(p_url text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when h.host in ('youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be')
      then 'youtube'
    when h.host = 'open.spotify.com' then 'spotify'
    when h.host in ('deezer.com', 'www.deezer.com', 'link.deezer.com') then 'deezer'
    else 'other'
  end
  from (select lower(substring(p_url from '^[A-Za-z]+://([^/?#]*)')) as host) as h;
$$;

-- Plataforma pelo endereço e no máximo 5 por música.
create or replace function public.prepare_song_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.platform := public.song_link_platform(new.url);
  if tg_op = 'INSERT' then
    -- Trava a música para duas pessoas não passarem juntas do limite.
    perform 1 from public.songs s where s.id = new.song_id for no key update;
    if (select count(*) from public.song_links l where l.song_id = new.song_id) >= 5 then
      raise exception 'Cada música pode ter no máximo 5 links.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists song_links_prepare on public.song_links;
create trigger song_links_prepare
before insert or update on public.song_links
for each row execute function public.prepare_song_link();

-- Compatibilidade: um app antigo (ou a restauração de uma versão) que grave media_url também
-- cria o link. Nunca apaga, nunca passa de 5 e nunca atrapalha o salvamento da música.
create or replace function public.sync_song_media_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text := btrim(coalesce(new.media_url, ''));
begin
  if tg_op = 'UPDATE' and new.media_url is not distinct from old.media_url then
    return new;
  end if;
  if v_url !~* '^https?://[^[:space:]]+$' or char_length(v_url) > 500 then
    return new;
  end if;
  insert into public.song_links (song_id, url, position)
  select new.id, v_url, coalesce(max(l.position) + 1, 0)
  from public.song_links l
  where l.song_id = new.id
  having count(*) < 5 and not coalesce(bool_or(l.url = v_url), false);
  return new;
end;
$$;

drop trigger if exists songs_sync_media_link on public.songs;
create trigger songs_sync_media_link
after insert or update of media_url on public.songs
for each row execute function public.sync_song_media_link();

-- Backfill: o media_url de cada música que ainda não tem link. Endereço que não é http(s) fica
-- só na coluna antiga.
create or replace function public.backfill_song_links()
returns integer
language sql
set search_path = ''
as $$
  with inserted as (
    insert into public.song_links (song_id, url, created_by)
    select s.id, btrim(s.media_url), s.created_by
    from public.songs s
    where btrim(s.media_url) ~* '^https?://[^[:space:]]+$'
      and char_length(btrim(s.media_url)) <= 500
      and not exists (select 1 from public.song_links l where l.song_id = s.id)
    returning 1
  )
  select count(*)::int from inserted;
$$;

revoke execute on function public.song_link_platform(text) from public, anon, authenticated;
revoke execute on function public.prepare_song_link() from public, anon, authenticated;
revoke execute on function public.sync_song_media_link() from public, anon, authenticated;
revoke execute on function public.backfill_song_links() from public, anon, authenticated;

select public.backfill_song_links();

-- Cadastrar música já com os links, numa transação só (security invoker: RLS e GRANTs valem).
create or replace function public.create_song_with_links(
  p_title text,
  p_artist text,
  p_category text,
  p_original_key text,
  p_official_key text,
  p_notes text,
  p_lyrics text,
  p_chords text,
  p_links text[]
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  v_id := public.create_song(
    p_title, p_artist, p_category, p_original_key, p_official_key, null, p_notes, p_lyrics, p_chords
  );
  insert into public.song_links (song_id, url, position)
  select v_id, btrim(t.url), t.ord - 1
  from unnest(coalesce(p_links, '{}'::text[])) with ordinality as t(url, ord)
  where btrim(t.url) <> '';
  return v_id;
end;
$$;

revoke execute on function public.create_song_with_links(
  text, text, text, text, text, text, text, text, text[]
) from public, anon;
grant execute on function public.create_song_with_links(
  text, text, text, text, text, text, text, text, text[]
) to authenticated;
