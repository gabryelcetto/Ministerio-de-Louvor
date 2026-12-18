-- =============================================================================
-- Privilégios de tabela (GRANT) de `authenticated` e `anon` no schema public.
-- RLS decide QUAIS linhas; o GRANT decide se a tabela/coluna pode ser tocada. Sem GRANT, o
-- PostgREST responde 403 (permission denied) antes de qualquer policy — foi o que aconteceu no
-- projeto da nuvem. As listas de tabelas e sequences são lidas do catálogo: tabela nova entra no
-- teste sozinha e precisa ter o GRANT esperado.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(
  (select count(*)::int * 2 from pg_tables where schemaname = 'public')
  + (select count(*)::int * 2 from pg_sequences where schemaname = 'public')
  + 13 -- colunas de profiles
  + 3 -- colunas de notifications
  + 2 -- colunas de media_files
  + 5 -- colunas de feedback
  + 4 -- colunas de audit_logs
  + 3 -- colunas de tour_progress
  + 5 -- colunas de song_links
  + 10 -- colunas de song_timings
  + 5 -- RLS, schema e privilégios padrão
);

-- ---------------------------------------------------------------------------
-- authenticated: SELECT/INSERT/UPDATE/DELETE em toda tabela (nada de TRUNCATE etc.),
-- com as exceções de coluna de profiles e notifications.
-- ---------------------------------------------------------------------------
select table_privs_are(
  'public', t.tablename, 'authenticated',
  case t.tablename
    when 'profiles' then array[]::text[] -- só privilégios de coluna (ver abaixo)
    when 'notifications' then array['SELECT']
    -- comunicados: escrita só pelas RPCs save/delete_announcement; leituras: cada um insere a sua
    when 'announcements' then array['SELECT']
    when 'announcement_recipients' then array['SELECT']
    when 'announcement_reads' then array['INSERT', 'SELECT']
    -- histórico e auditoria: só por trigger/RPC (pendência 27)
    when 'song_versions' then array['SELECT']
    when 'audit_logs' then array['SELECT'] -- INSERT só em 4 colunas (abaixo)
    -- Web Push: gravar só pela RPC save_push_subscription
    when 'push_subscriptions' then array['DELETE', 'SELECT']
    when 'media_files' then array['DELETE', 'INSERT', 'SELECT'] -- UPDATE só em label (abaixo)
    -- Fale com a gente: INSERT só em algumas colunas (abaixo); resposta só por RPC
    when 'feedback' then array['SELECT']
    when 'app_settings' then array['SELECT'] -- escrita só por set_app_setting
    when 'usage_limits' then array['SELECT'] -- só a administração lê; escrita pelo job
    when 'songs' then array['INSERT', 'SELECT', 'UPDATE'] -- excluir só pela RPC
    when 'events' then array['INSERT', 'SELECT', 'UPDATE'] -- excluir só pela RPC
    when 'tour_progress' then array['SELECT'] -- escrita por coluna (abaixo)
    when 'song_links' then array['DELETE', 'SELECT'] -- escrita por coluna (abaixo)
    when 'song_timings' then array['DELETE', 'SELECT'] -- escrita por coluna (abaixo)
    when 'login_attempts' then array[]::text[] -- só a service_role (limite de login)
    when 'lookup_cache' then array[]::text[] -- só a service_role (sugestões de links)
    when 'lookup_usage' then array[]::text[] -- só a service_role (limite diário de buscas)
    when 'auth_events' then array['SELECT'] -- gravada só pelas Edge Functions
    when 'recovery_codes' then array[]::text[] -- só a service_role
    when 'reauth_grants' then array[]::text[] -- só a service_role
    when 'notification_prefs' then array['INSERT', 'SELECT', 'UPDATE']
    when 'data_requests' then array['SELECT']
    else array['DELETE', 'INSERT', 'SELECT', 'UPDATE']
  end::name[],
  format('authenticated: privilégios de tabela em %s', t.tablename)
)
from pg_tables t
where t.schemaname = 'public'
order by t.tablename;

