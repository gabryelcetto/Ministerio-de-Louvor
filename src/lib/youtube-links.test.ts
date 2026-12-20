// Sugestões de links do YouTube (ação `links` da Edge Function `song-lookup`).
// Nenhuma resposta real da API, letra ou áudio aqui: só JSON inventado no formato documentado.
import { describe, expect, it, vi } from 'vitest';
import { UpstreamError, type FetchLike } from '../../supabase/functions/_shared/song-lookup.ts';
import {
  BEST_MATCH_MIN_SCORE,
  isQuotaError,
  linksCacheKey,
  linksCacheText,
  MAX_RESULTS,
  MAX_SUGGESTIONS,
  parseCachedSuggestions,
  parseIsoDuration,
  rankResults,
  runVideoSearch,
  searchCacheKey,
  parseSearchIds,
  parseVideos,
  rankSuggestions,
  runLinks,
  scoreCandidate,
  searchQuery,
  searchUrl,
  thumbUrl,
  videosUrl,
  type Candidate,
  type LinksDeps,
  type LinksInput,
  type YoutubeSuggestion,
} from '../../supabase/functions/_shared/youtube-links.ts';

const KEY = 'chave-de-teste-123';
const wanted: LinksInput = { title: 'Luz da Manhã', artist: 'Banda Exemplo', durationSec: 247 };

const id = (n: number) => `vid${String(n).padStart(8, '0')}`; // 11 caracteres
const video = (n: number, title: string, channel: string, durationSec: number): Candidate => ({
  videoId: id(n),
  title,
  channel,
  durationSec,
});

describe('duração ISO 8601', () => {
  it.each([
    ['PT4M7S', 247],
    ['PT1H2M3S', 3723],
    ['PT45S', 45],
    ['PT10M', 600],
    ['P1DT1S', 86_401],
    ['P0D', 0], // transmissão ao vivo
    ['', 0],
    ['4:07', 0],
    ['PT-5S', 0],
  ])('%s → %i s', (iso, seconds) => {
    expect(parseIsoDuration(iso)).toBe(seconds);
  });

  it('o que não é texto vale 0', () => {
    expect(parseIsoDuration(undefined)).toBe(0);
    expect(parseIsoDuration(247)).toBe(0);
  });
});

describe('chave do cache', () => {
  it('é a mesma para maiúsculas, acentos, enfeites do título e duração parecida', async () => {
    const base = await linksCacheKey(wanted);
    for (const other of [
      { title: 'luz da manha', artist: 'BANDA EXEMPLO', durationSec: 247 },
      { title: 'Luz da Manhã (Ao Vivo)', artist: 'Banda  Exemplo', durationSec: 247 },
      { title: 'Luz da Manhã [Official Video]', artist: 'Banda Exemplo', durationSec: 243 },
    ]) {
      expect(await linksCacheKey(other)).toBe(base);
    }
  });

  it('muda com outra música, outro artista ou outra duração', async () => {
    const base = await linksCacheKey(wanted);
    for (const other of [
      { ...wanted, title: 'Luz da Tarde' },
      { ...wanted, artist: 'Outra Banda' },
      { ...wanted, durationSec: 300 },
      { title: wanted.title, artist: wanted.artist },
    ]) {
      expect(await linksCacheKey(other)).not.toBe(base);
    }
  });

  it('é um hash: não leva o que foi procurado', async () => {
    const key = await linksCacheKey(wanted);
    expect(key).toMatch(/^yt1:[0-9a-f]{64}$/);
    expect(key.toLowerCase()).not.toContain('luz');
    expect(key.toLowerCase()).not.toContain('banda');
    expect(linksCacheText(wanted)).toBe('luz da manha|banda exemplo|245');
  });
});

