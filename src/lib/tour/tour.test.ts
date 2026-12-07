import { describe, expect, it } from 'vitest';
import { canStartTour, hasOpenModal, MODAL_SELECTOR, type GateState } from './gate';
import { placeCard, spotlightBox } from './position';
import { markSynced, mergeProgress, parseProgress, recordSeen, seenVersion } from './progress';
import { tourForPath } from './routes';
import { availableSteps, isUnseen, neighborStep, newSteps, stepsToShow } from './steps';
import type { TourDefinition, TourStep } from './types';

const step = (id: string, extra: Partial<TourStep> = {}): TourStep => ({
  id,
  title: id,
  body: id,
  since: 1,
  ...extra,
});

const steps = [
  step('intro'),
  step('lista', { target: 'lista' }),
  step('admin', { target: 'novo', anyPermission: ['events.manage', 'songs.delete'] }),
  step('novidade', { target: 'lista', since: 2 }),
];
const tour: TourDefinition = { key: 'agenda', label: 'Agenda', path: '/agenda', version: 2, steps };
const all = () => true;
const ids = (list: TourStep[]) => list.map((s) => s.id);

describe('versões', () => {
  it('quem nunca viu ou viu versão menor tem o que ver', () => {
    expect(isUnseen(tour, null)).toBe(true);
    expect(isUnseen(tour, 1)).toBe(true);
    expect(isUnseen(tour, 2)).toBe(false);
    expect(isUnseen(tour, 3)).toBe(false);
  });

  it('passos novos: todos para quem nunca viu; depois só os que entraram depois', () => {
    expect(ids(newSteps(steps, null))).toEqual(['intro', 'lista', 'admin', 'novidade']);
    expect(ids(newSteps(steps, 1))).toEqual(['novidade']);
    expect(ids(newSteps(steps, 2))).toEqual([]);
  });
});

describe('permissão e alvo', () => {
  it('passo de administração só com alguma das permissões', () => {
    expect(ids(availableSteps(steps, { permissions: [], hasTarget: all }))).toEqual([
      'intro',
      'lista',
      'novidade',
    ]);
    expect(ids(availableSteps(steps, { permissions: ['songs.delete'], hasTarget: all }))).toContain(
      'admin',
    );
  });

  it('alvo ausente: o passo é pulado', () => {
    const found = availableSteps(steps, {
      permissions: ['events.manage'],
      hasTarget: (t) => t === 'novo',
    });
    expect(ids(found)).toEqual(['intro', 'admin']);
  });

  it('nenhum alvo na tela: não há tutorial (nem o passo solto)', () => {
    expect(availableSteps(steps, { permissions: [], hasTarget: () => false })).toEqual([]);
  });

  it('só passos sem alvo continuam valendo', () => {
    expect(
      ids(availableSteps([step('aviso')], { permissions: [], hasTarget: () => false })),
    ).toEqual(['aviso']);
  });

  it('o alvo de quem não tem permissão não conta como esperado', () => {
    const only = [step('intro'), steps[2]!];
    expect(ids(availableSteps(only, { permissions: [], hasTarget: () => false }))).toEqual([
      'intro',
    ]);
  });
});

describe('o que mostrar', () => {
  const run = { permissions: [], hasTarget: all };

  it('primeira vez, atualização e já visto', () => {
    expect(ids(stepsToShow(tour, { ...run, seen: null, replay: false }))).toEqual([
      'intro',
      'lista',
      'novidade',
    ]);
    expect(ids(stepsToShow(tour, { ...run, seen: 1, replay: false }))).toEqual(['novidade']);
    expect(stepsToShow(tour, { ...run, seen: 2, replay: false })).toEqual([]);
  });

  it('rever mostra tudo, mesmo já visto', () => {
    expect(stepsToShow(tour, { ...run, seen: 2, replay: true })).toHaveLength(3);
  });

  it('versão vista maior que a atual não mostra nada', () => {
    const ahead = { ...tour, steps: [step('x', { since: 9 })] };
    expect(stepsToShow(ahead, { ...run, seen: 5, replay: false })).toEqual([]);
  });
});

