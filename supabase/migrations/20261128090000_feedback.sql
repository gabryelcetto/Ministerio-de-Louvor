-- =============================================================================
-- FALE COM A GENTE (Fase I): mensagens dos integrantes, resposta da administração e
-- configurações do app (WhatsApp de suporte).
--
-- feedback: a pessoa grava e lê só as suas; quem tem feedback.manage lê todas. Ninguém
-- atualiza ou apaga pela API: a resposta passa por answer_feedback().
-- O limite diário, a limpeza do contexto e o aviso à administração ficam em TRIGGERS, para
-- valerem tanto em submit_feedback() quanto num insert direto pela API (que só alcança as
-- colunas kind, body e context).
-- app_settings: todos os integrantes ativos leem; escrita só por set_app_setting().
--
-- Idempotente: o CI reaplica as migrations recentes duas vezes.
-- =============================================================================

-- 1. Tipos -------------------------------------------------------------------------------------
do $$
begin
  create type public.feedback_kind as enum ('bug', 'idea', 'question');
exception when duplicate_object then null;
end;
$$;

do $$
begin
  create type public.feedback_status as enum ('new', 'in_review', 'planned', 'done', 'declined');
exception when duplicate_object then null;
end;
$$;

-- 2. Permissão ----------------------------------------------------------------------------------
insert into public.permissions (key, description) values
  ('feedback.manage', 'Ler e responder as mensagens do Fale com a gente')
on conflict (key) do nothing;

insert into public.role_permissions (role, permission_key) values
  ('admin', 'feedback.manage')
on conflict do nothing;

-- 3. Mensagens ----------------------------------------------------------------------------------
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  kind public.feedback_kind not null,
  body text not null check (char_length(body) between 3 and 2000),
  -- Informações do aparelho, só quando a pessoa autoriza (chaves filtradas no trigger).
  context jsonb check (context is null or jsonb_typeof(context) = 'object'),
  status public.feedback_status not null default 'new',
  admin_reply text check (char_length(admin_reply) <= 2000),
  replied_by uuid references public.profiles (id) on delete set null,
  replied_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists feedback_user_idx on public.feedback (user_id, created_at desc);
create index if not exists feedback_status_idx on public.feedback (status, created_at desc);

alter table public.feedback enable row level security;
revoke all on public.feedback from anon, authenticated;
grant select on public.feedback to authenticated;
grant insert (kind, body, context) on public.feedback to authenticated;

drop policy if exists "feedback: o próprio ou quem gerencia lê" on public.feedback;
create policy "feedback: o próprio ou quem gerencia lê"
  on public.feedback for select to authenticated
  using (
    public.is_active_member()
    and (user_id = (select auth.uid()) or public.has_permission('feedback.manage'))
  );

drop policy if exists "feedback: cada um grava a própria" on public.feedback;
create policy "feedback: cada um grava a própria"
  on public.feedback for insert to authenticated
  with check (public.is_active_member() and user_id = (select auth.uid()));

-- Antes de gravar: apara o texto, guarda só as chaves previstas do contexto e aplica o limite
-- de 10 mensagens por pessoa por dia (horário de Brasília).
create or replace function public.prepare_feedback()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_today timestamptz :=
    date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
begin
  new.body := btrim(new.body, E' \t\r\n');

  if new.context is not null then
    if jsonb_typeof(new.context) <> 'object' then
      raise exception 'Informações do aparelho inválidas.' using errcode = '22023';
    end if;
    new.context := nullif(
      jsonb_strip_nulls(jsonb_build_object(
        'page', left(new.context ->> 'page', 200),
        'app_version', left(new.context ->> 'app_version', 60),
        'browser', left(new.context ->> 'browser', 100),
        'theme', left(new.context ->> 'theme', 40),
        'online', case when jsonb_typeof(new.context -> 'online') = 'boolean'
                       then new.context -> 'online' end
      )),
      '{}'::jsonb
    );
  end if;

  if v_me is null then
    return new; -- contexto administrativo (SQL Editor, restauração de backup)
  end if;
  if not public.is_active_member() then
    raise exception 'Entre com uma conta ativa para enviar mensagens.' using errcode = '42501';
  end if;

  -- Duas mensagens ao mesmo tempo da mesma pessoa não furam o limite.
  perform pg_advisory_xact_lock(hashtextextended('feedback:' || v_me::text, 0));
  if (select count(*) from public.feedback f
      where f.user_id = v_me and f.created_at >= v_today) >= 10 then
    raise exception 'Você já enviou 10 mensagens hoje. Tente de novo amanhã.'
      using errcode = 'P0001', detail = 'feedback_daily_limit';
  end if;

  new.user_id := v_me;
  new.status := 'new';
  new.admin_reply := null;
  new.replied_by := null;
  new.replied_at := null;
  new.created_at := now();
  return new;
end;
$$;
revoke execute on function public.prepare_feedback() from public, anon, authenticated;

drop trigger if exists feedback_prepare on public.feedback;
create trigger feedback_prepare
before insert on public.feedback
for each row execute function public.prepare_feedback();

-- Depois de gravar: avisa quem tem feedback.manage (menos a própria pessoa). O aviso não leva o
-- texto da mensagem: ele pode aparecer na tela bloqueada do celular.
create or replace function public.notify_new_feedback()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (user_id, type, title, body, link)
  select p.id,
         'feedback_new',
         'Nova mensagem em Fale com a gente',
         case new.kind when 'bug' then 'Problema' when 'idea' then 'Ideia' else 'Dúvida' end
           || ' de ' || coalesce(nullif(a.display_name, ''), a.full_name),
         '/fale-com-a-gente/caixa'
  from public.profiles p
  join public.profiles a on a.id = new.user_id
  where p.status = 'active'
    and p.id <> new.user_id
    and public.member_has_permission(p.id, 'feedback.manage');
  return null;
