/**
 * Modo Acompanhar: contas dos tempos de cada linha (sem DOM, sem React, sem rede).
 *
 * Uma "marca" diz em que segundo da mídia (vídeo do YouTube ou áudio de referência) uma linha da
 * letra começa: `{ line, t, fp }`. `line` é a posição da linha entre as linhas cantadas (as que têm
 * texto) e `fp` é uma impressão digital curta do texto da linha — NUNCA o texto: o que vai para o
 * banco não permite reconstruir a letra. Se a letra mudar, a marca é reencontrada pelo `fp`; a que
 * não achar linha vira "órfã" (aparece sinalizada, nunca é apagada sozinha).
 */

export const MAX_MARKS = 400;
export const MAX_OFFSET_MS = 30_000;
/** Quanto antes do toque a linha começa (tempo de reação de quem marca). */
export const MARK_LEAD_S = 0.3;
/** Duração assumida para a última linha, que não tem uma "próxima" para medir. */
export const LAST_LINE_S = 4;
/** Passo dos botões de ajuste fino. */
export const FINE_STEP_S = 0.1;
export const COARSE_STEP_S = 0.5;
export const FP_LENGTH = 8;

export interface Mark {
  /** Posição entre as linhas cantadas (0 = a primeira). */
  line: number;
  /** Segundo da mídia em que a linha começa. */
  t: number;
  /** Impressão digital do texto da linha (8 caracteres hexadecimais). */
  fp: string;
}

// ------------------------------------------------------------------------------ Impressão digital

/** Minúsculas, sem acento e sem pontuação: "Glória a Deus!" e "gloria a deus" são a mesma linha. */
export function normalizeLine(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** FNV-1a de 32 bits em hexadecimal (8 caracteres). Não é segurança: é só um identificador curto. */
function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(FP_LENGTH, '0');
}

/** `''` para linha sem letra (só acordes, só pontuação): essas linhas não recebem tempo. */
export function lineFingerprint(text: string): string {
  const normalized = normalizeLine(text);
  return normalized ? fnv1a(normalized) : '';
}

/** Impressão digital do conjunto: muda se alguma linha cantada mudar, entrar, sair ou trocar. */
export function setFingerprint(fps: readonly string[]): string {
  return fnv1a(fps.join('|'));
}

/** Rótulos de parte ("[Refrão]", "Refrão:") não são cantados e não recebem tempo. */
export function isSectionLabel(text: string): boolean {
  const trimmed = text.trim();
  return /^\[[^\]]*\]$/.test(trimmed) || (trimmed.length <= 20 && trimmed.endsWith(':'));
}

/** As linhas cantadas de uma letra simples (sem linhas em branco nem rótulos de parte). */
export function singableLines(content: string): string[] {
  return content
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !isSectionLabel(line) && lineFingerprint(line) !== '');
}

// -------------------------------------------------------------------------- Ler e validar do banco

/**
 * Lista de marcas vinda do banco (jsonb): descarta o que não tem o formato certo, ordena pela
 * linha e corta no máximo. Nunca lança: dado estranho vira lista menor.
 */
export function parseMarks(raw: unknown): Mark[] {
  if (!Array.isArray(raw)) return [];
  const marks: Mark[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const { line, t, fp } = item as Record<string, unknown>;
    if (
      typeof line !== 'number' ||
      !Number.isInteger(line) ||
      line < 0 ||
      typeof t !== 'number' ||
      !Number.isFinite(t) ||
      t < 0 ||
      typeof fp !== 'string' ||
      !/^[0-9a-f]{0,16}$/.test(fp)
    ) {
      continue;
    }
    marks.push({ line, t: Math.round(t * 10) / 10, fp });
  }
  return marks.sort((a, b) => a.line - b.line || a.t - b.t).slice(0, MAX_MARKS);
}

export function clampOffsetMs(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-MAX_OFFSET_MS, Math.min(MAX_OFFSET_MS, Math.round(value)));
}

// ------------------------------------------------------------------------------------ Reconciliar

export interface Reconciled {
  /** Tempo de cada linha cantada (`null` = sem marca). Mesmo tamanho de `fps`. */
  times: (number | null)[];
  /** Marcas que não acharam linha com a mesma impressão digital: ficam sinalizadas. */
  orphans: Mark[];
  /** Marcas que acharam a linha em outra posição (a letra foi reorganizada). */
  moved: number;
}

/**
 * Encaixa as marcas nas linhas de agora, como um "diff": alinha a lista de marcas com a lista de
 * linhas, sempre para frente, ligando as que têm a mesma impressão digital. Entre alinhamentos
 * possíveis (refrão repetido), vence o que liga mais marcas e, empatando, o que move menos cada
 * uma da posição guardada. O tempo só anda para frente; marca sem linha igual fica órfã.
 */
