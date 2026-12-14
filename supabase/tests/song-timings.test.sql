-- =============================================================================
-- song_timings (migration 20261215090000_song_timings.sql): quem lê e quem grava, formato das
-- marcas (só line/t/fp, máximo de 400, nada de texto), ajuste global, a fonte ser da própria
-- música, created_by/updated_at do banco e a limpeza quando o link, o áudio ou a música saem.
--
-- Perfis: admin, integrante (tem songs.manage por padrão), integrante sem songs.manage (o papel
-- que seria o do "líder", que não existe mais como perfil), conta inativa e anônimo.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(51);

select set_config('request.jwt.claims', '', true);

insert into auth.users (id, email, instance_id, aud, role) values
  ('c6000000-0000-4000-8000-000000000001', 'adm@tempos.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('c6000000-0000-4000-8000-000000000002', 'membro@tempos.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('c6000000-0000-4000-8000-000000000003', 'semperm@tempos.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('c6000000-0000-4000-8000-000000000004', 'inativo@tempos.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
update public.profiles set access_role = 'admin' where id = 'c6000000-0000-4000-8000-000000000001';
update public.profiles set status = 'inactive' where id = 'c6000000-0000-4000-8000-000000000004';
insert into public.user_permissions (user_id, permission_key, effect)
values ('c6000000-0000-4000-8000-000000000003', 'songs.manage', 'deny');

insert into public.songs (id, title) values
  ('c6000000-0000-4000-8000-0000000000a1', 'Hino dos tempos'),
  ('c6000000-0000-4000-8000-0000000000a2', 'Outro hino');

insert into public.song_links (id, song_id, url) values
  ('c6000000-0000-4000-8000-0000000000b1', 'c6000000-0000-4000-8000-0000000000a1', 'https://youtu.be/abcdefghijk'),
  ('c6000000-0000-4000-8000-0000000000b2', 'c6000000-0000-4000-8000-0000000000a2', 'https://youtu.be/lmnopqrstuv'),
  ('c6000000-0000-4000-8000-0000000000b3', 'c6000000-0000-4000-8000-0000000000a1', 'https://exemplo.org/hino');

insert into public.media_files (id, kind, song_id, storage_path, mime_type, size_bytes) values
  ('c6000000-0000-4000-8000-0000000000c1', 'reference', 'c6000000-0000-4000-8000-0000000000a1',
   'reference/c6000000-0000-4000-8000-0000000000a1/ref.mp3', 'audio/mpeg', 1000);

-- ---------------------------------------------------------------------------
-- A validação das marcas (função pura)
-- ---------------------------------------------------------------------------
select is(public.song_timings_marks_valid('[]'), true, 'marcas: lista vazia vale');
select is(
  public.song_timings_marks_valid('[{"line":0,"t":12.3,"fp":"ab12cd34"},{"line":1,"t":15,"fp":""}]'),
  true, 'marcas: line, t e fp'
);
select is(public.song_timings_marks_valid('{"line":0}'), false, 'marcas: precisa ser lista');
select is(public.song_timings_marks_valid(null), false, 'marcas: nulo não vale');
select is(
  public.song_timings_marks_valid('[{"line":0,"t":1,"fp":"ab12cd34","text":"Luz da manhã"}]'),
  false, 'marcas: uma chave a mais (ex.: o texto da linha) é recusada'
);
select is(public.song_timings_marks_valid('[{"line":0,"t":1}]'), false, 'marcas: falta o fp');
select is(public.song_timings_marks_valid('[{"line":-1,"t":1,"fp":""}]'), false, 'marcas: line negativo');
select is(public.song_timings_marks_valid('[{"line":0,"t":-1,"fp":""}]'), false, 't negativo');
select is(public.song_timings_marks_valid('[{"line":0,"t":"1","fp":""}]'), false, 't em texto');
select is(public.song_timings_marks_valid('[{"line":0,"t":1,"fp":"Luz da manha"}]'), false,
  'fp só aceita hexadecimal (nada de frase)');
select is(public.song_timings_marks_valid('[{"line":0,"t":1,"fp":"0123456789abcdef0"}]'), false,
  'fp com mais de 16 caracteres');
select is(public.song_timings_marks_valid('[1, "x", null]'), false, 'itens que não são objetos');
select is(
  public.song_timings_marks_valid((select jsonb_agg(jsonb_build_object('line', n, 't', n, 'fp', 'ab12cd34'))
    from generate_series(1, 400) n)),
  true, 'marcas: exatamente 400 valem'
);
select is(
  public.song_timings_marks_valid((select jsonb_agg(jsonb_build_object('line', n, 't', n, 'fp', 'ab12cd34'))
    from generate_series(1, 401) n)),
  false, 'marcas: 401 não valem'
);

-- ---------------------------------------------------------------------------
-- Anônimo
-- ---------------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$select 1 from public.song_timings$$, '42501', null, 'anon não lê');
select throws_ok(
  $$insert into public.song_timings (song_id, source_kind, source_id)
    values ('c6000000-0000-4000-8000-0000000000a1', 'link', 'c6000000-0000-4000-8000-0000000000b1')$$,
  '42501', null, 'anon não insere'
);
select throws_ok($$delete from public.song_timings$$, '42501', null, 'anon não apaga');

-- ---------------------------------------------------------------------------
-- Integrante (tem songs.manage por padrão)
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"c6000000-0000-4000-8000-000000000002","role":"authenticated"}', true);

