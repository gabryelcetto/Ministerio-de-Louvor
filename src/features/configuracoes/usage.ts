/**
 * Uso do plano gratuito (banco e áudios), no formato da RPC usage_snapshot.
 * Limites e limiar de aviso vêm sempre do banco (tabela usage_limits): nada de número fixo aqui.
 */
export interface ResourceUsage {
  usedBytes: number;
  limitBytes: number;
  /** Já arredondado pelo banco, com uma casa decimal. */
  percent: number;
  /** A partir daqui o banco avisa os administradores. */
  alertPercent: number;
  alerting: boolean;
}

export interface PlanUsage {
  database: ResourceUsage;
  storage: ResourceUsage;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseResource(value: unknown): ResourceUsage {
  if (!isRecord(value)) throw new Error('usage_snapshot: recurso ausente');
  const read = (key: string) => {
    const n = Number(value[key]);
    if (value[key] === null || value[key] === undefined || !Number.isFinite(n) || n < 0) {
      throw new Error(`usage_snapshot: ${key} inválido`);
    }
    return n;
  };
  const limitBytes = read('limit_bytes');
  if (limitBytes === 0) throw new Error('usage_snapshot: limite zerado');
  return {
    usedBytes: read('used_bytes'),
    limitBytes,
    percent: read('percent'),
    alertPercent: read('alert_percent'),
    alerting: value.alerting === true,
  };
}

/** Recusa resposta incompleta: a tela mostra erro em vez de uma barra com número inventado. */
export function parsePlanUsage(data: unknown): PlanUsage {
  if (!isRecord(data)) throw new Error('usage_snapshot: resposta inesperada');
  return { database: parseResource(data.database), storage: parseResource(data.storage) };
}

/** "2,8%", "85%", "101,3%". */
export function formatPercent(percent: number): string {
  return `${percent.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
}

/** Largura da barra: de 1% (para aparecer) a 100% (não transborda). */
export function barPercent(percent: number): number {
  return Math.min(100, Math.max(1, percent));
}