export function reconcileMarks(marks: readonly Mark[], fps: readonly string[]): Reconciled {
  const sorted = [...marks].sort((a, b) => a.line - b.line || a.t - b.t);
  const m = sorted.length;
  const n = fps.length;
  const times: (number | null)[] = fps.map(() => null);
  if (m === 0 || n === 0) return { times, orphans: sorted, moved: 0 };

  // Ganho de ligar a marca i à linha j: 1000 por ligação, menos a distância da posição guardada.
  const gain = (i: number, j: number): number => {
    const mark = sorted[i]!;
    if (mark.fp === '' || fps[j] !== mark.fp) return -1;
    return 1000 - Math.min(Math.abs(j - mark.line), 999);
  };

  const width = n + 1;
  const best = new Int32Array((m + 1) * width);
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      let value = Math.max(best[(i - 1) * width + j]!, best[i * width + j - 1]!);
      const g = gain(i - 1, j - 1);
      if (g > 0) value = Math.max(value, best[(i - 1) * width + j - 1]! + g);
      best[i * width + j] = value;
    }
  }

  const orphans: Mark[] = [];
  let moved = 0;
  let i = m;
  let j = n;
  while (i > 0 && j > 0) {
    const here = best[i * width + j]!;
    const g = gain(i - 1, j - 1);
    if (g > 0 && here === best[(i - 1) * width + j - 1]! + g) {
      const mark = sorted[i - 1]!;
      times[j - 1] = mark.t;
      if (j - 1 !== mark.line) moved += 1;
      i -= 1;
      j -= 1;
    } else if (here === best[(i - 1) * width + j]!) {
      orphans.push(sorted[i - 1]!);
      i -= 1;
    } else {
      j -= 1;
    }
  }
  while (i > 0) orphans.push(sorted[--i]!);
  return { times, orphans: orphans.reverse(), moved };
}

/** Marcas prontas para guardar: uma por linha com tempo, com a impressão digital de agora. */
export function marksFromTimes(fps: readonly string[], times: readonly (number | null)[]): Mark[] {
  const marks: Mark[] = [];
  times.forEach((t, line) => {
    if (t === null || t === undefined || !Number.isFinite(t)) return;
    marks.push({ line, t: Math.max(0, Math.round(t * 10) / 10), fp: fps[line] ?? '' });
  });
  return marks.slice(0, MAX_MARKS);
}

// -------------------------------------------------------------------------------------- Localizar

export interface TimedIndex {
  /** Posição (entre as linhas cantadas) de cada linha com tempo, em ordem. */
  lines: number[];
  /** Tempo de cada uma, sem nunca voltar atrás (um ajuste errado não embaralha a ordem). */
  times: number[];
}

export function timedIndex(times: readonly (number | null)[]): TimedIndex {
  const lines: number[] = [];
  const sorted: number[] = [];
  let floor = 0;
  times.forEach((t, line) => {
    if (t === null || t === undefined || !Number.isFinite(t)) return;
    floor = Math.max(floor, t);
    lines.push(line);
    sorted.push(floor);
  });
  return { lines, times: sorted };
}

/** O tempo da mídia visto pelas marcas (positivo = as linhas acendem mais tarde). */
export const markTime = (mediaTime: number, offsetMs: number): number =>
  mediaTime - offsetMs / 1000;

/**
 * Posição, dentro de `index`, da última linha que já começou em `t` (busca binária). `-1` = ainda
 * antes da primeira.
 */
export function locate(index: TimedIndex, t: number): number {
  let low = 0;
  let high = index.times.length - 1;
  let found = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (index.times[mid]! <= t) {
      found = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return found;
}

/**
 * Quanto da linha já passou (0 a 1), pela distância até a próxima. A última linha usa
 * `LAST_LINE_S` (ou até o fim da mídia, se conhecido e maior que isso).
 */
export function lineProgress(
  index: TimedIndex,
  position: number,
  t: number,
  mediaEnd?: number,
): number {
  const start = index.times[position];
  if (start === undefined) return 0;
  const next = index.times[position + 1];
  let end = next ?? start + LAST_LINE_S;
  if (next === undefined && mediaEnd && mediaEnd > end) end = Math.min(mediaEnd, start + 12);
  const span = end - start;
  if (span <= 0) return 1;
  return Math.max(0, Math.min(1, (t - start) / span));
}

// ------------------------------------------------------------------------------------------ Marcar

/** O tempo a gravar quando a pessoa toca: um pouco antes do toque, nunca antes da linha anterior. */
export function captureTime(current: number, previous: number | null): number {
  const t = Math.max(0, current - MARK_LEAD_S, previous ?? 0);
  return Math.round(t * 10) / 10;
}

/** Ajuste fino de uma linha (±0,1 s / ±0,5 s): em décimos de segundo, nunca abaixo de zero. */
export function shiftTime(t: number, deltaSeconds: number): number {
  return Math.max(0, Math.round((t + deltaSeconds) * 10) / 10);
}

/** 83,4 → "1:23,4". */
export function formatMarkTime(t: number): string {
  const whole = Math.max(0, t);
  const minutes = Math.floor(whole / 60);
  const seconds = (whole - minutes * 60).toFixed(1).replace('.', ',');
  return `${minutes}:${seconds.padStart(4, '0')}`;
}

/** As marcas foram feitas com a letra/cifra de agora? Se mudou, vale conferir na revisão. */
export function timingsOutdated(
  savedFp: string | null | undefined,
  fps: readonly string[],
): boolean {
  return Boolean(savedFp) && savedFp !== setFingerprint(fps);
}
