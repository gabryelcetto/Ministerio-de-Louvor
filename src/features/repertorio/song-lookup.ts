/**
 * Nova música: busca por nome ou link e letra sugerida, pela Edge Function `song-lookup`.
 * Regras de validação e leitura dos serviços: supabase/functions/_shared/song-lookup.ts.
 */
import { useQuery } from '@tanstack/react-query';
import { linkify } from '@/lib/linkify';
import { EdgeFunctionError, invokeEdgeFunction } from '@/services/edge-function';
import {
  LYRICS_LOOKUP_ENABLED,
  QUERY_MAX,
  type LinkResponse,
  type LyricsResponse,
  type SearchResponse,
  type SongSearchResult,
} from '../../../supabase/functions/_shared/song-lookup.ts';
import {
  parseCachedSuggestions,
  type LinksInput,
  type LinksResponse,
} from '../../../supabase/functions/_shared/youtube-links.ts';

export {
  cleanSongTitle,
  LYRICS_LOOKUP_ENABLED,
  type SongSearchResult,
} from '../../../supabase/functions/_shared/song-lookup.ts';

export const LOOKUP_DEBOUNCE_MS = 400;
export const LOOKUP_MIN_CHARS = 3;
export const LOOKUP_UNAVAILABLE = 'Busca indisponível agora. Preencha manualmente.';

const BARE_LINK =
  /^(?:(?:m|music)\.)?(?:youtube\.com|youtu\.be|open\.spotify\.com|deezer\.com)\/\S+$/i;

export interface PastedLink {
  /** Como foi colado (vai para "Link de áudio ou vídeo" se começar com http). */
  raw: string;
  /** O que a função recebe (sempre https). */
  lookup: string;
}

/** O que foi digitado parece um link? Aceita texto de "compartilhar" com o link no meio. */
export function pastedLink(typed: string): PastedLink | null {
  const value = typed.trim();
  const found = linkify(value).find((part) => part.kind === 'link');
  if (found) {
    return { raw: found.text, lookup: found.href.replace(/^http:\/\//i, 'https://') };
  }
  return BARE_LINK.test(value) ? { raw: value, lookup: `https://${value}` } : null;
}

/** 247 → "04:07". */
export function songLength(seconds: number): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;
}

// Atalhos que a pessoa abre em outra aba: o app não faz requisição nenhuma a esses endereços.
export const youtubeSearchUrl = (query: string) =>
  `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
/** Busca do Spotify aberta em outra aba (não há API de busca sem login; nada de Odesli/song.link). */
export const spotifySearchUrl = (query: string) =>
  `https://open.spotify.com/search/${encodeURIComponent(query)}`;
export const chordSearchUrl = (query: string) =>
  `https://www.google.com/search?q=cifra+${encodeURIComponent(query)}`;

/**
 * Busca do Cifra Club aberta em outra aba. O app só monta o endereço: nunca busca nem lê nada de
 * lá; a cifra chega pelo que a própria pessoa copiar. No máximo 120 caracteres de busca.
 */
export const cifraClubSearchUrl = (title: string, artist = '') => {
  const query = [title.trim(), artist.trim()].filter(Boolean).join(' ');
  // Array.from: cortar pela metade um emoji faria o encodeURIComponent estourar.
  const short = Array.from(query).slice(0, 120).join('').trim();
  return `https://www.cifraclub.com.br/?q=${encodeURIComponent(short)}`;
};

/**
 * Recusa explicada pelo servidor (link de outro site, sem permissão) mostra a mensagem dele. O
 * resto (função não publicada, 5xx, tempo esgotado, sem rede) é "indisponível": o formulário
 * continua funcionando.
 */
export function lookupErrorMessage(error: unknown): string {
  return error instanceof EdgeFunctionError && [400, 401, 403].includes(error.status)
    ? error.message
    : LOOKUP_UNAVAILABLE;
}

const invoke = <T>(body: object) => invokeEdgeFunction<T>('song-lookup', body, LOOKUP_UNAVAILABLE);

/** Busca por nome. Se título + artista (vindos de um link) não acharem nada, tenta só o título. */
export async function searchByName(q: string, fallback = ''): Promise<SongSearchResult[]> {
  const run = async (term: string) => {
    const { results } = await invoke<SearchResponse>({
      action: 'search',
      q: term.slice(0, QUERY_MAX).trim(),
    });
    if (!Array.isArray(results)) throw new Error('Resposta inesperada do servidor.');
    return results;
  };
  const results = await run(q);
  const other = fallback.trim();
  if (results.length > 0 || other.length < LOOKUP_MIN_CHARS || other === q) return results;
  return run(other);
}

// Fora do cache salvo no aparelho (src/lib/offline-cache.ts) e sem repetir em caso de erro.
const options = { retry: false, staleTime: 5 * 60_000, gcTime: 5 * 60_000 } as const;

export function useLinkGuess(url: string) {
  return useQuery({
    ...options,
    queryKey: ['song-lookup', 'link', url],
    queryFn: () => invoke<LinkResponse>({ action: 'link', url }),
    enabled: url !== '',
  });
}

export function useNameSearch(q: string, fallback: string) {
  return useQuery({
    ...options,
    queryKey: ['song-lookup', 'search', q, fallback],
    queryFn: () => searchByName(q, fallback),
    enabled: q.length >= LOOKUP_MIN_CHARS,
  });
}

export function useLyricsLookup(song: SongSearchResult | null) {
  return useQuery({
    ...options,
    queryKey: ['song-lookup', 'lyrics', song?.title, song?.artist, song?.durationSec],
    queryFn: () =>
      invoke<LyricsResponse>({
        action: 'lyrics',
        title: song!.title,
        artist: song!.artist,
        durationSec: song!.durationSec || undefined,
      }),
    enabled: LYRICS_LOOKUP_ENABLED && song !== null,
  });
}

/** Confere o formato da resposta de `links`: qualquer outra coisa é erro, não "sem sugestões". */
export function parseLinksResponse(data: unknown): LinksResponse {
  const body = (data ?? {}) as { youtube?: unknown; reason?: unknown };
  if (body.youtube === null && (body.reason === 'not_configured' || body.reason === 'quota')) {
    return { youtube: null, reason: body.reason };
  }
  const list = Array.isArray(body.youtube)
    ? parseCachedSuggestions({ youtube: body.youtube })
    : null;
  if (!list) throw new Error('Resposta inesperada do servidor.');
  return { youtube: list };
}

/**
 * Sugestões de vídeos do YouTube (cada busca nova gasta cota): só roda com `input` preenchido, que
 * a tela só preenche quando a pessoa pede, e nunca repete sozinha (nem em caso de erro).
 */
export function useLinkSuggestions(input: LinksInput | null) {
  return useQuery({
    ...options,
    queryKey: ['song-lookup', 'links', input?.title, input?.artist, input?.durationSec],
    queryFn: async () => parseLinksResponse(await invoke<unknown>({ action: 'links', ...input })),
    enabled: input !== null,
  });
}
