-- =============================================================================
-- CONTA E SEGURANÇA (PR 2): acessos recentes, 2FA opcional obrigatório para a administração,
-- códigos de recuperação, preferências de aviso, pedidos de dados e foto de perfil.
--
-- Regras:
--   - auth_events NÃO guarda IP; só navegador e sistema por família. Apagado após 90 dias.
--   - recovery_codes guarda só o hash; só a service_role (Edge Functions) lê e grava.
--   - app_settings (já existe, chave/valor) ganha a chave require_mfa_admins (ausente = não).
--   - has_permission() exige aal2 de admin/dono SOMENTE com essa chave ligada.
--   - anonimizar NUNCA apaga auth.users (apagaria o perfil e o histórico em cascata).
--
-- Idempotente (o CI reaplica as migrations).
-- =============================================================================

-- 1. Tabelas ----------------------------------------------------------------------------------
create table if not exists public.auth_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('login', 'senha', 'email', 'mfa', 'sessoes')),
  browser text not null default 'outro' check (char_length(browser) <= 20),
  os text not null default 'outro' check (char_length(os) <= 20),
  created_at timestamptz not null default now()
);
comment on table public.auth_events is
  'Acessos e mudanças da conta, sem IP. Gravada só pelas Edge Functions; apagada após 90 dias.';
create index if not exists auth_events_user_idx on public.auth_events (user_id, created_at desc);

create table if not exists public.recovery_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  code_hash text not null check (code_hash ~ '^[0-9a-f]{64}$'),
  used_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, code_hash)
);
comment on table public.recovery_codes is 'Códigos de recuperação do 2FA: só o hash (SHA-256).';

create table if not exists public.notification_prefs (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  escala boolean not null default true,
  comunicados boolean not null default true,
  lembretes boolean not null default true,
  updated_at timestamptz not null default now()
);
comment on table public.notification_prefs is
  'O que a pessoa quer receber no celular (a caixa de notificações do app recebe tudo).';

create table if not exists public.data_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('export', 'delete')),
  created_at timestamptz not null default now()
);
comment on table public.data_requests is 'Pedidos de titular (LGPD): baixar e excluir.';

-- Confirmação de senha recente (função confirm-password): libera, por 2 minutos e só na mesma
-- sessão, a mudança de papel de acesso. Só o servidor lê e grava.
-- sem-grant: public.reauth_grants — só a service role (e o gatilho, como dono) acessa.
create table if not exists public.reauth_grants (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  session_id text,
  expires_at timestamptz not null
);
comment on table public.reauth_grants is 'Senha confirmada há pouco, por sessão.';
alter table public.reauth_grants enable row level security;
revoke all on public.reauth_grants from anon, authenticated;
grant select, insert, update, delete on public.reauth_grants to service_role;

alter table public.auth_events enable row level security;
alter table public.recovery_codes enable row level security;
alter table public.notification_prefs enable row level security;
alter table public.data_requests enable row level security;

revoke all on public.auth_events from anon, authenticated;
revoke all on public.recovery_codes from anon, authenticated;
revoke all on public.notification_prefs from anon, authenticated;
revoke all on public.data_requests from anon, authenticated;

grant select on public.auth_events to authenticated;
grant select, insert, delete on public.auth_events to service_role;
-- sem-grant: public.recovery_codes — só a service_role (Edge Function mfa-recovery)
grant select, insert, update, delete on public.recovery_codes to service_role;
grant select, insert, update on public.notification_prefs to authenticated;
grant select, delete on public.notification_prefs to service_role;
grant select on public.data_requests to authenticated;
grant select, insert on public.data_requests to service_role;
grant insert on public.audit_logs to service_role;

drop policy if exists "auth_events: a própria pessoa lê" on public.auth_events;
create policy "auth_events: a própria pessoa lê"
  on public.auth_events for select to authenticated
  using (user_id = (select auth.uid()) and public.is_active_member());

drop policy if exists "notification_prefs: a própria pessoa lê" on public.notification_prefs;
create policy "notification_prefs: a própria pessoa lê"
  on public.notification_prefs for select to authenticated
  using (user_id = (select auth.uid()) and public.is_active_member());

drop policy if exists "notification_prefs: a própria pessoa cria" on public.notification_prefs;
create policy "notification_prefs: a própria pessoa cria"
  on public.notification_prefs for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_active_member());

drop policy if exists "notification_prefs: a própria pessoa altera" on public.notification_prefs;
create policy "notification_prefs: a própria pessoa altera"
  on public.notification_prefs for update to authenticated
  using (user_id = (select auth.uid()) and public.is_active_member())
  with check (user_id = (select auth.uid()));

