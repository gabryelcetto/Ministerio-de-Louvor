-- =============================================================================
-- Fale com a gente (Fase I): quem lê, quem grava, limite diário, resposta, avisos e
-- configurações do app. Usuários fictícios criados aqui; as contagens só olham para eles.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(50);

select set_config('request.jwt.claims', '', true);
insert into auth.users (id, email, instance_id, aud, role) values
  ('f1000000-0000-4000-8000-000000000001', 'admin@fale.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('f1000000-0000-4000-8000-000000000002', 'ana@fale.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('f1000000-0000-4000-8000-000000000003', 'bia@fale.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('f1000000-0000-4000-8000-000000000004', 'inativa@fale.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('f1000000-0000-4000-8000-000000000005', 'ajudante@fale.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('f1000000-0000-4000-8000-000000000006', 'semcaixa@fale.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
update public.profiles set display_name = 'Ana F' where id = 'f1000000-0000-4000-8000-000000000002';
update public.profiles set access_role = 'admin'
where id in ('f1000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000006');
update public.profiles set status = 'inactive' where id = 'f1000000-0000-4000-8000-000000000004';
-- Integrante com a permissão dada à parte, e admin com a permissão retirada.
insert into public.user_permissions (user_id, permission_key, effect) values
  ('f1000000-0000-4000-8000-000000000005', 'feedback.manage', 'grant'),
  ('f1000000-0000-4000-8000-000000000006', 'feedback.manage', 'deny');

-- Anônimo ------------------------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$select 1 from public.feedback$$, '42501', null, 'anônimo não lê mensagens');
select throws_ok($$insert into public.feedback (kind, body) values ('idea', 'anônimo')$$,
  '42501', null, 'anônimo não insere');
select throws_ok($$select public.submit_feedback('idea', 'anônimo', null)$$,
  '42501', null, 'anônimo não usa submit_feedback');
select throws_ok($$select 1 from public.app_settings$$, '42501', null, 'anônimo não lê as configurações');

-- Ana envia ------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f1000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select lives_ok(
  $$select public.submit_feedback('idea', '  Ideia da Ana  ',
    '{"page":"/repertorio","app_version":"1","browser":"Chrome","theme":"escuro","online":true,"segredo":"x"}')$$,
  'integrante envia uma ideia');
select is((select body from public.feedback), 'Ideia da Ana', 'texto aparado');
select is((select status::text from public.feedback), 'new', 'nasce como nova');
select is((select context from public.feedback),
  '{"page":"/repertorio","app_version":"1","browser":"Chrome","theme":"escuro","online":true}'::jsonb,
  'contexto guarda só as chaves previstas');
select throws_ok($$select public.submit_feedback('idea', 'oi', null)$$, '22023', null, 'texto curto demais');
select throws_ok($$select public.submit_feedback('idea', '     ', null)$$, '22023', null, 'só espaços');
select throws_ok($$select public.submit_feedback('idea', repeat('a', 2001), null)$$,
  '22023', null, 'texto longo demais');
select throws_ok($$select public.submit_feedback('elogio', 'Texto bom', null)$$,
  '22P02', null, 'tipo desconhecido');
select throws_ok($$select public.submit_feedback('idea', 'Texto bom', '[1]')$$,
  '22023', null, 'contexto que não é objeto');

-- Insert direto: só kind/body/context; ninguém altera nem apaga.
select throws_ok(
  $$insert into public.feedback (kind, body, status) values ('bug', 'Já resolvida', 'done')$$,
  '42501', null, 'não dá para escolher a situação ao inserir');
select throws_ok(
  $$insert into public.feedback (kind, body, user_id) values ('bug', 'Em nome de outra', 'f1000000-0000-4000-8000-000000000003')$$,
  '42501', null, 'não dá para enviar em nome de outra pessoa');
select throws_ok($$update public.feedback set status = 'done'$$, '42501', null, 'update direto não pode');
select throws_ok($$delete from public.feedback$$, '42501', null, 'delete direto não pode');
select lives_ok($$insert into public.feedback (kind, body) values ('question', 'Dúvida da Ana')$$,
  'insert direto da própria mensagem funciona (com as mesmas regras)');

-- Quem recebe o aviso --------------------------------------------------------------------------
reset role;
select is(
  (select array_agg(distinct n.user_id::text order by n.user_id::text) from public.notifications n
   where n.type = 'feedback_new' and n.user_id::text like 'f1000000%'),
  array['f1000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000005'],
  'avisa o admin e quem recebeu a permissão; não o admin sem ela, nem integrantes');
select results_eq(
  $$select title, body, link from public.notifications
    where user_id = 'f1000000-0000-4000-8000-000000000001' and type = 'feedback_new' order by body$$,
  $$values
    ('Nova mensagem em Fale com a gente', 'Dúvida de Ana F', '/fale-com-a-gente/caixa'),
    ('Nova mensagem em Fale com a gente', 'Ideia de Ana F', '/fale-com-a-gente/caixa')$$,
  'aviso com título, tipo, quem enviou e o link da caixa (sem o texto)');

-- Bia não vê nada da Ana ----------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f1000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is_empty($$select 1 from public.feedback$$, 'outra integrante não lê');
select throws_ok(
  $$select public.answer_feedback((select gen_random_uuid()), 'done', 'ok')$$,
  '42501', null, 'sem feedback.manage não responde');

-- Inativa não insere ----------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"f1000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select throws_ok($$select public.submit_feedback('bug', 'Da inativa', null)$$,
  '42501', null, 'inativo não envia pela RPC');
select throws_ok($$insert into public.feedback (kind, body) values ('bug', 'Da inativa')$$,
  '42501', null, 'inativo não insere direto');

-- Limite diário (Bia) -----------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"f1000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select lives_ok(
  $$select public.submit_feedback('bug', 'Mensagem ' || i, null) from generate_series(1, 10) i$$,
  '10 mensagens no dia passam');
