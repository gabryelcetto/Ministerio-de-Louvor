-- =============================================================================
-- member_song_keys (migration 20261220090000): cada um só vê e mexe no próprio tom.
-- Perfis: dono da linha, outro integrante, admin, conta inativa e anônimo.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(16);

select set_config('request.jwt.claims', '', true);

insert into auth.users (id, email, instance_id, aud, role) values
  ('c7000000-0000-4000-8000-000000000001', 'adm@meutom.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('c7000000-0000-4000-8000-000000000002', 'ana@meutom.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('c7000000-0000-4000-8000-000000000003', 'bia@meutom.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('c7000000-0000-4000-8000-000000000004', 'inativo@meutom.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
update public.profiles set access_role = 'admin' where id = 'c7000000-0000-4000-8000-000000000001';
update public.profiles set status = 'inactive' where id = 'c7000000-0000-4000-8000-000000000004';

insert into public.songs (id, title) values
  ('c7000000-0000-4000-8000-0000000000a1', 'Hino do meu tom');
insert into public.member_song_keys (user_id, song_id, key) values
  ('c7000000-0000-4000-8000-000000000004', 'c7000000-0000-4000-8000-0000000000a1', 'C');

-- Anônimo: sem GRANT.
set local role anon;
select throws_ok(
  $$select * from public.member_song_keys$$, '42501', null, 'anônimo não lê'
);
reset role;

-- Dona da linha.
select set_config('request.jwt.claims', '{"sub":"c7000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
select lives_ok(
  $$insert into public.member_song_keys (song_id, key) values ('c7000000-0000-4000-8000-0000000000a1', 'E')$$,
  'integrante salva o próprio tom (user_id vem do auth.uid())'
);
select results_eq(
  $$select user_id, key from public.member_song_keys$$,
  $$values ('c7000000-0000-4000-8000-000000000002'::uuid, 'E')$$,
  'lê só a própria linha'
);
select lives_ok(
  $$insert into public.member_song_keys (song_id, key) values ('c7000000-0000-4000-8000-0000000000a1', 'F#m')
    on conflict (user_id, song_id) do update set key = excluded.key$$,
  'troca o próprio tom (upsert)'
);
select is((select key from public.member_song_keys), 'F#m', 'o tom trocou');
select throws_ok(
  $$update public.member_song_keys set key = 'H'$$, '23514', null, 'tom inválido é recusado'
);
select throws_ok(
  $$insert into public.member_song_keys (user_id, song_id, key)
    values ('c7000000-0000-4000-8000-000000000003', 'c7000000-0000-4000-8000-0000000000a1', 'D')$$,
  '42501', null, 'não grava em nome de outra pessoa'
);
reset role;

-- Outro integrante não vê nem mexe.
select set_config('request.jwt.claims', '{"sub":"c7000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
set local role authenticated;
select is_empty($$select * from public.member_song_keys$$, 'outro integrante não vê');
delete from public.member_song_keys; -- o RLS não alcança a linha de ninguém
reset role;
select is(
  (select count(*)::int from public.member_song_keys where user_id = 'c7000000-0000-4000-8000-000000000002'),
  1, 'outro integrante não apaga'
);

-- Admin também não vê o dos outros.
select set_config('request.jwt.claims', '{"sub":"c7000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select is_empty($$select * from public.member_song_keys$$, 'admin não vê o tom dos outros');
update public.member_song_keys set key = 'A';
reset role;
select is(
  (select key from public.member_song_keys where user_id = 'c7000000-0000-4000-8000-000000000002'),
  'F#m', 'admin não altera o dos outros'
);

-- Conta inativa: nem a própria linha.
select set_config('request.jwt.claims', '{"sub":"c7000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
set local role authenticated;
select is_empty($$select * from public.member_song_keys$$, 'inativo não lê');
select throws_ok(
  $$insert into public.member_song_keys (song_id, key) values ('c7000000-0000-4000-8000-0000000000a1', 'G')
    on conflict (user_id, song_id) do update set key = excluded.key$$,
  '42501', null, 'inativo não grava'
);
reset role;

-- A dona apaga o próprio tom.
select set_config('request.jwt.claims', '{"sub":"c7000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$delete from public.member_song_keys$$, 'apaga o próprio tom');
select is_empty($$select * from public.member_song_keys$$, 'e ele some');
reset role;

-- Excluir a conta leva o tom junto.
select set_config('request.jwt.claims', '', true);
insert into public.member_song_keys (user_id, song_id, key) values
  ('c7000000-0000-4000-8000-000000000003', 'c7000000-0000-4000-8000-0000000000a1', 'D');
select public.anonymize_account('c7000000-0000-4000-8000-000000000003');
select is_empty(
  $$select 1 from public.member_song_keys where user_id = 'c7000000-0000-4000-8000-000000000003'$$,
  'excluir a conta apaga o meu tom'
);

select * from finish();
rollback;
