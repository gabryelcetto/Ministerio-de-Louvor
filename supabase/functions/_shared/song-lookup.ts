/**
 * Busca de músicas por nome ou link e letra sugerida: validação, endereços fixos dos serviços,
 * limpeza de títulos e leitura das respostas. TypeScript puro (sem Deno nem React), usado pela
 * Edge Function `song-lookup` e pelo app; o `fetch` é injetado para os testes.
 *
 * Serviços: Deezer (nomes e capas), LRCLIB (letras) e oEmbed do YouTube e do Spotify (título de um
 * link). Todos gratuitos e sem chave. O endereço consultado é sempre montado aqui, com host fixo:
 * a URL que a pessoa colou nunca é buscada. Nada do texto procurado vai para log.
 */

/** Desliga só a busca de letra (app e função) mudando para `false`. */
export const LYRICS_LOOKUP_ENABLED: boolean = true;

export const QUERY_MIN = 2;
export const QUERY_MAX = 100;
export const URL_MAX = 2000;
export const TITLE_MAX = 200;
export const LYRICS_MAX = 20_000;
export const SEARCH_LIMIT = 8;
export const FETCH_TIMEOUT_MS = 5000;
export const USER_AGENT = 'Louvor-ADVOP/1.0 (github.com/gabryelcetto/Ministerio-de-Louvor)';

/** Limite de leitura de cada resposta. A busca do LRCLIB traz 20 letras (~150 KB). */
export const MAX_BYTES = {
  deezer: 256 * 1024,
  oembed: 64 * 1024,
  lrclib: 1024 * 1024,
  youtube: 256 * 1024,
};

/** Diferença de duração aceita entre a música escolhida e a letra encontrada. */
const DURATION_TOLERANCE_S = 3;

export const INVALID_INPUT = 'Dados inválidos.';
export const INVALID_QUERY = `Digite de ${QUERY_MIN} a ${QUERY_MAX} caracteres.`;
export const UNSUPPORTED_LINK =
  'Esse link não é do YouTube, do Spotify nem do Deezer. Digite o nome da música.';
export const LOOKUP_FAILED = 'A busca está indisponível agora.';

export interface SongSearchResult {
  title: string;
  artist: string;
  album: string;
  coverUrl: string;
  durationSec: number;
  deezerId: number;
  /** Montada aqui a partir do ID (nunca copiada da resposta do Deezer). */
  deezerUrl: string;
}
export interface SearchResponse {
  results: SongSearchResult[];
}
export type LinkResponse = { platform: LinkProvider } & (
  { titleGuess: string; artistGuess: string } | { unreadable: true }
);
export type LyricsResponse = { found: true; lyrics: string } | { found: false };

export type LinkProvider = 'youtube' | 'spotify' | 'deezer';
export interface SupportedLink {
  provider: LinkProvider;
  /** `null`: o host é aceito, mas o endereço não aponta para uma música (ex.: canal, playlist). */
  id: string | null;
}

export type LookupInput =
  | { action: 'search'; q: string }
  | { action: 'link'; link: SupportedLink }
  | { action: 'lyrics'; title: string; artist: string; durationSec?: number }
  | { action: 'links'; title: string; artist: string; durationSec?: number };

/** As ações que só consultam serviços de fora (`links` também usa o banco: _shared/youtube-links.ts). */
export type PlainLookupInput = Exclude<LookupInput, { action: 'links' }>;

export type LookupParse = { ok: true; value: LookupInput } | { ok: false; error: string };

// ------------------------------------------------------------------------------------------ Links

const HOSTS: Record<string, LinkProvider> = {
  'youtube.com': 'youtube',
  'www.youtube.com': 'youtube',
  'm.youtube.com': 'youtube',
  'music.youtube.com': 'youtube',
  'youtu.be': 'youtube',
  'open.spotify.com': 'spotify',
  'www.deezer.com': 'deezer',
  'deezer.com': 'deezer',
};

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

