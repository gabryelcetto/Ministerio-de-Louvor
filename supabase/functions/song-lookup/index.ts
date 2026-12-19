/**
 * Edge Function `song-lookup`: busca vídeos do YouTube, lê um link colado e sugere a letra.
 * Existe para a chave do YouTube ficar no servidor e o navegador não falar direto com a API.
 *
 * 1. Exige JWT válido (auth.getUser) — sem login, 401.
 * 2. Confere `has_permission('songs.manage')` chamando o banco COMO ESSE USUÁRIO — sem permissão
 *    (ou conta inativa), 403. Não usa a service role.
 * 3. Valida a entrada e consulta só hosts fixos (_shared/song-lookup.ts). Falha de fora → 502.
 *
 * As ações `videos` e `links` (_shared/youtube-links.ts) são as únicas que usam a service role:
 * só para as RPCs `lookup_cache_*` e `lookup_usage_take`, que nem o app nem o `anon` executam. O
 * `user_id` do limite diário vem do JWT já validado, nunca do corpo do pedido. A chave do YouTube
 * é o segredo `YOUTUBE_API_KEY`; sem ela a ação responde `reason: 'not_configured'`.
 *
 * Nunca registre em log o que foi procurado (nem a chave, nem a URL do YouTube, que a leva).
 *
 * Deploy: `npx supabase functions deploy song-lookup` (ver README).
 */
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.119.1';
import {
  INVALID_INPUT,
  LOOKUP_FAILED,
  parseLookupInput,
  runLookup,
  UpstreamError,
} from '../_shared/song-lookup.ts';
import {
  DAILY_SEARCH_CAP,
  runLinks,
  runVideoSearch,
  YOUTUBE_KEY_NAME,
  type LinksDeps,
} from '../_shared/youtube-links.ts';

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

const NO_SESSION = { auth: { persistSession: false, autoRefreshToken: false } };

/**
 * Cache e limite diário da ação `links`, pelas RPCs só da service role. O cliente é criado na
 * primeira vez que algum dos dois é usado (sem a chave do YouTube, nenhum é).
 */
function linksDeps(userId: string): LinksDeps {
  let admin: SupabaseClient | null = null;
  const db = () =>
    (admin ??= createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), NO_SESSION));
  return {
    fetch,
    apiKey: Deno.env.get(YOUTUBE_KEY_NAME),
    cache: {
      async get(key) {
        const { data, error } = await db().rpc('lookup_cache_get', { p_key: key });
        if (error) throw new Error('cache');
        return data;
      },
      async put(key, payload) {
        const { error } = await db().rpc('lookup_cache_put', { p_key: key, p_payload: payload });
        if (error) throw new Error('cache');
      },
    },
    async takeSearch() {
      const { data, error } = await db().rpc('lookup_usage_take', {
        p_user: userId,
        p_cap: DAILY_SEARCH_CAP,
      });
      // Sem saber quantas buscas a pessoa já fez, não gasta a cota do projeto: falha.
      if (error) throw new Error('limite');
      return data === true;
    },
  };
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

    if (parsed.value.action === 'links') {
      return json(200, await runLinks(parsed.value, linksDeps(userData.user.id)));
    }
    if (parsed.value.action === 'videos') {
      return json(200, await runVideoSearch(parsed.value.q, linksDeps(userData.user.id)));
    }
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