end;
$$;
revoke execute on function public.notify_new_feedback() from public, anon, authenticated;

drop trigger if exists feedback_notify_new on public.feedback;
create trigger feedback_notify_new
after insert on public.feedback
for each row execute function public.notify_new_feedback();

-- 4. Enviar e responder ----------------------------------------------------------------------------
create or replace function public.submit_feedback(
  p_kind public.feedback_kind,
  p_body text,
  p_context jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_body text := btrim(coalesce(p_body, ''), E' \t\r\n');
  v_id uuid;
begin
  if not public.is_active_member() then
    raise exception 'Entre com uma conta ativa para enviar mensagens.' using errcode = '42501';
  end if;
  if p_kind is null then
    raise exception 'Escolha o tipo da mensagem.' using errcode = '22023';
  end if;
  if char_length(v_body) < 3 or char_length(v_body) > 2000 then
    raise exception 'Escreva entre 3 e 2.000 caracteres.' using errcode = '22023';
  end if;
  insert into public.feedback (user_id, kind, body, context)
  values ((select auth.uid()), p_kind, v_body, p_context)
  returning id into v_id;
  return v_id;
end;
$$;

-- Resposta vazia = só muda a situação (a resposta anterior continua). A autora é avisada quando
-- algo muda de verdade.
create or replace function public.answer_feedback(
  p_id uuid,
  p_status public.feedback_status,
  p_reply text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_reply text := nullif(btrim(coalesce(p_reply, ''), E' \t\r\n'), '');
  v_old public.feedback%rowtype;
  v_replied boolean;
begin
  if not public.has_permission('feedback.manage') then
    raise exception 'Você não tem permissão para responder mensagens.' using errcode = '42501';
  end if;
  if p_status is null then
    raise exception 'Escolha a situação da mensagem.' using errcode = '22023';
  end if;
  if char_length(v_reply) > 2000 then
    raise exception 'A resposta pode ter no máximo 2.000 caracteres.' using errcode = '22023';
  end if;
  select * into v_old from public.feedback where id = p_id for update;
  if not found then
    raise exception 'Mensagem não encontrada.' using errcode = 'P0002';
  end if;

  v_replied := v_reply is not null and v_reply is distinct from v_old.admin_reply;
  if not v_replied and p_status = v_old.status then
    return;
  end if;

  update public.feedback set
    status = p_status,
    admin_reply = case when v_replied then v_reply else admin_reply end,
    replied_by = case when v_replied then v_me else replied_by end,
    replied_at = case when v_replied then now() else replied_at end
  where id = p_id;

  if v_old.user_id <> v_me then
    insert into public.notifications (user_id, type, title, body, link)
    values (
      v_old.user_id,
      'feedback_answer',
      case when v_replied then 'Sua mensagem foi respondida' else 'Sua mensagem foi atualizada' end,
      'Situação: ' || case p_status
        when 'new' then 'Nova'
        when 'in_review' then 'Em análise'
        when 'planned' then 'Planejada'
        when 'done' then 'Concluída'
        else 'Não será feita'
      end,
      '/fale-com-a-gente'
    );
  end if;
end;
$$;

-- 5. Configurações do app --------------------------------------------------------------------------
create table if not exists public.app_settings (
  key text primary key,
  value text not null check (key <> 'support_whatsapp' or value ~ '^[0-9]{10,13}$'),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;
grant select on public.app_settings to authenticated;

drop policy if exists "app_settings: integrantes ativos leem" on public.app_settings;
create policy "app_settings: integrantes ativos leem"
  on public.app_settings for select to authenticated
  using (public.is_active_member());

-- Só as chaves previstas. Valor vazio remove a configuração.
create or replace function public.set_app_setting(p_key text, p_value text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_value text := nullif(btrim(coalesce(p_value, '')), '');
begin
  if not public.has_permission('permissions.manage') then
    raise exception 'Você não tem permissão para mudar as configurações do app.'
      using errcode = '42501';
  end if;
  if p_key is distinct from 'support_whatsapp' then
    raise exception 'Configuração desconhecida.' using errcode = '22023';
  end if;
  if v_value is null then
    delete from public.app_settings where key = p_key;
    return;
  end if;
  if v_value !~ '^[0-9]{10,13}$' then
    raise exception 'Informe o número com DDD, só números (de 10 a 13 dígitos).'
      using errcode = '22023';
  end if;
  insert into public.app_settings (key, value, updated_by, updated_at)
  values (p_key, v_value, (select auth.uid()), now())
  on conflict (key) do update
    set value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
end;
$$;

-- 6. EXECUTE só para usuários logados -------------------------------------------------------------
revoke execute on function public.submit_feedback(public.feedback_kind, text, jsonb) from public, anon;
revoke execute on function public.answer_feedback(uuid, public.feedback_status, text) from public, anon;
revoke execute on function public.set_app_setting(text, text) from public, anon;
grant execute on function public.submit_feedback(public.feedback_kind, text, jsonb) to authenticated;
grant execute on function public.answer_feedback(uuid, public.feedback_status, text) to authenticated;
grant execute on function public.set_app_setting(text, text) to authenticated;
