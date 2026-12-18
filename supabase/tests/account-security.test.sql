-- =============================================================================
-- Conta e segurança (migration 20261219090000_account_security.sql): anon, integrante, admin,
-- dono e inativo nas tabelas e funções novas, 2FA obrigatório (aal2), sessões ao desativar,
-- anonimizar sem apagar auth.users e transferir a posse.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(47);

select set_config('request.jwt.claims', '', true);

insert into auth.users (id, email, instance_id, aud, role) values
  ('d7000000-0000-4000-8000-000000000001', 'dono@conta.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('d7000000-0000-4000-8000-000000000002', 'admin@conta.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('d7000000-0000-4000-8000-000000000003', 'membro@conta.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('d7000000-0000-4000-8000-000000000004', 'inativo@conta.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
-- O seed pode já ter um dono: neste teste só existe o nosso.
update public.profiles set is_owner = false where is_owner;
update public.profiles set access_role = 'admin', is_owner = true, full_name = 'Dona Teste'
 where id = 'd7000000-0000-4000-8000-000000000001';
update public.profiles set access_role = 'admin', full_name = 'Admin Teste'
 where id = 'd7000000-0000-4000-8000-000000000002';
update public.profiles set full_name = 'Membro Teste', display_name = 'Memo'
 where id = 'd7000000-0000-4000-8000-000000000003';
update public.profiles set status = 'inactive' where id = 'd7000000-0000-4000-8000-000000000004';

insert into public.auth_events (user_id, kind, browser, os, created_at) values
  ('d7000000-0000-4000-8000-000000000003', 'login', 'Chrome', 'Android', now()),
  ('d7000000-0000-4000-8000-000000000003', 'login', 'Chrome', 'Android', now() - interval '91 days'),
  ('d7000000-0000-4000-8000-000000000002', 'login', 'Firefox', 'Windows', now());

-- ---------------------------------------------------------------------------
-- Estrutura e privilégios das funções
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from pg_tables where schemaname = 'public'
     and tablename in ('auth_events','recovery_codes','notification_prefs','data_requests') and rowsecurity),
  4, 'as quatro tabelas novas têm RLS'
);
select hasnt_column('public', 'auth_events', 'ip', 'auth_events não guarda IP');
select is(
  has_function_privilege('authenticated', 'public.anonymize_account(uuid)', 'execute')
  or has_function_privilege('authenticated', 'public.transfer_ownership(uuid,uuid,text)', 'execute')
  or has_function_privilege('authenticated', 'public.purge_auth_events()', 'execute'),
  false, 'usuário logado não executa anonimizar, transferir nem limpar'
);
select is(
  has_function_privilege('anon', 'public.export_my_data()', 'execute')
  or has_function_privilege('anon', 'public.set_require_mfa(boolean)', 'execute')
  or has_function_privilege('anon', 'public.member_last_access(uuid)', 'execute')
  or has_function_privilege('anon', 'public.prepare_member_email_change(uuid)', 'execute')
  or has_function_privilege('anon', 'public.my_recovery_codes_left()', 'execute'),
  false, 'anon não executa nenhuma função da conta'
);
select is(
  (select public::text || ' ' || file_size_limit from storage.buckets where id = 'avatars'),
  'false 524288', 'bucket avatars é privado, até 512 KB'
);

-- Limpeza de 90 dias
select lives_ok($$select public.purge_auth_events()$$, 'limpeza roda');
select is(
  (select count(*)::int from public.auth_events where user_id = 'd7000000-0000-4000-8000-000000000003'),
  1, 'acesso com mais de 90 dias é apagado'
);

-- ---------------------------------------------------------------------------
-- Anônimo
-- ---------------------------------------------------------------------------
set local role anon;
select throws_ok($$select * from public.auth_events$$, '42501', null, 'anon não lê acessos');
select throws_ok($$select * from public.notification_prefs$$, '42501', null, 'anon não lê preferências');
reset role;

