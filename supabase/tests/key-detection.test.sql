-- =============================================================================
-- Tom automático (migration 20261218090000_key_detection.sql): colunas com CHECK em media_files e
-- song_links e as RPCs set_media_key / set_link_key.
--
-- Perfis: admin, integrante (songs.manage por padrão), integrante SEM songs.manage (dono de um
-- áudio), conta inativa e anônimo. O cliente não tem UPDATE nas colunas: só as RPCs gravam.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(34);

select set_config('request.jwt.claims', '', true);

insert into auth.users (id, email, instance_id, aud, role) values
  ('c6000000-0000-4000-8000-000000000001', 'adm@tom.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('c6000000-0000-4000-8000-000000000002', 'membro@tom.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('c6000000-0000-4000-8000-000000000003', 'semperm@tom.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('c6000000-0000-4000-8000-000000000004', 'inativo@tom.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
update public.profiles set access_role = 'admin' where id = 'c6000000-0000-4000-8000-000000000001';
update public.profiles set status = 'inactive' where id = 'c6000000-0000-4000-8000-000000000004';
insert into public.user_permissions (user_id, permission_key, effect)
values ('c6000000-0000-4000-8000-000000000003', 'songs.manage', 'deny');

insert into public.songs (id, title) values ('c6000000-0000-4000-8000-0000000000a1', 'Hino do tom');
insert into public.media_files (id, kind, song_id, storage_path, mime_type, size_bytes, created_by) values
  ('c6000000-0000-4000-8000-0000000000b1', 'reference', 'c6000000-0000-4000-8000-0000000000a1',
   'reference/c6000000-0000-4000-8000-0000000000a1/um.mp3', 'audio/mpeg', 1000,
   'c6000000-0000-4000-8000-000000000003'),
  ('c6000000-0000-4000-8000-0000000000b2', 'reference', 'c6000000-0000-4000-8000-0000000000a1',
   'reference/c6000000-0000-4000-8000-0000000000a1/dois.mp3', 'audio/mpeg', 1000,
   'c6000000-0000-4000-8000-000000000002');
insert into public.song_links (id, song_id, url) values
  ('c6000000-0000-4000-8000-0000000000c1', 'c6000000-0000-4000-8000-0000000000a1', 'https://exemplo.org/tom');

-- ---------------------------------------------------------------------------
-- CHECKs (como dono do banco: o cliente nem chega a gravar direto)
-- ---------------------------------------------------------------------------
select throws_ok(
  $$update public.media_files set detected_key = 'H', key_source = 'auto' where id = 'c6000000-0000-4000-8000-0000000000b1'$$,
  '23514', null, 'media_files: tom precisa ser uma nota válida'
);
select throws_ok(
  $$update public.media_files set detected_key = 'G' where id = 'c6000000-0000-4000-8000-0000000000b1'$$,
  '23514', null, 'media_files: tom sem origem é recusado'
);
select throws_ok(
  $$update public.media_files set key_source = 'auto' where id = 'c6000000-0000-4000-8000-0000000000b1'$$,
  '23514', null, 'media_files: origem sem tom é recusada'
);
select throws_ok(
  $$update public.media_files set detected_key = 'G', key_source = 'auto', key_confidence = 2 where id = 'c6000000-0000-4000-8000-0000000000b1'$$,
  '23514', null, 'media_files: confiança vai de 0 a 1'
);
select throws_ok(
  $$update public.media_files set bpm = 5 where id = 'c6000000-0000-4000-8000-0000000000b1'$$,
  '23514', null, 'media_files: BPM entre 30 e 300'
);
select throws_ok(
  $$update public.song_links set detected_key = 'x', key_source = 'auto' where id = 'c6000000-0000-4000-8000-0000000000c1'$$,
  '23514', null, 'song_links: tom precisa ser uma nota válida'
);
select throws_ok(
  $$update public.song_links set key_source = 'manual' where id = 'c6000000-0000-4000-8000-0000000000c1'$$,
  '23514', null, 'song_links: origem sem tom é recusada'
);

select is(
  has_function_privilege('anon', 'public.set_media_key(uuid,text,real,text,integer)', 'execute')
  or has_function_privilege('anon', 'public.set_link_key(uuid,text,text)', 'execute'),
  false,
  'anon não executa as RPCs do tom'
);
select is(
  has_function_privilege('authenticated', 'public.set_media_key(uuid,text,real,text,integer)', 'execute')
  and has_function_privilege('authenticated', 'public.set_link_key(uuid,text,text)', 'execute'),
  true,
  'authenticated executa as RPCs do tom'
);

-- ---------------------------------------------------------------------------
-- Anônimo
-- ---------------------------------------------------------------------------
set local role anon;
select throws_ok(
  $$select public.set_media_key('c6000000-0000-4000-8000-0000000000b1', 'G', 0.9, 'auto', 90)$$,
  '42501', null, 'anon não grava o tom do áudio'
);
select throws_ok(
  $$select public.set_link_key('c6000000-0000-4000-8000-0000000000c1', 'G', 'auto')$$,
  '42501', null, 'anon não grava o tom do link'
);

-- ---------------------------------------------------------------------------
-- Conta inativa
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"c6000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select throws_ok(
  $$select public.set_media_key('c6000000-0000-4000-8000-0000000000b1', 'G', 0.9, 'auto', 90)$$,
  '42501', null, 'conta inativa não grava o tom do áudio'
);
select throws_ok(
  $$select public.set_link_key('c6000000-0000-4000-8000-0000000000c1', 'G', 'auto')$$,
  '42501', null, 'conta inativa não grava o tom do link'
);

-- ---------------------------------------------------------------------------
-- Integrante SEM songs.manage, dono do áudio b1
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"c6000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select lives_ok(
  $$select public.set_media_key('c6000000-0000-4000-8000-0000000000b1', 'G', 0.9, 'auto', 92)$$,
  'o dono grava o tom e o BPM do próprio áudio'
);
select is(
  (select detected_key || ' ' || key_source || ' ' || bpm from public.media_files
    where id = 'c6000000-0000-4000-8000-0000000000b1'),
  'G auto 92',
  'tom, origem e BPM gravados'
);
select throws_ok(
  $$select public.set_media_key('c6000000-0000-4000-8000-0000000000b2', 'G', 0.9, 'auto', 92)$$,
  '42501', null, 'não é o dono e não tem songs.manage: não grava o áudio dos outros'
);
select throws_ok(
  $$select public.set_link_key('c6000000-0000-4000-8000-0000000000c1', 'G', 'auto')$$,
  '42501', null, 'sem songs.manage não grava o tom do link'
);
select lives_ok(
  $$select public.set_media_key('c6000000-0000-4000-8000-0000000000b1', 'A', 1, 'manual')$$,
  'o dono corrige à mão'
);
select is(
  (select detected_key || ' ' || key_source || ' ' || bpm from public.media_files
    where id = 'c6000000-0000-4000-8000-0000000000b1'),
  'A manual 92',
  'a correção mantém o BPM já detectado'
);
select throws_ok(
  $$select public.set_media_key('c6000000-0000-4000-8000-0000000000b1', 'A', 1, 'robo')$$,
  '22023', null, 'origem inválida é recusada'
);
select throws_ok(
  $$select public.set_media_key('c6000000-0000-4000-8000-0000000000b1', 'H', 1, 'auto')$$,
  '23514', null, 'tom inválido é recusado pelo CHECK'
);
select throws_ok(
  $$select public.set_media_key('c6000000-0000-4000-8000-0000000000ff', 'G', 1, 'auto')$$,
  'P0002', null, 'áudio que não existe'
);
select throws_ok(
  $$update public.media_files set detected_key = 'C', key_source = 'manual' where id = 'c6000000-0000-4000-8000-0000000000b1'$$,
  '42501', null, 'o cliente não tem UPDATE direto nas colunas do tom'
);