-- anon: nenhum privilégio em nenhuma tabela (o app sempre usa usuário logado).
select table_privs_are(
  'public', t.tablename, 'anon', array[]::name[],
  format('anon: nenhum privilégio em %s', t.tablename)
)
from pg_tables t
where t.schemaname = 'public'
order by t.tablename;

-- Sequences (colunas identity): authenticated usa; anon não.
select sequence_privs_are(
  'public', s.sequencename, 'authenticated', array['SELECT', 'USAGE']::name[],
  format('authenticated: usage/select na sequence %s', s.sequencename)
)
from pg_sequences s
where s.schemaname = 'public'
order by s.sequencename;

select sequence_privs_are(
  'public', s.sequencename, 'anon', array[]::name[],
  format('anon: nada na sequence %s', s.sequencename)
)
from pg_sequences s
where s.schemaname = 'public'
order by s.sequencename;

-- ---------------------------------------------------------------------------
-- profiles: phone NÃO é legível; só algumas colunas são editáveis.
-- ---------------------------------------------------------------------------
select column_privs_are(
  'public', 'profiles', c.col::name, 'authenticated', c.privs::name[],
  format('profiles.%s: %s', c.col, coalesce(nullif(array_to_string(c.privs, ', '), ''), 'nada'))
)
from (
  values
    ('id', array['SELECT']),
    ('full_name', array['SELECT', 'UPDATE']),
    ('display_name', array['SELECT', 'UPDATE']),
    ('phone', array['UPDATE']),
    ('access_role', array['SELECT', 'UPDATE']),
    ('is_owner', array['SELECT']),
    ('status', array['SELECT', 'UPDATE']),
    ('created_at', array['SELECT']),
    ('updated_at', array['SELECT']),
    ('must_change_password', array['SELECT']), -- só finish_password_change() (service role) altera
    ('temp_password_expires_at', array['SELECT']),
    ('privacy_accepted_at', array['SELECT']),
    ('privacy_version', array['SELECT'])
) as c(col, privs);

-- notifications: lê tudo, mas só atualiza read_at (inserção só por trigger).
select column_privs_are(
  'public', 'notifications', c.col::name, 'authenticated', c.privs::name[],
  format('notifications.%s: %s', c.col, array_to_string(c.privs, ', '))
)
from (
  values
    ('read_at', array['SELECT', 'UPDATE']),
    ('title', array['SELECT']),
    ('user_id', array['SELECT'])
) as c(col, privs);

-- media_files: só o nome (label) é editável (autor ou admin, pela RLS).
select column_privs_are(
  'public', 'media_files', c.col::name, 'authenticated', c.privs::name[],
  format('media_files.%s: %s', c.col, array_to_string(c.privs, ', '))
)
from (
  values
    ('label', array['INSERT', 'SELECT', 'UPDATE']),
    ('storage_path', array['INSERT', 'SELECT'])
) as c(col, privs);

-- feedback: a pessoa só escolhe o tipo, o texto e o contexto; nada é editável.
select column_privs_are(
  'public', 'feedback', c.col::name, 'authenticated', c.privs::name[],
  format('feedback.%s: %s', c.col, array_to_string(c.privs, ', '))
)
from (
  values
    ('kind', array['INSERT', 'SELECT']),
    ('body', array['INSERT', 'SELECT']),
    ('context', array['INSERT', 'SELECT']),
    ('status', array['SELECT']),
    ('admin_reply', array['SELECT'])
) as c(col, privs);

-- audit_logs: quem e quando vêm sempre do padrão; nada é editável.
select column_privs_are(
  'public', 'audit_logs', c.col::name, 'authenticated', c.privs::name[],
  format('audit_logs.%s: %s', c.col, array_to_string(c.privs, ', '))
)
from (
  values
    ('action', array['INSERT', 'SELECT']),
    ('details', array['INSERT', 'SELECT']),
    ('actor_id', array['SELECT']),
    ('created_at', array['SELECT'])
) as c(col, privs);

