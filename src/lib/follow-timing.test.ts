// Contas do modo Acompanhar. Nenhuma letra real: só versos inventados.
import { describe, expect, it } from 'vitest';
import {
  captureTime,
  clampOffsetMs,
  formatMarkTime,
  isSectionLabel,
  LAST_LINE_S,
  lineFingerprint,
  lineProgress,
  locate,
  MARK_LEAD_S,
  marksFromTimes,
  MAX_MARKS,
  MAX_OFFSET_MS,
  markTime,
  normalizeLine,
  parseMarks,
  reconcileMarks,
  setFingerprint,
  shiftTime,
  singableLines,
  timedIndex,
  timingsOutdated,
  type Mark,
} from './follow-timing';

const LYRICS = [
  'Luz da manhã que chega',
  'Traz esperança ao coração',
  'Cantamos, cantamos juntos',
  'Luz da manhã que chega',
  'Traz esperança ao coração',
];
const fps = LYRICS.map(lineFingerprint);
const mark = (line: number, t: number, fp = fps[line]!): Mark => ({ line, t, fp });

describe('impressão digital', () => {
  it('ignora maiúsculas, acentos, pontuação e espaços', () => {
    expect(lineFingerprint('Glória a Deus!')).toBe(lineFingerprint('  gloria   a deus '));
    expect(normalizeLine('Ação, Coração…')).toBe('acao coracao');
  });

  it('muda quando o texto muda', () => {
    expect(lineFingerprint('Luz da manhã')).not.toBe(lineFingerprint('Luz da tarde'));
  });

  it('são 8 caracteres hexadecimais e nunca guardam o texto', () => {
    for (const line of LYRICS) {
      const fp = lineFingerprint(line);
      expect(fp).toMatch(/^[0-9a-f]{8}$/);
      expect(line.toLowerCase()).not.toContain(fp);
    }
    // Um texto longo continua em 8 caracteres: não dá para reconstruir a letra.
    expect(lineFingerprint('palavra '.repeat(500))).toHaveLength(8);
  });

  it('linha sem letra (acordes, pontuação) fica sem impressão digital', () => {
    expect(lineFingerprint('')).toBe('');
    expect(lineFingerprint('  ...  ')).toBe('');
    expect(lineFingerprint('— !')).toBe('');
  });

  it('o conjunto muda se uma linha mudar, sair ou trocar de lugar', () => {
    const base = setFingerprint(fps);
    expect(setFingerprint(fps)).toBe(base);
    expect(setFingerprint(fps.slice(1))).not.toBe(base);
    expect(setFingerprint([...fps].reverse())).not.toBe(base);
    expect(setFingerprint([lineFingerprint('outra'), ...fps.slice(1)])).not.toBe(base);
  });
});

describe('linhas cantadas', () => {
  it('tira linhas em branco, rótulos de parte e linhas sem letra', () => {
    const content = '[Refrão]\nLuz da manhã\n\nRefrão:\n  Traz esperança  \n...\r\nFim';
    expect(singableLines(content)).toEqual(['Luz da manhã', 'Traz esperança', 'Fim']);
  });

  it('rótulo de parte: só entre colchetes ou curto com dois-pontos', () => {
    expect(isSectionLabel('[Coro]')).toBe(true);
    expect(isSectionLabel('Estrofe 1:')).toBe(true);
    expect(isSectionLabel('Aleluia')).toBe(false);
    expect(isSectionLabel('Um verso bem comprido que termina assim:')).toBe(false);
  });
});

