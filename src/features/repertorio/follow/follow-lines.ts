/**
 * Linhas do modo Acompanhar. Uma única fonte de texto (a cifra, quando existe; senão a letra)
 * serve às duas visões — Cifra e Letra —, então as marcas de tempo valem nas duas.
 */
import { parseChordPro, transposeChordPro, type Segment } from '@/lib/chords';
import { isSectionLabel, lineFingerprint } from '@/lib/follow-timing';

export type FollowLineKind = 'blank' | 'label' | 'text';

export interface FollowLine {
  /** Posição na tela (0, 1, 2…), estável enquanto a letra não muda. */
  key: number;
  kind: FollowLineKind;
  segments: Segment[];
  /** Texto cantado (sem acordes). */
  text: string;
  /** Posição entre as linhas cantadas (as que recebem tempo); null = não é cantada. */
  sung: number | null;
}

export interface FollowSheet {
  lines: FollowLine[];
  /** Impressão digital de cada linha cantada, na ordem. */
  fps: string[];
  /** Há acordes para mostrar (liga o botão Cifra/Letra)? */
  hasChords: boolean;
}

const join = (segments: Segment[]) => segments.map((s) => s.text).join('');

/**
 * Monta as linhas da tela. Com cifra, ela (transposta só para exibir) é a fonte; sem cifra, a
 * letra. O texto das linhas independe do tom, então a impressão digital também.
 */
export function buildFollowSheet(input: {
  chords: string | null;
  lyrics: string | null;
  semitones?: number;
  baseKey?: string | null;
}): FollowSheet {
  const { chords, lyrics, semitones = 0, baseKey } = input;
  const useChords = Boolean(chords?.trim());
  const parsed = useChords
    ? parseChordPro(
        semitones === 0 ? chords! : transposeChordPro(chords!, semitones, { fromKey: baseKey }),
      )
    : parseChordPro((lyrics ?? '').replace(/\{/g, '(').replace(/\}/g, ')').replace(/\[/g, '⦗'));

  const lines: FollowLine[] = [];
  const fps: string[] = [];
  parsed.forEach((line) => {
    const key = lines.length;
    if (line.type === 'directive') return;
    if (line.type === 'empty') {
      lines.push({ key, kind: 'blank', segments: [], text: '', sung: null });
      return;
    }
    if (line.type === 'comment') {
      lines.push({
        key,
        kind: 'label',
        segments: [{ chord: null, text: line.text }],
        text: line.text,
        sung: null,
      });
      return;
    }
    const text = join(line.segments).replace(/⦗/g, '[').trim();
    const segments = useChords
      ? line.segments
      : line.segments.map((s) => ({ ...s, text: s.text.replace(/⦗/g, '[') }));
    if (isSectionLabel(text)) {
      lines.push({ key, kind: 'label', segments, text, sung: null });
      return;
    }
    const fp = lineFingerprint(text);
    if (!fp) {
      lines.push({ key, kind: 'text', segments, text, sung: null });
      return;
    }
    lines.push({ key, kind: 'text', segments, text, sung: fps.length });
    fps.push(fp);
  });
  return { lines, fps, hasChords: useChords };
}

/** Posição de tela de cada linha cantada (para rolar até ela). */
export function lineKeyOfSung(sheet: FollowSheet, sung: number): number | null {
  return sheet.lines.find((l) => l.sung === sung)?.key ?? null;
}