describe('leitura das respostas', () => {
  it('search.list: só IDs de vídeo válidos, sem repetir', () => {
    const body = {
      items: [
        { id: { kind: 'youtube#video', videoId: id(1) } },
        { id: { kind: 'youtube#channel', channelId: 'UCxxxxxxxxxxxxxxxxxxxxxx' } },
        { id: { videoId: 'curto' } },
        { id: { videoId: 'tem espaços!' } },
        { id: { videoId: id(1) } },
        { id: { videoId: id(2) } },
        'lixo',
        null,
      ],
    };
    expect(parseSearchIds(body)).toEqual([id(1), id(2)]);
    expect(parseSearchIds({ items: [] })).toEqual([]);
  });

  it.each([null, 'texto', [], {}, { items: 'x' }])('search.list malformado: %j', (body) => {
    expect(parseSearchIds(body)).toBeNull();
    expect(parseVideos(body)).toBeNull();
  });

  it('videos.list: descarta o que não tem título, ID válido ou duração', () => {
    const item = (over: object) => ({
      id: id(1),
      snippet: { title: 'Título', channelTitle: 'Canal' },
      contentDetails: { duration: 'PT3M' },
      ...over,
    });
    const body = {
      items: [
        item({}),
        item({ id: 'ruim' }),
        item({ snippet: { title: '  ', channelTitle: 'Canal' } }),
        item({ contentDetails: { duration: 'P0D' } }),
        item({ contentDetails: {} }),
        item({ id: id(2), snippet: { title: 'Outro' } }),
        'lixo',
      ],
    };
    expect(parseVideos(body)).toEqual([
      { videoId: id(1), title: 'Título', channel: 'Canal', durationSec: 180 },
      { videoId: id(2), title: 'Outro', channel: '', durationSec: 180 },
    ]);
  });

  it('título e canal enormes são cortados', () => {
    const [first] = parseVideos({
      items: [
        {
          id: id(1),
          snippet: { title: 'x'.repeat(500), channelTitle: 'y'.repeat(500) },
          contentDetails: { duration: 'PT1M' },
        },
      ],
    })!;
    expect(first!.title).toHaveLength(200);
    expect(first!.channel).toHaveLength(200);
  });

  it('cache guardado: confere o formato e refaz a capa a partir do ID', () => {
    const good = {
      videoId: id(1),
      title: 'Luz',
      channel: 'Canal',
      durationSec: 247,
      thumbUrl: 'https://evil.example/x.jpg',
      bestMatch: true,
    };
    expect(parseCachedSuggestions({ youtube: [good] })).toEqual([
      { ...good, thumbUrl: thumbUrl(id(1)) },
    ]);
    expect(parseCachedSuggestions({ youtube: [] })).toEqual([]);
    for (const bad of [
      null,
      {},
      { youtube: 'x' },
      { youtube: [{ ...good, videoId: 'x' }] },
      { youtube: [{ ...good, bestMatch: 'sim' }] },
      { youtube: [{ ...good, durationSec: '247' }] },
      { youtube: ['lixo'] },
    ]) {
      expect(parseCachedSuggestions(bad)).toBeNull();
    }
  });

  it('cota: 403 com motivo de cota e 429; outros 403 e erros não', () => {
    const forbidden = (reason: string) => ({ error: { errors: [{ reason }] } });
    expect(isQuotaError(403, forbidden('quotaExceeded'))).toBe(true);
    expect(isQuotaError(403, forbidden('dailyLimitExceeded'))).toBe(true);
    expect(isQuotaError(403, forbidden('rateLimitExceeded'))).toBe(true);
    expect(isQuotaError(429, null)).toBe(true);
    expect(isQuotaError(403, forbidden('accessNotConfigured'))).toBe(false);
    expect(isQuotaError(403, forbidden('forbidden'))).toBe(false);
    expect(isQuotaError(403, null)).toBe(false);
    expect(isQuotaError(403, { error: {} })).toBe(false);
    expect(isQuotaError(400, forbidden('quotaExceeded'))).toBe(false);
    expect(isQuotaError(500, null)).toBe(false);
  });
});