describe('ler marcas do banco', () => {
  it('aceita o formato certo, ordena e arredonda para décimos', () => {
    expect(parseMarks([mark(2, 30.04), mark(0, 5), { line: 1, t: 12.25, fp: 'abcdef12' }])).toEqual(
      [mark(0, 5), { line: 1, t: 12.3, fp: 'abcdef12' }, mark(2, 30)],
    );
  });

  it.each([
    null,
    undefined,
    'texto',
    42,
    {},
    [null, 1, 'x', []],
    [{ line: 'a', t: 1, fp: '' }],
    [{ line: 1.5, t: 1, fp: '' }],
    [{ line: -1, t: 1, fp: '' }],
    [{ line: 0, t: -1, fp: '' }],
    [{ line: 0, t: Number.NaN, fp: '' }],
    [{ line: 0, t: Infinity, fp: '' }],
    [{ line: 0, t: 1, fp: 'ZZZ' }],
    [{ line: 0, t: 1, fp: 'a'.repeat(17) }],
    [{ line: 0, t: 1 }],
  ])('dado estranho vira lista vazia, sem lançar: %j', (raw) => {
    expect(parseMarks(raw)).toEqual([]);
  });

  it('descarta só o item ruim e respeita o máximo', () => {
    expect(parseMarks([mark(0, 1), { line: 'x' }, mark(1, 2)])).toHaveLength(2);
    const many = Array.from({ length: MAX_MARKS + 50 }, (_, i) => ({ line: i, t: i, fp: '' }));
    expect(parseMarks(many)).toHaveLength(MAX_MARKS);
  });

  it('o ajuste global fica entre ±30 s', () => {
    expect(clampOffsetMs(1234.6)).toBe(1235);
    expect(clampOffsetMs(99_999)).toBe(MAX_OFFSET_MS);
    expect(clampOffsetMs(-99_999)).toBe(-MAX_OFFSET_MS);
    expect(clampOffsetMs(Number.NaN)).toBe(0);
  });
});

describe('reconciliar marcas com a letra de agora', () => {
  const marks = [mark(0, 5), mark(1, 9), mark(2, 14), mark(3, 20), mark(4, 24)];

  it('letra igual: cada marca na sua linha, nada órfão', () => {
    const out = reconcileMarks(marks, fps);
    expect(out.times).toEqual([5, 9, 14, 20, 24]);
    expect(out.orphans).toEqual([]);
    expect(out.moved).toBe(0);
  });

  it('linha nova no começo: as marcas acompanham o texto, não a posição', () => {
    const now = [lineFingerprint('Verso novo'), ...fps];
    const out = reconcileMarks(marks, now);
    expect(out.times).toEqual([null, 5, 9, 14, 20, 24]);
    expect(out.orphans).toEqual([]);
    expect(out.moved).toBe(5);
  });

  it('linha que saiu: a marca fica órfã (sinalizada, não apagada) e as outras seguem', () => {
    const now = fps.filter((_, i) => i !== 2);
    const out = reconcileMarks(marks, now);
    expect(out.orphans).toEqual([mark(2, 14)]);
    expect(out.times).toEqual([5, 9, 20, 24]);
  });

  it('linha editada vira órfã e a nova fica sem tempo', () => {
    const now = [...fps];
    now[1] = lineFingerprint('Traz paz ao coração');
    const out = reconcileMarks(marks, now);
    expect(out.orphans.map((m) => m.line)).toEqual([1]);
    expect(out.times[1]).toBeNull();
    expect(out.times[0]).toBe(5);
  });

  it('refrão repetido: cada repetição fica com a sua marca, em ordem', () => {
    const out = reconcileMarks(marks, fps);
    expect(out.times[0]).toBe(5);
    expect(out.times[3]).toBe(20);
    expect(out.times[1]).toBe(9);
    expect(out.times[4]).toBe(24);
  });

  it('repetição apagada: a marca da segunda vez vai para a mais perto, sem passar a anterior', () => {
    const now = fps.slice(0, 3); // só a primeira vez do refrão
    const out = reconcileMarks(marks, now);
    expect(out.times).toEqual([5, 9, 14]);
    expect(out.orphans.map((m) => m.line)).toEqual([3, 4]);
  });

  it('letra reorganizada: o tempo nunca anda para trás (o que sobra é órfão)', () => {
    const now = [fps[2]!, fps[0]!, fps[1]!];
    const out = reconcileMarks([mark(0, 5), mark(1, 9), mark(2, 14)], now);
    const timed = out.times.filter((t): t is number => t !== null);
    expect(timed).toEqual([...timed].sort((a, b) => a - b));
    expect(out.orphans.length).toBeGreaterThan(0);
  });

  it('marca sem impressão digital é órfã; letra vazia deixa tudo órfão', () => {
    expect(reconcileMarks([{ line: 0, t: 1, fp: '' }], fps).orphans).toHaveLength(1);
    const empty = reconcileMarks(marks, []);
    expect(empty.times).toEqual([]);
    expect(empty.orphans).toHaveLength(5);
  });

  it('sem marcas: tudo sem tempo', () => {
    expect(reconcileMarks([], fps)).toEqual({
      times: [null, null, null, null, null],
      orphans: [],
      moved: 0,
    });
  });

  it('não depende da ordem em que as marcas chegam', () => {
    const shuffled = [marks[3]!, marks[0]!, marks[4]!, marks[1]!, marks[2]!];
    expect(reconcileMarks(shuffled, fps)).toEqual(reconcileMarks(marks, fps));
  });
});

