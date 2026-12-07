-- =============================================================================
-- Excluir evento definitivamente (migration 20261207090000_delete_event.sql): permissões,
-- bloqueio de evento ativo que não terminou, auditoria, cascata completa (equipe, repertório e
-- gravação, sem nenhum aviso gerado) e limpeza no Storage.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(34);

-- ---------------------------------------------------------------------------
-- Preparação (como postgres)
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '', true);

insert into auth.users (id, email, instance_id, aud, role) values
  ('e1000000-0000-4000-8000-000000000001', 'adm@ev.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('e1000000-0000-4000-8000-000000000002', 'isa@ev.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('e1000000-0000-4000-8000-000000000003', 'inativo@ev.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('e1000000-0000-4000-8000-000000000004', 'agenda@ev.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
update public.profiles set access_role = 'admin' where id = 'e1000000-0000-4000-8000-000000000001';
update public.profiles set access_role = 'admin', status = 'inactive'
where id = 'e1000000-0000-4000-8000-000000000003';
-- Integrante com events.manage por exceção individual (sem media.manage).
insert into public.user_permissions (user_id, permission_key, effect)
values ('e1000000-0000-4000-8000-000000000004', 'events.manage', 'grant');

insert into public.events (id, type, title, starts_at, ends_at, status) values
  ('e2000000-0000-4000-8000-000000000001', 'ensaio', 'Ensaio cancelado', now() + interval '3 days', null, 'cancelled'),
  ('e2000000-0000-4000-8000-000000000002', 'ensaio', 'Ensaio passado', now() - interval '7 days', now() - interval '7 days' + interval '2 hours', 'scheduled'),
  ('e2000000-0000-4000-8000-000000000003', 'culto', 'Culto que vem', now() + interval '5 days', null, 'scheduled'),
  ('e2000000-0000-4000-8000-000000000004', 'culto', 'Culto agora (sem término)', now() - interval '2 hours', null, 'scheduled'),
  ('e2000000-0000-4000-8000-000000000005', 'culto', 'Culto longo agora', now() - interval '5 hours', now() + interval '1 hour', 'scheduled'),
  ('e2000000-0000-4000-8000-000000000006', 'culto', 'Culto de há pouco (sem término)', now() - interval '4 hours', null, 'scheduled'),
  ('e2000000-0000-4000-8000-000000000007', 'ensaio', 'Ensaio que fica', now() - interval '1 day', null, 'scheduled');

insert into public.songs (id, title) values
  ('e3000000-0000-4000-8000-000000000001', 'Música A (teste)'),
  ('e3000000-0000-4000-8000-000000000002', 'Música B (teste)');

-- Equipe (uma pessoa em duas funções), repertório e gravação no ensaio cancelado.
insert into public.event_assignments (event_id, user_id, function_id)
select 'e2000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000002', f.id
from public.ministry_functions f order by f.id limit 2;
insert into public.event_assignments (event_id, user_id, function_id)
select 'e2000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001', f.id
from public.ministry_functions f order by f.id limit 1;
insert into public.event_songs (event_id, song_id, position) values
  ('e2000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000001', 1),
  ('e2000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000002', 2);
insert into public.media_files (kind, event_id, storage_path, mime_type, size_bytes) values
  ('rehearsal', 'e2000000-0000-4000-8000-000000000001',
   'rehearsal/e2000000-0000-4000-8000-000000000001/a.mp3', 'audio/mpeg', 1000);
-- Um arquivo registrado, um envio que não terminou e um de outro ensaio.
insert into storage.objects (bucket_id, name, owner_id) values
  ('audios', 'rehearsal/e2000000-0000-4000-8000-000000000001/a.mp3', 'e1000000-0000-4000-8000-000000000002'),
  ('audios', 'rehearsal/e2000000-0000-4000-8000-000000000001/b.mp3', 'e1000000-0000-4000-8000-000000000002'),
  ('audios', 'rehearsal/e2000000-0000-4000-8000-000000000007/c.mp3', 'e1000000-0000-4000-8000-000000000002');

-- Comunicado agendado para quem está escalado neste ensaio.
insert into public.announcements (title, body, audience, audience_filter, published_at, notified_at)
values (
  'Agendado (teste)', 'x', 'event',
  '{"type":"event","event_id":"e2000000-0000-4000-8000-000000000001"}',
  now() + interval '1 day', null
);

-- ---------------------------------------------------------------------------
-- Privilégios
-- ---------------------------------------------------------------------------
select ok(
  not has_function_privilege('anon', 'public.delete_event_impact(uuid)', 'execute'),
  'anon não executa delete_event_impact'
);
select ok(
  not has_function_privilege('anon', 'public.delete_event_permanently(uuid)', 'execute'),
  'anon não executa delete_event_permanently'
);
select ok(
  not has_function_privilege('anon', 'public.event_delete_block(text, timestamptz, timestamptz)', 'execute')
  and not has_function_privilege('authenticated', 'public.event_delete_block(text, timestamptz, timestamptz)', 'execute'),
  'a regra interna não é executável pela API'
);
select is_empty(
  $$select 1 from pg_policies
    where schemaname = 'public' and tablename = 'events' and cmd = 'DELETE'$$,
  'não há mais policy de DELETE em events'
);

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok(
  $$select public.delete_event_permanently('e2000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'anônimo não exclui'
);

-- ---------------------------------------------------------------------------
-- Integrante e conta inativa
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"e1000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select throws_ok(
  $$select public.delete_event_impact('e2000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'integrante não vê o impacto'
);
select throws_ok(
  $$select public.delete_event_permanently('e2000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'integrante não exclui'
);

select set_config('request.jwt.claims',
  '{"sub":"e1000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select throws_ok(
  $$select public.delete_event_impact('e2000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'admin inativo não vê o impacto'
);
select throws_ok(
  $$select public.delete_event_permanently('e2000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'admin inativo não exclui'
);

-- ---------------------------------------------------------------------------
-- Administração: recusas e impacto
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

select throws_ok(
  $$delete from public.events where id = 'e2000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'nem o admin apaga direto pela tabela (só pela RPC)'
);
select throws_ok(
  $$select public.delete_event_permanently('e2000000-0000-4000-8000-000000000003')$$,
  'P0001', 'Este evento ainda não terminou. Cancele o evento antes de excluir.',
  'evento futuro ativo é recusado'
);
select throws_ok(
  $$select public.delete_event_permanently('e2000000-0000-4000-8000-000000000004')$$,
  'P0001', null, 'sem horário de término, 2 horas depois do início ainda não terminou'
);
select throws_ok(
  $$select public.delete_event_permanently('e2000000-0000-4000-8000-000000000005')$$,
  'P0001', null, 'com término no futuro, ainda não terminou'
);
select throws_ok(
  $$select public.delete_event_permanently('e2000000-0000-4000-8000-00000000ffff')$$,
  'P0002', null, 'evento inexistente'
);
select is(
  public.delete_event_impact('e2000000-0000-4000-8000-000000000003') -> 'can_delete',
  'false'::jsonb, 'impacto do evento futuro diz que não pode'
);
select is(
  public.delete_event_impact('e2000000-0000-4000-8000-000000000001'),
  jsonb_build_object(
    'assignments', 2,
    'songs', 2,
    'recordings', 1,
    'scheduled_announcements', 1,
    'can_delete', true,
    'reason', null
  ),
  'impacto: pessoas (sem repetir), músicas, gravações e comunicados agendados'
);

reset role;
select set_config('t.notificacoes', (select count(*)::text from public.notifications), true);
select isnt_empty(
  $$select 1 from public.notifications
    where link = '/escalas/e2000000-0000-4000-8000-000000000001'$$,
  'a equipe tinha avisos apontando para o evento'
);

-- ---------------------------------------------------------------------------
-- Excluir o cancelado: cascata completa
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is(
  public.delete_event_permanently('e2000000-0000-4000-8000-000000000001'),
  array[
    'rehearsal/e2000000-0000-4000-8000-000000000001/a.mp3',
    'rehearsal/e2000000-0000-4000-8000-000000000001/b.mp3'
  ],
  'admin exclui o evento cancelado e recebe os caminhos das gravações'
);

reset role;
select is_empty(
  $$select 1 from public.events where id = 'e2000000-0000-4000-8000-000000000001'$$,
  'o evento saiu'
);
select is_empty(
  $$select 1 from public.event_assignments where event_id = 'e2000000-0000-4000-8000-000000000001'$$,
  'a equipe saiu'
);
select is_empty(
  $$select 1 from public.event_songs where event_id = 'e2000000-0000-4000-8000-000000000001'$$,
  'o repertório saiu'
);
select is_empty(
  $$select 1 from public.media_files where event_id = 'e2000000-0000-4000-8000-000000000001'$$,
  'os registros das gravações saíram'
);
select is(
  (select count(*)::int from public.songs where id::text like 'e3000000-%'),
  2, 'as músicas continuam no repertório'
);
select is(
  (select count(*)::int from public.notifications),
  current_setting('t.notificacoes')::int,
  'a cascata não gera aviso nenhum'
);
select is(
  (select details from public.audit_logs
   where action = 'delete_event_permanently' and entity = 'event'
     and entity_id = 'e2000000-0000-4000-8000-000000000001'),
  jsonb_build_object('title', 'Ensaio cancelado', 'assignments', 2, 'songs', 2, 'recordings', 1),
  'auditoria: título e contagens'
);
select is(
  (select actor_id from public.audit_logs
   where action = 'delete_event_permanently'
     and entity_id = 'e2000000-0000-4000-8000-000000000001'),
  'e1000000-0000-4000-8000-000000000001'::uuid,
  'auditoria: quem excluiu'
);

-- ---------------------------------------------------------------------------
-- Storage: remover as gravações do evento excluído
-- ---------------------------------------------------------------------------
-- O Storage bloqueia DELETE direto na tabela fora da API; este ajuste só vale para o teste.
select set_config('storage.allow_delete_query', 'true', true);

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"e1000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
delete from storage.objects
where bucket_id = 'audios' and name like 'rehearsal/e2000000-0000-4000-8000-00000000000%';

reset role;
select is_empty(
  $$select 1 from storage.objects
    where name like 'rehearsal/e2000000-0000-4000-8000-000000000001/%'$$,
  'events.manage (sem media.manage) remove as gravações do evento excluído'
);
select isnt_empty(
  $$select 1 from storage.objects
    where name = 'rehearsal/e2000000-0000-4000-8000-000000000007/c.mp3'$$,
  'mas não a gravação de evento que existe'
);

insert into storage.objects (bucket_id, name, owner_id) values
  ('audios', 'rehearsal/e2000000-0000-4000-8000-000000000001/d.mp3', 'e1000000-0000-4000-8000-000000000001');
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"e1000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
delete from storage.objects where name = 'rehearsal/e2000000-0000-4000-8000-000000000001/d.mp3';
reset role;
select isnt_empty(
  $$select 1 from storage.objects
    where name = 'rehearsal/e2000000-0000-4000-8000-000000000001/d.mp3'$$,
  'integrante sem events.manage não remove arquivo dos outros'
);

-- ---------------------------------------------------------------------------
-- Eventos que já terminaram (sem cancelar), com quem só tem events.manage
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"e1000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select lives_ok(
  $$select public.delete_event_permanently('e2000000-0000-4000-8000-000000000002')$$,
  'quem tem só events.manage exclui evento que já terminou'
);
select lives_ok(
  $$select public.delete_event_permanently('e2000000-0000-4000-8000-000000000006')$$,
  'sem horário de término, passadas 3 horas pode excluir'
);
reset role;
select is_empty(
  $$select 1 from public.events
    where id in ('e2000000-0000-4000-8000-000000000002', 'e2000000-0000-4000-8000-000000000006')$$,
  'os eventos terminados saíram'
);

-- ---------------------------------------------------------------------------
-- Cancelar libera a exclusão do evento futuro
-- ---------------------------------------------------------------------------
update public.events set status = 'cancelled' where id = 'e2000000-0000-4000-8000-000000000003';
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok(
  $$select public.delete_event_permanently('e2000000-0000-4000-8000-000000000003')$$,
  'depois de cancelado, o evento futuro pode ser excluído'
);
reset role;
select is(
  (select count(*)::int from public.events where id::text like 'e2000000-%'),
  3, 'sobram os dois em andamento e o que não foi pedido'
);

select * from finish();
rollback;
