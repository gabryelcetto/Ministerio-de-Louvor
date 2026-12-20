/**
 * Nova música: busca de vídeos no YouTube, link colado e letra sugerida (Edge Function
 * `song-lookup`).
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
  type SongSearchResult,
} from '../../../supabase/functions/_shared/song-lookup.ts';
import {
  MAX_RESULTS,
  parseCachedSuggestions,
  type LinksInput,
  type LinksResponse,
  type YoutubeSuggestion,
} from '../../../supabase/functions/_shared/youtube-links.ts';
import { guessFromVideo } from '../../../supabase/functions/_shared/song-lookup.ts';

export {
  cleanSongTitle,
  LYRICS_LOOKUP_ENABLED,
  type SongSearchResult,
} from '../../../supabase/functions/_shared/song-lookup.ts';

export const LOOKUP_DEBOUNCE_MS = 400;
export const LOOKUP_MIN_CHARS = 3;
export const LOOKUP_UNAVAILABLE = 'Busca indisponível agora. Preencha manualmente.';

const BARE_LINK = /^(?:(?:www|m|music)\.)?(?:youtube\.com|youtu\.be)\/\S+$/i;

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

/** Vídeo → música pronta para preencher o formulário. */
export function toSearchResult(video: YoutubeSuggestion): SongSearchResult {
  const guess = guessFromVideo(video.title, video.channel);
  return {
    title: guess.titleGuess,
    artist: guess.artistGuess,
    coverUrl: video.thumbUrl,
    durationSec: video.durationSec,
    url: `https://www.youtube.com/watch?v=${video.videoId}`,
    videoTitle: video.title,
    channel: video.channel,
  };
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

/**
 * Busca por nome no YouTube. Cada busca nova gasta cota: `query` só chega preenchida quando a
 * pessoa toca em "Buscar" (ou Enter).
 */
export function useVideoSearch(query: string) {
  return useQuery({
    ...options,
    queryKey: ['song-lookup', 'videos', query],
    queryFn: async () =>
      parseLinksResponse(
        await invoke<unknown>({ action: 'videos', q: query.slice(0, QUERY_MAX).trim() }),
        MAX_RESULTS,
      ),
    enabled: query.length >= LOOKUP_MIN_CHARS,
  });
}

export function useLyricsLookup(song: SongSearchResult | null) {
  return useQuery({
    ...options,
    queryKey: ['song-lookup', 'lyrics', song?.title, song?.artist],
    queryFn: () =>
      invoke<LyricsResponse>({
        action: 'lyrics',
        title: song!.title,
        artist: song!.artist,
      }),
    enabled: LYRICS_LOOKUP_ENABLED && song !== null,
  });
}

/** Confere o formato da resposta de `links`: qualquer outra coisa é erro, não "sem sugestões". */
export function parseLinksResponse(data: unknown, limit?: number): LinksResponse {
  const body = (data ?? {}) as { youtube?: unknown; reason?: unknown };
  if (body.youtube === null && (body.reason === 'not_configured' || body.reason === 'quota')) {
    return { youtube: null, reason: body.reason };
  }
  const list = Array.isArray(body.youtube)
    ? parseCachedSuggestions({ youtube: body.youtube }, limit)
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