-- ---------------------------------------------------------------------------
-- Integrante com songs.manage (padrão)
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"c6000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select lives_ok(
  $$select public.set_media_key('c6000000-0000-4000-8000-0000000000b1', 'Bb', 0.7, 'auto', null)$$,
  'songs.manage grava o tom do áudio de outra pessoa'
);
select is(
  (select detected_key || ' ' || bpm from public.media_files
    where id = 'c6000000-0000-4000-8000-0000000000b1'),
  'Bb 92',
  'tom novo, BPM preservado'
);
select lives_ok(
  $$select public.set_link_key('c6000000-0000-4000-8000-0000000000c1', 'D', 'auto')$$,
  'songs.manage grava o tom do link'
);
select is(
  (select detected_key || ' ' || key_source from public.song_links
    where id = 'c6000000-0000-4000-8000-0000000000c1'),
  'D auto',
  'tom e origem do link gravados'
);
select lives_ok(
  $$select public.set_link_key('c6000000-0000-4000-8000-0000000000c1', null, null)$$,
  'limpa o tom do link'
);
select is(
  (select detected_key is null and key_source is null from public.song_links
    where id = 'c6000000-0000-4000-8000-0000000000c1'),
  true,
  'link sem tom e sem origem'
);
select lives_ok(
  $$select public.set_media_key('c6000000-0000-4000-8000-0000000000b1', null, null, null)$$,
  'limpa o tom do áudio'
);
select is(
  (select detected_key is null and key_source is null and key_confidence is null and bpm = 92
     from public.media_files where id = 'c6000000-0000-4000-8000-0000000000b1'),
  true,
  'áudio sem tom, origem e confiança (o BPM fica)'
);
select throws_ok(
  $$select public.set_link_key('c6000000-0000-4000-8000-0000000000ff', 'G', 'auto')$$,
  'P0002', null, 'link que não existe'
);

-- ---------------------------------------------------------------------------
-- Admin
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"c6000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok(
  $$select public.set_media_key('c6000000-0000-4000-8000-0000000000b2', 'Em', 0.4, 'auto', 120)$$,
  'admin grava o tom de qualquer áudio'
);
select is(
  (select detected_key || ' ' || key_confidence::text || ' ' || bpm from public.media_files
    where id = 'c6000000-0000-4000-8000-0000000000b2'),
  'Em 0.4 120',
  'admin: tom, confiança e BPM gravados'
);

select * from finish();
rollback;