function youtubeId(url: URL): string | null {
  const [first, second] = url.pathname.split('/').filter(Boolean);
  let id: string | null | undefined = null;
  if (url.hostname === 'youtu.be') id = first;
  else if (first === 'watch') id = url.searchParams.get('v');
  else if (first === 'shorts' || first === 'live' || first === 'embed') id = second;
  return id && YOUTUBE_ID.test(id) ? id : null;
}

/** `/track/ID`, com ou sem o idioma na frente (`/intl-pt/track/ID`, `/br/track/ID`). */
function trackId(url: URL, locale: RegExp, id: RegExp): string | null {
  const segments = url.pathname.split('/').filter(Boolean);
  if (segments[0] && locale.test(segments[0])) segments.shift();
  const [kind, value] = segments;
  return kind === 'track' && value && id.test(value) ? value : null;
}

/**
 * Só `https` e só os hosts exatos da lista, sem usuário/senha nem porta. `null` = link recusado.
 */
export function parseSupportedLink(raw: string): SupportedLink | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  const provider = Object.hasOwn(HOSTS, url.hostname) ? HOSTS[url.hostname] : undefined;
  if (!provider) return null;
  const id =
    provider === 'youtube'
      ? youtubeId(url)
      : provider === 'spotify'
        ? trackId(url, /^intl-[a-z]{2}$/i, /^[A-Za-z0-9]{22}$/)
        : trackId(url, /^[a-z]{2}$/i, /^\d{1,15}$/);
  return { provider, id };
}

/** Endereço consultado para um link, sempre num host fixo. */
export function linkLookupUrl(provider: LinkProvider, id: string): string {
  switch (provider) {
    case 'youtube': {
      const video = encodeURIComponent(`https://www.youtube.com/watch?v=${id}`);
      return `https://www.youtube.com/oembed?url=${video}&format=json`;
    }
    case 'spotify': {
      const track = encodeURIComponent(`https://open.spotify.com/track/${id}`);
      return `https://open.spotify.com/oembed?url=${track}`;
    }
    case 'deezer':
      return `https://api.deezer.com/track/${encodeURIComponent(id)}`;
  }
}

// --------------------------------------------------------------------------------------- Entrada

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export function parseLookupInput(raw: unknown): LookupParse {
  const fail = (error: string): LookupParse => ({ ok: false, error });
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail(INVALID_INPUT);
  const body = raw as Record<string, unknown>;
  switch (body.action) {
    case 'search': {
      const q = text(body.q);
      if (q.length < QUERY_MIN || q.length > QUERY_MAX) return fail(INVALID_QUERY);
      return { ok: true, value: { action: 'search', q } };
    }
    case 'link': {
      const url = text(body.url);
      const link = url.length <= URL_MAX ? parseSupportedLink(url) : null;
      if (!link) return fail(UNSUPPORTED_LINK);
      return { ok: true, value: { action: 'link', link } };
    }
    case 'lyrics':
    case 'links': {
      const title = text(body.title);
      const artist = text(body.artist);
      if (!title || title.length > TITLE_MAX || artist.length > TITLE_MAX) {
        return fail(INVALID_INPUT);
      }
      const seconds = body.durationSec;
      const durationSec =
        typeof seconds === 'number' && seconds >= 1 && seconds <= 36_000
          ? Math.round(seconds)
          : undefined;
      return { ok: true, value: { action: body.action, title, artist, durationSec } };
    }
    default:
      return fail(INVALID_INPUT);
  }
}

// ---------------------------------------------------------------------------- Limpeza de títulos

const plain = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** Dentro de parênteses/colchetes: se tiver uma destas palavras, o grupo todo sai. */
const NOISE_IN_BRACKETS =
  /\b(clipe|videoclipe|oficial|official|video|lyrics?|letra|ao vivo|live|audio|hd|4k|remaster(ed|izado)?|visualizer|playback|legendado|acustico|mv|dvd)\b|^(feat\b|ft\.|part\.|featuring\b|participacao\b)/;

