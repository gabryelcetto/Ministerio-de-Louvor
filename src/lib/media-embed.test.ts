import { describe, expect, it } from 'vitest';
import { parseMedia, PROVIDER_NAME } from './media-embed';

const VIDEO = 'abc_DEF-123';
const TRACK = '4uLU6hMCjMI75M1A2tKUQC';

describe('link da música → player', () => {
  it.each([
    `https://youtube.com/watch?v=${VIDEO}`,
    `https://www.youtube.com/watch?v=${VIDEO}&t=30&list=x`,
    `https://m.youtube.com/watch?v=${VIDEO}`,
    `https://music.youtube.com/watch?v=${VIDEO}&si=zz`,
    `https://youtu.be/${VIDEO}?si=zz`,
    `https://www.youtube.com/shorts/${VIDEO}`,
    `  https://youtu.be/${VIDEO}  `,
  ])('YouTube: %s', (url) => {
    expect(parseMedia(url)).toEqual({
      provider: 'youtube',
      id: VIDEO,
      src: `https://www.youtube-nocookie.com/embed/${VIDEO}`,
    });
  });

  it.each([
    `https://open.spotify.com/track/${TRACK}`,
    `https://open.spotify.com/intl-pt/track/${TRACK}?si=1`,
  ])('Spotify: %s', (url) => {
    expect(parseMedia(url)).toEqual({
      provider: 'spotify',
      id: TRACK,
      src: `https://open.spotify.com/embed/track/${TRACK}`,
    });
  });

  it.each([
    'https://deezer.com/track/123',
    'https://www.deezer.com/track/123',
    'https://www.deezer.com/br/track/123?utm=x',
  ])('Deezer: %s', (url) => {
    expect(parseMedia(url)).toEqual({
      provider: 'deezer',
      id: '123',
      src: 'https://widget.deezer.com/widget/auto/track/123',
    });
  });

  it.each([
    // ID inválido ou com caracteres estranhos
    'https://youtu.be/curto',
    'https://youtu.be/abc_DEF-1234',
    'https://youtu.be/abc%22DEF-123',
    'https://www.youtube.com/watch?v=abc<script>',
    'https://www.youtube.com/watch?v=abc/../DEF-1',
    'https://www.youtube.com/watch',
    `https://open.spotify.com/track/${TRACK}x`,
    'https://open.spotify.com/track/abc-def',
    `https://open.spotify.com/album/${TRACK}`,
    'https://www.deezer.com/track/12a',
    'https://www.deezer.com/album/123',
    // host parecido, usuário, porta, protocolo
    `https://youtube.com.evil.com/watch?v=${VIDEO}`,
    `https://evil.com/youtube.com/watch?v=${VIDEO}`,
    `https://youtube.com@evil.com/watch?v=${VIDEO}`,
    `https://user@youtube.com/watch?v=${VIDEO}`,
    `https://user:senha@youtu.be/${VIDEO}`,
    `https://youtu.be:8443/${VIDEO}`,
    `http://youtu.be/${VIDEO}`,
    'javascript:alert(1)',
    `javascript:https://youtu.be/${VIDEO}`,
    'data:text/html,x',
    'https://exemplo.com/audio.mp3',
    'youtu.be/abc',
    '',
    '   ',
  ])('sem player: %j', (url) => {
    expect(parseMedia(url)).toBeNull();
  });

  it('sem link', () => {
    expect(parseMedia(null)).toBeNull();
    expect(parseMedia(undefined)).toBeNull();
  });

  it('nomes dos provedores', () => {
    expect(PROVIDER_NAME).toEqual({ youtube: 'YouTube', spotify: 'Spotify', deezer: 'Deezer' });
  });
});