describe('navegação', () => {
  const has = (t: string) => t !== 'sumiu';
  const list = [step('a'), step('b', { target: 'sumiu' }), step('c', { target: 'ok' })];

  it('anda para os lados pulando alvo que sumiu', () => {
    expect(neighborStep(list, 0, 1, has)).toBe(2);
    expect(neighborStep(list, 2, -1, has)).toBe(0);
  });

  it('nas pontas devolve null', () => {
    expect(neighborStep(list, 2, 1, has)).toBeNull();
    expect(neighborStep(list, 0, -1, has)).toBeNull();
    expect(neighborStep(list, 0, 1, () => false)).toBeNull();
  });
});

describe('endereço → tutorial', () => {
  it.each([
    ['/', 'inicio'],
    ['/escalas', 'escalas'],
    ['/escalas/', 'escalas'],
    ['/repertorio', 'repertorio'],
    ['/repertorio/abc', 'musica'],
    ['/agenda', 'agenda'],
    ['/comunicados', 'comunicados'],
    ['/mais', 'mais'],
  ])('%s → %s', (path, key) => {
    expect(tourForPath(path)).toBe(key);
  });

  it.each([
    '/repertorio/nova',
    '/repertorio/abc/historico',
    '/x/repertorio/abc',
    '/escalas/abc',
    '/comunicados/abc',
    '/ajuda',
  ])('%s não tem tutorial', (path) => {
    expect(tourForPath(path)).toBeNull();
  });
});

describe('progresso', () => {
  it('lê a cópia do aparelho e descarta o que não serve', () => {
    expect(parseProgress(null)).toBeNull();
    expect(parseProgress('{')).toBeNull();
    expect(parseProgress('[]')).toBeNull();
    expect(parseProgress('"x"')).toBeNull();
    expect(parseProgress('null')).toBeNull();
    expect(
      parseProgress(
        JSON.stringify({
          inicio: { version: 2, outcome: 'completed' },
          mais: { version: 1, outcome: 'skipped', pending: true },
          semVersao: { outcome: 'completed' },
          zero: { version: 0, outcome: 'completed' },
          quebrada: { version: 1.5, outcome: 'completed' },
          texto: { version: '1', outcome: 'completed' },
          desfecho: { version: 1, outcome: 'visto' },
          nulo: null,
        }),
      ),
    ).toStrictEqual({
      inicio: { version: 2, outcome: 'completed' },
      mais: { version: 1, outcome: 'skipped', pending: true },
    });
  });

  it('anota como pendente, sem diminuir a versão', () => {
    const first = recordSeen({}, 'inicio', 2, 'skipped');
    expect(first).toEqual({ inicio: { version: 2, outcome: 'skipped', pending: true } });
    expect(recordSeen(first, 'inicio', 1, 'completed').inicio).toEqual({
      version: 2,
      outcome: 'completed',
      pending: true,
    });
    expect(seenVersion(first, 'inicio')).toBe(2);
    expect(seenVersion(first, 'mais')).toBeNull();
  });

  it('confirmação do banco tira o pendente só da mesma versão', () => {
    const progress = recordSeen({}, 'inicio', 2, 'completed');
    expect(markSynced(progress, 'inicio', 2)).toStrictEqual({
      inicio: { version: 2, outcome: 'completed' },
    });
    expect(markSynced(progress, 'inicio', 1)).toBe(progress);
    expect(markSynced(progress, 'mais', 1)).toBe(progress);
  });

  it('o banco manda; o aparelho só mantém o que ainda não chegou lá', () => {
    const { progress, toSend } = mergeProgress(
      [
        { tour_key: 'inicio', version: 2, outcome: 'completed' },
        { tour_key: 'mais', version: 1, outcome: 'skipped' },
        { tour_key: 'ruim', version: 0, outcome: 'completed' },
        { tour_key: 'ruim2', version: 1, outcome: 'x' },
      ],
      {
        inicio: { version: 2, outcome: 'skipped', pending: true },
        mais: { version: 3, outcome: 'completed', pending: true },
        agenda: { version: 1, outcome: 'completed' },
        escalas: { version: 1, outcome: 'skipped', pending: true },
      },
    );
    expect(progress).toStrictEqual({
      inicio: { version: 2, outcome: 'completed' },
      mais: { version: 3, outcome: 'completed', pending: true },
      escalas: { version: 1, outcome: 'skipped', pending: true },
    });
    expect(toSend).toEqual(['mais', 'escalas']);
  });

  it('sem cópia no aparelho vale só o banco', () => {
    expect(mergeProgress([], null)).toEqual({ progress: {}, toSend: [] });
  });
});

