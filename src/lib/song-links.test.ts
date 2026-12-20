import { describe, expect, it } from 'vitest';
import { checkNewLink, isSongLink, LINK_MAX_CHARS, linkPlatform } from './song-links';

describe('linkPlatform (mesma regra do banco)', () => {
  it.each([
    ['https://youtu.be/abcdefghijk', 'youtube'],
    ['https://www.youtube.com/watch?v=abcdefghijk', 'youtube'],
    ['https://m.youtube.com/watch?v=abcdefghijk', 'youtube'],
    ['https://MUSIC.youtube.com/watch?v=abcdefghijk', 'youtube'],
    ['http://youtube.com/c/canal', 'youtube'],
    ['https://open.spotify.com/track/x', 'spotify'],
    ['https://deezer.com/track/1', 'deezer'],
    ['https://link.deezer.com/s/abc', 'deezer'],
    ['https://youtube.com.evil.org/watch', 'other'],
    ['https://youtube.com@evil.org/x', 'other'],
    ['https://evil.org/https://youtu.be/x', 'other'],
    ['https://constructor/x', 'other'],
    ['sem protocolo', 'other'],
  ])('%s → %s', (url, platform) => {
    expect(linkPlatform(url)).toBe(platform);
  });
});

describe('links aceitos', () => {
  it('só http(s), sem espaço e até 500 caracteres', () => {
    expect(isSongLink('https://exemplo.org/a')).toBe(true);
    expect(isSongLink('HTTP://exemplo.org')).toBe(true);
    for (const bad of ['', 'ftp://x', 'javascript:alert(1)', 'https://a b', 'exemplo.org']) {
      expect(isSongLink(bad)).toBe(false);
    }
    const long = `https://exemplo.org/${'a'.repeat(LINK_MAX_CHARS)}`;
    expect(isSongLink(long)).toBe(false);
    expect(isSongLink(long.slice(0, LINK_MAX_CHARS))).toBe(true);
  });

  it('checkNewLink apara, só aceita YouTube, não repete e para em 5', () => {
    const video = (n: number) => `https://youtu.be/video00000${n}`;
    expect(checkNewLink(`  ${video(1)}  `, [])).toEqual({ url: video(1) });
    expect(checkNewLink('youtu.be/x', [])).toEqual({ error: 'Use um link começando com https://' });
    for (const other of ['https://open.spotify.com/track/x', 'https://exemplo.org/a']) {
      expect(checkNewLink(other, [])).toEqual({ error: 'Cole um link do YouTube.' });
    }
    expect(checkNewLink(video(1), [video(1)])).toEqual({ error: 'Esse link já está na lista.' });
    const four = [1, 2, 3, 4].map(video);
    expect(checkNewLink(video(5), four)).toEqual({ url: video(5) });
    expect(checkNewLink(video(6), [...four, video(5)])).toEqual({
      error: 'Cada música pode ter no máximo 5 links.',
    });
  });
});
