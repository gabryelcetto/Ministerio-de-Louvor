-- =============================================================================
-- TUTORIAL GUIADO (Fase J): quais tutoriais cada pessoa já viu.
--
-- Uma linha por pessoa e tela: a versão do tutorial que ela viu e se concluiu ou pulou. Quando a
-- versão de uma tela sobe, o app mostra só os passos novos. Não há outro dado aqui.
--
-- Cada pessoa ativa lê, grava e atualiza só as próprias linhas. user_id não tem GRANT de INSERT
-- nem de UPDATE: sempre vale o default auth.uid(). Não há DELETE pela API; "Rever todos" usa a
-- RPC reset_my_tours. Excluir a conta leva as linhas junto (cascade; sem trigger de DELETE).
--
-- Idempotente (o CI reaplica as migrations).
-- =============================================================================

create table if not exists public.tour_progress (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  tour_key text not null check (tour_key ~ '^[a-z][a-z0-9-]{0,39}$'),
  version integer not null check (version >= 1),
  outcome text not null check (outcome in ('completed', 'skipped')),
  updated_at timestamptz not null default now(),
  primary key (user_id, tour_key)
);
comment on table public.tour_progress is 'Tutoriais que cada pessoa já viu (versão e desfecho).';

drop trigger if exists tour_progress_set_updated_at on public.tour_progress;
create trigger tour_progress_set_updated_at
before update on public.tour_progress
for each row execute function public.set_updated_at();

-- GRANT por coluna (regra do projeto). tour_key entra no UPDATE porque o upsert da API reescreve
-- todas as colunas enviadas no ON CONFLICT.
revoke all on public.tour_progress from anon, authenticated;
grant select on public.tour_progress to authenticated;
grant insert (tour_key, version, outcome) on public.tour_progress to authenticated;
grant update (tour_key, version, outcome) on public.tour_progress to authenticated;

alter table public.tour_progress enable row level security;

drop policy if exists "tour_progress: o próprio lê" on public.tour_progress;
drop policy if exists "tour_progress: o próprio insere" on public.tour_progress;
drop policy if exists "tour_progress: o próprio atualiza" on public.tour_progress;

create policy "tour_progress: o próprio lê"
  on public.tour_progress for select to authenticated
  using (user_id = (select auth.uid()) and public.is_active_member());

create policy "tour_progress: o próprio insere"
  on public.tour_progress for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_active_member());

create policy "tour_progress: o próprio atualiza"
  on public.tour_progress for update to authenticated
  using (user_id = (select auth.uid()) and public.is_active_member())
  with check (user_id = (select auth.uid()) and public.is_active_member());

-- "Rever todos": apaga só as linhas de quem chama.
create or replace function public.reset_my_tours()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_active_member() then
    raise exception 'Sua conta não pode fazer isso agora.' using errcode = '42501';
  end if;
  delete from public.tour_progress t where t.user_id = (select auth.uid());
end;
$$;

revoke execute on function public.reset_my_tours() from public, anon;
grant execute on function public.reset_my_tours() to authenticated;