select lives_ok(
  $$insert into public.song_timings (song_id, source_kind, source_id, marks, offset_ms, chords_fp)
    values ('c6000000-0000-4000-8000-0000000000a1', 'link', 'c6000000-0000-4000-8000-0000000000b1',
            '[{"line":0,"t":5.5,"fp":"ab12cd34"}]', 250, 'ab12cd34')$$,
  'integrante insere os tempos de um link'
);
select is(
  (select created_by::text || ' ' || origin from public.song_timings where source_kind = 'link'),
  'c6000000-0000-4000-8000-000000000002 manual',
  'created_by = quem inseriu e origem manual'
);
select lives_ok(
  $$insert into public.song_timings (song_id, source_kind, source_id, marks)
    values ('c6000000-0000-4000-8000-0000000000a1', 'audio', 'c6000000-0000-4000-8000-0000000000c1', '[]')$$,
  'integrante insere os tempos de um áudio de referência'
);
select throws_ok(
  $$insert into public.song_timings (song_id, source_kind, source_id)
    values ('c6000000-0000-4000-8000-0000000000a1', 'link', 'c6000000-0000-4000-8000-0000000000b1')$$,
  '23505', null, 'uma linha só por música e fonte'
);
select lives_ok(
  $$insert into public.song_timings (song_id, source_kind, source_id)
    values ('c6000000-0000-4000-8000-0000000000a1', 'link', 'c6000000-0000-4000-8000-0000000000b3')$$,
  'qualquer link da música serve de fonte'
);
select throws_ok(
  $$insert into public.song_timings (song_id, source_kind, source_id)
    values ('c6000000-0000-4000-8000-0000000000a1', 'link', 'c6000000-0000-4000-8000-0000000000b2')$$,
  'P0001', 'A fonte dos tempos não pertence a esta música.', 'recusa link de outra música'
);
select throws_ok(
  $$insert into public.song_timings (song_id, source_kind, source_id)
    values ('c6000000-0000-4000-8000-0000000000a2', 'audio', 'c6000000-0000-4000-8000-0000000000c1')$$,
  'P0001', 'A fonte dos tempos não pertence a esta música.', 'recusa áudio de outra música'
);
select throws_ok(
  $$insert into public.song_timings (song_id, source_kind, source_id)
    values ('c6000000-0000-4000-8000-0000000000a1', 'link', 'c6000000-0000-4000-8000-0000000000ff')$$,
  'P0001', 'A fonte dos tempos não pertence a esta música.', 'recusa fonte que não existe'
);
select throws_ok(
  $$insert into public.song_timings (song_id, source_kind, source_id)
    values ('c6000000-0000-4000-8000-0000000000a1', 'spotify', 'c6000000-0000-4000-8000-0000000000b1')$$,
  '23514', null, 'só link ou audio'
);
select throws_ok(
  $$insert into public.song_timings (song_id, source_kind, source_id, marks)
    values ('c6000000-0000-4000-8000-0000000000a2', 'link', 'c6000000-0000-4000-8000-0000000000b2',
            '[{"line":0,"t":1,"fp":"ab12cd34","text":"verso"}]')$$,
  '23514', null, 'recusa marca com texto'
);
select throws_ok(
  $$insert into public.song_timings (song_id, source_kind, source_id, offset_ms)
    values ('c6000000-0000-4000-8000-0000000000a2', 'link', 'c6000000-0000-4000-8000-0000000000b2', 30001)$$,
  '23514', null, 'ajuste global acima de +30 s'
);
select throws_ok(
  $$insert into public.song_timings (song_id, source_kind, source_id, offset_ms)
    values ('c6000000-0000-4000-8000-0000000000a2', 'link', 'c6000000-0000-4000-8000-0000000000b2', -30001)$$,
  '23514', null, 'ajuste global abaixo de -30 s'
);
select throws_ok(
  $$insert into public.song_timings (song_id, source_kind, source_id, chords_fp)
    values ('c6000000-0000-4000-8000-0000000000a2', 'link', 'c6000000-0000-4000-8000-0000000000b2', 'Luz da manhã')$$,
  '23514', null, 'chords_fp só aceita 8 hexadecimais'
);
select throws_ok(
  $$insert into public.song_timings (song_id, source_kind, source_id, origin)
    values ('c6000000-0000-4000-8000-0000000000a2', 'link', 'c6000000-0000-4000-8000-0000000000b2', 'robo')$$,
  '23514', null, 'origem inválida'
);
select throws_ok(
  $$insert into public.song_timings (song_id, source_kind, source_id, created_by)
    values ('c6000000-0000-4000-8000-0000000000a2', 'link', 'c6000000-0000-4000-8000-0000000000b2',
            'c6000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'o cliente não escolhe created_by'
);
select throws_ok(
  $$update public.song_timings set song_id = 'c6000000-0000-4000-8000-0000000000a2'
    where source_kind = 'audio'$$,
  '42501', null, 'o cliente não troca a música de uma linha'
);
select throws_ok(
  $$update public.song_timings set source_id = 'c6000000-0000-4000-8000-0000000000b2'
    where source_kind = 'audio'$$,
  '42501', null, 'o cliente não troca a fonte de uma linha'
);

-- updated_at é do banco: volta no tempo (como postgres) e confere que o UPDATE o atualiza.
reset role;
update public.song_timings set updated_at = '2000-01-01' where source_kind = 'audio';
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"c6000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select lives_ok(
  $$update public.song_timings
    set marks = '[{"line":0,"t":9,"fp":"ab12cd34"}]', offset_ms = -1500
    where source_kind = 'audio'$$,
  'integrante edita marcas e ajuste'
);
select ok(
  (select updated_at > '2000-01-01' from public.song_timings where source_kind = 'audio'),
  'updated_at atualizado pelo banco'
);
select throws_ok(
  $$update public.song_timings set updated_at = '2000-01-01' where source_kind = 'audio'$$,
  '42501', null, 'o cliente não escolhe updated_at'
);
select isnt_empty(
  $$delete from public.song_timings where source_kind = 'audio' returning 1$$,
  'integrante apaga'
);