describe('pontuação', () => {
  const topic = video(1, 'Luz da Manhã', 'Banda Exemplo - Topic', 247);
  const official = video(2, 'Banda Exemplo - Luz da Manhã (Clipe Oficial)', 'Banda Exemplo', 249);
  const live = video(3, 'Banda Exemplo - Luz da Manhã (Ao Vivo)', 'Banda Exemplo', 247);
  const cover = video(4, 'Luz da Manhã - cover por Fulano', 'Fulano', 247);
  const karaoke = video(5, 'Luz da Manhã - Karaokê com letra', 'Karaokê Brasil', 247);
  const playback = video(6, 'Luz da Manhã (Playback)', 'Banda Exemplo', 247);
  const instrumental = video(7, 'Luz da Manhã Instrumental', 'Banda Exemplo', 247);
  const other = video(8, 'Outra Canção Qualquer', 'Canal Qualquer', 247);
  const score = (c: Candidate, w: LinksInput = wanted) => scoreCandidate(c, w);

  it('a gravação oficial vence cover, karaokê, playback, instrumental e ao vivo', () => {
    const order = rankSuggestions(
      [cover, karaoke, playback, instrumental, live, official, topic, other],
      wanted,
    ).map((s) => s.videoId);
    expect(order.slice(0, 2)).toEqual([topic.videoId, official.videoId]);
    expect(order).toHaveLength(MAX_SUGGESTIONS);
    expect(order[2]).toBe(live.videoId); // ao vivo desce pouco: ainda é do artista
  });

  it.each([
    ['cover', cover],
    ['karaokê', karaoke],
    ['playback', playback],
    ['instrumental', instrumental],
    ['ao vivo', live],
  ])('%s perde para o canal oficial', (_name, candidate) => {
    expect(score(candidate)).toBeLessThan(score(official));
  });

  it('prefere canal "- Topic" e canal oficial a um canal qualquer', () => {
    const anyChannel = video(9, 'Luz da Manhã', 'Canal Qualquer', 247);
    expect(score(topic)).toBeGreaterThan(score(anyChannel));
    const vevo = video(10, 'Luz da Manhã', 'BandaExemploVEVO', 247);
    expect(score(vevo)).toBeGreaterThan(score(anyChannel));
    const official2 = video(11, 'Luz da Manhã', 'Gravadora Oficial', 247);
    expect(score(official2)).toBeGreaterThan(score(anyChannel));
  });

  it('duração: até 8% de diferença ganha, depois de 16% perde', () => {
    const at = (seconds: number) => score(video(12, 'Luz da Manhã', 'Canal', seconds));
    expect(at(266)).toBe(at(228)); // 7,7% para os dois lados
    expect(at(266)).toBeGreaterThan(at(270)); // 9,3%: fora da tolerância
    expect(at(270)).toBeGreaterThan(at(300)); // 21%: penalizado
    expect(at(300)).toBe(at(500));
    // Sem duração informada, a duração não pesa.
    const noDuration = { ...wanted, durationSec: undefined };
    expect(score(video(12, 'Luz da Manhã', 'Canal', 266), noDuration)).toBe(
      score(video(12, 'Luz da Manhã', 'Canal', 900), noDuration),
    );
  });

  it('título que não bate perde mesmo vindo de canal oficial', () => {
    expect(score(other)).toBeLessThan(score(video(13, 'Luz da Manhã', 'Canal', 247)));
    const wrong = video(14, 'Outra Canção', 'Banda Exemplo - Topic', 247);
    expect(score(wrong)).toBeLessThan(score(video(13, 'Luz da Manhã', 'Canal', 247)));
  });

  it('não penaliza "ao vivo" nem "instrumental" quando foi isso que se procurou', () => {
    const search = { title: 'Luz da Manhã Ao Vivo', artist: 'Banda Exemplo' };
    expect(score(live, search)).toBeGreaterThan(score(official, search) - 1);
    const asked = score(video(15, 'Luz da Manhã Instrumental', 'Canal', 100), {
      title: 'Luz da Manhã Instrumental',
      artist: '',
    });
    const notAsked = score(video(15, 'Luz da Manhã Instrumental', 'Canal', 100), {
      title: 'Luz da Manhã',
      artist: '',
    });
    expect(asked).toBeGreaterThan(notAsked);
  });

  it('ignora acentos e maiúsculas', () => {
    const a = score(video(16, 'LUZ DA MANHA', 'banda exemplo - topic', 247));
    expect(a).toBe(score(topic));
  });

  it('"Mais parecida" só para o primeiro e só se a nota for boa', () => {
    const ranked = rankSuggestions([topic, official, live], wanted);
    expect(ranked.map((s) => s.bestMatch)).toEqual([true, false, false]);
    expect(rankSuggestions([cover, karaoke], wanted).every((s) => !s.bestMatch)).toBe(true);
    expect(score(topic)).toBeGreaterThanOrEqual(BEST_MATCH_MIN_SCORE);
  });

  it('empate mantém a ordem de relevância do YouTube', () => {
    const a = video(20, 'Luz da Manhã', 'Canal A', 247);
    const b = video(21, 'Luz da Manhã', 'Canal B', 247);
    expect(rankSuggestions([b, a], wanted).map((s) => s.videoId)).toEqual([b.videoId, a.videoId]);
  });

  it('devolve no máximo 5, com capa montada a partir do ID, e lista vazia dá lista vazia', () => {
    const many = Array.from({ length: 8 }, (_, n) => video(30 + n, 'Luz da Manhã', 'Canal', 247));
    const ranked = rankSuggestions(many, wanted);
    expect(ranked).toHaveLength(MAX_SUGGESTIONS);
    expect(ranked[0]).toMatchObject({
      videoId: id(30),
      thumbUrl: `https://i.ytimg.com/vi/${id(30)}/mqdefault.jpg`,
    });
    expect(rankSuggestions([], wanted)).toEqual([]);
  });
});