drop policy if exists "data_requests: a própria pessoa lê" on public.data_requests;
create policy "data_requests: a própria pessoa lê"
  on public.data_requests for select to authenticated
  using (user_id = (select auth.uid()) and public.is_active_member());

-- 2. 2FA obrigatório para a administração ---------------------------------------------------------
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
begin
  select * into v_profile from public.profiles where id = (select auth.uid());
  if not found or v_profile.status <> 'active' or v_profile.must_change_password then
    return false;
  end if;
  -- Admin e dono só com o segundo fator (aal2), e só quando o dono ligou a exigência.
  if (v_profile.is_owner or v_profile.access_role = 'admin')
     and coalesce((select auth.jwt()) ->> 'aal', 'aal1') <> 'aal2'
     and exists (
       select 1 from public.app_settings s
       where s.key = 'require_mfa_admins' and s.value = 'true'
     ) then
    return false;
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

-- Liga/desliga a exigência: só o dono, já com o segundo fator; para ligar, precisa ter fator
-- verificado e códigos de recuperação guardados (para não se trancar para fora).
create or replace function public.set_require_mfa(p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null or not exists (
    select 1 from public.profiles where id = v_me and is_owner and status = 'active'
  ) then
    raise exception 'Só o dono do ministério pode mudar essa exigência.' using errcode = '42501';
  end if;
  if coalesce((select auth.jwt()) ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'Entre com o segundo fator (2FA) para mudar essa exigência.'
      using errcode = '42501';
  end if;
  if p_on then
    if not exists (
      select 1 from auth.mfa_factors where user_id = v_me and status = 'verified'
    ) then
      raise exception 'Ative o 2FA na sua conta primeiro.' using errcode = '22023';
    end if;
    if not exists (
      select 1 from public.recovery_codes where user_id = v_me and used_at is null
    ) then
      raise exception 'Gere e guarde os códigos de recuperação primeiro.' using errcode = '22023';
    end if;
  end if;
  insert into public.app_settings (key, value, updated_by, updated_at)
  values ('require_mfa_admins', case when p_on then 'true' else 'false' end, v_me, now())
  on conflict (key) do update
    set value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  insert into public.audit_logs (actor_id, action, entity, entity_id)
  values (v_me, case when p_on then 'security.mfa_required' else 'security.mfa_optional' end,
          'app_settings', 'require_mfa_admins');
end;
$$;

create or replace function public.my_recovery_codes_left()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int from public.recovery_codes
  where user_id = (select auth.uid()) and used_at is null;
$$;

-- 3. Desativar encerra as sessões na hora ---------------------------------------------------------
create or replace function public.end_sessions_on_deactivate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.revoke_user_sessions(new.id);
  return new;
end;
$$;

drop trigger if exists profiles_end_sessions on public.profiles;
create trigger profiles_end_sessions
after update of status on public.profiles
for each row
when (new.status = 'inactive' and old.status is distinct from 'inactive')
execute function public.end_sessions_on_deactivate();

revoke execute on function public.end_sessions_on_deactivate() from public, anon, authenticated;

-- 4. Último acesso e correção de e-mail pelo admin ------------------------------------------------
create or replace function public.member_last_access(p_user_id uuid)
returns timestamptz
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_permission('members.manage') then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  return (select u.last_sign_in_at from auth.users u where u.id = p_user_id);
end;
$$;

-- Confere, como o próprio admin, se ele pode corrigir o e-mail da pessoa (a troca em si é feita
-- pela Edge Function admin-change-email). Mesmas regras da redefinição de senha.
create or replace function public.prepare_member_email_change(p_user_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me public.profiles%rowtype;
  v_target public.profiles%rowtype;
begin
  if not public.has_permission('members.manage') then
    raise exception 'Você não tem permissão para corrigir e-mails.' using errcode = '42501';
  end if;
  select * into v_me from public.profiles where id = (select auth.uid());
  select * into v_target from public.profiles where id = p_user_id;
  if not found then
    raise exception 'Integrante não encontrado.' using errcode = 'P0002';
  end if;
  if v_target.id = v_me.id then
    raise exception 'Para trocar o seu e-mail, use Configurações.' using errcode = '22023';
  end if;
  if v_target.is_owner then
    raise exception 'O e-mail do dono do ministério não pode ser trocado por aqui.'
      using errcode = '42501';
  end if;
  if v_target.access_role = 'admin' and not v_me.is_owner then
    raise exception 'Só o dono do ministério pode corrigir o e-mail de outro administrador.'
      using errcode = '42501';
  end if;
end;
$$;

-- 5. Baixar os próprios dados ----------------------------------------------------------------------
create or replace function public.export_my_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null or not public.is_active_member() then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'gerado_em', now(),
    'email', (select u.email from auth.users u where u.id = v_me),
    'perfil', (select to_jsonb(p) from public.profiles p where p.id = v_me),
    'funcoes', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.member_functions t where t.user_id = v_me),
    'permissoes', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.user_permissions t where t.user_id = v_me),
    'escalas', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.event_assignments t where t.user_id = v_me),
    'indisponibilidades', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.member_unavailability t where t.user_id = v_me),
    'notificacoes', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.notifications t where t.user_id = v_me),
    'comunicados_lidos', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.announcement_reads t where t.user_id = v_me),
    'aparelhos_com_avisos', (select coalesce(jsonb_agg(to_jsonb(t) - 'p256dh' - 'auth'), '[]') from public.push_subscriptions t where t.user_id = v_me),
    'preferencias_de_aviso', (select to_jsonb(t) from public.notification_prefs t where t.user_id = v_me),
    'favoritos', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.song_favorites t where t.user_id = v_me),
    'tutorial', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.tour_progress t where t.user_id = v_me),
    'mensagens_fale_com_a_gente', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.feedback t where t.user_id = v_me),
    'audios_enviados', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.media_files t where t.created_by = v_me),
    'acessos', (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]') from public.auth_events t where t.user_id = v_me),
    'pedidos', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.data_requests t where t.user_id = v_me),
    'minhas_acoes', (select coalesce(jsonb_agg(jsonb_build_object('acao', t.action, 'onde', t.entity, 'quando', t.created_at)), '[]')
                     from public.audit_logs t where t.actor_id = v_me)
  );
