/**
 * Edge Function `song-lookup`: busca músicas por nome ou link e sugere a letra (Nova música).
 * Existe para o navegador não falar direto com os serviços de fora (o Deezer bloqueia por CORS).
 *
 * 1. Exige JWT válido (auth.getUser) — sem login, 401.
 * 2. Confere `has_permission('songs.manage')` chamando o banco COMO ESSE USUÁRIO — sem permissão
 *    (ou conta inativa), 403. Não usa a service role.
 * 3. Valida a entrada e consulta só hosts fixos (_shared/song-lookup.ts). Falha de fora → 502.
 *
 * Nunca registre em log o que foi procurado.
 *
 * Deploy: `npx supabase functions deploy song-lookup` (ver README).
 */
import { createClient } from 'npm:@supabase/supabase-js@2.119.1';
import {
  INVALID_INPUT,
  LOOKUP_FAILED,
  parseLookupInput,
  runLookup,
  UpstreamError,
} from '../_shared/song-lookup.ts';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

/** Corpo maior que isto não é um pedido do app. */
const MAX_BODY_CHARS = 4096;

function json(status: number, body: unknown): Response {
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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return fail(405, 'Método não permitido.');

  try {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
    if (!token) return fail(401, 'Faça login para buscar músicas.');

    const asUser = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } = await asUser.auth.getUser(token);
    if (userError || !userData.user) return fail(401, 'Sua sessão expirou. Entre de novo.');

    const { data: allowed, error } = await asUser.rpc('has_permission', { p: 'songs.manage' });
    if (error) {
      console.error('song-lookup: has_permission falhou', error.code);
      return fail(500, LOOKUP_FAILED);
    }
    if (allowed !== true) return fail(403, 'Você não tem permissão para cadastrar músicas.');

    let body: unknown;
    try {
      const raw = await req.text();
      if (raw.length > MAX_BODY_CHARS) return fail(400, INVALID_INPUT);
      body = JSON.parse(raw);
    } catch {
      return fail(400, INVALID_INPUT);
    }
    const parsed = parseLookupInput(body);
    if (!parsed.ok) return fail(400, parsed.error);

    return json(200, await runLookup(parsed.value, { fetch }));
  } catch (error) {
    if (error instanceof UpstreamError) {
      // A mensagem traz só o serviço e o motivo, nunca o texto procurado.
      console.error('song-lookup:', error.message);
      return fail(502, LOOKUP_FAILED);
    }
    console.error(
      'song-lookup: erro inesperado',
      error instanceof Error ? error.name : 'desconhecido',
    );
    return fail(500, LOOKUP_FAILED);
  }
});