-- tour_progress: user_id vem sempre do default; o resto é gravável (RLS limita às próprias).
select column_privs_are(
  'public', 'tour_progress', c.col::name, 'authenticated', c.privs::name[],
  format('tour_progress.%s: %s', c.col, array_to_string(c.privs, ', '))
)
from (
  values
    ('user_id', array['SELECT']),
    ('version', array['INSERT', 'SELECT', 'UPDATE']),
    ('updated_at', array['SELECT'])
) as c(col, privs);

-- song_links: plataforma, created_by e a data são sempre do banco.
select column_privs_are(
  'public', 'song_links', c.col::name, 'authenticated', c.privs::name[],
  format('song_links.%s: %s', c.col, array_to_string(c.privs, ', '))
)
from (
  values
    ('url', array['INSERT', 'SELECT', 'UPDATE']),
    ('song_id', array['INSERT', 'SELECT']),
    ('position', array['INSERT', 'SELECT', 'UPDATE']),
    ('platform', array['SELECT']),
    ('created_by', array['SELECT'])
) as c(col, privs);

-- song_timings: música, fonte, quem criou e a data nunca mudam pelo cliente.
select column_privs_are(
  'public', 'song_timings', c.col::name, 'authenticated', c.privs::name[],
  format('song_timings.%s: %s', c.col, array_to_string(c.privs, ', '))
)
from (
  values
    ('id', array['SELECT']),
    ('song_id', array['INSERT', 'SELECT']),
    ('source_kind', array['INSERT', 'SELECT']),
    ('source_id', array['INSERT', 'SELECT']),
    ('marks', array['INSERT', 'SELECT', 'UPDATE']),
    ('offset_ms', array['INSERT', 'SELECT', 'UPDATE']),
    ('chords_fp', array['INSERT', 'SELECT', 'UPDATE']),
    ('origin', array['INSERT', 'SELECT', 'UPDATE']),
    ('created_by', array['SELECT']),
    ('updated_at', array['SELECT'])
) as c(col, privs);

-- ---------------------------------------------------------------------------
-- Gerais
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from pg_tables where schemaname = 'public' and not rowsecurity),
  0,
  'toda tabela de public tem RLS ligado'
);

select ok(
  has_schema_privilege('authenticated', 'public', 'USAGE'),
  'authenticated tem usage no schema public'
);

-- Privilégios padrão (para tabelas que o postgres criar no futuro). Não substituem o GRANT
-- explícito em cada migration (regra do CLAUDE.md), só evitam um 403 se ele for esquecido.
select is(
  (
    select array_agg(distinct a.privilege_type order by a.privilege_type)
    from pg_default_acl d, aclexplode(d.defaclacl) a
    where d.defaclrole = 'postgres'::regrole
      and d.defaclnamespace = 'public'::regnamespace
      and d.defaclobjtype = 'r'
      and a.grantee = 'authenticated'::regrole
  ),
  array['DELETE', 'INSERT', 'SELECT', 'UPDATE']::text[],
  'padrão: novas tabelas dão SELECT/INSERT/UPDATE/DELETE para authenticated'
);

select is(
  (
    select array_agg(distinct a.privilege_type order by a.privilege_type)
    from pg_default_acl d, aclexplode(d.defaclacl) a
    where d.defaclrole = 'postgres'::regrole
      and d.defaclnamespace = 'public'::regnamespace
      and d.defaclobjtype = 'S'
      and a.grantee = 'authenticated'::regrole
  ),
  array['SELECT', 'USAGE']::text[],
  'padrão: novas sequences dão USAGE/SELECT para authenticated'
);

select is(
  (
    select count(*)::int
    from pg_default_acl d, aclexplode(d.defaclacl) a
    where d.defaclrole = 'postgres'::regrole
      and d.defaclnamespace = 'public'::regnamespace
      and d.defaclobjtype in ('r', 'S')
      and a.grantee = 'anon'::regrole
  ),
  0,
  'padrão: nada para anon em tabelas e sequences novas'
);

select * from finish();
rollback;
