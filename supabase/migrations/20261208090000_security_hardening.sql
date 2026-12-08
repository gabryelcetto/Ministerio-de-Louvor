-- =============================================================================
-- AUDITORIA DE SEGURANÇA (08/12/2026): três endurecimentos no banco.
--
-- 1. audit_logs: qualquer integrante ativo podia inserir QUALQUER linha em nome próprio (ação,
--    entidade, detalhes e data livres), poluindo a Atividade recente e o banco. O app só grava
--    direto um tipo de linha: a sobra de arquivos depois de excluir música ou evento. O resto da
--    auditoria vem de RPCs SECURITY DEFINER, que não passam por esta policy.
-- 2. Limite de tamanho nos textos que a API grava direto nas tabelas. Só a tela e algumas RPCs
--    conferiam; um UPDATE direto aceitava megabytes num nome ou numa cifra.
-- 3. push_subscriptions.endpoint: bastava começar com https://. Como a função send-push faz um
--    POST para esse endereço, um integrante podia apontá-la para qualquer servidor (SSRF).
--
-- As CHECKs entram como NOT VALID: valem para toda gravação daqui em diante e não reprovam a
-- migration se existir uma linha antiga fora do limite (ela só precisa ser corrigida na próxima
-- vez que for editada).
--
-- Idempotente (o CI reaplica as migrations).
-- =============================================================================

-- 1. audit_logs --------------------------------------------------------------------------------
drop policy if exists "audit_logs: integrante ativo registra a própria ação" on public.audit_logs;
drop policy if exists "audit_logs: registra sobra de arquivos de uma exclusão" on public.audit_logs;

-- actor_id e created_at vêm sempre do padrão (auth.uid() e now()).
revoke insert on public.audit_logs from authenticated;
grant insert (action, entity, entity_id, details) on public.audit_logs to authenticated;

create policy "audit_logs: registra sobra de arquivos de uma exclusão"
  on public.audit_logs for insert to authenticated
  with check (
    actor_id = (select auth.uid())
    and action = 'storage_cleanup_pending'
    and entity = 'storage'
    and char_length(coalesce(entity_id, '')) <= 64
    and octet_length(details::text) <= 20000
    and (public.has_permission('songs.delete') or public.has_permission('events.manage'))
  );

-- 2. Limites de texto --------------------------------------------------------------------------
alter table public.profiles drop constraint if exists profiles_text_limits;
alter table public.profiles add constraint profiles_text_limits check (
  char_length(full_name) <= 120
  and char_length(display_name) <= 60
  and char_length(phone) <= 30
) not valid;

alter table public.ministry_functions drop constraint if exists ministry_functions_text_limits;
alter table public.ministry_functions add constraint ministry_functions_text_limits check (
  char_length(btrim(name)) between 1 and 80
) not valid;

alter table public.songs drop constraint if exists songs_text_limits;
alter table public.songs add constraint songs_text_limits check (
  char_length(btrim(title)) between 1 and 200
  and char_length(artist) <= 200
  and char_length(category) <= 100
  and char_length(original_key) <= 10
  and char_length(official_key) <= 10
  and char_length(notes) <= 5000
  and char_length(media_url) <= 500
) not valid;

-- Só link http(s): a tela já descarta o resto (safeMediaUrl); aqui o banco também recusa.
alter table public.songs drop constraint if exists songs_media_url_http;
alter table public.songs add constraint songs_media_url_http check (
  media_url is null or media_url = '' or media_url ~* '^https?://[^[:space:]]+$'
) not valid;

alter table public.song_lyrics drop constraint if exists song_lyrics_text_limits;
alter table public.song_lyrics add constraint song_lyrics_text_limits check (
  char_length(content) <= 100000
) not valid;

alter table public.song_chords drop constraint if exists song_chords_text_limits;
alter table public.song_chords add constraint song_chords_text_limits check (
  char_length(content) <= 100000
) not valid;

alter table public.events drop constraint if exists events_text_limits;
alter table public.events add constraint events_text_limits check (
  char_length(btrim(title)) between 1 and 200
  and char_length(location) <= 300
  and char_length(notes) <= 5000
) not valid;

alter table public.event_assignments drop constraint if exists event_assignments_text_limits;
alter table public.event_assignments add constraint event_assignments_text_limits check (
  char_length(notes) <= 500
) not valid;

alter table public.event_songs drop constraint if exists event_songs_text_limits;
alter table public.event_songs add constraint event_songs_text_limits check (
  char_length(key_for_event) <= 10
  and char_length(notes) <= 500
) not valid;

-- 3. Endpoint de push só de serviço conhecido ---------------------------------------------------
-- Chrome/Edge/Samsung (FCM), Firefox, Safari e Windows. A mesma lista está em
-- supabase/functions/_shared/push.ts (PUSH_SERVICE_HOSTS); um teste confere que são iguais.
alter table public.push_subscriptions
  drop constraint if exists push_subscriptions_endpoint_known_service;
alter table public.push_subscriptions add constraint push_subscriptions_endpoint_known_service check (
  endpoint ~ '^https://([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)/'
) not valid;
