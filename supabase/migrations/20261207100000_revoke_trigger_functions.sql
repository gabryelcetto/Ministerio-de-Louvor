-- =============================================================================
-- FUNÇÕES DE GATILHO SEM EXECUTE PARA A API (higiene de segurança).
--
-- As 9 funções abaixo são SECURITY DEFINER e tinham o EXECUTE padrão para public/anon. Não são
-- chamáveis pela API (retornam `trigger`), mas não há motivo para o privilégio existir.
--
-- Os gatilhos continuam disparando: o Postgres só confere o EXECUTE na criação do gatilho.
-- supabase/tests/trigger-functions.test.sql prova as duas coisas.
--
-- As RPCs que o app chama não mudam: continuam liberadas para authenticated e cada uma confere
-- has_permission()/auth.uid().
--
-- Idempotente (o CI reaplica as migrations).
-- =============================================================================

revoke execute on function public.guard_profile_update() from public, anon, authenticated;
revoke execute on function public.guard_song_changes() from public, anon, authenticated;
revoke execute on function public.guard_song_official_key() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.log_song_archive() from public, anon, authenticated;
revoke execute on function public.log_song_content_version() from public, anon, authenticated;
revoke execute on function public.log_song_version() from public, anon, authenticated;
revoke execute on function public.notify_assignment_change() from public, anon, authenticated;
revoke execute on function public.notify_event_change() from public, anon, authenticated;
