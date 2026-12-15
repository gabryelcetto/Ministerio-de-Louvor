import { describe, expect, it } from 'vitest';
import { lineFingerprint } from '@/lib/follow-timing';
import { buildFollowSheet, lineKeyOfSung } from './follow-lines';

const CHORDS = `{title: X}
{key: G}
{c: Verso}
[G]Amazing [C]grace
[D]how sweet the sound

[G]

{c: Refrão}
[Em]Glória a Deus`;

describe('buildFollowSheet', () => {
  it('com cifra: linhas cantadas recebem posição e impressão digital', () => {
    const sheet = buildFollowSheet({ chords: CHORDS, lyrics: null });
    expect(sheet.hasChords).toBe(true);
    expect(sheet.fps).toEqual([
      lineFingerprint('Amazing grace'),
      lineFingerprint('how sweet the sound'),
      lineFingerprint('Glória a Deus'),
    ]);
    const kinds = sheet.lines.map((l) => l.kind);
    expect(kinds).toEqual(['label', 'text', 'text', 'blank', 'text', 'blank', 'label', 'text']);
    expect(sheet.lines.filter((l) => l.sung !== null).map((l) => l.sung)).toEqual([0, 1, 2]);
    // linha só com acorde: aparece mas não é cantada
    expect(sheet.lines[4]?.sung).toBeNull();
  });

  it('transpor muda os acordes mostrados, não a impressão digital', () => {
    const a = buildFollowSheet({ chords: CHORDS, lyrics: null });
    const b = buildFollowSheet({ chords: CHORDS, lyrics: null, semitones: 2, baseKey: 'G' });
    expect(b.fps).toEqual(a.fps);
    expect(b.lines[1]?.segments[0]?.chord).toBe('A');
  });

  it('sem cifra usa a letra, ignorando rótulos de parte', () => {
    const sheet = buildFollowSheet({ chords: null, lyrics: '[Refrão]\nGlória a Deus\n\nAleluia:' });
    expect(sheet.hasChords).toBe(false);
    expect(sheet.fps).toEqual([lineFingerprint('Glória a Deus')]);
    expect(sheet.lines.map((l) => l.kind)).toEqual(['label', 'text', 'blank', 'label']);
  });

  it('chaves e colchetes no meio da letra viram texto', () => {
    const sheet = buildFollowSheet({ chords: null, lyrics: 'Canto [bis] sempre' });
    expect(sheet.lines[0]?.text).toBe('Canto [bis] sempre');
    expect(sheet.fps).toHaveLength(1);
  });

  it('sem nada devolve vazio', () => {
    const sheet = buildFollowSheet({ chords: null, lyrics: null });
    expect(sheet.fps).toEqual([]);
  });

  it('lineKeyOfSung acha a linha de tela', () => {
    const sheet = buildFollowSheet({ chords: CHORDS, lyrics: null });
    expect(lineKeyOfSung(sheet, 1)).toBe(2);
    expect(lineKeyOfSung(sheet, 9)).toBeNull();
  });
});