select throws_ok($$select public.submit_feedback('bug', 'A décima primeira', null)$$,
  'P0001', 'Você já enviou 10 mensagens hoje. Tente de novo amanhã.', 'a 11ª é recusada');
select throws_ok($$insert into public.feedback (kind, body) values ('bug', 'Pela API')$$,
  'P0001', null, 'o limite vale também no insert direto');

reset role;
update public.feedback set created_at = now() - interval '2 days'
where user_id = 'f1000000-0000-4000-8000-000000000003';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f1000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select lives_ok($$select public.submit_feedback('bug', 'Outro dia', null)$$,
  'mensagens de dias anteriores não contam');

-- Responder -------------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"f1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is((select count(*)::int from public.feedback where user_id::text like 'f1000000%'), 13,
  'quem gerencia lê todas');
select throws_ok($$select public.answer_feedback(gen_random_uuid(), 'done', 'x')$$,
  'P0002', null, 'mensagem inexistente');
select throws_ok(
  $$select public.answer_feedback((select id from public.feedback where body = 'Ideia da Ana'), 'done', repeat('a', 2001))$$,
  '22023', null, 'resposta longa demais');
select lives_ok(
  $$select public.answer_feedback((select id from public.feedback where body = 'Ideia da Ana'), 'planned', 'Boa ideia!')$$,
  'responde e muda a situação');
select results_eq(
  $$select status::text, admin_reply, replied_by::text, replied_at is not null from public.feedback where body = 'Ideia da Ana'$$,
  $$values ('planned', 'Boa ideia!', 'f1000000-0000-4000-8000-000000000001', true)$$,
  'grava resposta, situação, quem respondeu e quando');
select lives_ok(
  $$select public.answer_feedback((select id from public.feedback where body = 'Ideia da Ana'), 'done', '')$$,
  'muda só a situação');
select is((select admin_reply from public.feedback where body = 'Ideia da Ana'), 'Boa ideia!',
  'resposta vazia mantém a anterior');
select lives_ok(
  $$select public.answer_feedback((select id from public.feedback where body = 'Ideia da Ana'), 'done', 'Boa ideia!')$$,
  'salvar sem mudar nada não dá erro');
reset role;
select results_eq(
  $$select title, body, link from public.notifications
    where user_id = 'f1000000-0000-4000-8000-000000000002' and type = 'feedback_answer' order by body$$,
  $$values
    ('Sua mensagem foi atualizada', 'Situação: Concluída', '/fale-com-a-gente'),
    ('Sua mensagem foi respondida', 'Situação: Planejada', '/fale-com-a-gente')$$,
  'a autora é avisada quando algo muda (e só ela)');
select is(
  (select count(*)::int from public.notifications where type = 'feedback_answer' and user_id::text like 'f1000000%'),
  2, 'ninguém mais recebe o aviso da resposta');

-- Configurações do app ----------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f1000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select throws_ok($$select public.set_app_setting('support_whatsapp', '00900000000')$$,
  '42501', null, 'integrante não define o WhatsApp');
select throws_ok($$insert into public.app_settings (key, value) values ('support_whatsapp', '00900000000')$$,
  '42501', null, 'nem gravando direto na tabela');

select set_config('request.jwt.claims', '{"sub":"f1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$select public.set_app_setting('outra_chave', '00900000000')$$,
  '22023', null, 'chave fora da lista');
select throws_ok($$select public.set_app_setting('support_whatsapp', '009000000')$$,
  '22023', null, 'menos de 10 dígitos');
select throws_ok($$select public.set_app_setting('support_whatsapp', '00900000000000')$$,
  '22023', null, 'mais de 13 dígitos');
select throws_ok($$select public.set_app_setting('support_whatsapp', '(00) 90000-0000')$$,
  '22023', null, 'só dígitos');
select lives_ok($$select public.set_app_setting('support_whatsapp', '00900000000')$$,
  'admin define o WhatsApp');
select throws_ok($$update public.app_settings set value = '00900000001'$$,
  '42501', null, 'nem o admin altera direto');

select set_config('request.jwt.claims', '{"sub":"f1000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is((select value from public.app_settings where key = 'support_whatsapp'), '00900000000',
  'integrante lê o número');
select set_config('request.jwt.claims', '{"sub":"f1000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select is_empty($$select 1 from public.app_settings$$, 'inativo não lê');

select set_config('request.jwt.claims', '{"sub":"f1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok($$select public.set_app_setting('support_whatsapp', '')$$, 'valor vazio remove');
select is_empty($$select 1 from public.app_settings where key = 'support_whatsapp'$$, 'removido');

select * from finish();
rollback;
