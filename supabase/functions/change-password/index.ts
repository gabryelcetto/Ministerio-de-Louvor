/**
 * Edge Function `change-password`: troca a senha e libera a conta NUMA operação (pendência 30).
 *
 * Ordem de segurança:
 * 1. Valida o JWT de quem chamou — sem login, 401.
 * 2. Lê o próprio perfil COMO O USUÁRIO (RLS): troca obrigatória (primeiro acesso / senha
 *    redefinida) ou troca normal. Provisória vencida (7 dias) → 403 com a explicação.
 * 3. Troca normal: confere a senha atual (login com e-mail + senha atual num cliente à parte),
 *    com o mesmo limite de tentativas do login (chave "cp:<id>").
 * 4. Só então a service role troca a senha no Auth e chama finish_password_change(), que só ela
 *    executa (o usuário não consegue se liberar sem trocar a senha de verdade).
 */
import { createClient } from 'npm:@supabase/supabase-js@2.119.1';
import { deviceFamily, jwtAal } from '../_shared/account.ts';
import { adminMfaProblem, MFA_CONFIRM } from '../_shared/mfa.ts';
import { createAuthClientFactory } from '../_shared/auth-client.ts';
import {
  changeRequirement,
  EXPIRED_MESSAGE,
  parseChangePasswordInput,
} from '../_shared/change-password.ts';
import {
  waitMessage,
  withLoginThrottle,
  WRONG_CURRENT_PASSWORD,
} from '../_shared/login-throttle.ts';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(
  status: number,
  body: { ok: true } | { error: string; retryAfterSeconds?: number },
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
const fail = (status: number, error: string) => json(status, { error });

function env(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Variável de ambiente ausente: ${name}`);
  return value;
}

const authClientFor = createAuthClientFactory({
  createClient: (url, key, options) => createClient(url, key, options),
  getEnv: (name) => Deno.env.get(name),
  warn: (message) => console.warn('change-password:', message),
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return fail(405, 'Método não permitido.');

  try {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
    if (!token) return fail(401, 'Faça login para trocar a senha.');

    const url = env('SUPABASE_URL');
    const anonKey = env('SUPABASE_ANON_KEY');
    const asUser = createClient(url, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } = await asUser.auth.getUser(token);
    const user = userData.user;
    if (userError || !user) return fail(401, 'Sua sessão expirou. Entre de novo.');

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return fail(400, 'Dados inválidos.');
    }
    const parsed = parseChangePasswordInput(body);
    if (!parsed.ok) return fail(400, parsed.error);
    const { password, currentPassword } = parsed.value;

    // O próprio perfil, lido como o usuário (o RLS deixa cada um ler o seu, mesmo bloqueado).
    const { data: profile, error: profileError } = await asUser
      .from('profiles')
      .select('must_change_password, temp_password_expires_at')
      .eq('id', user.id)
      .single();
    if (profileError || !profile) return fail(403, 'Conta sem acesso. Fale com um administrador.');

    const requirement = changeRequirement(
      profile as { must_change_password: boolean; temp_password_expires_at: string | null },
    );
    if (requirement === 'expired') return fail(403, EXPIRED_MESSAGE);

    const aal = jwtAal(token);
    const hasFactor = (user.factors ?? []).some((f) => f.status === 'verified');
    // Quem tem 2FA confirma o código antes (a tela já pede na entrada).
    if (hasFactor && aal !== 'aal2') return fail(403, MFA_CONFIRM);
    // Só na troca voluntária: no primeiro acesso a pessoa ainda não consegue cadastrar o 2FA
    // (a tela de senha vem antes do app), e exigir ali trancaria a conta.
    if (requirement === 'needs-current') {
      const missing = await adminMfaProblem(asUser, user.id, { aal, hasFactor });
      if (missing) return fail(403, missing);
    }

    const admin = createClient(url, env('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    if (requirement === 'needs-current') {
      if (!currentPassword) return fail(400, 'Informe a senha atual.');
      const email = user.email;
      if (!email) return fail(400, 'Conta sem e-mail. Fale com um administrador.');
      // Cliente à parte: confere a senha atual sem mexer na sessão de quem chamou. Repassa o IP
      // real da pessoa ao Auth, como o login (ver _shared/auth-client.ts).
      const checker = authClientFor(url, anonKey, req);
      const check = await withLoginThrottle(
        admin,
        `cp:${user.id}`,
        WRONG_CURRENT_PASSWORD,
        async () => {
          const { error } = await checker.auth.signInWithPassword({
            email,
            password: currentPassword,
          });
          return error ? { code: error.code } : null;
        },
      );
      if (check.kind === 'blocked') {
        return json(429, {
          error: waitMessage(check.retryAfterSeconds),
          retryAfterSeconds: check.retryAfterSeconds,
        });
      }
      if (check.kind === 'wrong') return json(400, check.body);
      if (check.kind === 'unavailable') {
        console.error('change-password:', check.reason);
        return fail(503, 'Não foi possível conferir a senha atual. Tente de novo.');
      }
    }
    const { error: updateError } = await admin.auth.admin.updateUserById(user.id, { password });
    if (updateError) {
      if (
        updateError.code === 'same_password' ||
        /different from the old password/i.test(updateError.message)
      ) {
        return fail(400, 'A nova senha precisa ser diferente da atual.');
      }
      console.error('change-password: updateUserById', updateError.code, updateError.message);
      return fail(500, 'Não foi possível trocar a senha. Tente de novo.');
    }

    const { error: finishError } = await admin.rpc('finish_password_change', {
      p_user_id: user.id,
    });
    if (finishError) {
      console.error(
        'change-password: finish_password_change',
        finishError.code,
        finishError.message,
      );
      return fail(500, 'A senha foi trocada, mas não foi possível liberar a conta. Tente de novo.');
    }
    const recorded = await admin.from('auth_events').insert({
      user_id: user.id,
      kind: 'senha',
      ...deviceFamily(req.headers.get('User-Agent')),
    });
    if (recorded.error) console.warn('change-password: auth_events', recorded.error.code);
    return json(200, { ok: true });
  } catch (error) {
    console.error(
      'change-password: erro inesperado',
      error instanceof Error ? error.message : error,
    );
    return fail(500, 'Não foi possível trocar a senha. Tente de novo.');
  }
});
