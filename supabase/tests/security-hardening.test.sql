-- =============================================================================
-- Auditoria de segurança (migration 20261208090000): limites de texto valem também para quem
-- grava direto pela API, e audit_logs só aceita a linha que o app realmente grava.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(19);

select set_config('request.jwt.claims', '', true);
insert into auth.users (id, email, instance_id, aud, role) values
  ('fa000000-0000-4000-8000-000000000001', 'adm@auditoria.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('fa000000-0000-4000-8000-000000000002', 'membro@auditoria.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
update public.profiles set access_role = 'admin' where id = 'fa000000-0000-4000-8000-000000000001';

set local role authenticated;

-- ---------------------------------------------------------------------------
-- Integrante comum
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"fa000000-0000-4000-8000-000000000002","role":"authenticated"}', true);

select throws_ok(
  $$update public.profiles set display_name = repeat('a', 61) where id = 'fa000000-0000-4000-8000-000000000002'$$,
  '23514', null, 'apelido acima de 60 caracteres é recusado');
select throws_ok(
  $$update public.profiles set full_name = repeat('a', 121) where id = 'fa000000-0000-4000-8000-000000000002'$$,
  '23514', null, 'nome acima de 120 caracteres é recusado');
select throws_ok(
  $$update public.profiles set phone = repeat('9', 31) where id = 'fa000000-0000-4000-8000-000000000002'$$,
  '23514', null, 'telefone acima de 30 caracteres é recusado');
select lives_ok(
  $$update public.profiles set display_name = 'Bia' where id = 'fa000000-0000-4000-8000-000000000002'$$,
  'apelido normal continua sendo aceito');
select throws_ok(
  $$insert into public.audit_logs (action, entity, entity_id, details)
    values ('storage_cleanup_pending', 'storage', 'x', '{"paths":[]}')$$,
  '42501', null, 'integrante sem permissão de excluir não grava em audit_logs');

-- ---------------------------------------------------------------------------
-- Admin: os limites valem para todos
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"fa000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

insert into public.songs (id, title, original_key)
values ('fa000000-0000-4000-8000-0000000000a1', 'Hino da auditoria', 'G');
insert into public.events (id, type, title, starts_at)
values ('fa000000-0000-4000-8000-0000000000e1', 'culto', 'Culto da auditoria', now() + interval '2 days');

select throws_ok(
  $$update public.songs set title = repeat('a', 201) where id = 'fa000000-0000-4000-8000-0000000000a1'$$,
  '23514', null, 'título de música acima de 200 caracteres é recusado');
select throws_ok(
  $$update public.songs set media_url = 'javascript:alert(1)' where id = 'fa000000-0000-4000-8000-0000000000a1'$$,
  '23514', null, 'link da música que não é http(s) é recusado');
select lives_ok(
  $$update public.songs set media_url = 'https://exemplo.org/video' where id = 'fa000000-0000-4000-8000-0000000000a1'$$,
  'link https continua sendo aceito');
select throws_ok(
  $$insert into public.song_lyrics (song_id, content)
    values ('fa000000-0000-4000-8000-0000000000a1', repeat('a', 100001))$$,
  '23514', null, 'letra acima de 100 mil caracteres é recusada');
select throws_ok(
  $$insert into public.song_chords (song_id, content)
    values ('fa000000-0000-4000-8000-0000000000a1', repeat('a', 100001))$$,
  '23514', null, 'cifra acima de 100 mil caracteres é recusada');
select throws_ok(
  $$update public.events set title = repeat('a', 201) where id = 'fa000000-0000-4000-8000-0000000000e1'$$,
  '23514', null, 'título de evento acima de 200 caracteres é recusado');
select throws_ok(
  $$update public.events set notes = repeat('a', 5001) where id = 'fa000000-0000-4000-8000-0000000000e1'$$,
  '23514', null, 'observação de evento acima de 5000 caracteres é recusada');
select throws_ok(
  $$insert into public.ministry_functions (name, section) values (repeat('a', 81), 'vocal')$$,
  '23514', null, 'nome de função acima de 80 caracteres é recusado');

-- audit_logs: só a linha que o app grava
select lives_ok(
  $$insert into public.audit_logs (action, entity, entity_id, details)
    values ('storage_cleanup_pending', 'storage', 'fa000000-0000-4000-8000-0000000000a1', '{"paths":["reference/x/y.mp3"]}')$$,
  'quem exclui registra a sobra de arquivos');
select throws_ok(
  $$insert into public.audit_logs (action, entity, entity_id, details)
    values ('delete_song_permanently', 'song', 'x', '{}')$$,
  '42501', null, 'outra ação não pode ser forjada pela API');
select throws_ok(
  $$insert into public.audit_logs (action, entity, details)
    values ('storage_cleanup_pending', 'storage', jsonb_build_object('paths', repeat('a', 30000)))$$,
  '42501', null, 'detalhes grandes demais são recusados');
select throws_ok(
  $$insert into public.audit_logs (action, entity, created_at)
    values ('storage_cleanup_pending', 'storage', now() - interval '1 year')$$,
  '42501', null, 'a data não pode ser escolhida');
select throws_ok(
  $$insert into public.audit_logs (action, entity, actor_id)
    values ('storage_cleanup_pending', 'storage', 'fa000000-0000-4000-8000-000000000002')$$,
  '42501', null, 'o autor não pode ser escolhido');

reset role;
select is(
  (select actor_id from public.audit_logs
    where action = 'storage_cleanup_pending' and entity_id = 'fa000000-0000-4000-8000-0000000000a1'),
  'fa000000-0000-4000-8000-000000000001'::uuid,
  'a linha gravada fica em nome de quem gravou'
);

select * from finish();
rollback;