-- ---------------------------------------------------------------------------
-- Integrante
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d7000000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1"}', true);
select is((select count(*)::int from public.auth_events), 1, 'integrante vê só os próprios acessos');
select throws_ok(
  $$insert into public.auth_events (user_id, kind) values ('d7000000-0000-4000-8000-000000000003', 'login')$$,
  '42501', null, 'integrante não grava acessos'
);
select throws_ok($$select * from public.recovery_codes$$, '42501', null, 'integrante não lê códigos');
select lives_ok(
  $$insert into public.notification_prefs (user_id, escala) values ('d7000000-0000-4000-8000-000000000003', false)$$,
  'integrante grava as próprias preferências'
);
select throws_ok(
  $$insert into public.notification_prefs (user_id) values ('d7000000-0000-4000-8000-000000000002')$$,
  '42501', null, 'não grava preferência em nome de outro'
);
select is(public.export_my_data() ->> 'email', 'membro@conta.local', 'exporta o próprio e-mail');
select is(
  jsonb_array_length(public.export_my_data() -> 'acessos'), 1,
  'exporta só os próprios acessos'
);
select throws_ok(
  $$select public.member_last_access('d7000000-0000-4000-8000-000000000002')$$,
  '42501', null, 'integrante não vê o último acesso de ninguém'
);
select throws_ok(
  $$select public.prepare_member_email_change('d7000000-0000-4000-8000-000000000004')$$,
  '42501', null, 'integrante não corrige e-mail'
);
select throws_ok(
  $$select public.set_require_mfa(true)$$, '42501', null, 'integrante não liga a exigência de 2FA'
);

-- ---------------------------------------------------------------------------
-- Inativo
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"d7000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select throws_ok($$select public.export_my_data()$$, '42501', null, 'inativo não exporta');
select is((select count(*)::int from public.auth_events), 0, 'inativo não lê acessos');

