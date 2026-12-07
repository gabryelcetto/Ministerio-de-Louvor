/**
 * Excluir evento definitivamente (events.manage, só evento cancelado ou terminado). Quem decide é
 * o banco (RPCs delete_event_impact e delete_event_permanently).
 *
 * Mesma ordem da música (features/repertorio/delete-song.ts): primeiro o banco, depois os
 * arquivos das gravações. O pior caso é um arquivo sobrando, que a limpeza diária apaga.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { removeAudioFiles } from '@/features/audio';
import { supabase } from '@/services/supabase';
import type { Json } from '@/types/app.types';
import type { EventSummary } from './schedule-utils';

/** Sem horário de término, o evento dura 3 horas (a mesma regra do banco). */
const DEFAULT_DURATION_MS = 3 * 60 * 60 * 1000;

/** Só para a interface: mostrar ou não "Excluir evento". */
export function canDeleteEvent(
  event: Pick<EventSummary, 'status' | 'starts_at' | 'ends_at'>,
  now: number = Date.now(),
): boolean {
  if (event.status === 'cancelled') return true;
  const end = event.ends_at
    ? Date.parse(event.ends_at)
    : Date.parse(event.starts_at) + DEFAULT_DURATION_MS;
  return end < now;
}

export interface DeleteEventImpact {
  /** Pessoas escaladas (sem repetir quem tem duas funções). */
  people: number;
  songs: number;
  recordings: number;
  /** Comunicados ainda não publicados cujo público é a equipe deste evento. */
  scheduledAnnouncements: number;
  canDelete: boolean;
  /** Por que não pode (texto do banco). */
  reason: string | null;
}

export function parseEventImpact(raw: Json | null): DeleteEventImpact {
  const value = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<
    string,
    unknown
  >;
  const count = (key: string) => Number(value[key]) || 0;
  return {
    people: count('assignments'),
    songs: count('songs'),
    recordings: count('recordings'),
    scheduledAnnouncements: count('scheduled_announcements'),
    canDelete: value.can_delete === true,
    reason: typeof value.reason === 'string' ? value.reason : null,
  };
}

export async function fetchDeleteEventImpact(eventId: string): Promise<DeleteEventImpact> {
  const { data, error } = await supabase.rpc('delete_event_impact', { p_event_id: eventId });
  if (error) throw error;
  return parseEventImpact(data);
}

export interface DeleteEventResult {
  /** Arquivos de gravação que ficaram no Storage. */
  leftover: string[];
}

export async function deleteEventPermanently(eventId: string): Promise<DeleteEventResult> {
  const { data, error } = await supabase.rpc('delete_event_permanently', { p_event_id: eventId });
  if (error) throw error;
  const leftover = await removeAudioFiles(data ?? []);
  if (leftover.length > 0) {
    // Caminhos registrados para a limpeza manual (docs/pendencias.md). Falhar aqui não muda nada
    // para quem excluiu: o aviso na tela já lista os arquivos.
    await supabase
      .from('audit_logs')
      .insert({
        action: 'storage_cleanup_pending',
        entity: 'storage',
        entity_id: eventId,
        details: { paths: leftover },
      })
      .then(
        () => undefined,
        () => undefined,
      );
  }
  return { leftover };
}

export function useDeleteEventImpact(eventId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['events', 'delete-impact', eventId],
    queryFn: () => fetchDeleteEventImpact(eventId),
    enabled,
    // Sempre conferir de novo: o evento pode ter mudado desde a última olhada.
    staleTime: 0,
    gcTime: 0,
  });
}

export function useDeleteEvent(eventId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => deleteEventPermanently(eventId),
    onSuccess: () => {
      // Escalas, agenda, painel, notificações, espaço usado… menos as consultas deste evento: a
      // tela dele ainda está aberta e daria "não encontrado" antes do aviso. Quem chama navega e
      // remove o cache delas.
      void client.invalidateQueries({
        predicate: ({ queryKey }) => !queryKey.includes(eventId),
      });
    },
  });
}
