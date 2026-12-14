-- =============================================================================
-- MODO ACOMPANHAR (Fase Q2): em que segundo da mídia cada linha da letra começa.
--
-- Uma linha por (música, fonte). A fonte é um link do YouTube (song_links.id) ou um áudio de
-- referência (media_files.id). `marks` é a lista `[{ "line": 0, "t": 12.3, "fp": "ab12cd34" }]`:
--   line = posição da linha entre as linhas cantadas; t = segundo da mídia;
--   fp   = impressão digital curta (8 hexadecimais) do texto da linha. NUNCA o texto: o banco só
--          aceita essas três chaves, então não dá para guardar a letra aqui.
-- `chords_fp` é a impressão digital do conjunto de linhas na hora de marcar (avisa que a letra
-- mudou depois). `offset_ms` é o ajuste global (±30 s). `origin` diz de onde vieram as marcas
-- ('manual' = marcadas no app; 'lrclib' fica reservado para uma fase futura).
--
-- Quem lê: integrante ativo. Quem inclui, edita e apaga: quem pode editar os links da música
-- (songs.manage). created_by é sempre auth.uid() e updated_at é do banco: o cliente não tem GRANT
-- nessas colunas, nem para trocar a música ou a fonte depois de criada.
--
-- Idempotente (o CI reaplica as migrations).
-- =============================================================================

-- 1. Validação das marcas (limite de 400, só line/t/fp, nada de texto) ------------------------------
create or replace function public.song_timings_marks_valid(p_marks jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_marks is null or jsonb_typeof(p_marks) <> 'array' then false
    when jsonb_array_length(p_marks) > 400 then false
    else not exists (
      select 1
      from jsonb_array_elements(p_marks) as e
      where not (
        jsonb_typeof(e) = 'object'
        and (select count(*) from jsonb_object_keys(case when jsonb_typeof(e) = 'object' then e else '{}'::jsonb end)) = 3
        and jsonb_typeof(e -> 'line') = 'number'
        and jsonb_typeof(e -> 't') = 'number'
        and jsonb_typeof(e -> 'fp') = 'string'
        and (e ->> 'line') ~ '^[0-9]{1,4}$'
        and (e ->> 't') ~ '^[0-9]{1,6}(\.[0-9]{1,3})?$'
        and (e ->> 'fp') ~ '^[0-9a-f]{0,16}$'
      )
    )
  end;
$$;

-- 2. Tabela ------------------------------------------------------------------------------------------
create table if not exists public.song_timings (
  id uuid primary key default gen_random_uuid(),
  song_id uuid not null references public.songs (id) on delete cascade,
  source_kind text not null check (source_kind in ('link', 'audio')),
  source_id uuid not null,
  marks jsonb not null default '[]'::jsonb check (public.song_timings_marks_valid(marks)),
  offset_ms integer not null default 0 check (offset_ms between -30000 and 30000),
  chords_fp text check (chords_fp ~ '^[0-9a-f]{8}$'),
  origin text not null default 'manual' check (origin in ('manual', 'lrclib')),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  unique (song_id, source_kind, source_id)
);
comment on table public.song_timings is
  'Modo Acompanhar: o segundo em que cada linha da letra começa, por música e por fonte (link ou áudio).';

revoke all on public.song_timings from anon, authenticated;
grant select, delete on public.song_timings to authenticated;
grant insert (song_id, source_kind, source_id, marks, offset_ms, chords_fp, origin)
  on public.song_timings to authenticated;
grant update (marks, offset_ms, chords_fp, origin) on public.song_timings to authenticated;

alter table public.song_timings enable row level security;

drop policy if exists "song_timings: integrantes ativos leem" on public.song_timings;
drop policy if exists "song_timings: songs.manage insere" on public.song_timings;
drop policy if exists "song_timings: songs.manage edita" on public.song_timings;
drop policy if exists "song_timings: songs.manage remove" on public.song_timings;

create policy "song_timings: integrantes ativos leem"
  on public.song_timings for select to authenticated
  using (public.is_active_member());

create policy "song_timings: songs.manage insere"
  on public.song_timings for insert to authenticated
  with check (public.has_permission('songs.manage'));

create policy "song_timings: songs.manage edita"
  on public.song_timings for update to authenticated
  using (public.has_permission('songs.manage'))
  with check (public.has_permission('songs.manage'));

create policy "song_timings: songs.manage remove"
  on public.song_timings for delete to authenticated
  using (public.has_permission('songs.manage'));

-- 3. A fonte tem que ser da própria música ---------------------------------------------------------
create or replace function public.prepare_song_timing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.source_kind = 'link' then
    perform 1 from public.song_links l where l.id = new.source_id and l.song_id = new.song_id;
  elsif new.source_kind = 'audio' then
    perform 1 from public.media_files m
    where m.id = new.source_id and m.song_id = new.song_id and m.kind = 'reference';
  else
    return new; -- tipo inválido: quem recusa é a CHECK da tabela
  end if;
  if not found then
    raise exception 'A fonte dos tempos não pertence a esta música.';
  end if;
  return new;
end;
$$;

drop trigger if exists song_timings_prepare on public.song_timings;
create trigger song_timings_prepare
before insert on public.song_timings
for each row execute function public.prepare_song_timing();

drop trigger if exists song_timings_updated_at on public.song_timings;
create trigger song_timings_updated_at
before update on public.song_timings
for each row execute function public.set_updated_at();

-- 4. Sem a fonte, sem os tempos (link removido ou áudio apagado) ------------------------------------
create or replace function public.drop_song_timings_of_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.song_timings where source_kind = 'link' and source_id = old.id;
  return old;
end;
$$;

create or replace function public.drop_song_timings_of_audio()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.song_timings where source_kind = 'audio' and source_id = old.id;
  return old;
end;
$$;

drop trigger if exists song_links_drop_timings on public.song_links;
create trigger song_links_drop_timings
after delete on public.song_links
for each row execute function public.drop_song_timings_of_link();

drop trigger if exists media_files_drop_timings on public.media_files;
create trigger media_files_drop_timings
after delete on public.media_files
for each row execute function public.drop_song_timings_of_audio();

-- Funções de gatilho: ninguém da API executa (o EXECUTE só é conferido na criação do gatilho).
-- song_timings_marks_valid fica executável de propósito: é pura (sem SECURITY DEFINER, não lê
-- tabela) e a CHECK da tabela a chama como o usuário que grava.
revoke execute on function public.prepare_song_timing() from public, anon, authenticated;
revoke execute on function public.drop_song_timings_of_link() from public, anon, authenticated;
revoke execute on function public.drop_song_timings_of_audio() from public, anon, authenticated;
