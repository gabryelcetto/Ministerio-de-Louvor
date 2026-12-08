-- =============================================================================
-- Aviso de uso do plano gratuito: quem vê o uso, quem dispara o aviso, e o aviso em si (uma vez
-- ao cruzar o limiar, de novo só depois de cair abaixo do rearme).
-- Os limiares vêm de usage_limits (a mesma fonte das funções); o teste só rebaixa o LIMITE.
-- Usuários fictícios criados aqui; as contagens só olham para eles.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(36);

select set_config('request.jwt.claims', '', true);
insert into auth.users (id, email, instance_id, aud, role) values
  ('a9000000-0000-4000-8000-000000000001', 'admin1@uso.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('a9000000-0000-4000-8000-000000000002', 'admin2@uso.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('a9000000-0000-4000-8000-000000000003', 'membro@uso.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('a9000000-0000-4000-8000-000000000004', 'inativo@uso.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
update public.profiles set access_role = 'admin'
where id in ('a9000000-0000-4000-8000-000000000001', 'a9000000-0000-4000-8000-000000000002',
             'a9000000-0000-4000-8000-000000000004');
update public.profiles set status = 'inactive' where id = 'a9000000-0000-4000-8000-000000000004';

-- Avisos de uso recebidos por uma pessoa.
create function pg_temp.alerts(p_user uuid) returns integer language sql as $$
  select count(*)::int from public.notifications where user_id = p_user and type = 'usage_alert'
$$;

select is((select count(*)::int from cron.job where jobname = 'aviso-uso-do-plano'
           and schedule = '7 8 * * *'), 1, 'job diário agendado');
select results_eq(
  'select resource from public.usage_limits order by resource',
  array['database', 'storage'],
  'um limite para o banco e um para os áudios'
);

-- Anônimo ------------------------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok('select public.usage_snapshot()', '42501', null, 'anônimo não vê o uso');
select throws_ok('select public.check_usage_alerts()', '42501', null, 'anônimo não dispara o aviso');
select throws_ok('select 1 from public.usage_limits', '42501', null, 'anônimo não lê os limites');

-- Integrante comum ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a9000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select throws_ok('select public.usage_snapshot()', '42501', null, 'integrante não vê o uso');
select throws_ok('select public.check_usage_alerts()', '42501', null, 'integrante não dispara o aviso');
select throws_ok('select * from public.usage_measure()', '42501', null,
  'integrante não chama a medição interna');
select is_empty('select 1 from public.usage_limits', 'integrante não lê os limites');
select throws_ok('update public.usage_limits set limit_bytes = 1', '42501', null,
  'integrante não muda os limites');

-- Admin --------------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"a9000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok('select public.usage_snapshot()', 'admin vê o uso');
select is(
  (public.usage_snapshot() #>> '{database,limit_bytes}')::bigint,
  (select limit_bytes from public.usage_limits where resource = 'database'),
  'o limite do banco vem de usage_limits'
);
select ok((public.usage_snapshot() #>> '{database,used_bytes}')::bigint > 0, 'mede o tamanho do banco');
select is(
  (public.usage_snapshot() #>> '{storage,alert_percent}')::int,
  (select alert_percent::int from public.usage_limits where resource = 'storage'),
  'o limiar também vem de usage_limits'
);
select is((public.usage_snapshot() #>> '{database,alerting}')::boolean, false,
  'banco de teste longe do limite: sem alerta');
select throws_ok('select public.check_usage_alerts()', '42501', null,
  'nem o admin dispara o aviso pela API');
select throws_ok('update public.usage_limits set limit_bytes = 1', '42501', null,
  'nem o admin muda os limites pela API');

-- O job (como postgres) ----------------------------------------------------------------------
reset role;
select set_config('request.jwt.claims', '', true);

select public.check_usage_alerts();
select is(pg_temp.alerts('a9000000-0000-4000-8000-000000000001'), 0,
  'abaixo do limiar: ninguém é avisado');

-- Banco passa do limiar (limite rebaixado para 1 MB só nesta transação).
update public.usage_limits set limit_bytes = 1048576 where resource = 'database';
select public.check_usage_alerts();
select is(pg_temp.alerts('a9000000-0000-4000-8000-000000000001'), 1, 'admin avisado');
select is(pg_temp.alerts('a9000000-0000-4000-8000-000000000002'), 1, 'o outro admin também');
select is(pg_temp.alerts('a9000000-0000-4000-8000-000000000003'), 0, 'integrante comum não');
select is(pg_temp.alerts('a9000000-0000-4000-8000-000000000004'), 0, 'admin inativo não');
select ok(
  (select link = '/configuracoes#uso-do-plano' and body like 'Banco de dados em %'
   from public.notifications
   where user_id = 'a9000000-0000-4000-8000-000000000001' and type = 'usage_alert'),
  'o aviso diz o recurso e leva a Configurações'
);
select is(
  (select array_agg(details #>> '{resources,0,resource}')
   from public.audit_logs where action = 'usage_alert' and entity = 'usage'),
  array['database'],
  'uma linha na auditoria, sem autor'
);
select ok(
  (select bool_and((resource = 'database') = (alerted_at is not null)) from public.usage_limits),
  'só o banco fica marcado como avisado'
);

select is(public.check_usage_alerts(), 0, 'continua acima: não repete');
select is(pg_temp.alerts('a9000000-0000-4000-8000-000000000001'), 1, 'segue com um aviso só');

-- Cai para o meio do caminho entre o rearme e o aviso: ainda não rearma.
update public.usage_limits
set limit_bytes = (pg_database_size(current_database()) * 100.0
                   / ((alert_percent + rearm_percent) / 2.0))::bigint
where resource = 'database';
select is(public.check_usage_alerts(), 0, 'entre o rearme e o aviso: nada acontece');
select ok((select alerted_at is not null from public.usage_limits where resource = 'database'),
  'e continua marcado como avisado');
update public.usage_limits set limit_bytes = 1048576 where resource = 'database';
select is(public.check_usage_alerts(), 0, 'subir de novo sem ter caído abaixo do rearme não avisa');

-- Cai abaixo do rearme: libera um novo aviso.
update public.usage_limits
set limit_bytes = (pg_database_size(current_database()) * 100.0 / (rearm_percent - 10))::bigint
where resource = 'database';
select is(public.check_usage_alerts(), 0, 'abaixo do rearme: sem aviso');
select ok((select alerted_at is null from public.usage_limits where resource = 'database'),
  'e o aviso fica liberado de novo');

-- Sobe outra vez, agora junto com os áudios: uma notificação só por pessoa.
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('audios', 'rehearsal/a9000000-0000-4000-8000-0000000000aa/uso.webm',
        'a9000000-0000-4000-8000-000000000001',
        jsonb_build_object('size', (select limit_bytes from public.usage_limits where resource = 'storage')));
update public.usage_limits set limit_bytes = 1048576 where resource = 'database';
select public.check_usage_alerts();
select is(pg_temp.alerts('a9000000-0000-4000-8000-000000000001'), 2,
  'subiu de novo: avisa outra vez, uma notificação para os dois recursos');
select ok(
  (select bool_or(body like 'Banco de dados em %Áudios em %')
   from public.notifications
   where user_id = 'a9000000-0000-4000-8000-000000000001' and type = 'usage_alert'),
  'a notificação cita o banco e os áudios'
);
select is(
  (select max(jsonb_array_length(details -> 'resources'))
   from public.audit_logs where action = 'usage_alert'),
  2,
  'a auditoria registra os dois recursos'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a9000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is((public.usage_snapshot() #>> '{storage,alerting}')::boolean, true,
  'a tela passa a mostrar os áudios em alerta');

select * from finish();
rollback;
