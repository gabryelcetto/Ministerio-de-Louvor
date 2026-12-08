-- =============================================================================
-- Avisos no celular: teto de aparelhos por conta (auditoria de custos, 08/12/2026).
--
-- save_push_subscription não tinha limite: uma conta podia registrar milhares de endereços, e cada
-- notificação dela faria a função send-push chamar todos (linhas no banco e tempo de função sem
-- teto). Agora ficam o aparelho que acabou de ativar e os 9 mais recentes; os mais antigos saem.
--
-- O número é o mesmo de MAX_PUSH_DEVICES em supabase/functions/_shared/push.ts (um teste compara).
-- Idempotente: só troca o corpo da função; assinatura e privilégios continuam os mesmos.
-- =============================================================================

create or replace function public.save_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_active_member() then
    raise exception 'Entre com uma conta ativa para receber avisos.' using errcode = '42501';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values ((select auth.uid()), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        user_agent = excluded.user_agent, created_at = now();

  -- Teto por conta: este aparelho + os 9 mais recentes.
  delete from public.push_subscriptions s
  where s.user_id = (select auth.uid())
    and s.endpoint <> p_endpoint
    and s.id not in (
      select k.id
      from public.push_subscriptions k
      where k.user_id = (select auth.uid())
        and k.endpoint <> p_endpoint
      order by k.created_at desc, k.id desc
      limit 9
    );
end;
$$;
revoke execute on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;
