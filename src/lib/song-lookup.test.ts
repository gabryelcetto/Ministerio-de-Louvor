// Lógica da Edge Function `song-lookup`. Nenhuma letra real aqui: só texto inventado.
import { describe, expect, it, vi } from 'vitest';
import {
  cleanSongTitle,
  fetchJson,
  guessFromVideo,
  linkLookupUrl,
  LYRICS_MAX,
  MAX_BYTES,
  parseLookupInput,
  parseSupportedLink,
  pickBestLyrics,
  plainLyricsOf,
  runLookup,
  UpstreamError,
  USER_AGENT,
  type FetchLike,
  type PlainLookupInput,
} from '../../supabase/functions/_shared/song-lookup.ts';

describe('limpeza de títulos', () => {
  it.each([
    ['Luz da Manhã (Clipe Oficial)', 'Luz da Manhã'],
    ['Luz da Manhã (Ao Vivo)', 'Luz da Manhã'],
    ['Luz da Manhã [Official Video]', 'Luz da Manhã'],
    ['Luz da Manhã【Official Music Video】', 'Luz da Manhã'],
    ['Luz da Manhã {Vídeo Oficial}', 'Luz da Manhã'],
    ['Luz da Manhã (Acústico) (4K Remaster)', 'Luz da Manhã'],
    ['Luz da Manhã | Clipe Oficial', 'Luz da Manhã'],
    ['Luz da Manhã - Ao Vivo', 'Luz da Manhã'],
    ['Luz da Manhã // Lyric Video', 'Luz da Manhã'],
    ['Luz da Manhã Lyric Video', 'Luz da Manhã'],
    ['Luz da Manhã - Official Audio', 'Luz da Manhã'],
    ['Luz da Manhã (feat. Fulana) Ao Vivo', 'Luz da Manhã'],
    ['Luz da Manhã (Part. Fulano)', 'Luz da Manhã'],
    ['"Luz da Manhã" Clipe Oficial', 'Luz da Manhã'],
  ])('%s', (raw, clean) => {
    expect(cleanSongTitle(raw)).toBe(clean);
  });

  it('mantém o que faz parte do nome', () => {
    for (const title of [
      'Mar Aberto (Onde Eu Piso)',
      'Canção (Part 2)',
      'Ele Vive',
      'Vivo Está',
      'Música - Com Você',
    ]) {
      expect(cleanSongTitle(title)).toBe(title);
    }
    // Só enfeite: fica como veio, para não sumir o título.
    expect(cleanSongTitle(' (Ao Vivo) ')).toBe('(Ao Vivo)');
  });

  it.each([
    ['Banda Exemplo - Luz da Manhã (Clipe Oficial)', 'Qualquer Canal', 'Banda Exemplo'],
    ['Luz da Manhã - Banda Exemplo', 'Banda Exemplo Oficial', 'Banda Exemplo'],
    ['Banda Exemplo - Luz da Manhã', 'BandaExemploVEVO', 'Banda Exemplo'],
    ['Banda Exemplo | Luz da Manhã | DVD', 'Banda Exemplo', 'Banda Exemplo'],
    ['Luz da Manhã', 'Banda Exemplo - Topic', 'Banda Exemplo'],
    ['Luz da Manhã (Ao Vivo)', 'Banda Exemplo', 'Banda Exemplo'],
  ])('vídeo "%s" do canal "%s"', (title, channel, artist) => {
    expect(guessFromVideo(title, channel)).toEqual({
      titleGuess: 'Luz da Manhã',
      artistGuess: artist,
    });
  });

  it('canal "- Topic" não separa o título', () => {
    expect(guessFromVideo('Parte Um - Parte Dois', 'Banda - Topic').titleGuess).toBe(
      'Parte Um - Parte Dois',
    );
  });
});