describe('marcas a partir dos tempos', () => {
  it('uma por linha com tempo, com a impressão digital de agora', () => {
    expect(marksFromTimes(fps, [5, null, 14.04, null, 24])).toEqual([
      mark(0, 5),
      mark(2, 14),
      mark(4, 24),
    ]);
  });

  it('ignora tempo inválido e respeita o máximo', () => {
    expect(marksFromTimes(fps, [Number.NaN, 3])).toEqual([mark(1, 3)]);
    const many = Array.from({ length: MAX_MARKS + 10 }, (_, i) => i);
    expect(marksFromTimes(many.map(String), many)).toHaveLength(MAX_MARKS);
  });

  it('ida e volta: marcar e reconciliar devolve os mesmos tempos', () => {
    const times = [5, 9, null, 20, 24.5];
    expect(reconcileMarks(marksFromTimes(fps, times), fps).times).toEqual(times);
  });
});

describe('localizar a linha pelo tempo', () => {
  const times = [5, 9, null, 20, 24];
  const index = timedIndex(times);

  it('só as linhas com tempo entram, em ordem', () => {
    expect(index.lines).toEqual([0, 1, 3, 4]);
    expect(index.times).toEqual([5, 9, 20, 24]);
  });

  it('antes da primeira: -1; depois, a última que já começou', () => {
    expect(locate(index, 0)).toBe(-1);
    expect(locate(index, 4.99)).toBe(-1);
    expect(locate(index, 5)).toBe(0);
    expect(locate(index, 8.9)).toBe(0);
    expect(locate(index, 9)).toBe(1);
    expect(locate(index, 19.99)).toBe(1); // a linha sem tempo não conta
    expect(locate(index, 20)).toBe(2);
    expect(locate(index, 9999)).toBe(3);
  });

  it('é a mesma resposta de uma busca linear, em qualquer tempo', () => {
    const many = timedIndex(Array.from({ length: 300 }, (_, i) => (i % 7 === 0 ? null : i * 1.7)));
    const linear = (t: number) => {
      let found = -1;
      many.times.forEach((x, i) => {
        if (x <= t) found = i;
      });
      return found;
    };
    for (let t = -1; t < 520; t += 0.37) expect(locate(many, t)).toBe(linear(t));
  });

  it('lista vazia: nunca acha', () => {
    expect(locate(timedIndex([]), 10)).toBe(-1);
    expect(locate(timedIndex([null, null]), 10)).toBe(-1);
  });

  it('tempo que volta atrás (ajuste errado) não embaralha a ordem', () => {
    const odd = timedIndex([10, 4, 12]);
    expect(odd.times).toEqual([10, 10, 12]);
    expect(locate(odd, 11)).toBe(1);
  });

  it('o ajuste global desloca o tempo visto pelas marcas', () => {
    expect(markTime(10, 0)).toBe(10);
    expect(markTime(10, 1500)).toBe(8.5);
    expect(markTime(10, -2000)).toBe(12);
    expect(locate(index, markTime(5.5, 1000))).toBe(-1);
    expect(locate(index, markTime(6.1, 1000))).toBe(0);
  });
});

