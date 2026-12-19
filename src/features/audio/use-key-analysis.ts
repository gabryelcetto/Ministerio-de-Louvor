import { useState } from 'react';
import type { ChartInfo, KeyAnalysis } from '@/lib/audio/key-detect';
import { analyzeBlob } from '@/lib/audio/key-detect-client';
import { friendlyError } from '@/lib/errors';
import { useSetMediaKey, type MediaItem } from './api';

/** Mensagens quando a análise não achou um tom. */
export const KEY_FAILURE_MESSAGES: Record<NonNullable<KeyAnalysis['motivo']>, string> = {
  silencio: 'Este áudio parece estar em silêncio, então não deu para descobrir o tom.',
  ruido: 'Não achamos um tom claro neste áudio (muito ruído ou pouca melodia).',
  curto: 'O áudio é curto demais para descobrir o tom (precisa de uns 8 segundos).',
  grande: 'O arquivo é grande demais para analisar aqui.',
  cancelado: 'A análise foi cancelada.',
  tempo: 'A análise demorou demais e foi interrompida.',
};

/** Uma análise por vez no app inteiro (o celular fraco não aguenta duas ao mesmo tempo). */
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

/**
 * Envio em lote: descobre tom e BPM de um arquivo recém-enviado, na mesma fila de um por vez.
 * Melhor esforço: se não der, o áudio fica sem tom e a pessoa define depois.
 */
export function analyzeInBackground(
  blob: Blob,
  getChart: () => Promise<ChartInfo | null>,
  save: (result: KeyAnalysis) => Promise<unknown>,
): Promise<void> {
  return enqueue(async () => {
    try {
      const chart = await getChart().catch(() => null);
      const result = await analyzeBlob(blob, { chart });
      if (result.tom || result.bpm) await save(result);
    } catch {
      // Fica sem tom.
    }
  });
}

/**
 * Descobre o tom dos áudios de referência em segundo plano e grava o resultado (origem "auto").
 * `status` diz quais estão sendo analisados; `errors`, por que uma análise não deu certo.
 */
export function useKeyAnalysis(songId: string, chart: ChartInfo | null) {
  const save = useSetMediaKey(songId);
  const [analyzing, setAnalyzing] = useState<ReadonlySet<string>>(new Set());
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({});

  const mark = (id: string, on: boolean) =>
    setAnalyzing((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const run = (id: string, getBlob: () => Promise<Blob>) => {
    mark(id, true);
    setErrors((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    return enqueue(async () => {
      try {
        const result = await analyzeBlob(await getBlob(), { chart });
        if (!result.tom && !result.bpm) {
          setErrors((prev) => ({
            ...prev,
            [id]: KEY_FAILURE_MESSAGES[result.motivo ?? 'ruido'],
          }));
          return;
        }
        await save.mutateAsync({
          id,
          key: result.tom,
          confidence: result.tom ? result.confianca : null,
          source: result.tom ? 'auto' : null,
          bpm: result.bpm,
        });
        if (!result.tom) {
          setErrors((prev) => ({
            ...prev,
            [id]: KEY_FAILURE_MESSAGES[result.motivo ?? 'ruido'],
          }));
        }
      } catch (error) {
        setErrors((prev) => ({
          ...prev,
          [id]: friendlyError(error, 'Não foi possível descobrir o tom.'),
        }));
      } finally {
        mark(id, false);
      }
    });
  };

  return {
    analyzing,
    errors,
    /** Há alguma análise em andamento? ("Descobrir tom" fica desligado: um por vez.) */
    busy: analyzing.size > 0,
    /** Analisa um arquivo que acabou de ser enviado (já está na memória). */
    analyzeFile: (id: string, blob: Blob) => run(id, () => Promise.resolve(blob)),
    /** Baixa o áudio pelo link temporário e analisa (áudios antigos e gravações). */
    discover: (item: Pick<MediaItem, 'id' | 'url'>) =>
      run(item.id, async () => {
        if (!item.url) throw new Error('Link do áudio indisponível.');
        const response = await fetch(item.url);
        if (!response.ok) throw new Error('Não foi possível baixar o áudio.');
        return response.blob();
      }),
    /** Confirma o tom sugerido ("Confirmar") ou grava um tom corrigido à mão ("Corrigir"). */
    setManual: (item: Pick<MediaItem, 'id'>, key: string) =>
      save.mutateAsync({ id: item.id, key, confidence: 1, source: 'manual' }),
    saving: save.isPending,
    saveError: save.error,
  };
}
