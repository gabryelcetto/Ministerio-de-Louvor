-- =============================================================================
-- 2FA (migration 20261222090100): integrante com fator precisa de aal2; sem fator nada muda;
-- admin só com o interruptor ligado.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);

select set_config('request.jwt.claims', '', true);
insert into auth.users (id, email, instance_id, aud, role) values
  ('e8000000-0000-4000-8000-000000000001', 'com-fator@mfa.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('e8000000-0000-4000-8000-000000000002', 'sem-fator@mfa.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('e8000000-0000-4000-8000-000000000003', 'admin@mfa.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
update public.profiles set access_role = 'admin' where id = 'e8000000-0000-4000-8000-000000000003';
insert into auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at, secret)
values (gen_random_uuid(), 'e8000000-0000-4000-8000-000000000001', 'totp', 'verified', now(), now(), 'x');
delete from public.app_settings where key = 'require_mfa_admins';

set local role authenticated;

select set_config('request.jwt.claims',
  '{"sub":"e8000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}', true);
select is(public.has_permission('songs.manage'), false, 'integrante com 2FA e só a senha: negado');
select set_config('request.jwt.claims',
  '{"sub":"e8000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}', true);
select is(public.has_permission('songs.manage'), true, 'o mesmo, com o código: liberado');

select set_config('request.jwt.claims',
  '{"sub":"e8000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}', true);
select is(public.has_permission('songs.manage'), true, 'integrante sem fator: nada muda');
select set_config('request.jwt.claims',
  '{"sub":"e8000000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1"}', true);
select is(public.has_permission('members.manage'), true, 'interruptor desligado: admin não é bloqueado');

reset role;
insert into public.app_settings (key, value) values ('require_mfa_admins', 'true')
on conflict (key) do update set value = 'true';
set local role authenticated;

select is(public.has_permission('members.manage'), false, 'interruptor ligado: admin sem aal2 é negado');
select set_config('request.jwt.claims',
  '{"sub":"e8000000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal2"}', true);
select is(public.has_permission('members.manage'), true, 'interruptor ligado: admin com aal2 passa');
select set_config('request.jwt.claims',
  '{"sub":"e8000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}', true);
select is(public.has_permission('songs.manage'), true, 'interruptor ligado não afeta integrante sem fator');
reset role;
select is(has_function_privilege('anon', 'public.has_permission(text)', 'execute'), false,
  'anon não executa has_permission');

select * from finish();
rollback;