-- ---------------------------------------------------------------------------
-- Integrante sem songs.manage: só lê
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"c6000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select isnt_empty($$select 1 from public.song_timings$$, 'sem songs.manage: lê');
select throws_ok(
  $$insert into public.song_timings (song_id, source_kind, source_id)
    values ('c6000000-0000-4000-8000-0000000000a2', 'link', 'c6000000-0000-4000-8000-0000000000b2')$$,
  '42501', null, 'sem songs.manage: não insere'
);
select is_empty($$update public.song_timings set offset_ms = 99 returning 1$$,
  'sem songs.manage: não edita');
select is_empty($$delete from public.song_timings returning 1$$, 'sem songs.manage: não apaga');

-- ---------------------------------------------------------------------------
-- Conta inativa: nada
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"c6000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select is_empty($$select 1 from public.song_timings$$, 'inativo: não lê');
select throws_ok(
  $$insert into public.song_timings (song_id, source_kind, source_id)
    values ('c6000000-0000-4000-8000-0000000000a2', 'link', 'c6000000-0000-4000-8000-0000000000b2')$$,
  '42501', null, 'inativo: não insere'
);
select is_empty($$delete from public.song_timings returning 1$$, 'inativo: não apaga');

-- ---------------------------------------------------------------------------
-- Admin
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"c6000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok(
  $$insert into public.song_timings (song_id, source_kind, source_id, marks)
    values ('c6000000-0000-4000-8000-0000000000a2', 'link', 'c6000000-0000-4000-8000-0000000000b2', '[]')$$,
  'admin insere'
);
select isnt_empty(
  $$delete from public.song_timings
    where source_id = 'c6000000-0000-4000-8000-0000000000b2' returning 1$$,
  'admin apaga'
);

-- ---------------------------------------------------------------------------
-- Sem a fonte, sem os tempos
-- ---------------------------------------------------------------------------
reset role;
insert into public.song_timings (song_id, source_kind, source_id) values
  ('c6000000-0000-4000-8000-0000000000a1', 'audio', 'c6000000-0000-4000-8000-0000000000c1');
delete from public.media_files where id = 'c6000000-0000-4000-8000-0000000000c1';
select is_empty(
  $$select 1 from public.song_timings where source_kind = 'audio'$$,
  'apagar o áudio leva os tempos dele'
);
delete from public.song_links where id = 'c6000000-0000-4000-8000-0000000000b1';
select is_empty(
  $$select 1 from public.song_timings where source_id = 'c6000000-0000-4000-8000-0000000000b1'$$,
  'remover o link leva os tempos dele'
);
select is(
  (select count(*)::int from public.song_timings where source_id = 'c6000000-0000-4000-8000-0000000000b3'),
  1, 'os tempos de outros links ficam'
);
delete from public.songs where id = 'c6000000-0000-4000-8000-0000000000a1';
select is_empty(
  $$select 1 from public.song_timings where song_id = 'c6000000-0000-4000-8000-0000000000a1'$$,
  'cascade ao excluir a música'
);

select * from finish();
rollback;
