-- =============================================================================
-- Link do repertório (migration 20261222090200): admin define; integrante só lê; anon nada.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);

select set_config('request.jwt.claims', '', true);
insert into auth.users (id, email, instance_id, aud, role) values
  ('e9000000-0000-4000-8000-000000000001', 'admin@link.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('e9000000-0000-4000-8000-000000000002', 'membro@link.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
update public.profiles set access_role = 'admin' where id = 'e9000000-0000-4000-8000-000000000001';
insert into public.user_permissions (user_id, permission_key, effect)
values ('e9000000-0000-4000-8000-000000000002', 'permissions.manage', 'grant');
delete from public.app_settings where key in ('repertoire_link', 'require_mfa_admins');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"e9000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select throws_ok(
  $$select public.set_app_setting('repertoire_link', '{"title":"Teste","url":"https://exemplo.invalid"}')$$,
  '42501', null, 'integrante não define o link, nem com a permissão concedida');

select set_config('request.jwt.claims',
  '{"sub":"e9000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok(
  $$select public.set_app_setting('repertoire_link', 'não é json')$$,
  '22023', null, 'valor inválido');
select throws_ok(
  $$select public.set_app_setting('repertoire_link', '{"title":"Teste","url":"javascript:alert(1)"}')$$,
  '22023', null, 'só https');
select throws_ok(
  $$select public.set_app_setting('repertoire_link', '{"title":"","url":"https://exemplo.invalid"}')$$,
  '22023', null, 'título obrigatório');
select lives_ok(
  $$select public.set_app_setting('repertoire_link', '{"title":"Teste","url":"https://exemplo.invalid"}')$$,
  'admin define o link');

select set_config('request.jwt.claims',
  '{"sub":"e9000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is(
  (select value::jsonb ->> 'title' from public.app_settings where key = 'repertoire_link'),
  'Teste', 'integrante lê o link');

select set_config('request.jwt.claims',
  '{"sub":"e9000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok($$select public.set_app_setting('repertoire_link', '')$$, 'vazio tira o link');
select is_empty($$select 1 from public.app_settings where key = 'repertoire_link'$$, 'tirado');

reset role;
select * from finish();
rollback;