/** Um pedaço solto ("| Clipe Oficial") sai se só tiver estas palavras e ao menos uma "forte". */
const STRONG_NOISE = new Set(
  'clipe videoclipe oficial official video lyric lyrics audio live hd 4k remaster remastered remasterizado visualizer playback legendado acustico dvd'.split(
    ' ',
  ),
);
const WEAK_NOISE = new Set('ao vivo music com letra full versao version mv'.split(' '));

function isNoise(segment: string): boolean {
  const words = plain(segment)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (words.length === 0) return true;
  if (words.join(' ') === 'ao vivo') return true;
  return (
    words.every((w) => STRONG_NOISE.has(w) || WEAK_NOISE.has(w)) &&
    words.some((w) => STRONG_NOISE.has(w))
  );
}

/** Complemento sem parênteses no fim ("Grande é o Senhor Lyric Video"). */
const TRAILING_NOISE =
  /\s+(?:(?:official|oficial)\s+(?:(?:music|lyrics?)\s+)?(?:video|v[íi]deo|audio|[áa]udio)|lyrics?\s+video|(?:clipe|video|v[íi]deo|audio|[áa]udio)\s+(?:oficial|official)|ao\s+vivo)$/iu;

/** Título em pedaços ("Artista - Música | Clipe Oficial" → ["Artista", "Música"]). */
function titleSegments(raw: string): string[] {
  const unbracketed = raw.replace(
    /\(([^()]*)\)|\[([^[\]]*)\]|\{([^{}]*)\}|【([^【】]*)】/gu,
    (group, a?: string, b?: string, c?: string, d?: string) =>
      NOISE_IN_BRACKETS.test(plain(a ?? b ?? c ?? d ?? '').trim()) ? ' ' : group,
  );
  return unbracketed
    .replace(/\s+/g, ' ')
    .split(/\s+(?:-|–|—|\/\/)\s+|\s*\|\s*/u)
    .map((segment) => {
      let out = segment.trim();
      while (TRAILING_NOISE.test(out)) out = out.replace(TRAILING_NOISE, '').trim();
      return out.replace(/^["“”']+|["“”']+$/gu, '').trim();
    })
    .filter((segment) => !isNoise(segment));
}

/** Título sem "(Clipe Oficial)", "(Ao Vivo)", "[Official Video]", "Lyric Video" etc. */
export function cleanSongTitle(raw: string): string {
  return titleSegments(raw).join(' - ') || raw.trim();
}

function cleanChannel(name: string): string {
  return name
    .replace(/\s*-\s*topic$/i, '')
    .replace(/vevo$/i, '')
    .replace(/\s+(oficial|official)$/i, '')
    .trim();
}

const compact = (value: string) => plain(value).replace(/[^a-z0-9]/g, '');

function sameName(a: string, b: string): boolean {
  const x = compact(a);
  const y = compact(b);
  return x.length >= 3 && y.length >= 3 && (x.includes(y) || y.includes(x));
}

/**
 * Título e canal de um vídeo → música e artista. Canal "Nome - Topic" já é o artista. Senão,
 * "Artista - Música", salvo quando é o último pedaço que bate com o canal ("Música - Artista").
 */
export function guessFromVideo(title: string, channel: string) {
  const segments = titleSegments(title);
  const artist = cleanChannel(channel);
  const [first, second] = segments;
  if (/\s-\s*topic$/i.test(channel)) {
    return { titleGuess: segments.join(' - ') || title.trim(), artistGuess: artist };
  }
  if (!first || !second) return { titleGuess: first ?? title.trim(), artistGuess: artist };
  const last = segments[segments.length - 1] as string;
  if (sameName(last, artist) && !sameName(first, artist)) {
    return { titleGuess: first, artistGuess: last };
  }
  return { titleGuess: second, artistGuess: first };
}

// ------------------------------------------------------------------------------------- Respostas

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

function coverUrl(value: unknown): string {
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' && url.hostname.endsWith('.dzcdn.net') ? url.href : '';
  } catch {
    return '';
  }
}

/** `null` = o Deezer falhou (ele responde 200 com `{ error }`). */
export function parseDeezerSearch(body: unknown): SongSearchResult[] | null {
  if (!isObject(body) || body.error || !Array.isArray(body.data)) return null;
  const results: SongSearchResult[] = [];
  for (const item of body.data) {
    if (!isObject(item)) continue;
    const title = text(item.title).slice(0, TITLE_MAX);
    const artist = isObject(item.artist) ? text(item.artist.name).slice(0, TITLE_MAX) : '';
    const deezerId = item.id;
    if (!title || !artist) continue;
    if (typeof deezerId !== 'number' || !Number.isSafeInteger(deezerId) || deezerId <= 0) continue;
    const album = isObject(item.album) ? item.album : {};
    results.push({
      title,
      artist,
      album: text(album.title).slice(0, TITLE_MAX),
      coverUrl: coverUrl(album.cover_small),
      durationSec: Math.max(0, Math.round(Number(item.duration) || 0)),
      deezerId,
      deezerUrl: `https://www.deezer.com/track/${deezerId}`,
    });
  }
  return results.slice(0, SEARCH_LIMIT);
}

/** Letra simples de um registro do LRCLIB (nunca a sincronizada); `null` se instrumental/vazia. */
export function plainLyricsOf(record: unknown): string | null {
  if (!isObject(record) || record.instrumental === true) return null;
  const lyrics = typeof record.plainLyrics === 'string' ? record.plainLyrics.trim() : '';
  return lyrics ? lyrics.replace(/\r\n?/g, '\n').slice(0, LYRICS_MAX) : null;
}

/** Entre os resultados com letra, o de duração mais próxima (no máximo 3 s de diferença). */
export function pickBestLyrics(list: unknown, durationSec?: number): string | null {
  if (!Array.isArray(list)) return null;
  const candidates = list.flatMap((record) => {
    const lyrics = plainLyricsOf(record);
    if (!lyrics) return [];
    const duration = Number((record as Json).duration);
    const diff = durationSec ? Math.abs(duration - durationSec) : 0;
    return diff <= DURATION_TOLERANCE_S ? [{ lyrics, diff }] : [];
  });
  candidates.sort((a, b) => a.diff - b.diff);
  return candidates[0]?.lyrics ?? null;
}

// ------------------------------------------------------------------------------------- Consultas

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface LookupDeps {
  fetch: FetchLike;
  timeoutMs?: number;
  lyricsEnabled?: boolean;
}

/** Um serviço de fora falhou. A mensagem não leva o texto procurado (pode ir para o log). */
export class UpstreamError extends Error {
  constructor(service: string, reason: string) {
    super(`${service}: ${reason}`);
    this.name = 'UpstreamError';
  }
}

export async function readLimited(response: Response, maxBytes: number): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let size = 0;
  let out = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out + decoder.decode();
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new Error('resposta grande demais');
    }
    out += decoder.decode(value, { stream: true });
  }
}

