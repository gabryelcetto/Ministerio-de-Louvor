-- =============================================================================
-- Funções de gatilho SECURITY DEFINER: ninguém da API executa, e os gatilhos continuam
-- disparando (o EXECUTE só é conferido na criação do gatilho).
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(29);

create temporary table gatilhos (nome text primary key) on commit drop;
insert into gatilhos values
  ('guard_profile_update'), ('guard_song_changes'), ('guard_song_official_key'),
  ('handle_new_user'), ('log_song_archive'), ('log_song_content_version'),
  ('log_song_version'), ('notify_assignment_change'), ('notify_event_change');

select is(
  (select count(*)::int from gatilhos g
    where exists (
      select 1 from pg_trigger t
      where t.tgfoid = to_regprocedure('public.' || g.nome || '()') and not t.tgisinternal
    )),
  9,
  'as 9 funções continuam ligadas a um gatilho'
);

-- 18 asserts: cada função × anon e authenticated.
select ok(
  not has_function_privilege(papel, 'public.' || g.nome || '()', 'execute'),
  papel || ' não executa ' || g.nome
)
from gatilhos g, unnest(array['anon', 'authenticated']) as papel
order by g.nome, papel;

-- Trava para o futuro: função SECURITY DEFINER nova precisa de revoke para anon.
select is_empty(
  $$select p.oid::regprocedure::text
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and has_function_privilege('anon', p.oid, 'execute')$$,
  'nenhuma função SECURITY DEFINER de public é executável por anon'
);

-- ---------------------------------------------------------------------------
-- Os gatilhos disparando
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '', true);

insert into auth.users (id, email, instance_id, aud, role) values
  ('f9000000-0000-4000-8000-000000000001', 'adm@g.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('f9000000-0000-4000-8000-000000000002', 'membro@g.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('f9000000-0000-4000-8000-000000000003', 'semtom@g.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

select is(
  (select count(*)::int from public.profiles where id::text like 'f9000000-%'),
  3,
  'handle_new_user: cria o perfil'
);

update public.profiles set access_role = 'admin' where id = 'f9000000-0000-4000-8000-000000000001';
insert into public.user_permissions (user_id, permission_key, effect)
values ('f9000000-0000-4000-8000-000000000003', 'songs.set_official_key', 'deny');
insert into public.ministry_functions (name, section)
values ('Função de gatilho', 'instrumental') on conflict (name) do nothing;

set local role authenticated;

-- Admin cria a música, a letra e o evento com uma pessoa escalada.
select set_config('request.jwt.claims', '{"sub":"f9000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
insert into public.songs (id, title, original_key)
values ('f9000000-0000-4000-8000-0000000000a1', 'Hino do gatilho', 'G');
update public.songs set official_key = 'A' where id = 'f9000000-0000-4000-8000-0000000000a1';
insert into public.song_lyrics (song_id, content)
values ('f9000000-0000-4000-8000-0000000000a1', 'letra fictícia');
insert into public.events (id, type, title, starts_at)
values ('f9000000-0000-4000-8000-0000000000e1', 'culto', 'Culto do gatilho', now() + interval '2 days');
insert into public.event_assignments (event_id, user_id, function_id)
select 'f9000000-0000-4000-8000-0000000000e1', 'f9000000-0000-4000-8000-000000000002', id
from public.ministry_functions where name = 'Função de gatilho';

-- Integrante sem a permissão de tom, e integrante comum.
select set_config('request.jwt.claims', '{"sub":"f9000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select throws_ok(
  $$update public.songs set official_key = 'B' where id = 'f9000000-0000-4000-8000-0000000000a1'$$,
  '42501', 'Sem permissão para alterar o tom oficial da música.',
  'guard_song_official_key: recusa'
);

select set_config('request.jwt.claims', '{"sub":"f9000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select throws_ok(
  $$update public.songs set archived_at = now() where id = 'f9000000-0000-4000-8000-0000000000a1'$$,
  '42501', 'Sem permissão para arquivar músicas.',
  'guard_song_changes: recusa'
);
select throws_ok(
  $$update public.profiles set access_role = 'admin' where id = 'f9000000-0000-4000-8000-000000000002'$$,
  '42501', null,
  'guard_profile_update: integrante não vira admin'
);

select set_config('request.jwt.claims', '{"sub":"f9000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
update public.songs set archived_at = now() where id = 'f9000000-0000-4000-8000-0000000000a1';
update public.events set status = 'cancelled' where id = 'f9000000-0000-4000-8000-0000000000e1';

reset role;
select ok(
  exists (select 1 from public.song_versions
    where song_id = 'f9000000-0000-4000-8000-0000000000a1' and field = 'official_key'),
  'log_song_version: guarda a troca de tom'
);
select ok(
  exists (select 1 from public.song_versions
    where song_id = 'f9000000-0000-4000-8000-0000000000a1' and field = 'lyrics'),
  'log_song_content_version: guarda a letra'
);
select ok(
  exists (select 1 from public.audit_logs
    where action = 'archive_song' and entity_id = 'f9000000-0000-4000-8000-0000000000a1'),
  'log_song_archive: registra o arquivamento'
);
select ok(
  exists (select 1 from public.notifications
    where user_id = 'f9000000-0000-4000-8000-000000000002' and type <> 'event_cancelled'
      and link = '/escalas/f9000000-0000-4000-8000-0000000000e1'),
  'notify_assignment_change: avisa quem foi escalado'
);
select ok(
  exists (select 1 from public.notifications
    where user_id = 'f9000000-0000-4000-8000-000000000002' and type = 'event_cancelled'),
  'notify_event_change: avisa o cancelamento'
);

select * from finish();
rollback;