-- ---------------------------------------------------------------------------
-- Admin
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"d7000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}', true);
select lives_ok(
  $$select public.member_last_access('d7000000-0000-4000-8000-000000000003')$$,
  'admin vê o último acesso'
);
select lives_ok(
  $$select public.prepare_member_email_change('d7000000-0000-4000-8000-000000000003')$$,
  'admin pode corrigir o e-mail de integrante'
);
select throws_ok(
  $$select public.prepare_member_email_change('d7000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'o e-mail do dono não é trocado pelo admin'
);
select throws_ok(
  $$select public.set_require_mfa(true)$$, '42501', null, 'admin (não dono) não liga a exigência'
);
select ok(public.has_permission('members.manage'), 'sem a exigência, admin aal1 tem permissão');

-- ---------------------------------------------------------------------------
-- Dono: a exigência de 2FA
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"d7000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}', true);
select throws_ok($$select public.set_require_mfa(true)$$, '42501', null, 'precisa estar em aal2');
select set_config('request.jwt.claims',
  '{"sub":"d7000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select public.set_require_mfa(true)$$, '22023', null, 'precisa de fator verificado');

reset role;
insert into auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at, secret)
values (gen_random_uuid(), 'd7000000-0000-4000-8000-000000000001', 'totp', 'verified', now(), now(), 'x');
set local role authenticated;
select throws_ok($$select public.set_require_mfa(true)$$, '22023', null, 'precisa de códigos guardados');

reset role;
insert into public.recovery_codes (user_id, code_hash)
values ('d7000000-0000-4000-8000-000000000001', repeat('a', 64));
set local role authenticated;
select is(public.my_recovery_codes_left(), 1, 'conta os códigos que sobram');
select lives_ok($$select public.set_require_mfa(true)$$, 'com fator e códigos, o dono liga');
select ok(public.has_permission('members.manage'), 'dono em aal2 continua com permissão');

select set_config('request.jwt.claims',
  '{"sub":"d7000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}', true);
select ok(not public.has_permission('members.manage'), 'admin sem 2FA perde as permissões');
select set_config('request.jwt.claims',
  '{"sub":"d7000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}', true);
select ok(public.has_permission('members.manage'), 'admin com 2FA tem as permissões');
select set_config('request.jwt.claims',
  '{"sub":"d7000000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1"}', true);
select ok(public.has_permission('songs.manage'), 'a exigência não atinge integrante');

-- ---------------------------------------------------------------------------
-- Desativar encerra as sessões; transferir a posse; anonimizar
-- ---------------------------------------------------------------------------
reset role;
select set_config('request.jwt.claims', '', true);
insert into auth.sessions (id, user_id, created_at, updated_at)
values (gen_random_uuid(), 'd7000000-0000-4000-8000-000000000003', now(), now());
update public.profiles set status = 'inactive' where id = 'd7000000-0000-4000-8000-000000000003';
select is(
  (select count(*)::int from auth.sessions where user_id = 'd7000000-0000-4000-8000-000000000003'),
  0, 'desativar encerra as sessões na hora'
);
update public.profiles set status = 'active' where id = 'd7000000-0000-4000-8000-000000000003';

select throws_ok(
  $$select public.transfer_ownership('d7000000-0000-4000-8000-000000000002', 'd7000000-0000-4000-8000-000000000003', 'Memo')$$,
  '42501', null, 'só o dono transfere'
);
select throws_ok(
  $$select public.transfer_ownership('d7000000-0000-4000-8000-000000000001', 'd7000000-0000-4000-8000-000000000002', 'Outro Nome')$$,
  '22023', null, 'o nome digitado precisa conferir'
);
select throws_ok(
  $$select public.anonymize_account('d7000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'o dono não exclui a conta'
);
select lives_ok(
  $$select public.anonymize_account('d7000000-0000-4000-8000-000000000003')$$,
  'integrante é anonimizado'
);
select is(
  (select full_name || '|' || coalesce(display_name, '') || '|' || status from public.profiles
    where id = 'd7000000-0000-4000-8000-000000000003'),
  'Conta excluída||inactive', 'sem nome nem apelido, e inativo'
);
select is(
  (select count(*)::int from auth.users where id = 'd7000000-0000-4000-8000-000000000003'),
  1, 'o registro em auth.users continua (nada em cascata)'
);
select lives_ok(
  $$select public.anonymize_account('d7000000-0000-4000-8000-000000000003')$$,
  'repetir a exclusão não dá erro'
);
select set_config('request.jwt.claims', '', true);
delete from auth.mfa_factors where user_id = 'd7000000-0000-4000-8000-000000000001';
update public.app_settings set value = 'false' where key = 'require_mfa_admins';
select lives_ok(
  $$select public.transfer_ownership('d7000000-0000-4000-8000-000000000001', 'd7000000-0000-4000-8000-000000000002', 'admin teste')$$,
  'o dono transfere a posse'
);
select is(
  (select string_agg(full_name, ',') from public.profiles where is_owner),
  'Admin Teste', 'existe um só dono: o novo'
);


-- ---------------------------------------------------------------------------
-- Papel de acesso só com a senha confirmada há pouco
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d7000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"s1"}', true);
select throws_ok(
  $$update public.profiles set access_role = 'member' where id = 'd7000000-0000-4000-8000-000000000001'$$,
  '42501', 'Confirme a sua senha para mudar o perfil de acesso.', 'sem confirmar a senha, o papel não muda'
);
reset role;
insert into public.reauth_grants (user_id, session_id, expires_at)
values ('d7000000-0000-4000-8000-000000000002', 's1', now() + interval '2 minutes');
set local role authenticated;
select lives_ok(
  $$update public.profiles set access_role = 'member' where id = 'd7000000-0000-4000-8000-000000000001'$$,
  'com a senha confirmada na mesma sessão, muda'
);
reset role;

select * from finish();
rollback;