describe('progresso da linha', () => {
  const index = timedIndex([10, 20, 30]);

  it('vai de 0 a 1 até a próxima linha', () => {
    expect(lineProgress(index, 0, 10)).toBe(0);
    expect(lineProgress(index, 0, 15)).toBeCloseTo(0.5);
    expect(lineProgress(index, 0, 20)).toBe(1);
  });

  it('nunca sai de 0 a 1', () => {
    expect(lineProgress(index, 0, 0)).toBe(0);
    expect(lineProgress(index, 1, 99)).toBe(1);
  });

  it('a última linha usa uma duração assumida (ou o fim da mídia, se maior)', () => {
    expect(lineProgress(index, 2, 30 + LAST_LINE_S / 2)).toBeCloseTo(0.5);
    expect(lineProgress(index, 2, 40)).toBe(1);
    expect(lineProgress(index, 2, 33, 60)).toBeCloseTo(3 / 12);
    expect(lineProgress(index, 2, 33, 31)).toBeCloseTo(3 / LAST_LINE_S);
  });

  it('posição inexistente e linhas com o mesmo tempo não dividem por zero', () => {
    expect(lineProgress(index, 9, 5)).toBe(0);
    expect(lineProgress(timedIndex([5, 5]), 0, 6)).toBe(1);
  });
});

describe('marcar tempos', () => {
  it('grava um pouco antes do toque', () => {
    expect(captureTime(10, null)).toBe(9.7);
    expect(MARK_LEAD_S).toBe(0.3);
  });

  it('nunca antes de zero nem antes da linha anterior', () => {
    expect(captureTime(0.1, null)).toBe(0);
    expect(captureTime(10, 9.9)).toBe(9.9);
    expect(captureTime(10, 12)).toBe(12);
  });

  it('ajuste fino em décimos, sem passar de zero', () => {
    expect(shiftTime(10, 0.1)).toBe(10.1);
    expect(shiftTime(10, -0.5)).toBe(9.5);
    expect(shiftTime(0.2, -0.5)).toBe(0);
    expect(shiftTime(0.1 + 0.2, 0)).toBe(0.3);
  });

  it('formata minutos e décimos', () => {
    expect(formatMarkTime(0)).toBe('0:00,0');
    expect(formatMarkTime(5.04)).toBe('0:05,0');
    expect(formatMarkTime(83.4)).toBe('1:23,4');
    expect(formatMarkTime(600)).toBe('10:00,0');
    expect(formatMarkTime(-3)).toBe('0:00,0');
  });

  it('avisa quando a letra mudou desde que as marcas foram feitas', () => {
    const saved = setFingerprint(fps);
    expect(timingsOutdated(saved, fps)).toBe(false);
    expect(timingsOutdated(saved, fps.slice(1))).toBe(true);
    expect(timingsOutdated(null, fps)).toBe(false);
    expect(timingsOutdated('', fps)).toBe(false);
  });
});

describe('desempenho no pior caso', () => {
  it('400 marcas contra 500 linhas reconciliam e localizam rápido', () => {
    const fps = Array.from({ length: 500 }, (_, i) => `${(i % 120).toString(16).padStart(8, '0')}`);
    const marks = Array.from({ length: 400 }, (_, i) => ({
      line: i,
      t: i * 2,
      fp: fps[i] ?? '',
    }));
    const started = performance.now();
    const result = reconcileMarks(marks, fps);
    const index = timedIndex(result.times);
    for (let t = 0; t < 900; t += 0.05) locate(index, t);
    expect(performance.now() - started).toBeLessThan(1500);
    expect(index.lines.length).toBeGreaterThan(0);
  });
});