describe('endereços consultados', () => {
  it('host fixo, chave só na URL e consulta sem enfeites do título', () => {
    const url = new URL(
      searchUrl(searchQuery({ title: 'Luz da Manhã (Ao Vivo)', artist: 'Banda & Cia' }), KEY),
    );
    expect(url.origin + url.pathname).toBe('https://www.googleapis.com/youtube/v3/search');
    expect(url.searchParams.get('q')).toBe('Luz da Manhã Banda & Cia');
    expect(url.searchParams.get('key')).toBe(KEY);
    expect(url.searchParams.get('type')).toBe('video');
    expect(url.searchParams.get('videoEmbeddable')).toBe('true');
    expect(url.searchParams.get('maxResults')).toBe('10');
    expect(searchQuery({ title: 'Luz', artist: '' })).toBe('Luz');

    const videos = new URL(videosUrl([id(1), id(2)], KEY));
    expect(videos.origin + videos.pathname).toBe('https://www.googleapis.com/youtube/v3/videos');
    expect(videos.searchParams.get('id')).toBe(`${id(1)},${id(2)}`);
    expect(videos.searchParams.get('part')).toBe('snippet,contentDetails');
  });
});

// ---------------------------------------------------------------------------------- runLinks

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

const searchReply = (...ids: string[]) =>
  reply({ items: ids.map((v) => ({ id: { videoId: v } })) });
const videosReply = (items: Candidate[]) =>
  reply({
    items: items.map((c) => ({
      id: c.videoId,
      snippet: { title: c.title, channelTitle: c.channel },
      contentDetails: { duration: `PT${Math.floor(c.durationSec / 60)}M${c.durationSec % 60}S` },
    })),
  });

function setup(opts: Partial<LinksDeps> & { replies?: Response[] } = {}) {
  const calls: { url: string; init: RequestInit }[] = [];
  const replies = [...(opts.replies ?? [])];
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, init });
    const next = replies.shift();
    if (!next) throw new TypeError('sem resposta');
    return next;
  };
  const store = new Map<string, unknown>();
  const cache = {
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    put: vi.fn(async (key: string, payload: { youtube: YoutubeSuggestion[] }) => {
      store.set(key, payload);
    }),
  };
  const takeSearch = vi.fn(async () => true);
  const deps: LinksDeps = { fetch, apiKey: KEY, cache, takeSearch, ...opts };
  return { deps, calls, cache, takeSearch, store };
}

const topic = video(1, 'Luz da Manhã', 'Banda Exemplo - Topic', 247);
const cover = video(2, 'Luz da Manhã (cover)', 'Fulano', 247);
const happyReplies = () => [searchReply(id(2), id(1)), videosReply([cover, topic])];

