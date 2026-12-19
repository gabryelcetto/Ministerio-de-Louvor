/**
 * Sugestões de links do YouTube para uma música (ação `links` da Edge Function `song-lookup`).
 * TypeScript puro (sem Deno nem React), usado pela função e pelo app; o `fetch`, a chave, o cache e
 * o limite diário entram por parâmetro, para os testes não tocarem em rede nem em banco.
 *
 * Como funciona:
 * 1. Sem a chave `YOUTUBE_API_KEY` → `{ youtube: null, reason: 'not_configured' }` (o app só mostra
 *    os botões de busca). A chave mora só no segredo da função; nunca vai para o app nem para log.
 * 2. Cache de 7 dias por (título limpo, artista, duração arredondada): acerto não gasta cota nem
 *    conta no limite do usuário. A política de dados do YouTube deixa guardar respostas da API por
 *    até 30 dias; usamos o menor prazo.
 * 3. Limite de 40 buscas novas por pessoa por dia (acerto de cache não conta). Estourou, ou o
 *    YouTube respondeu 403 `quotaExceeded` → `{ youtube: null, reason: 'quota' }`.
 * 4. `search.list` (100 unidades de cota) + `videos.list` (1 unidade, para a duração) → pontuação
 *    pura (`rankSuggestions`) → até 3 sugestões.
 *
 * O endereço consultado é sempre montado aqui, com host fixo. A capa vem de `i.ytimg.com`, montada
 * a partir do ID já validado (nunca copiada da resposta). Mensagens de erro nunca levam a URL (ela
 * tem a chave) nem o texto procurado.
 */
import {
  cleanSongTitle,
  FETCH_TIMEOUT_MS,
  MAX_BYTES,
  readLimited,
  TITLE_MAX,
  UpstreamError,
  USER_AGENT,
  type FetchLike,
} from './song-lookup.ts';

/** Nome do segredo da função (`supabase secrets set YOUTUBE_API_KEY=...`). */
export const YOUTUBE_KEY_NAME = 'YOUTUBE_API_KEY';
/** Quanto tempo uma resposta fica guardada (a migration usa o mesmo número). */
export const CACHE_TTL_DAYS = 7;
/** Buscas novas (sem acerto de cache) por pessoa por dia. */
export const DAILY_SEARCH_CAP = 40;
export const MAX_SUGGESTIONS = 5;
/** Resultados da busca por nome ("Nova música"). */
export const MAX_RESULTS = 8;
export const SEARCH_CANDIDATES = 10;
/** Diferença de duração aceita entre o vídeo e a música (8%). */
export const DURATION_TOLERANCE = 0.08;
/** Abaixo desta pontuação o primeiro resultado não ganha o selo "Mais parecida". */
export const BEST_MATCH_MIN_SCORE = 4;
/** Duração arredondada para múltiplos disto, para versões quase iguais dividirem o cache. */
const DURATION_BUCKET_S = 5;

export interface YoutubeSuggestion {
  videoId: string;
  title: string;
  channel: string;
  durationSec: number;
  /** Montada aqui a partir do ID (`i.ytimg.com`). */
  thumbUrl: string;
  bestMatch: boolean;
}
export type LinksUnavailable = 'not_configured' | 'quota';
export type LinksResponse =
  { youtube: YoutubeSuggestion[] } | { youtube: null; reason: LinksUnavailable };

export interface LinksInput {
  title: string;
  artist: string;
  durationSec?: number | undefined;
}

export interface LinksCache {
  /** Resposta guardada e ainda válida, ou `null`. */
  get: (key: string) => Promise<unknown>;
  put: (key: string, payload: { youtube: YoutubeSuggestion[] }) => Promise<void>;
}

export interface LinksDeps {
  fetch: FetchLike;
  timeoutMs?: number;
  /** Valor de `YOUTUBE_API_KEY`; vazio ou ausente = recurso desligado. */
  apiKey: string | null | undefined;
  cache: LinksCache;
  /** Reserva uma busca nova do dia da pessoa: `false` = limite atingido. */
  takeSearch: () => Promise<boolean>;
}

