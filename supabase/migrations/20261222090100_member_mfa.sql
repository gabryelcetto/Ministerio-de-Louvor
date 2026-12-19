-- =============================================================================
-- Integrante comum que cadastrou 2FA passa a precisar do código (aal2) nas permissões dele.
--
-- Só muda para quem TEM fator verificado: sem fator, nada muda (ninguém fica trancado). Admin e
-- dono continuam governados pelo interruptor "Exigir 2FA de admin e dono" (require_mfa_admins).
-- A tela já pede o código na entrada; isto vale para quem chama a API direto com só a senha.
-- Quem perde o aparelho remove o 2FA com um código de recuperação (função mfa-recovery, que não
-- passa por has_permission). Idempotente.
-- =============================================================================
create or replace function public.has_permission(p text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles%rowtype;
  v_effect text;
  v_admin boolean;
  v_aal2 boolean;
begin
  select * into v_profile from public.profiles where id = (select auth.uid());
  if not found or v_profile.status <> 'active' or v_profile.must_change_password then
    return false;
  end if;
  v_admin := v_profile.is_owner or v_profile.access_role = 'admin';
  v_aal2 := coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2';
  if not v_aal2 then
    -- Admin e dono: só quando o dono ligou a exigência.
    if v_admin and exists (
      select 1 from public.app_settings s
      where s.key = 'require_mfa_admins' and s.value = 'true'
    ) then
      return false;
    end if;
    -- Integrante: só se ele mesmo cadastrou um segundo fator.
    if not v_admin and exists (
      select 1 from auth.mfa_factors f where f.user_id = v_profile.id and f.status = 'verified'
    ) then
      return false;
    end if;
  end if;
  if v_profile.is_owner then
    return true;
  end if;
  select up.effect into v_effect
  from public.user_permissions up
  where up.user_id = v_profile.id and up.permission_key = p;
  if found then
    return v_effect = 'grant';
  end if;
  return exists (
    select 1 from public.role_permissions rp
    where rp.role = v_profile.access_role and rp.permission_key = p
  );
end;
$$;

revoke execute on function public.has_permission(text) from public, anon;
grant execute on function public.has_permission(text) to authenticated;
