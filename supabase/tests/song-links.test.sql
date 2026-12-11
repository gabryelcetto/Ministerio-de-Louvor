-- =============================================================================
-- song_links (migration 20261211090000_song_links.sql): quem lê e quem grava, limite de 5 por
-- música, endereço http(s), plataforma pelo host, created_by sempre auth.uid(), backfill do
-- media_url e a cópia feita para apps antigos.
--
-- Perfis: admin, integrante, integrante sem songs.manage (o papel que seria o do "líder", que não
-- existe mais como perfil), conta inativa e anônimo.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(37);

select set_config('request.jwt.claims', '', true);

insert into auth.users (id, email, instance_id, aud, role) values
  ('c5000000-0000-4000-8000-000000000001', 'adm@links.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('c5000000-0000-4000-8000-000000000002', 'membro@links.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('c5000000-0000-4000-8000-000000000003', 'semperm@links.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('c5000000-0000-4000-8000-000000000004', 'inativo@links.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
update public.profiles set access_role = 'admin' where id = 'c5000000-0000-4000-8000-000000000001';
update public.profiles set status = 'inactive' where id = 'c5000000-0000-4000-8000-000000000004';
insert into public.user_permissions (user_id, permission_key, effect)
values ('c5000000-0000-4000-8000-000000000003', 'songs.manage', 'deny');

insert into public.songs (id, title) values
  ('c5000000-0000-4000-8000-0000000000a1', 'Hino dos links');

-- ---------------------------------------------------------------------------
-- Backfill: músicas que já tinham media_url (como se a cópia automática não existisse)
-- ---------------------------------------------------------------------------
alter table public.songs disable trigger songs_sync_media_link;
alter table public.songs drop constraint songs_media_url_http; -- dado antigo fora da regra
insert into public.songs (id, title, media_url, created_by) values
  ('c5000000-0000-4000-8000-0000000000b1', 'Antiga 1', 'https://youtu.be/abcdefghijk', null),
  ('c5000000-0000-4000-8000-0000000000b2', 'Antiga 2', ' https://open.spotify.com/track/x ', 'c5000000-0000-4000-8000-000000000002'),
  ('c5000000-0000-4000-8000-0000000000b3', 'Antiga 3', 'https://www.deezer.com/track/1', null),
  ('c5000000-0000-4000-8000-0000000000b4', 'Antiga 4', 'https://exemplo.org/hino', null),
  ('c5000000-0000-4000-8000-0000000000b5', 'Antiga 5', 'https://youtube.com.evil.org/watch', null),
  ('c5000000-0000-4000-8000-0000000000b6', 'Antiga 6', 'ftp://exemplo.org/hino', null),
  ('c5000000-0000-4000-8000-0000000000b7', 'Antiga 7', null, null);
alter table public.songs enable trigger songs_sync_media_link;

select is(public.backfill_song_links(), 5, 'backfill: um link para cada media_url http(s)');
select results_eq(
  $$select s.title, l.platform from public.song_links l join public.songs s on s.id = l.song_id
    where s.title like 'Antiga %' order by s.title$$,
  $$values ('Antiga 1', 'youtube'), ('Antiga 2', 'spotify'), ('Antiga 3', 'deezer'),
    ('Antiga 4', 'other'), ('Antiga 5', 'other')$$,
  'backfill: plataforma pelo host; endereço que não é http(s) fica de fora'
);
select is(
  (select url || ' ' || created_by from public.song_links
    where song_id = 'c5000000-0000-4000-8000-0000000000b2'),
  'https://open.spotify.com/track/x c5000000-0000-4000-8000-000000000002',
  'backfill: sem espaços e com quem cadastrou a música'
);
select is(public.backfill_song_links(), 0, 'backfill: rodar de novo não repete');
select is(
  array[
    public.song_link_platform('HTTPS://Music.YouTube.com/watch?v=x'),
    public.song_link_platform('https://youtube.com@evil.org/x'),
    public.song_link_platform('https://open.spotify.com.evil.org/x')
  ],
  array['youtube', 'other', 'other'],
  'plataforma: só o host exato'
);

-- App antigo (ou restauração de versão) gravando media_url.
insert into public.songs (id, title, media_url)
values ('c5000000-0000-4000-8000-0000000000c1', 'Do app antigo', 'https://youtu.be/abcdefghijk');
update public.songs set media_url = 'https://exemplo.org/outro'
  where id = 'c5000000-0000-4000-8000-0000000000c1';
update public.songs set media_url = 'https://youtu.be/abcdefghijk'
  where id = 'c5000000-0000-4000-8000-0000000000c1';
select results_eq(
  $$select url, position from public.song_links
    where song_id = 'c5000000-0000-4000-8000-0000000000c1' order by position$$,
  $$values ('https://youtu.be/abcdefghijk', 0), ('https://exemplo.org/outro', 1)$$,
  'media_url novo vira link, sem repetir e sem apagar'
);

-- ---------------------------------------------------------------------------
-- Anônimo
-- ---------------------------------------------------------------------------
select ok(
  not has_function_privilege('anon',
    'public.create_song_with_links(text,text,text,text,text,text,text,text,text[])', 'execute'),
  'anon não executa create_song_with_links'
);
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$select url from public.song_links$$, '42501', null, 'anon não lê');
select throws_ok(
  $$insert into public.song_links (song_id, url) values ('c5000000-0000-4000-8000-0000000000a1', 'https://exemplo.org/a')$$,
  '42501', null, 'anon não insere'
);
select throws_ok($$delete from public.song_links$$, '42501', null, 'anon não apaga');

-- ---------------------------------------------------------------------------
-- Integrante (tem songs.manage por padrão)
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"c5000000-0000-4000-8000-000000000002","role":"authenticated"}', true);

