-- =============================================================================
-- Espaço dos áudios visível para quem envia (todo integrante ativo pode enviar referência).
--
-- A função devolve só somas (bytes e quantidade de arquivos), sem nomes nem donos. Antes exigia
-- media.manage; agora basta ser integrante ativo. Conta inativa e anon continuam de fora.
-- Idempotente.
-- =============================================================================
create or replace function public.get_storage_usage()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_active_member() then
    raise exception 'Sem permissão para ver o espaço usado.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'total_bytes', public.audio_used_bytes(null),
    'rehearsal_bytes', (
      select coalesce(sum(size_bytes), 0) from public.media_files where kind = 'rehearsal'
    ),
    'reference_bytes', (
      select coalesce(sum(size_bytes), 0) from public.media_files where kind = 'reference'
    ),
    'files', (select count(*) from public.media_files),
    'limit_bytes', 1073741824,
    'block_bytes', public.audio_upload_block_bytes()
  );
end;
$$;

revoke execute on function public.get_storage_usage() from anon, public;
grant execute on function public.get_storage_usage() to authenticated;