describe('quando começar', () => {
  const ready: GateState = {
    running: false,
    themeChosen: true,
    permissionsReady: true,
    progressReady: true,
    fetching: false,
    modalOpen: false,
  };

  it('com tudo pronto', () => {
    expect(canStartTour(ready)).toBe(true);
  });

  it.each([
    ['running', true],
    ['themeChosen', false],
    ['permissionsReady', false],
    ['progressReady', false],
    ['fetching', true],
    ['modalOpen', true],
  ] as const)('%s = %s segura o início', (key, value) => {
    expect(canStartTour({ ...ready, [key]: value })).toBe(false);
  });

  it('procura diálogos e menus abertos', () => {
    const asked: string[] = [];
    expect(
      hasOpenModal({
        querySelector: (s) => {
          asked.push(s);
          return {};
        },
      }),
    ).toBe(true);
    expect(hasOpenModal({ querySelector: () => null })).toBe(false);
    expect(asked).toEqual([MODAL_SELECTOR]);
    expect(MODAL_SELECTOR).toContain('dialog[open]');
  });
});

describe('destaque e cartão', () => {
  const phone = { width: 390, height: 844 };
  const desktop = { width: 1366, height: 900 };
  const card = { width: 360, height: 240 };

  it('o buraco tem folga e não sai da janela', () => {
    expect(spotlightBox({ top: 100, left: 20, width: 100, height: 40 }, phone)).toEqual({
      top: 94,
      left: 14,
      width: 112,
      height: 52,
    });
    expect(spotlightBox({ top: -10, left: 0, width: 500, height: 2000 }, phone)).toEqual({
      top: 0,
      left: 0,
      width: 390,
      height: 844,
    });
  });

  it('celular: embaixo; em cima quando o alvo está no pé da tela', () => {
    expect(placeCard(null, phone, card)).toEqual({ mode: 'sheet', edge: 'bottom' });
    expect(placeCard({ top: 80, left: 0, width: 390, height: 60 }, phone, card)).toEqual({
      mode: 'sheet',
      edge: 'bottom',
    });
    expect(placeCard({ top: 780, left: 0, width: 390, height: 64 }, phone, card)).toEqual({
      mode: 'sheet',
      edge: 'top',
    });
  });

  it('celular: alvo do tamanho da tela fica com o cartão no lado que esconde menos', () => {
    expect(placeCard({ top: 0, left: 0, width: 390, height: 844 }, phone, card)).toEqual({
      mode: 'sheet',
      edge: 'bottom',
    });
  });

  it('computador: sem alvo, no centro', () => {
    expect(placeCard(null, desktop, card)).toEqual({ mode: 'center' });
  });

  it('computador: abaixo do alvo, centralizado e dentro da janela', () => {
    expect(placeCard({ top: 100, left: 600, width: 100, height: 40 }, desktop, card)).toEqual({
      mode: 'balloon',
      top: 154,
      left: 470,
    });
    expect(placeCard({ top: 100, left: 0, width: 40, height: 40 }, desktop, card)).toEqual({
      mode: 'balloon',
      top: 154,
      left: 12,
    });
    expect(placeCard({ top: 100, left: 1340, width: 20, height: 40 }, desktop, card)).toEqual({
      mode: 'balloon',
      top: 154,
      left: 994,
    });
  });

  it('computador: acima quando não cabe abaixo', () => {
    expect(placeCard({ top: 800, left: 600, width: 100, height: 40 }, desktop, card)).toEqual({
      mode: 'balloon',
      top: 546,
      left: 470,
    });
  });

  it('computador: ao lado de um alvo alto', () => {
    expect(placeCard({ top: 0, left: 0, width: 240, height: 900 }, desktop, card)).toEqual({
      mode: 'balloon',
      top: 12,
      left: 254,
    });
    expect(placeCard({ top: 0, left: 1126, width: 240, height: 900 }, desktop, card)).toEqual({
      mode: 'balloon',
      top: 12,
      left: 752,
    });
  });

  it('computador: alvo que ocupa tudo → centro', () => {
    expect(placeCard({ top: 0, left: 0, width: 1366, height: 900 }, desktop, card)).toEqual({
      mode: 'center',
    });
  });
});