select lives_ok(
  $$insert into public.song_links (song_id, url, position)
    values ('c5000000-0000-4000-8000-0000000000a1', 'https://youtu.be/abcdefghijk', 0)$$,
  'integrante insere'
);
select is(
  (select platform || ' ' || created_by from public.song_links
    where song_id = 'c5000000-0000-4000-8000-0000000000a1'),
  'youtube c5000000-0000-4000-8000-000000000002',
  'plataforma detectada e created_by = quem inseriu'
);
select throws_ok(
  $$insert into public.song_links (song_id, url, created_by)
    values ('c5000000-0000-4000-8000-0000000000a1', 'https://exemplo.org/x', 'c5000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'o cliente não escolhe created_by'
);
select throws_ok(
  $$insert into public.song_links (song_id, url, platform)
    values ('c5000000-0000-4000-8000-0000000000a1', 'https://exemplo.org/x', 'youtube')$$,
  '42501', null, 'o cliente não escolhe a plataforma'
);
select throws_ok(
  $$insert into public.song_links (song_id, url) values ('c5000000-0000-4000-8000-0000000000a1', 'javascript:alert(1)')$$,
  '23514', null, 'recusa javascript:'
);
select throws_ok(
  $$insert into public.song_links (song_id, url) values ('c5000000-0000-4000-8000-0000000000a1', 'https://a b')$$,
  '23514', null, 'recusa endereço com espaço'
);
select throws_ok(
  $$insert into public.song_links (song_id, url) values ('c5000000-0000-4000-8000-0000000000a1', 'https://youtu.be/abcdefghijk')$$,
  '23505', null, 'não repete o mesmo link'
);
select lives_ok(
  $$insert into public.song_links (song_id, url, position)
    select 'c5000000-0000-4000-8000-0000000000a1', 'https://exemplo.org/' || n, n
    from generate_series(1, 4) n$$,
  'aceita até 5 links'
);
select throws_ok(
  $$insert into public.song_links (song_id, url) values ('c5000000-0000-4000-8000-0000000000a1', 'https://exemplo.org/6')$$,
  'P0001', 'Cada música pode ter no máximo 5 links.', 'recusa o sexto'
);
select lives_ok(
  $$update public.song_links set url = 'https://www.deezer.com/track/9'
    where url = 'https://exemplo.org/1'$$,
  'integrante edita'
);
select is(
  (select platform from public.song_links where url = 'https://www.deezer.com/track/9'),
  'deezer', 'editar o endereço recalcula a plataforma'
);
select lives_ok(
  $$delete from public.song_links where url = 'https://exemplo.org/2'$$,
  'integrante apaga'
);
select is(
  (select count(*)::int from public.song_links where song_id = 'c5000000-0000-4000-8000-0000000000a1'),
  4, 'o link saiu'
);
select lives_ok(
  $$select public.create_song_with_links('Com links', null, null, null, null, null, 'letra fictícia', null,
    array['https://youtu.be/abcdefghijk', 'https://exemplo.org/b'])$$,
  'create_song_with_links cadastra música e links'
);
select results_eq(
  $$select l.url, l.position from public.song_links l join public.songs s on s.id = l.song_id
    where s.title = 'Com links' order by l.position$$,
  $$values ('https://youtu.be/abcdefghijk', 0), ('https://exemplo.org/b', 1)$$,
  'na ordem enviada'
);
select throws_ok(
  $$select public.create_song_with_links('Links demais', null, null, null, null, null, null, null,
    array(select 'https://exemplo.org/' || n from generate_series(1, 6) n))$$,
  'P0001', 'Cada música pode ter no máximo 5 links.', 'com 6 links nada é cadastrado'
);
select is_empty($$select 1 from public.songs where title = 'Links demais'$$, 'transação única');

-- ---------------------------------------------------------------------------
-- Integrante sem songs.manage: só lê
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"c5000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select isnt_empty($$select 1 from public.song_links$$, 'sem songs.manage: lê');
select throws_ok(
  $$insert into public.song_links (song_id, url) values ('c5000000-0000-4000-8000-0000000000a1', 'https://exemplo.org/z')$$,
  '42501', null, 'sem songs.manage: não insere'
);
select is_empty(
  $$update public.song_links set position = 9 returning 1$$,
  'sem songs.manage: não edita'
);
select is_empty($$delete from public.song_links returning 1$$, 'sem songs.manage: não apaga');

-- ---------------------------------------------------------------------------
-- Conta inativa: nada
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"c5000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select is_empty($$select 1 from public.song_links$$, 'inativo: não lê');
select throws_ok(
  $$insert into public.song_links (song_id, url) values ('c5000000-0000-4000-8000-0000000000a1', 'https://exemplo.org/z')$$,
  '42501', null, 'inativo: não insere'
);
select is_empty($$delete from public.song_links returning 1$$, 'inativo: não apaga');

-- ---------------------------------------------------------------------------
-- Admin
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"c5000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok(
  $$insert into public.song_links (song_id, url) values ('c5000000-0000-4000-8000-0000000000a1', 'https://exemplo.org/adm')$$,
  'admin insere'
);
select isnt_empty(
  $$delete from public.song_links where url = 'https://exemplo.org/adm' returning 1$$,
  'admin apaga'
);

-- ---------------------------------------------------------------------------
-- Excluir a música leva os links
-- ---------------------------------------------------------------------------
reset role;
delete from public.songs where id = 'c5000000-0000-4000-8000-0000000000a1';
select is_empty(
  $$select 1 from public.song_links where song_id = 'c5000000-0000-4000-8000-0000000000a1'$$,
  'cascade ao excluir a música'
);

select * from finish();
rollback;
