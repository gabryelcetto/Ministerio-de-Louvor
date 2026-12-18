/**
 * Cola das Edge Functions da conta (só Deno): valida o JWT, monta o `AccountContext` com os
 * clientes do Supabase e responde. A regra de cada função está em `_shared/account-handlers.ts`.
 * Nunca registre e-mail, senha, código nem IP em log.
 */
import { createClient } from 'npm:@supabase/supabase-js@2.119.1';
import { createAuthClientFactory } from '../_shared/auth-client.ts';
import { deviceFamily, jwtAal, jwtSessionId } from '../_shared/account.ts';
import type { AccountContext, Reply } from '../_shared/account-handlers.ts';
import {
  waitMessage,
  withLoginThrottle,
  WRONG_CURRENT_PASSWORD,
  type Throttled,
} from '../_shared/login-throttle.ts';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const respond = (reply: Reply): Response =>
  new Response(JSON.stringify(reply.body), {
    status: reply.status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
const fail = (status: number, error: string) => respond({ status, body: { error } });

function env(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Variável de ambiente ausente: ${name}`);
  return value;
}

const NO_SESSION = { auth: { persistSession: false, autoRefreshToken: false } };

function throttleReply(result: Throttled): Reply | null {
  switch (result.kind) {
    case 'ok':
      return null;
    case 'blocked':
      return {
        status: 429,
        body: {
          error: waitMessage(result.retryAfterSeconds),
          retryAfterSeconds: result.retryAfterSeconds,
        },
      };
    case 'wrong':
      return { status: 400, body: { ...result.body } };
    case 'unavailable':
      return { status: 503, body: { error: 'Não foi possível conferir agora. Tente de novo.' } };
  }
}

export function serveAccount(
  name: string,
  handle: (body: unknown, ctx: AccountContext) => Promise<Reply>,
): void {
  const authClientFor = createAuthClientFactory({
    createClient: (url, key, options) => createClient(url, key, options),
    getEnv: (key) => Deno.env.get(key),
    warn: (message) => console.warn(`${name}:`, message),
  });

  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
    if (req.method !== 'POST') return fail(405, 'Método não permitido.');
    try {
      const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
      if (!token) return fail(401, 'Faça login para continuar.');

      const url = env('SUPABASE_URL');
      const anonKey = env('SUPABASE_ANON_KEY');
      const asUser = createClient(url, anonKey, {
        global: { headers: { Authorization: `Bearer ${token}` } },
        ...NO_SESSION,
      });
      const { data, error } = await asUser.auth.getUser(token);
      const user = data.user;
      if (error || !user) return fail(401, 'Sua sessão expirou. Entre de novo.');
      // Conta desativada não mexe em nada, mesmo com um token que ainda não venceu.
      const { data: profile } = await asUser
        .from('profiles')
        .select('status, must_change_password')
        .eq('id', user.id)
        .single();
      if (!profile || profile.status !== 'active' || profile.must_change_password) {
        return fail(403, 'Conta sem acesso. Fale com um administrador.');
      }

      let body: unknown;
      try {
        body = await req.json();
      } catch {
        return fail(400, 'Dados inválidos.');
      }

      const admin = createClient(url, env('SUPABASE_SERVICE_ROLE_KEY'), NO_SESSION);
      const device = deviceFamily(req.headers.get('User-Agent'));
      const aal = jwtAal(token);
      const hasFactor = (user.factors ?? []).some((f) => f.status === 'verified');
      const warn = (step: string, failure: { code?: string } | null) => {
        if (failure) console.error(`${name}: ${step}`, failure.code);
      };

      const ctx: AccountContext = {
        userId: user.id,
        email: user.email ?? '',
        aal,
        stepUpNeeded: hasFactor && aal !== 'aal2',
        userRpc: async (fn, args) => {
          const result = await asUser.rpc(fn, args);
          return { data: result.data, error: result.error };
        },
        adminRpc: async (fn, args) => {
          const result = await admin.rpc(fn, args);
          warn(fn, result.error);
          return { error: result.error };
        },
        checkPassword: async (password) => {
          const checker = authClientFor(url, anonKey, req);
          const result = await withLoginThrottle(
            admin,
            `cp:${user.id}`,
            WRONG_CURRENT_PASSWORD,
            async () => {
              const attempt = await checker.auth.signInWithPassword({
                email: user.email ?? '',
                password,
              });
              return attempt.error ? { code: attempt.error.code } : null;
            },
          );
          return throttleReply(result);
        },
        useRecoveryCode: async (hash) => {
          const result = await withLoginThrottle(
            admin,
            `mfa:${user.id}`,
            'Código incorreto.',
            async () => {
              const used = await admin
                .from('recovery_codes')
                .update({ used_at: new Date().toISOString() })
                .eq('user_id', user.id)
                .eq('code_hash', hash)
                .is('used_at', null)
                .select('id');
              if (used.error) return { code: used.error.code };
              return used.data.length > 0 ? null : { code: 'invalid_credentials' };
            },
          );
          return throttleReply(result);
        },
        replaceRecoveryCodes: async (hashes) => {
          const removed = await admin.from('recovery_codes').delete().eq('user_id', user.id);
          warn('apagar códigos', removed.error);
          if (removed.error || hashes.length === 0) return !removed.error;
          const added = await admin
            .from('recovery_codes')
            .insert(hashes.map((code_hash) => ({ user_id: user.id, code_hash })));
          warn('gravar códigos', added.error);
          return !added.error;
        },
        removeSecondFactor: async () => {
          for (const factor of user.factors ?? []) {
            const removed = await admin.auth.admin.mfa.deleteFactor({
              id: factor.id,
              userId: user.id,
            });
            if (removed.error) {
              warn('remover 2FA', removed.error);
              return false;
            }
          }
          return true;
        },
        updateUser: async (id, attributes) => {
          const result = await admin.auth.admin.updateUserById(id, attributes);
          warn('updateUserById', result.error);
          return { error: result.error };
        },
        signOut: async (scope) => {
          const result = await admin.auth.admin.signOut(token, scope);
          warn('signOut', result.error);
          return !result.error;
        },
        grantReauth: async () => {
          const result = await admin.from('reauth_grants').upsert({
            user_id: user.id,
            session_id: jwtSessionId(token),
            expires_at: new Date(Date.now() + 2 * 60_000).toISOString(),
          });
          warn('reauth_grants', result.error);
          return !result.error;
        },
        removeAvatar: async () => {
          const result = await admin.storage
            .from('avatars')
            .remove([`${user.id}/avatar.webp`, `${user.id}/avatar.jpg`]);
          warn('apagar foto', result.error ? {} : null);
        },
        addDataRequest: async (kind) => {
          const result = await admin.from('data_requests').insert({ user_id: user.id, kind });
          warn('data_requests', result.error);
        },
        recordEvent: async (userId, kind) => {
          const result = await admin
            .from('auth_events')
            .insert({ user_id: userId, kind, ...device });
          warn('auth_events', result.error);
        },
        audit: async (action, targetId) => {
          const result = await admin
            .from('audit_logs')
            .insert({ actor_id: user.id, action, entity: 'profiles', entity_id: targetId });
          warn('audit_logs', result.error);
        },
        randomSecret: () => crypto.randomUUID().replaceAll('-', ''),
      };

      return respond(await handle(body, ctx));
    } catch (error) {
      console.error(
        `${name}: erro inesperado`,
        error instanceof Error ? error.name : 'desconhecido',
      );
      return fail(500, 'Não foi possível concluir. Tente de novo.');
    }
  });
}