describe('runLinks', () => {
  it('sem a chave: avisa que não está configurado e não toca em nada', async () => {
    for (const apiKey of [undefined, null, '', '   ']) {
      const { deps, calls, cache, takeSearch } = setup({ apiKey });
      expect(await runLinks(wanted, deps)).toEqual({ youtube: null, reason: 'not_configured' });
      expect(calls).toHaveLength(0);
      expect(cache.get).not.toHaveBeenCalled();
      expect(takeSearch).not.toHaveBeenCalled();
    }
  });

  it('busca nova: gasta uma busca do dia, consulta o YouTube duas vezes e guarda no cache', async () => {
    const { deps, calls, cache, takeSearch } = setup({ replies: happyReplies() });
    const out = await runLinks(wanted, deps);

    expect(out).toEqual({
      youtube: [
        { ...topic, thumbUrl: thumbUrl(id(1)), bestMatch: true },
        { ...cover, thumbUrl: thumbUrl(id(2)), bestMatch: false },
      ],
    });
    expect(takeSearch).toHaveBeenCalledTimes(1);
    expect(calls.map((c) => new URL(c.url).pathname)).toEqual([
      '/youtube/v3/search',
      '/youtube/v3/videos',
    ]);
    expect(new URL(calls[1]!.url).searchParams.get('id')).toBe(`${id(2)},${id(1)}`);
    expect(calls[0]!.init.redirect).toBe('error');
    expect(cache.put).toHaveBeenCalledTimes(1);
    expect(cache.put.mock.calls[0]![0]).toBe(await linksCacheKey(wanted));
  });

  it('acerto de cache: devolve o guardado, sem YouTube e sem contar no limite', async () => {
    const first = setup({ replies: happyReplies() });
    const fresh = await runLinks(wanted, first.deps);

    const again = setup({ replies: [] });
    again.store.set(await linksCacheKey(wanted), first.store.get(await linksCacheKey(wanted)));
    // Variação que cai na mesma chave (acento, enfeite e duração de 2 s a mais).
    const similar = { title: 'luz da manha (ao vivo)', artist: 'banda exemplo', durationSec: 245 };
    expect(await runLinks(similar, again.deps)).toEqual(fresh);
    expect(again.calls).toHaveLength(0);
    expect(again.takeSearch).not.toHaveBeenCalled();
    expect(again.cache.put).not.toHaveBeenCalled();
  });

  it('cache com formato estranho ou fora do ar: segue como se não houvesse acerto', async () => {
    const broken = setup({ replies: happyReplies() });
    broken.store.set(await linksCacheKey(wanted), { youtube: [{ videoId: 'x' }] });
    expect(await runLinks(wanted, broken.deps)).toMatchObject({
      youtube: [{ videoId: id(1) }, { videoId: id(2) }],
    });
    expect(broken.calls).toHaveLength(2);

    const down = setup({ replies: happyReplies() });
    down.cache.get.mockRejectedValue(new Error('banco fora'));
    down.cache.put.mockRejectedValue(new Error('banco fora'));
    expect(await runLinks(wanted, down.deps)).toMatchObject({
      youtube: [{ videoId: id(1) }, { videoId: id(2) }],
    });
  });

  it('limite diário atingido: quota, sem chamar o YouTube', async () => {
    const { deps, calls, cache } = setup({ replies: happyReplies() });
    deps.takeSearch = vi.fn(async () => false);
    expect(await runLinks(wanted, deps)).toEqual({ youtube: null, reason: 'quota' });
    expect(calls).toHaveLength(0);
    expect(cache.put).not.toHaveBeenCalled();
  });

  it('sem conseguir contar o limite, falha em vez de gastar a cota do projeto', async () => {
    const { deps, calls } = setup({ replies: happyReplies() });
    deps.takeSearch = vi.fn(async () => {
      throw new Error('limite');
    });
    await expect(runLinks(wanted, deps)).rejects.toThrow('limite');
    expect(calls).toHaveLength(0);
  });

  it('403 quotaExceeded do YouTube (na busca ou nos detalhes): quota, sem guardar', async () => {
    const quota = () =>
      reply(
        { error: { code: 403, errors: [{ reason: 'quotaExceeded', domain: 'youtube.quota' }] } },
        403,
      );
    for (const replies of [[quota()], [searchReply(id(1)), quota()]]) {
      const { deps, cache } = setup({ replies });
      expect(await runLinks(wanted, deps)).toEqual({ youtube: null, reason: 'quota' });
      expect(cache.put).not.toHaveBeenCalled();
    }
    const limited = setup({ replies: [reply({}, 429)] });
    expect(await runLinks(wanted, limited.deps)).toEqual({ youtube: null, reason: 'quota' });
  });

  it('chave inválida, API desligada e 5xx: erro de serviço (vira 502), sem a chave na mensagem', async () => {
    const failures = [
      reply({ error: { code: 400, errors: [{ reason: 'keyInvalid' }] } }, 400),
      reply({ error: { code: 403, errors: [{ reason: 'accessNotConfigured' }] } }, 403),
      reply({ error: { code: 403, errors: [{ reason: 'forbidden' }] } }, 403),
      reply({}, 500),
      reply('<html>erro</html>', 502),
    ];
    for (const failure of failures) {
      const { deps, cache } = setup({ replies: [failure] });
      const error = await runLinks(wanted, deps).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(UpstreamError);
      const message = (error as Error).message;
      expect(message).toMatch(/^youtube: search respondeu \d+$/);
      expect(message).not.toContain(KEY);
      expect(message).not.toContain('Luz');
      expect(cache.put).not.toHaveBeenCalled();
    }
    const videos = setup({ replies: [searchReply(id(1)), reply({}, 500)] });
    await expect(runLinks(wanted, videos.deps)).rejects.toThrow('youtube: videos respondeu 500');
  });

  it('resposta malformada (200 sem JSON, sem lista, sem itens válidos): erro de serviço', async () => {
    const malformed = [
      [reply('isto não é json')],
      [reply({ items: 'x' })],
      [reply({})],
      [searchReply(id(1)), reply('<<<')],
      [searchReply(id(1)), reply({ naoItems: [] })],
    ];
    for (const replies of malformed) {
      const { deps, cache } = setup({ replies });
      await expect(runLinks(wanted, deps)).rejects.toBeInstanceOf(UpstreamError);
      expect(cache.put).not.toHaveBeenCalled();
    }
  });

  it('rede caída ou tempo esgotado: erro de serviço só com o nome do erro (a URL leva a chave)', async () => {
    const { deps, cache } = setup();
    deps.fetch = async (url) => {
      throw Object.assign(new Error(`falhou ${url}`), { name: 'TimeoutError' });
    };
    const error = await runLinks(wanted, deps).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UpstreamError);
    expect((error as Error).message).toBe('youtube: TimeoutError');
    expect(cache.put).not.toHaveBeenCalled();
  });

  it('resposta grande demais é recusada', async () => {
    const huge = new Response('x'.repeat(300 * 1024), { status: 200 });
    const { deps } = setup({ replies: [huge] });
    await expect(runLinks(wanted, deps)).rejects.toBeInstanceOf(UpstreamError);
  });

  it('sem resultado: lista vazia, guardada, sem pedir detalhes', async () => {
    const { deps, calls, cache } = setup({ replies: [searchReply()] });
    expect(await runLinks(wanted, deps)).toEqual({ youtube: [] });
    expect(calls).toHaveLength(1);
    expect(cache.put).toHaveBeenCalledWith(await linksCacheKey(wanted), { youtube: [] });
  });

  it('só vídeos sem duração (ao vivo): lista vazia', async () => {
    const live = reply({
      items: [
        {
          id: id(1),
          snippet: { title: 'Luz da Manhã', channelTitle: 'C' },
          contentDetails: { duration: 'P0D' },
        },
      ],
    });
    const { deps } = setup({ replies: [searchReply(id(1)), live] });
    expect(await runLinks(wanted, deps)).toEqual({ youtube: [] });
  });
});

