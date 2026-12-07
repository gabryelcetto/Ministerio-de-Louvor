-- =============================================================================
-- Excluir música definitivamente (migration 20261129090000_delete_song.sql): permissões,
-- bloqueios (não arquivada, evento futuro), auditoria, cascata completa e limpeza no Storage.
-- A música apagada aqui tem letra, cifra, versões, favoritos, repertório de eventos e áudio.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(36);

-- ---------------------------------------------------------------------------
-- Preparação (como postgres)
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '', true);

insert into auth.users (id, email, instance_id, aud, role) values
  ('d1000000-0000-4000-8000-000000000001', 'adm@del.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('d1000000-0000-4000-8000-000000000002', 'isa@del.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('d1000000-0000-4000-8000-000000000003', 'inativo@del.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('d1000000-0000-4000-8000-000000000004', 'zelador@del.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
update public.profiles set access_role = 'admin' where id = 'd1000000-0000-4000-8000-000000000001';
update public.profiles set access_role = 'admin', status = 'inactive'
where id = 'd1000000-0000-4000-8000-000000000003';
-- Integrante com songs.delete por exceção individual (sem media.manage).
insert into public.user_permissions (user_id, permission_key, effect)
values ('d1000000-0000-4000-8000-000000000004', 'songs.delete', 'grant');

insert into public.songs (id, title) values
  ('d2000000-0000-4000-8000-000000000001', 'Música completa (teste)'),
  ('d2000000-0000-4000-8000-000000000002', 'Ativa (teste)'),
  ('d2000000-0000-4000-8000-000000000003', 'No culto futuro (teste)'),
  ('d2000000-0000-4000-8000-000000000004', 'Vizinha (teste)'),
  ('d2000000-0000-4000-8000-000000000005', 'Tocando agora (teste)');

insert into public.song_lyrics (song_id, content)
values ('d2000000-0000-4000-8000-000000000001', 'Primeira linha');
insert into public.song_chords (song_id, content)
values ('d2000000-0000-4000-8000-000000000001', '[G]Primeira linha');
update public.song_lyrics set content = 'Primeira linha editada'
where song_id = 'd2000000-0000-4000-8000-000000000001';
insert into public.song_favorites (user_id, song_id) values
  ('d1000000-0000-4000-8000-000000000001', 'd2000000-0000-4000-8000-000000000001'),
  ('d1000000-0000-4000-8000-000000000002', 'd2000000-0000-4000-8000-000000000001');

insert into public.events (id, type, title, starts_at, status) values
  ('d3000000-0000-4000-8000-000000000001', 'culto', 'Culto passado', now() - interval '7 days', 'scheduled'),
  ('d3000000-0000-4000-8000-000000000002', 'culto', 'Culto cancelado', now() + interval '3 days', 'cancelled'),
  ('d3000000-0000-4000-8000-000000000003', 'culto', 'Culto que vem', '2099-03-08 22:00:00+00', 'scheduled'),
  ('d3000000-0000-4000-8000-000000000004', 'ensaio', 'Ensaio agora', now() - interval '1 hour', 'scheduled');
insert into public.event_songs (event_id, song_id, position) values
  ('d3000000-0000-4000-8000-000000000001', 'd2000000-0000-4000-8000-000000000001', 1),
  ('d3000000-0000-4000-8000-000000000001', 'd2000000-0000-4000-8000-000000000004', 2),
  ('d3000000-0000-4000-8000-000000000002', 'd2000000-0000-4000-8000-000000000001', 1),
  ('d3000000-0000-4000-8000-000000000003', 'd2000000-0000-4000-8000-000000000003', 1),
  ('d3000000-0000-4000-8000-000000000004', 'd2000000-0000-4000-8000-000000000005', 1);

-- Um áudio de referência registrado e um envio que não terminou (arquivo sem registro).
insert into public.media_files (kind, song_id, storage_path, mime_type, size_bytes) values
  ('reference', 'd2000000-0000-4000-8000-000000000001',
   'reference/d2000000-0000-4000-8000-000000000001/a.mp3', 'audio/mpeg', 1000);
insert into storage.objects (bucket_id, name, owner_id) values
  ('audios', 'reference/d2000000-0000-4000-8000-000000000001/a.mp3', 'd1000000-0000-4000-8000-000000000002'),
  ('audios', 'reference/d2000000-0000-4000-8000-000000000001/b.mp3', 'd1000000-0000-4000-8000-000000000002'),
  ('audios', 'reference/d2000000-0000-4000-8000-000000000002/c.mp3', 'd1000000-0000-4000-8000-000000000002');

update public.songs set archived_at = now() where id in (
  'd2000000-0000-4000-8000-000000000001',
  'd2000000-0000-4000-8000-000000000003',
  'd2000000-0000-4000-8000-000000000005'
);

-- ---------------------------------------------------------------------------
-- Privilégios das funções
-- ---------------------------------------------------------------------------
select ok(
  not has_function_privilege('anon', 'public.delete_song_impact(uuid)', 'execute'),
  'anon não executa delete_song_impact'
);
select ok(
  not has_function_privilege('anon', 'public.delete_song_permanently(uuid)', 'execute'),
  'anon não executa delete_song_permanently'
);
select ok(
  not has_function_privilege('anon', 'public.song_future_events(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.song_future_events(uuid)', 'execute'),
  'a consulta interna não é executável pela API'
);

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok(
  $$select public.delete_song_permanently('d2000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'anônimo não exclui'
);

-- ---------------------------------------------------------------------------
-- Integrante e conta inativa
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d1000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select throws_ok(
  $$select public.delete_song_impact('d2000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'integrante não vê o impacto'
);
select throws_ok(
  $$select public.delete_song_permanently('d2000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'integrante não exclui'
);

select set_config('request.jwt.claims',
  '{"sub":"d1000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select throws_ok(
  $$select public.delete_song_impact('d2000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'admin inativo não vê o impacto'
);
select throws_ok(
  $$select public.delete_song_permanently('d2000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'admin inativo não exclui'
);

-- ---------------------------------------------------------------------------
-- Administração: recusas e impacto
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"d1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

select throws_ok(
  $$delete from public.songs where id = 'd2000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'nem o admin apaga direto pela tabela (só pela RPC)'
);
select throws_ok(
  $$select public.delete_song_permanently('d2000000-0000-4000-8000-000000000002')$$,
  'P0001', 'Só é possível excluir definitivamente uma música arquivada.',
  'música não arquivada é recusada'
);
select throws_ok(
  $$select public.delete_song_permanently('d2000000-0000-4000-8000-000000000003')$$,
  'P0001',
  'Não é possível excluir: a música está no repertório de Culto que vem (08/03/2099). Tire-a desses eventos e tente de novo.',
  'música em evento futuro é recusada, dizendo qual'
);
select throws_ok(
  $$select public.delete_song_permanently('d2000000-0000-4000-8000-000000000005')$$,
  'P0001', null, 'evento em andamento também impede'
);
select throws_ok(
  $$select public.delete_song_permanently('d2000000-0000-4000-8000-00000000ffff')$$,
  'P0002', null, 'música inexistente'
);
select is(
  public.delete_song_impact('d2000000-0000-4000-8000-000000000003') -> 'future_events' -> 0 ->> 'title',
  'Culto que vem', 'impacto lista o evento futuro'
);
select is(
  public.delete_song_impact('d2000000-0000-4000-8000-000000000001'),
  jsonb_build_object(
    'future_events', '[]'::jsonb,
    'past_events', 1,
    'cancelled_events', 1,
    'reference_audios', 1
  ),
  'impacto conta eventos passados, cancelados e áudios'
);

reset role;
select set_config('t.notificacoes', (select count(*)::text from public.notifications), true);
select ok(
  (select count(*) from public.song_versions
   where song_id = 'd2000000-0000-4000-8000-000000000001') >= 3,
  'a música tem histórico antes de ser apagada'
);

-- ---------------------------------------------------------------------------
-- Excluir de verdade
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

select is(
  public.delete_song_permanently('d2000000-0000-4000-8000-000000000001'),
  array[
    'reference/d2000000-0000-4000-8000-000000000001/a.mp3',
    'reference/d2000000-0000-4000-8000-000000000001/b.mp3'
  ],
  'admin exclui e recebe os caminhos dos arquivos da música'
);

select is(
  (select action || ' | ' || song_title from public.get_recent_activity(null, null, 50)
   where action = 'delete_song_permanently' limit 1),
  'delete_song_permanently | Música completa (teste)',
  'a exclusão aparece na atividade recente, com o título'
);

reset role;
select is_empty(
  $$select 1 from public.songs where id = 'd2000000-0000-4000-8000-000000000001'$$,
  'a música saiu'
);
select is_empty(
  $$select 1 from public.song_lyrics where song_id = 'd2000000-0000-4000-8000-000000000001'$$,
  'a letra saiu'
);
select is_empty(
  $$select 1 from public.song_chords where song_id = 'd2000000-0000-4000-8000-000000000001'$$,
  'a cifra saiu'
);
select is_empty(
  $$select 1 from public.song_versions where song_id = 'd2000000-0000-4000-8000-000000000001'$$,
  'o histórico saiu'
);
select is_empty(
  $$select 1 from public.song_favorites where song_id = 'd2000000-0000-4000-8000-000000000001'$$,
  'os favoritos saíram'
);
select is_empty(
  $$select 1 from public.media_files where song_id = 'd2000000-0000-4000-8000-000000000001'$$,
  'os registros de áudio saíram'
);
select is_empty(
  $$select 1 from public.event_songs where song_id = 'd2000000-0000-4000-8000-000000000001'$$,
  'saiu dos repertórios'
);
select is(
  (select position::int from public.event_songs
   where event_id = 'd3000000-0000-4000-8000-000000000001'),
  1,
  'o repertório do evento passado foi renumerado'
);
select is(
  (select count(*)::int from public.events
   where id::text like 'd3000000-%'),
  4,
  'os eventos continuam'
);
select is(
  (select count(*)::int from public.notifications),
  current_setting('t.notificacoes')::int,
  'a cascata não gera aviso nenhum'
);
select is(
  (select details from public.audit_logs
   where action = 'delete_song_permanently' and entity = 'song'
     and entity_id = 'd2000000-0000-4000-8000-000000000001'),
  jsonb_build_object(
    'title', 'Música completa (teste)',
    'past_events', 1,
    'cancelled_events', 1,
    'reference_audios', 1
  ),
  'auditoria: título e contagens'
);
select is(
  (select actor_id from public.audit_logs
   where action = 'delete_song_permanently'
     and entity_id = 'd2000000-0000-4000-8000-000000000001'),
  'd1000000-0000-4000-8000-000000000001'::uuid,
  'auditoria: quem excluiu'
);

-- ---------------------------------------------------------------------------
-- Storage: remover os arquivos da música excluída
-- ---------------------------------------------------------------------------
-- O Storage bloqueia DELETE direto na tabela fora da API; este ajuste só vale para o teste.
select set_config('storage.allow_delete_query', 'true', true);

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d1000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
delete from storage.objects
where bucket_id = 'audios' and name like 'reference/d2000000-0000-4000-8000-00000000000%';

reset role;
select is_empty(
  $$select 1 from storage.objects
    where name like 'reference/d2000000-0000-4000-8000-000000000001/%'$$,
  'songs.delete (sem media.manage) remove os arquivos da música excluída'
);
select isnt_empty(
  $$select 1 from storage.objects
    where name = 'reference/d2000000-0000-4000-8000-000000000002/c.mp3'$$,
  'mas não o arquivo de música que existe'
);

insert into storage.objects (bucket_id, name, owner_id) values
  ('audios', 'reference/d2000000-0000-4000-8000-000000000001/d.mp3', 'd1000000-0000-4000-8000-000000000001');
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d1000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
delete from storage.objects where name = 'reference/d2000000-0000-4000-8000-000000000001/d.mp3';
reset role;
select isnt_empty(
  $$select 1 from storage.objects
    where name = 'reference/d2000000-0000-4000-8000-000000000001/d.mp3'$$,
  'integrante sem songs.delete não remove arquivo dos outros'
);

-- ---------------------------------------------------------------------------
-- Cancelar o evento libera a exclusão
-- ---------------------------------------------------------------------------
update public.events set status = 'cancelled' where id = 'd3000000-0000-4000-8000-000000000003';
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d1000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select lives_ok(
  $$select public.delete_song_permanently('d2000000-0000-4000-8000-000000000003')$$,
  'quem tem só songs.delete exclui; evento cancelado não impede'
);
reset role;
select is_empty(
  $$select 1 from public.songs where id = 'd2000000-0000-4000-8000-000000000003'$$,
  'a música do evento cancelado saiu'
);
select isnt_empty(
  $$select 1 from public.songs where id = 'd2000000-0000-4000-8000-000000000005'$$,
  'a música do ensaio em andamento continua'
);

select * from finish();
rollback;