// ----------------------------------------------------------------------------------------- Texto

/** Minúsculas, sem acento nem pontuação: só palavras separadas por espaço. */
export function normalizeWords(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const wordsOf = (value: string) => normalizeWords(value).split(' ').filter(Boolean);

/** Quanto das palavras de `wanted` aparece em `text` (0 a 1). Palavras de 1 letra não contam. */
function coverage(wanted: string, text: string): number {
  const need = wordsOf(wanted).filter((w) => w.length > 1);
  if (need.length === 0) return 0;
  const have = new Set(wordsOf(text));
  return need.filter((w) => have.has(w)).length / need.length;
}

// ----------------------------------------------------------------------------------------- Cache

/** Texto que identifica a busca (antes do hash): título limpo, artista e duração em blocos de 5 s. */
export function linksCacheText({ title, artist, durationSec }: LinksInput): string {
  const bucket = durationSec ? Math.round(durationSec / DURATION_BUCKET_S) * DURATION_BUCKET_S : 0;
  return `${normalizeWords(cleanSongTitle(title))}|${normalizeWords(artist)}|${bucket}`;
}

/**
 * Chave do cache: `yt1:` + sha-256 do texto acima. O hash evita guardar (e mostrar em qualquer
 * lista) o que a pessoa procurou. `yt1` muda se a pontuação mudar de forma incompatível.
 */
export async function linksCacheKey(input: LinksInput): Promise<string> {
  const bytes = new TextEncoder().encode(linksCacheText(input));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return `yt1:${hex}`;
}

// ------------------------------------------------------------------------------------ Respostas

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

export const thumbUrl = (videoId: string) => `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;

/** "PT4M7S" → 247. Transmissão ao vivo ("P0D") e formato desconhecido → 0. */
export function parseIsoDuration(value: unknown): number {
  const match =
    typeof value === 'string'
      ? /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value)
      : null;
  if (!match) return 0;
  const [, d, h, m, s] = match.map((part) => Number(part ?? 0));
  return (d ?? 0) * 86_400 + (h ?? 0) * 3600 + (m ?? 0) * 60 + (s ?? 0);
}

export interface Candidate {
  videoId: string;
  title: string;
  channel: string;
  durationSec: number;
}

/** IDs de vídeo de uma resposta do `search.list`; `null` = formato inesperado. */
export function parseSearchIds(body: unknown): string[] | null {
  if (!isObject(body) || !Array.isArray(body.items)) return null;
  const ids: string[] = [];
  for (const item of body.items) {
    const id = isObject(item) && isObject(item.id) ? item.id.videoId : null;
    if (typeof id === 'string' && VIDEO_ID.test(id) && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** Vídeos de uma resposta do `videos.list`; descarta o que não tem título ou duração. */
export function parseVideos(body: unknown): Candidate[] | null {
  if (!isObject(body) || !Array.isArray(body.items)) return null;
  const videos: Candidate[] = [];
  for (const item of body.items) {
    if (!isObject(item)) continue;
    const videoId = item.id;
    const snippet = isObject(item.snippet) ? item.snippet : {};
    const details = isObject(item.contentDetails) ? item.contentDetails : {};
    const title = text(snippet.title).slice(0, TITLE_MAX);
    const durationSec = parseIsoDuration(details.duration);
    if (typeof videoId !== 'string' || !VIDEO_ID.test(videoId) || !title || durationSec <= 0) {
      continue;
    }
    videos.push({
      videoId,
      title,
      channel: text(snippet.channelTitle).slice(0, TITLE_MAX),
      durationSec,
    });
  }
  return videos;
}

/** Resposta guardada no cache → sugestões, ou `null` se o formato não for o esperado. */
export function parseCachedSuggestions(
  payload: unknown,
  limit = MAX_SUGGESTIONS,
): YoutubeSuggestion[] | null {
  if (!isObject(payload) || !Array.isArray(payload.youtube)) return null;
  const out: YoutubeSuggestion[] = [];
  for (const item of payload.youtube) {
    if (!isObject(item)) return null;
    const { videoId, title, channel, durationSec, bestMatch } = item;
    if (
      typeof videoId !== 'string' ||
      !VIDEO_ID.test(videoId) ||
      typeof title !== 'string' ||
      typeof channel !== 'string' ||
      typeof durationSec !== 'number' ||
      typeof bestMatch !== 'boolean'
    ) {
      return null;
    }
    out.push({
      videoId,
      title: title.slice(0, TITLE_MAX),
      channel: channel.slice(0, TITLE_MAX),
      durationSec,
      thumbUrl: thumbUrl(videoId),
      bestMatch,
    });
  }
  return out.slice(0, limit);
}

/** 403 por cota (do dia ou por ritmo) ou 429. Outro 403 (chave inválida etc.) é falha comum. */
export function isQuotaError(status: number, body: unknown): boolean {
  if (status === 429) return true;
  if (status !== 403 || !isObject(body) || !isObject(body.error)) return false;
  const reasons = Array.isArray(body.error.errors)
    ? body.error.errors.map((e) => (isObject(e) ? e.reason : null))
    : [];
  return reasons.some((r) =>
    ['quotaExceeded', 'dailyLimitExceeded', 'rateLimitExceeded', 'userRateLimitExceeded'].includes(
      String(r),
    ),
  );
}

// ------------------------------------------------------------------------------------ Pontuação

/** Palavras que indicam outra coisa que não a gravação original. Peso = quanto desce na lista. */
const PENALTIES: { name: string; pattern: RegExp; weight: number }[] = [
  { name: 'cover', pattern: /\bcovers?\b/, weight: 6 },
  { name: 'karaoke', pattern: /\bkaraoke\b/, weight: 6 },
  { name: 'playback', pattern: /\bplay ?back\b/, weight: 5 },
  { name: 'instrumental', pattern: /\binstrumental\b/, weight: 5 },
  { name: 'ao vivo', pattern: /\bao vivo\b|\blive\b/, weight: 2.5 },
];

/** "Banda Oficial", "Banda Official" e "BandaVEVO" (o Vevo vem colado no nome). */
const OFFICIAL_CHANNEL = /\b(official|oficial)\b|vevo$/;

const squash = (value: string) => normalizeWords(value).replace(/ /g, '');

/**
 * Nota de um vídeo para a música procurada (quanto maior, melhor). Pura e sem acaso:
 * - palavras do título da música no título do vídeo (até +4) e poucas palavras batendo (−3);
 * - artista no título ou no canal (+2);
 * - duração dentro de ±8% (+3); até ±16% neutro; além disso −3;
 * - canal "Nome - Topic" (+2) ou oficial/Vevo/igual ao artista (+1,5);
 * - cover, karaokê, playback, instrumental e ao vivo descem (a menos que a pessoa tenha
 *   procurado justamente isso).
 */
export function scoreCandidate(candidate: Candidate, wanted: LinksInput): number {
  const title = normalizeWords(candidate.title);
  const channel = normalizeWords(candidate.channel);
  const asked = normalizeWords(wanted.title);
  let score = 0;

  const titleCoverage = coverage(cleanSongTitle(wanted.title), candidate.title);
  score += 4 * titleCoverage;
  if (titleCoverage < 0.5) score -= 3;

  // Artista no título ou no canal, também quando o canal junta as palavras ("BandaExemploVEVO").
  const artistSquashed = squash(wanted.artist);
  if (
    wanted.artist &&
    (coverage(wanted.artist, `${candidate.title} ${candidate.channel}`) >= 0.5 ||
      (artistSquashed.length >= 3 &&
        squash(`${candidate.title} ${candidate.channel}`).includes(artistSquashed)))
  ) {
    score += 2;
  }

  if (wanted.durationSec && wanted.durationSec > 0 && candidate.durationSec > 0) {
    const diff = Math.abs(candidate.durationSec - wanted.durationSec) / wanted.durationSec;
    if (diff <= DURATION_TOLERANCE) score += 3;
    else if (diff > DURATION_TOLERANCE * 2) score -= 3;
  }

  if (/\s-\s*topic$/i.test(candidate.channel)) score += 2;
  else if (
    OFFICIAL_CHANNEL.test(channel) ||
    (wanted.artist && normalizeWords(wanted.artist) === channel)
  ) {
    score += 1.5;
  }

  for (const { pattern, weight } of PENALTIES) {
    if (pattern.test(title) && !pattern.test(asked)) score -= weight;
  }
  return Math.round(score * 100) / 100;
}

/** Até 3 vídeos, do melhor para o pior (empate: ordem de relevância do YouTube). */
export function rankSuggestions(candidates: Candidate[], wanted: LinksInput): YoutubeSuggestion[] {
  const ranked = candidates
    .map((candidate, index) => ({ candidate, index, score: scoreCandidate(candidate, wanted) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, MAX_SUGGESTIONS);
  return ranked.map(({ candidate, score }, position) => ({
    videoId: candidate.videoId,
    title: candidate.title,
    channel: candidate.channel,
    durationSec: candidate.durationSec,
    thumbUrl: thumbUrl(candidate.videoId),
    bestMatch: position === 0 && score >= BEST_MATCH_MIN_SCORE,
  }));
}

// ------------------------------------------------------------------------------------- Consulta

const API = 'https://www.googleapis.com/youtube/v3';

/** O que vai em `q`: título sem "(Ao Vivo)" etc. e o artista. */
export function searchQuery({ title, artist }: LinksInput): string {
  return `${cleanSongTitle(title)} ${artist}`.trim().slice(0, 200);
}

export function searchUrl(query: string, apiKey: string): string {
  const params = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    videoEmbeddable: 'true',
    maxResults: String(SEARCH_CANDIDATES),
    regionCode: 'BR',
    relevanceLanguage: 'pt',
    fields: 'items(id(videoId))',
    q: query.slice(0, 200),
    key: apiKey,
  });
  return `${API}/search?${params}`;
}

export function videosUrl(ids: string[], apiKey: string): string {
  const params = new URLSearchParams({
    part: 'snippet,contentDetails',
    id: ids.join(','),
    fields: 'items(id,snippet(title,channelTitle),contentDetails(duration))',
    key: apiKey,
  });
  return `${API}/videos?${params}`;
}

/** GET com tempo limite, tamanho limitado e sem redirecionamento. Lê o corpo também nos erros. */
async function youtubeGet(
  deps: LinksDeps,
  url: string,
): Promise<{ status: number; body: unknown; readable: boolean }> {
  let status: number;
  let raw: string;
  try {
    const response = await deps.fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
      redirect: 'error',
      signal: AbortSignal.timeout(deps.timeoutMs ?? FETCH_TIMEOUT_MS),
    });
    status = response.status;
    raw = await readLimited(response, MAX_BYTES.youtube);
  } catch (error) {
    // Nunca `error.message`: pode trazer a URL, e ela leva a chave.
    throw new UpstreamError('youtube', error instanceof Error ? error.name : 'falha');
  }
  try {
    return { status, body: JSON.parse(raw) as unknown, readable: true };
  } catch {
    return { status, body: null, readable: false };
  }
}

const unavailable = (reason: LinksUnavailable): LinksResponse => ({ youtube: null, reason });

/** Falha comum do YouTube (chave inválida, 5xx, resposta fora do formato): vira 502 na função. */
const upstream = (step: string, status: number) =>
  new UpstreamError('youtube', `${step} respondeu ${status}`);

/** `search.list` + `videos.list` (para a duração). */
async function fetchVideos(
  query: string,
  apiKey: string,
  deps: LinksDeps,
): Promise<Candidate[] | 'quota'> {
  const found = await youtubeGet(deps, searchUrl(query, apiKey));
  if (isQuotaError(found.status, found.body)) return 'quota';
  const ids = found.status === 200 ? parseSearchIds(found.body) : null;
  if (!ids) throw upstream('search', found.status);
  if (ids.length === 0) return [];
  const details = await youtubeGet(deps, videosUrl(ids, apiKey));
  if (isQuotaError(details.status, details.body)) return 'quota';
  const videos = details.status === 200 ? parseVideos(details.body) : null;
  if (!videos) throw upstream('videos', details.status);
  return videos;
}

/** Executa uma entrada já validada. Falha de serviço de fora sai como `UpstreamError`. */
export async function runLinks(input: LinksInput, deps: LinksDeps): Promise<LinksResponse> {
  const apiKey = deps.apiKey?.trim();
  if (!apiKey) return unavailable('not_configured');

  const key = await linksCacheKey(input);
  // Cache fora do ar não derruba a busca: segue como se não tivesse acerto.
  const hit = await deps.cache.get(key).then(parseCachedSuggestions, () => null);
  if (hit) return { youtube: hit };

  if (!(await deps.takeSearch())) return unavailable('quota');

  const videos = await fetchVideos(searchQuery(input), apiKey, deps);
  if (videos === 'quota') return unavailable('quota');
  const suggestions = rankSuggestions(videos, input);

  await deps.cache.put(key, { youtube: suggestions }).catch(() => undefined);
  return { youtube: suggestions };
}

// ------------------------------------------------------------------------------- Busca por nome

/** Pedidos que não são a música em si: descem na lista (a menos que a pessoa os tenha pedido). */
const OFF_TOPIC = /\b(covers?|karaoke|play ?back|instrumental|aula|tutorial|como tocar|shorts?)\b/;

/** Mantém a ordem de relevância do YouTube, só empurrando para o fim o que é outra coisa. */
export function rankResults(candidates: Candidate[], query: string): YoutubeSuggestion[] {
  const asked = OFF_TOPIC.test(normalizeWords(query));
  const off = (c: Candidate) => (!asked && OFF_TOPIC.test(normalizeWords(c.title)) ? 1 : 0);
  return candidates
    .map((candidate, index) => ({ candidate, index }))
    .sort((a, b) => off(a.candidate) - off(b.candidate) || a.index - b.index)
    .slice(0, MAX_RESULTS)
    .map(({ candidate }) => ({
      ...candidate,
      thumbUrl: thumbUrl(candidate.videoId),
      bestMatch: false,
    }));
}

/** Chave do cache da busca por nome (mesma ideia de `linksCacheKey`, com outro prefixo). */
export async function searchCacheKey(query: string): Promise<string> {
  const bytes = new TextEncoder().encode(normalizeWords(query));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return `yts1:${hex}`;
}

/** Busca por nome: mesma chave, cache de 7 dias e limite diário das sugestões de link. */
export async function runVideoSearch(query: string, deps: LinksDeps): Promise<LinksResponse> {
  const apiKey = deps.apiKey?.trim();
  if (!apiKey) return unavailable('not_configured');
  const key = await searchCacheKey(query);
  const hit = await deps.cache.get(key).then(
    (payload) => parseCachedSuggestions(payload, MAX_RESULTS),
    () => null,
  );
  if (hit) return { youtube: hit };
  if (!(await deps.takeSearch())) return unavailable('quota');
  const videos = await fetchVideos(query, apiKey, deps);
  if (videos === 'quota') return unavailable('quota');
  const results = rankResults(videos, query);
  await deps.cache.put(key, { youtube: results }).catch(() => undefined);
  return { youtube: results };
}