end;
$$;

-- 6. Excluir a conta (anonimizar) e transferir o dono: só a service_role ---------------------------
-- A Edge Function já conferiu o JWT, a senha e o limite de tentativas; o id vem do JWT.
create or replace function public.anonymize_account(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles%rowtype;
begin
  select * into v_profile from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'Conta não encontrada.' using errcode = 'P0002';
  end if;
  if v_profile.is_owner then
    raise exception 'O dono do ministério não pode excluir a conta. Transfira a posse antes.'
      using errcode = '42501';
  end if;
  if v_profile.access_role = 'admin' and not exists (
    select 1 from public.profiles p
    where p.id <> p_user_id and p.access_role = 'admin' and p.status = 'active'
  ) then
    raise exception 'Você é o último administrador. Dê o perfil de administrador a outra pessoa antes.'
      using errcode = '42501';
  end if;

  update public.profiles
     set full_name = 'Conta excluída', display_name = null, phone = null,
         status = 'inactive', access_role = 'member'
   where id = p_user_id;
  delete from public.push_subscriptions where user_id = p_user_id;
  delete from public.notification_prefs where user_id = p_user_id;
  delete from public.recovery_codes where user_id = p_user_id;
  delete from public.notifications where user_id = p_user_id;
  delete from public.auth_events where user_id = p_user_id;
  delete from public.member_unavailability where user_id = p_user_id;
  delete from public.member_functions where user_id = p_user_id;
  delete from public.user_permissions where user_id = p_user_id;
  delete from public.song_favorites where user_id = p_user_id;
  delete from public.tour_progress where user_id = p_user_id;
  perform public.revoke_user_sessions(p_user_id);
  insert into public.audit_logs (actor_id, action, entity, entity_id)
  values (p_user_id, 'account.deleted', 'profiles', p_user_id::text);
end;
$$;

create or replace function public.transfer_ownership(p_caller uuid, p_target uuid, p_typed_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_target public.profiles%rowtype;
  v_typed text := lower(btrim(coalesce(p_typed_name, '')));
begin
  if not exists (
    select 1 from public.profiles where id = p_caller and is_owner and status = 'active' for update
  ) then
    raise exception 'Só o dono do ministério pode transferir a posse.' using errcode = '42501';
  end if;
  select * into v_target from public.profiles where id = p_target for update;
  if not found or v_target.status <> 'active' or v_target.id = p_caller then
    raise exception 'Escolha um integrante ativo, diferente de você.' using errcode = '22023';
  end if;
  if v_typed = '' or v_typed not in (
    lower(btrim(v_target.full_name)), lower(btrim(coalesce(v_target.display_name, v_target.full_name)))
  ) then
    raise exception 'O nome digitado não confere com o de quem vai receber.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.app_settings where key = 'require_mfa_admins' and value = 'true'
  ) and not exists (
    select 1 from auth.mfa_factors where user_id = p_target and status = 'verified'
  ) then
    raise exception 'Essa pessoa precisa ativar o 2FA antes de receber a posse.'
      using errcode = '22023';
  end if;
  -- Primeiro tira do atual (só pode haver um dono), depois dá ao novo.
  update public.profiles set is_owner = false where id = p_caller;
  update public.profiles set is_owner = true, access_role = 'admin' where id = p_target;
  insert into public.audit_logs (actor_id, action, entity, entity_id)
  values (p_caller, 'account.ownership_transferred', 'profiles', p_target::text);
end;
$$;

-- 7. Limpeza dos acessos antigos ------------------------------------------------------------------
create or replace function public.purge_auth_events()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.auth_events where created_at < now() - interval '90 days';
$$;

select cron.schedule('limpar-acessos', '17 4 * * *', 'select public.purge_auth_events()');

revoke execute on function public.has_permission(text) from public, anon;
grant execute on function public.has_permission(text) to authenticated;
revoke execute on function public.set_require_mfa(boolean) from public, anon;
revoke execute on function public.my_recovery_codes_left() from public, anon;
revoke execute on function public.member_last_access(uuid) from public, anon;
revoke execute on function public.prepare_member_email_change(uuid) from public, anon;
revoke execute on function public.export_my_data() from public, anon;
grant execute on function public.set_require_mfa(boolean) to authenticated;
grant execute on function public.my_recovery_codes_left() to authenticated;
grant execute on function public.member_last_access(uuid) to authenticated;
grant execute on function public.prepare_member_email_change(uuid) to authenticated;
grant execute on function public.export_my_data() to authenticated;
revoke execute on function public.anonymize_account(uuid) from public, anon, authenticated;
revoke execute on function public.transfer_ownership(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.purge_auth_events() from public, anon, authenticated;
grant execute on function public.anonymize_account(uuid) to service_role;
grant execute on function public.transfer_ownership(uuid, uuid, text) to service_role;
grant execute on function public.purge_auth_events() to service_role;

-- 8. Foto de perfil: bucket privado; cada um grava só a sua pasta ---------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 524288, array['image/webp', 'image/jpeg'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "avatars: integrantes ativos leem" on storage.objects;
create policy "avatars: integrantes ativos leem"
  on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and public.is_active_member());

drop policy if exists "avatars: cada um envia a sua" on storage.objects;
create policy "avatars: cada um envia a sua"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and public.is_active_member()
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "avatars: cada um troca a sua" on storage.objects;
create policy "avatars: cada um troca a sua"
  on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (
    bucket_id = 'avatars'
    and public.is_active_member()
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "avatars: cada um apaga a sua" on storage.objects;
create policy "avatars: cada um apaga a sua"
  on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ----------------------------------------------------------------------------- Papel de acesso

-- Igual à de 20261126140000, mais a confirmação de senha no fim.
create or replace function public.guard_profile_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null then
    return new; -- contexto administrativo (SQL Editor, seed, migrations, service role)
  end if;

  if new.is_owner is distinct from old.is_owner then
    raise exception 'Não é permitido alterar o dono do ministério.' using errcode = '42501';
  end if;

  if new.access_role is distinct from old.access_role or new.status is distinct from old.status then
    if old.is_owner then
      raise exception 'O perfil e a situação do dono do ministério não podem ser alterados.'
        using errcode = '42501';
    end if;
    if new.id = v_me and new.status is distinct from old.status then
      raise exception 'Você não pode desativar a si mesmo.' using errcode = '42501';
    end if;
    if new.id = v_me and new.access_role is distinct from old.access_role then
      raise exception 'Você não pode mudar o seu próprio perfil de acesso.' using errcode = '42501';
    end if;
    if new.access_role is distinct from old.access_role
       and not public.has_permission('permissions.manage') then
      raise exception 'Só quem gerencia permissões pode mudar o perfil de acesso.'
        using errcode = '42501';
    end if;
    if new.status is distinct from old.status and not public.has_permission('members.manage') then
      raise exception 'Sem permissão para ativar ou desativar integrantes.' using errcode = '42501';
    end if;
    -- O último administrador ativo continua administrador e ativo.
    if old.access_role = 'admin' and old.status = 'active'
       and (new.access_role <> 'admin' or new.status <> 'active')
       and not exists (
         select 1 from public.profiles p
         where p.id <> old.id and p.access_role = 'admin' and p.status = 'active'
       ) then
      raise exception 'É preciso ter pelo menos um administrador ativo.' using errcode = '42501';
    end if;
    -- Papel de acesso pede a senha de novo (função confirm-password), na mesma sessão.
    if new.access_role is distinct from old.access_role
       and not exists (
         select 1 from public.reauth_grants g
         where g.user_id = v_me
           and g.session_id is not distinct from (select auth.jwt() ->> 'session_id')
           and g.expires_at > now()
       ) then
      raise exception 'Confirme a sua senha para mudar o perfil de acesso.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