describe('busca por nome (Nova música)', () => {
  it('sem a chave ou sem cota: não chama o YouTube', async () => {
    const off = setup({ apiKey: '' });
    expect(await runVideoSearch('luz', off.deps)).toEqual({
      youtube: null,
      reason: 'not_configured',
    });
    const full = setup({ takeSearch: async () => false });
    expect(await runVideoSearch('luz', full.deps)).toEqual({ youtube: null, reason: 'quota' });
    expect(off.calls.length + full.calls.length).toBe(0);
  });

  it('mantém a ordem do YouTube, empurra cover e karaokê para o fim e guarda no cache', async () => {
    const { deps, calls, takeSearch } = setup({ replies: happyReplies() });
    const first = await runVideoSearch('Luz da Manhã', deps);
    expect(first.youtube!.map((v) => v.videoId)).toEqual([topic.videoId, cover.videoId]);
    expect(new URL(calls[0]!.url).searchParams.get('q')).toBe('Luz da Manhã');
    // Repetir (mesmo com outra acentuação) vem do cache, sem gastar cota.
    expect(await runVideoSearch('luz da manha', deps)).toEqual(first);
    expect(takeSearch).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(2);
    expect(await searchCacheKey('Luz da Manhã')).toMatch(/^yts1:[0-9a-f]{64}$/);
  });

  it('quem pede um karaokê não o vê rebaixado; no máximo 8', () => {
    const karaoke = video(1, 'Luz karaoke', 'Canal', 200);
    const plain = video(2, 'Luz', 'Canal', 200);
    expect(rankResults([karaoke, plain], 'luz karaoke')[0]!.videoId).toBe(karaoke.videoId);
    expect(rankResults([karaoke, plain], 'luz')[0]!.videoId).toBe(plain.videoId);
    const many = Array.from({ length: 12 }, (_, n) => video(40 + n, 'Luz', 'Canal', 200));
    expect(rankResults(many, 'luz')).toHaveLength(MAX_RESULTS);
  });
});
