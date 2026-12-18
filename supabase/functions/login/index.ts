/**
 * Edge Function `login`: o login do app passa por aqui para o limite de tentativas ser decidido
 * no servidor. Sem JWT (a pessoa ainda não entrou); a proteção é o próprio limite.
 *
 * 1. Valida a entrada e calcula a chave (sha256 do e-mail).
 * 2. `login_gate` (service role): bloqueado → 429, sem chamar o Auth.
 * 3. signInWithPassword num cliente do Auth criado por requisição, repassando o IP real da pessoa
 *    (`cf-connecting-ip`) quando o segredo AUTH_SECRET_KEY existe; sem ele, cliente anônimo como
 *    antes. Certo → devolve os tokens; senha errada → conta; outra falha do Auth → 503, sem contar.
 *
 * E-mail inexistente passa pelo mesmo caminho e recebe as mesmas respostas. Nunca registre e-mail,
 * senha nem IP em log.
 */
import { createClient } from 'npm:@supabase/supabase-js@2.119.1';
import { deviceFamily } from '../_shared/account.ts';
import { createAuthClientFactory } from '../_shared/auth-client.ts';
import {
  loginKey,
  LOGIN_UNAVAILABLE,
  parseLoginInput,
  waitMessage,
  withLoginThrottle,
  WRONG_LOGIN,
} from '../_shared/login-throttle.ts';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extra,
    },
  });
}
const fail = (status: number, error: string) => json(status, { error });

function env(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Variável de ambiente ausente: ${name}`);
  return value;
}

const NO_SESSION = { auth: { persistSession: false, autoRefreshToken: false } };

const authClientFor = createAuthClientFactory({
  createClient: (url, key, options) => createClient(url, key, options),
  getEnv: (name) => Deno.env.get(name),
  warn: (message) => console.warn('login:', message),
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return fail(405, 'Método não permitido.');

  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return fail(400, 'Dados inválidos.');
    }
    const parsed = parseLoginInput(body);
    if (!parsed.ok) return fail(400, parsed.error);
    const { email, password } = parsed.value;

    const url = env('SUPABASE_URL');
    const admin = createClient(url, env('SUPABASE_SERVICE_ROLE_KEY'), NO_SESSION);
    const auth = authClientFor(url, env('SUPABASE_ANON_KEY'), req);

    let tokens: { access_token: string; refresh_token: string } | null = null;
    let userId: string | null = null;
    const result = await withLoginThrottle(admin, await loginKey(email), WRONG_LOGIN, async () => {
      const { data, error } = await auth.auth.signInWithPassword({ email, password });
      if (error) return { code: error.code };
      userId = data.session.user.id;
      tokens = {
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
      };
      return null;
    });

    switch (result.kind) {
      case 'ok': {
        // Acesso recente (sem IP, só a família do navegador e do sistema). Falhar aqui nunca
        // impede a pessoa de entrar.
        const recorded = await admin.from('auth_events').insert({
          user_id: userId,
          kind: 'login',
          ...deviceFamily(req.headers.get('User-Agent')),
        });
        if (recorded.error) console.warn('login: auth_events', recorded.error.code);
        return json(200, tokens);
      }
      case 'blocked':
        return json(
          429,
          {
            error: waitMessage(result.retryAfterSeconds),
            retryAfterSeconds: result.retryAfterSeconds,
          },
          { 'Retry-After': String(result.retryAfterSeconds) },
        );
      case 'wrong':
        return json(401, result.body);
      case 'unavailable':
        console.error('login:', result.reason);
        return fail(503, LOGIN_UNAVAILABLE);
    }
  } catch (error) {
    console.error('login: erro inesperado', error instanceof Error ? error.name : 'desconhecido');
    return fail(503, LOGIN_UNAVAILABLE);
  }
});