describe('links aceitos', () => {
  it.each([
    'https://youtube.com/watch?v=abcdefghijk',
    'https://www.youtube.com/watch?v=abcdefghijk&list=x&t=10',
    'https://m.youtube.com/watch?v=abcdefghijk',
    'https://music.youtube.com/watch?v=abcdefghijk&si=zz',
    'https://youtu.be/abcdefghijk?si=zz',
    'https://www.youtube.com/shorts/abcdefghijk',
    'https://www.youtube.com/live/abcdefghijk',
    'https://WWW.YouTube.com:443/embed/abcdefghijk',
  ])('YouTube normalizado: %s', (url) => {
    const link = parseSupportedLink(url);
    expect(link).toEqual({ provider: 'youtube', id: 'abcdefghijk' });
    expect(linkLookupUrl(link!.id!)).toBe(
      'https://www.youtube.com/oembed?url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3Dabcdefghijk&format=json',
    );
  });

  it('host certo sem uma música no endereço', () => {
    for (const url of [
      'https://www.youtube.com/@canal',
      'https://www.youtube.com/watch?v=curto',
      'https://youtu.be/',
    ]) {
      expect(parseSupportedLink(url)?.id).toBeNull();
    }
  });

  it.each([
    'https://youtube.com.evil.com/watch?v=abcdefghijk',
    'https://evilyoutube.com/watch?v=abcdefghijk',
    'https://youtube.com./watch?v=abcdefghijk',
    'https://youtube.com@evil.com/watch?v=abcdefghijk',
    'https://user@youtube.com/watch?v=abcdefghijk',
    'https://user:senha@www.youtube.com/watch?v=abcdefghijk',
    'http://www.youtube.com/watch?v=abcdefghijk',
    'https://www.youtube.com:8443/watch?v=abcdefghijk',
    'https://127.0.0.1/watch?v=abcdefghijk',
    'https://[::1]/watch?v=abcdefghijk',
    'https://169.254.169.254/latest/meta-data',
    'https://open.spotify.com/track/' + 'A'.repeat(22),
    'https://www.deezer.com/track/123',
    'https://link.deezer.com/s/abc',
    'ftp://youtube.com/x',
    'javascript:alert(1)',
    'youtube.com/watch?v=abcdefghijk',
    'não é link',
  ])('recusado: %s', (url) => {
    expect(parseSupportedLink(url)).toBeNull();
  });
});

describe('entrada', () => {
  const error = (raw: unknown) => {
    const parsed = parseLookupInput(raw);
    return parsed.ok ? null : parsed.error;
  };

  it('limites de tamanho', () => {
    for (const raw of [null, 'x', [], {}, { action: 'outra' }]) {
      expect(error(raw)).toBe('Dados inválidos.');
    }
    for (const q of [undefined, '', ' a ', 'a'.repeat(101)]) {
      expect(error({ action: 'videos', q })).toBe('Digite de 2 a 100 caracteres.');
    }
    expect(error({ action: 'videos', q: 'ab' })).toBeNull();
    expect(error({ action: 'videos', q: 'a'.repeat(100) })).toBeNull();
    expect(error({ action: 'link', url: `https://youtu.be/${'a'.repeat(2000)}` })).toContain(
      'Esse link não é',
    );
    expect(error({ action: 'lyrics', title: '', artist: 'x' })).toBe('Dados inválidos.');
    expect(error({ action: 'lyrics', title: 'a'.repeat(201), artist: '' })).not.toBeNull();
    expect(error({ action: 'lyrics', title: 'a', artist: 'a'.repeat(201) })).not.toBeNull();
  });

  it('duração fora do razoável é ignorada', () => {
    const seconds = (durationSec: unknown) => {
      const parsed = parseLookupInput({ action: 'lyrics', title: 't', artist: '', durationSec });
      return parsed.ok && parsed.value.action === 'lyrics' ? parsed.value.durationSec : 'erro';
    };
    expect(seconds(200.4)).toBe(200);
    for (const value of [undefined, '200', 0, -1, 40_000, Number.NaN]) {
      expect(seconds(value)).toBeUndefined();
    }
  });
});

