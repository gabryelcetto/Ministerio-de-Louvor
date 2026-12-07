/**
 * O que a pessoa já viu. O banco (tour_progress) é a fonte da verdade; uma cópia no aparelho
 * evita repetir o tutorial sem internet ou antes de a gravação chegar ao banco. `pending` marca
 * o que ainda não chegou.
 */
import type { TourOutcome } from './types';

export interface SeenTour {
  version: number;
  outcome: TourOutcome;
  pending?: boolean;
}

export type Progress = Record<string, SeenTour>;

export interface ProgressRow {
  tour_key: string;
  version: number;
  outcome: string;
}

const isOutcome = (value: unknown): value is TourOutcome =>
  value === 'completed' || value === 'skipped';

const isVersion = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1;

/** Lê a cópia do aparelho. null = não há cópia (ou está ilegível). */
export function parseProgress(raw: string | null): Progress | null {
  if (raw === null) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const progress: Progress = {};
  for (const [key, value] of Object.entries(data)) {
    const entry = value as Partial<SeenTour> | null;
    if (!entry || !isVersion(entry.version) || !isOutcome(entry.outcome)) continue;
    progress[key] = {
      version: entry.version,
      outcome: entry.outcome,
      ...(entry.pending === true ? { pending: true } : {}),
    };
  }
  return progress;
}

export function seenVersion(progress: Progress, key: string): number | null {
  return progress[key]?.version ?? null;
}

/** Anota que viu (a versão nunca diminui), pendente de envio. */
export function recordSeen(
  progress: Progress,
  key: string,
  version: number,
  outcome: TourOutcome,
): Progress {
  const previous = progress[key]?.version ?? 0;
  return { ...progress, [key]: { version: Math.max(version, previous), outcome, pending: true } };
}

/** O banco confirmou esta versão: deixa de estar pendente. */
export function markSynced(progress: Progress, key: string, version: number): Progress {
  const entry = progress[key];
  if (!entry || entry.version !== version) return progress;
  return { ...progress, [key]: { version, outcome: entry.outcome } };
}

/**
 * Junta a resposta do banco com a cópia do aparelho. Vale o banco; do aparelho só sobrevive o
 * que está pendente e é mais novo que o banco (o resto pode ter sido apagado em outro aparelho
 * com "Rever todos"). `toSend` são as pendências a gravar de novo.
 */
export function mergeProgress(
  rows: readonly ProgressRow[],
  local: Progress | null,
): { progress: Progress; toSend: string[] } {
  const progress: Progress = {};
  for (const row of rows) {
    if (isVersion(row.version) && isOutcome(row.outcome)) {
      progress[row.tour_key] = { version: row.version, outcome: row.outcome };
    }
  }
  const toSend: string[] = [];
  for (const [key, entry] of Object.entries(local ?? {})) {
    if (!entry.pending) continue;
    if (entry.version > (progress[key]?.version ?? 0)) {
      progress[key] = entry;
      toSend.push(key);
    }
  }
  return { progress, toSend };
}
