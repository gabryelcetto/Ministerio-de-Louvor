-- =============================================================================
-- Link do repertório: um botão (título + endereço https) que só o admin ou o dono definem e que
-- todos os integrantes ativos leem. Guardado em app_settings (chave 'repertoire_link'), sem tabela
-- nova. A função é a mesma de antes, com a chave a mais. Idempotente.
-- =============================================================================
create or replace function public.set_app_setting(p_key text, p_value text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_value text := nullif(btrim(coalesce(p_value, '')), '');
  v_json jsonb;
begin
  if not public.has_permission('permissions.manage') then
    raise exception 'Você não tem permissão para mudar as configurações do app.'
      using errcode = '42501';
  end if;
  if p_key is distinct from 'support_whatsapp' and p_key is distinct from 'repertoire_link' then
    raise exception 'Configuração desconhecida.' using errcode = '22023';
  end if;
  -- O link é só do admin e do dono, mesmo que a permissão tenha sido dada a outra pessoa.
  if p_key = 'repertoire_link' and not exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and (p.is_owner or p.access_role = 'admin')
  ) then
    raise exception 'Só o administrador pode mudar este link.' using errcode = '42501';
  end if;
  if v_value is null then
    delete from public.app_settings where key = p_key;
    return;
  end if;
  if p_key = 'support_whatsapp' and v_value !~ '^[0-9]{10,13}$' then
    raise exception 'Informe o número com DDD, só números (de 10 a 13 dígitos).'
      using errcode = '22023';
  end if;
  if p_key = 'repertoire_link' then
    begin
      v_json := v_value::jsonb;
    exception when others then
      v_json := null;
    end;
    if v_json is null
       or jsonb_typeof(v_json) <> 'object'
       or coalesce(char_length(btrim(v_json ->> 'title')), 0) not between 1 and 40
       or coalesce(v_json ->> 'url', '') !~ '^https://[^[:space:]]+$'
       or char_length(v_json ->> 'url') > 500 then
      raise exception 'Informe um título (até 40 letras) e um endereço que comece com https://.'
        using errcode = '22023';
    end if;
    v_value := jsonb_build_object('title', btrim(v_json ->> 'title'), 'url', v_json ->> 'url')::text;
  end if;
  insert into public.app_settings (key, value, updated_by, updated_at)
  values (p_key, v_value, (select auth.uid()), now())
  on conflict (key) do update
    set value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
end;
$$;

revoke execute on function public.set_app_setting(text, text) from public, anon;
grant execute on function public.set_app_setting(text, text) to authenticated;