/** GET de JSON com tempo limite, tamanho limitado e sem seguir redirecionamento. */
export async function fetchJson(
  deps: LookupDeps,
  service: 'deezer' | 'oembed' | 'lrclib',
  url: string,
): Promise<{ status: number; body: unknown }> {
  try {
    const response = await deps.fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
      redirect: 'error',
      signal: AbortSignal.timeout(deps.timeoutMs ?? FETCH_TIMEOUT_MS),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return { status: response.status, body: null };
    }
    const body = JSON.parse(await readLimited(response, MAX_BYTES[service])) as unknown;
    return { status: response.status, body };
  } catch (error) {
    throw new UpstreamError(service, error instanceof Error ? error.name : 'falha');
  }
}

async function search(q: string, deps: LookupDeps): Promise<SearchResponse> {
  const url = `https://api.deezer.com/search/track?q=${encodeURIComponent(q)}&limit=${SEARCH_LIMIT}`;
  const { status, body } = await fetchJson(deps, 'deezer', url);
  const results = parseDeezerSearch(body);
  if (!results) throw new UpstreamError('deezer', `resposta ${status}`);
  return { results };
}

async function readLink(link: SupportedLink, deps: LookupDeps): Promise<LinkResponse> {
  const platform = link.provider;
  const unreadable: LinkResponse = { platform, unreadable: true };
  if (!link.id) return unreadable;
  const service = link.provider === 'deezer' ? 'deezer' : 'oembed';
  const { status, body } = await fetchJson(deps, service, linkLookupUrl(link.provider, link.id));
  // Vídeo privado, apagado ou inexistente: 400/401/403/404. Limite ou erro do serviço: falha.
  if (status >= 400 && status < 500 && status !== 429) return unreadable;
  if (status !== 200 || !isObject(body)) throw new UpstreamError(service, `resposta ${status}`);

  let guess: { titleGuess: string; artistGuess: string };
  if (link.provider === 'deezer') {
    if (isObject(body.error)) {
      // 800 = música não encontrada; os outros códigos são falha (ex.: 4, limite de chamadas).
      if (body.error.code === 800) return unreadable;
      throw new UpstreamError('deezer', `erro ${String(body.error.code)}`);
    }
    const artist = isObject(body.artist) ? text(body.artist.name) : '';
    guess = { titleGuess: cleanSongTitle(text(body.title)), artistGuess: artist };
  } else if (link.provider === 'spotify') {
    // O oEmbed do Spotify não informa o artista.
    guess = { titleGuess: cleanSongTitle(text(body.title)), artistGuess: '' };
  } else {
    guess = guessFromVideo(text(body.title), text(body.author_name));
  }
  if (!guess.titleGuess) return unreadable;
  return {
    platform,
    titleGuess: guess.titleGuess.slice(0, TITLE_MAX),
    artistGuess: guess.artistGuess.slice(0, TITLE_MAX),
  };
}

