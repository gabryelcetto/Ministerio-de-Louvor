-- =============================================================================
-- MEU TOM (PR tom único): cada pessoa guarda o tom em que prefere tocar cada música.
--
-- É preferência pessoal: cada um lê e escreve só as próprias linhas (nem a administração vê as
-- dos outros), e conta inativa não acessa. Entra no "Baixar meus dados" e sai quando a conta é
-- excluída.
--
-- Idempotente (o CI reaplica as migrations).
-- =============================================================================

create table if not exists public.member_song_keys (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  song_id uuid not null references public.songs (id) on delete cascade,
  key text not null constraint member_song_keys_key_check check (key ~ '^[A-G][#b]?m?$'),
  updated_at timestamptz not null default now(),
  primary key (user_id, song_id)
);
comment on table public.member_song_keys is 'Meu tom: o tom preferido de cada integrante por música.';

create index if not exists member_song_keys_song_idx on public.member_song_keys (song_id);

drop trigger if exists member_song_keys_set_updated_at on public.member_song_keys;
create trigger member_song_keys_set_updated_at
before update on public.member_song_keys
for each row execute function public.set_updated_at();

alter table public.member_song_keys enable row level security;

revoke all on public.member_song_keys from anon, authenticated;
grant select, insert, update, delete on public.member_song_keys to authenticated;

drop policy if exists "member_song_keys: a própria pessoa lê" on public.member_song_keys;
create policy "member_song_keys: a própria pessoa lê"
  on public.member_song_keys for select to authenticated
  using (user_id = (select auth.uid()) and public.is_active_member());

drop policy if exists "member_song_keys: a própria pessoa cria" on public.member_song_keys;
create policy "member_song_keys: a própria pessoa cria"
  on public.member_song_keys for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_active_member());

drop policy if exists "member_song_keys: a própria pessoa altera" on public.member_song_keys;
create policy "member_song_keys: a própria pessoa altera"
  on public.member_song_keys for update to authenticated
  using (user_id = (select auth.uid()) and public.is_active_member())
  with check (user_id = (select auth.uid()) and public.is_active_member());

drop policy if exists "member_song_keys: a própria pessoa apaga" on public.member_song_keys;
create policy "member_song_keys: a própria pessoa apaga"
  on public.member_song_keys for delete to authenticated
  using (user_id = (select auth.uid()) and public.is_active_member());

-- Os dados pessoais novos entram em "Baixar meus dados" e na exclusão da conta.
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
    'meus_tons', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.member_song_keys t where t.user_id = v_me),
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
  delete from public.member_song_keys where user_id = p_user_id;
  perform public.revoke_user_sessions(p_user_id);
  insert into public.audit_logs (actor_id, action, entity, entity_id)
  values (p_user_id, 'account.deleted', 'profiles', p_user_id::text);
end;
$$;