describe('respostas dos serviços', () => {
  it('LRCLIB: só a letra simples; instrumental ou vazia não conta', () => {
    expect(plainLyricsOf({ plainLyrics: ' verso\r\nrefrão ', syncedLyrics: '[00:01] x' })).toBe(
      'verso\nrefrão',
    );
    for (const record of [
      null,
      { instrumental: true, plainLyrics: 'x' },
      { plainLyrics: '  ' },
      { plainLyrics: null, syncedLyrics: '[00:01] verso' },
    ]) {
      expect(plainLyricsOf(record)).toBeNull();
    }
    expect(plainLyricsOf({ plainLyrics: 'a'.repeat(LYRICS_MAX + 50) })).toHaveLength(LYRICS_MAX);
  });

  it('LRCLIB: escolhe a duração mais próxima, até 3 s', () => {
    const list = [
      { duration: 250, plainLyrics: 'três' },
      { duration: 247, instrumental: true, plainLyrics: 'instrumental' },
      { duration: 248, plainLyrics: 'um' },
      { duration: 200, plainLyrics: 'longe' },
    ];
    expect(pickBestLyrics(list, 247)).toBe('um');
    expect(pickBestLyrics(list, 253)).toBe('três');
    expect(pickBestLyrics(list, 254)).toBeNull();
    expect(pickBestLyrics(list)).toBe('três');
    expect(pickBestLyrics({}, 247)).toBeNull();
  });
});

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** fetch de mentira: devolve as respostas em ordem e guarda os pedidos. */
function fakeFetch(...replies: Response[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, init });
    const next = replies.shift();
    if (!next) throw new TypeError('sem resposta');
    return next;
  };
  return { fetch, calls };
}

describe('entrada da ação links', () => {
  it('aceita título, artista e duração', () => {
    expect(
      parseLookupInput({
        action: 'links',
        title: ' Luz da Manhã ',
        artist: 'Banda',
        durationSec: 247.4,
      }),
    ).toEqual({
      ok: true,
      value: { action: 'links', title: 'Luz da Manhã', artist: 'Banda', durationSec: 247 },
    });
  });

  it('o artista é opcional e a duração inválida some', () => {
    expect(parseLookupInput({ action: 'links', title: 'Luz', durationSec: -5 })).toEqual({
      ok: true,
      value: { action: 'links', title: 'Luz', artist: '', durationSec: undefined },
    });
  });

  it('recusa título vazio ou grande demais e artista grande demais', () => {
    for (const body of [
      { action: 'links', title: '', artist: 'x' },
      { action: 'links', title: '   ', artist: 'x' },
      { action: 'links', title: 'x'.repeat(201), artist: 'x' },
      { action: 'links', title: 'x', artist: 'y'.repeat(201) },
      { action: 'links', title: 42, artist: 'x' },
    ]) {
      expect(parseLookupInput(body).ok).toBe(false);
    }
  });
});

