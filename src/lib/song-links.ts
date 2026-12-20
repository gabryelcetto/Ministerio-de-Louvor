/**
 * "Onde ouvir": até 5 links por música (tabela song_links). TypeScript puro. A plataforma que vale
 * é a que o banco calcula (song_link_platform); aqui é a mesma regra, para mostrar antes de salvar.
 */
export type LinkPlatform = 'youtube' | 'spotify' | 'deezer' | 'other';

export const MAX_SONG_LINKS = 5;
export const LINK_MAX_CHARS = 500;

/** Ordem das abas do player. */
export const PLATFORMS: LinkPlatform[] = ['youtube', 'spotify', 'deezer', 'other'];

export const PLATFORM_NAME: Record<LinkPlatform, string> = {
  youtube: 'YouTube',
  spotify: 'Spotify',
  deezer: 'Deezer',
  other: 'Outro',
};

const HOSTS: Record<string, LinkPlatform> = {
  'youtube.com': 'youtube',
  'www.youtube.com': 'youtube',
  'm.youtube.com': 'youtube',
  'music.youtube.com': 'youtube',
  'youtu.be': 'youtube',
  'open.spotify.com': 'spotify',
  'deezer.com': 'deezer',
  'www.deezer.com': 'deezer',
  'link.deezer.com': 'deezer',
};

export function linkPlatform(url: string): LinkPlatform {
  const host = /^[A-Za-z]+:\/\/([^/?#]*)/.exec(url)?.[1]?.toLowerCase() ?? '';
  return Object.hasOwn(HOSTS, host) ? HOSTS[host]! : 'other';
}

/** Mesma regra do banco: http(s), sem espaço, até 500 caracteres. */
export function isSongLink(url: string): boolean {
  return url.length <= LINK_MAX_CHARS && /^https?:\/\/\S+$/i.test(url);
}

export type NewLink = { url: string } | { error: string };

/** Confere um link antes de pôr na lista. Só entram links do YouTube. */
export function checkNewLink(raw: string, existing: readonly string[]): NewLink {
  const url = raw.trim();
  if (!isSongLink(url)) return { error: 'Use um link começando com https://' };
  if (linkPlatform(url) !== 'youtube') return { error: 'Cole um link do YouTube.' };
  if (existing.includes(url)) return { error: 'Esse link já está na lista.' };
  if (existing.length >= MAX_SONG_LINKS) {
    return { error: `Cada música pode ter no máximo ${MAX_SONG_LINKS} links.` };
  }
  return { url };
}