async function findLyrics(
  input: { title: string; artist: string; durationSec?: number },
  deps: LookupDeps,
): Promise<LyricsResponse> {
  if (!(deps.lyricsEnabled ?? LYRICS_LOOKUP_ENABLED)) return { found: false };
  const answer = (lyrics: string | null): LyricsResponse =>
    lyrics ? { found: true, lyrics } : { found: false };

  const params = new URLSearchParams({ track_name: cleanSongTitle(input.title) });
  if (input.artist) {
    params.set('artist_name', input.artist);
    const exact = new URLSearchParams(params);
    if (input.durationSec) exact.set('duration', String(input.durationSec));
    const got = await fetchJson(deps, 'lrclib', `https://lrclib.net/api/get?${exact}`);
    if (got.status === 200) return answer(plainLyricsOf(got.body));
    if (got.status !== 404) throw new UpstreamError('lrclib', `resposta ${got.status}`);
  }
  const list = await fetchJson(deps, 'lrclib', `https://lrclib.net/api/search?${params}`);
  if (list.status !== 200) throw new UpstreamError('lrclib', `resposta ${list.status}`);
  return answer(pickBestLyrics(list.body, input.durationSec));
}

/** Executa uma entrada já validada. Falha de serviço de fora sai como `UpstreamError`. */
export function runLookup(
  input: PlainLookupInput,
  deps: LookupDeps,
): Promise<SearchResponse | LinkResponse | LyricsResponse> {
  switch (input.action) {
    case 'search':
      return search(input.q, deps);
    case 'link':
      return readLink(input.link, deps);
    case 'lyrics':
      return findLyrics(input, deps);
  }
}