describe('consultas', () => {
  const input = (raw: unknown): PlainLookupInput => {
    const parsed = parseLookupInput(raw);
    if (!parsed.ok) throw new Error(parsed.error);
    if (parsed.value.action === 'links' || parsed.value.action === 'videos') {
      throw new Error('as buscas são testadas em youtube-links');
    }
    return parsed.value;
  };
  const lyrics = input({
    action: 'lyrics',
    title: 'Luz da Manhã (Ao Vivo)',
    artist: 'Banda',
    durationSec: 247,
  });
  const link = (url: string) => input({ action: 'link', url });

  it('link: host fixo, sem seguir redirecionamento', async () => {
    const t = fakeFetch(reply({ title: 'Banda - Luz', author_name: 'Banda' }));
    await runLookup(link('https://youtu.be/abcdefghijk'), t);
    expect(t.calls[0]!.init.redirect).toBe('error');
    expect(t.calls[0]!.init.signal).toBeInstanceOf(AbortSignal);
    expect((t.calls[0]!.init.headers as Record<string, string>)['User-Agent']).toBe(USER_AGENT);
  });

  it('falha de rede vira UpstreamError sem o endereço; há tempo limite', async () => {
    const broken: FetchLike = async (url) => {
      throw new TypeError(`erro em ${url}`);
    };
    await expect(
      runLookup(link('https://youtu.be/abcdefghijk'), { fetch: broken }),
    ).rejects.toThrow(/^oembed: TypeError$/);
    const slow: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal!.addEventListener('abort', () => reject(init.signal!.reason));
      });
    await expect(
      runLookup(link('https://youtu.be/abcdefghijk'), { fetch: slow, timeoutMs: 20 }),
    ).rejects.toThrow('oembed: TimeoutError');
  });

  it('resposta grande demais é interrompida', async () => {
    const big = new Response('"' + 'a'.repeat(MAX_BYTES.oembed) + '"');
    await expect(fetchJson(fakeFetch(big), 'oembed', 'https://x.test')).rejects.toThrow(
      UpstreamError,
    );
    expect(await fetchJson(fakeFetch(reply({ a: 'ç' })), 'oembed', 'https://x.test')).toEqual({
      status: 200,
      body: { a: 'ç' },
    });
  });

  it('link: lê o título pelo oEmbed do YouTube', async () => {
    const youtube = fakeFetch(
      reply({ title: 'Banda - Luz (Clipe Oficial)', author_name: 'Banda' }),
    );
    expect(await runLookup(link('https://youtu.be/abcdefghijk'), youtube)).toEqual({
      platform: 'youtube',
      titleGuess: 'Luz',
      artistGuess: 'Banda',
    });
    // A URL da pessoa nunca é buscada.
    expect(youtube.calls[0]!.url).toMatch(/^https:\/\/www\.youtube\.com\/oembed\?/);
  });

  it('link: o que não dá para ler', async () => {
    const youtube = link('https://youtu.be/abcdefghijk');
    const unreadable = { platform: 'youtube', unreadable: true };
    const none = fakeFetch();
    expect(await runLookup(link('https://www.youtube.com/@canal'), none)).toEqual(unreadable);
    expect(none.calls).toHaveLength(0);
    for (const status of [400, 401, 403, 404]) {
      expect(await runLookup(youtube, fakeFetch(reply({}, status)))).toEqual(unreadable);
    }
    expect(await runLookup(youtube, fakeFetch(reply({})))).toEqual(unreadable);
    for (const bad of [reply({}, 429), reply({}, 500), reply([1])]) {
      await expect(runLookup(youtube, fakeFetch(bad))).rejects.toThrow(UpstreamError);
    }
  });

  it('letra: acerto direto, com o título limpo e a duração', async () => {
    const t = fakeFetch(reply({ plainLyrics: 'verso inventado', syncedLyrics: '[00:01] x' }));
    expect(await runLookup(lyrics, t)).toEqual({ found: true, lyrics: 'verso inventado' });
    expect(t.calls[0]!.url).toBe(
      'https://lrclib.net/api/get?track_name=Luz+da+Manh%C3%A3&artist_name=Banda&duration=247',
    );
  });

  it('letra: instrumental não cai na busca', async () => {
    const t = fakeFetch(reply({ instrumental: true, plainLyrics: null }));
    expect(await runLookup(lyrics, t)).toEqual({ found: false });
    expect(t.calls).toHaveLength(1);
  });

  it('letra: 404 cai na busca; sem artista vai direto para ela', async () => {
    const found = [{ duration: 248, plainLyrics: 'verso' }];
    const t = fakeFetch(reply({}, 404), reply(found));
    expect(await runLookup(lyrics, t)).toEqual({ found: true, lyrics: 'verso' });
    expect(t.calls[1]!.url).toBe(
      'https://lrclib.net/api/search?track_name=Luz+da+Manh%C3%A3&artist_name=Banda',
    );
    const noArtist = fakeFetch(reply([]));
    expect(
      await runLookup(input({ action: 'lyrics', title: 'Luz', artist: '' }), noArtist),
    ).toEqual({ found: false });
    expect(noArtist.calls[0]!.url).toBe('https://lrclib.net/api/search?track_name=Luz');
  });

  it('letra: falha do LRCLIB', async () => {
    await expect(runLookup(lyrics, fakeFetch(reply({}, 500)))).rejects.toThrow(UpstreamError);
    await expect(runLookup(lyrics, fakeFetch(reply({}, 404), reply({}, 503)))).rejects.toThrow(
      UpstreamError,
    );
  });

  it('letra desligada pela constante: não consulta nada', async () => {
    const fetch = vi.fn<FetchLike>();
    expect(await runLookup(lyrics, { fetch, lyricsEnabled: false })).toEqual({ found: false });
    expect(fetch).not.toHaveBeenCalled();
  });
});
