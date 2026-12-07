/**
 * Excluir música definitivamente (songs.delete, só música arquivada). Quem decide é o banco
 * (RPCs delete_song_impact e delete_song_permanently).
 *
 * Ordem: primeiro o banco, depois os arquivos. Se o contrário, uma recusa (escala futura criada
 * no meio do caminho, queda de rede) deixaria a música viva e sem áudio, sem volta. Nesta ordem,
 * o pior caso é um arquivo sobrando, que a limpeza diária apaga (arquivo sem registro).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { removeAudioFiles } from '@/features/audio';
import { supabase } from '@/services/supabase';
import type { Json } from '@/types/app.types';

export interface DeleteSongImpact {
  /** Eventos que ainda não terminaram: impedem a exclusão. */
  futureEvents: { id: string; title: string; startsAt: string }[];
  pastEvents: number;
  cancelledEvents: number;
  referenceAudios: number;
}

export function parseDeleteImpact(raw: Json | null): DeleteSongImpact {
  const value = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<
    string,
    unknown
  >;
  const count = (key: string) => Number(value[key]) || 0;
  const future = Array.isArray(value.future_events) ? value.future_events : [];
  return {
    futureEvents: (future as { id: string; title: string; starts_at: string }[]).map((e) => ({
      id: e.id,
      title: e.title,
      startsAt: e.starts_at,
    })),
    pastEvents: count('past_events'),
    cancelledEvents: count('cancelled_events'),
    referenceAudios: count('reference_audios'),
  };
}

/** A confirmação digitada vale sem diferenciar maiúsculas nem espaços nas pontas. */
export function titleMatches(typed: string, title: string): boolean {
  const normalize = (v: string) => v.normalize('NFC').trim().toLocaleLowerCase('pt-BR');
  return normalize(typed) !== '' && normalize(typed) === normalize(title);
}

export async function fetchDeleteImpact(songId: string): Promise<DeleteSongImpact> {
  const { data, error } = await supabase.rpc('delete_song_impact', { p_song_id: songId });
  if (error) throw error;
  return parseDeleteImpact(data);
}

export interface DeleteSongResult {
  /** Arquivos de áudio que ficaram no Storage. */
  leftover: string[];
}

export async function deleteSongPermanently(songId: string): Promise<DeleteSongResult> {
  const { data, error } = await supabase.rpc('delete_song_permanently', { p_song_id: songId });
  if (error) throw error;
  const leftover = await removeAudioFiles(data ?? []);
  if (leftover.length > 0) {
    // Deixa os caminhos registrados para a limpeza manual (ver docs/pendencias.md). Falhar aqui
    // não muda nada para quem excluiu: o aviso na tela já lista os arquivos.
    await supabase
      .from('audit_logs')
      .insert({
        action: 'storage_cleanup_pending',
        entity: 'storage',
        entity_id: songId,
        details: { paths: leftover },
      })
      .then(
        () => undefined,
        () => undefined,
      );
  }
  return { leftover };
}

export function useDeleteImpact(songId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['songs', 'delete-impact', songId],
    queryFn: () => fetchDeleteImpact(songId),
    enabled,
    // Sempre conferir de novo: a escala pode ter mudado desde a última olhada.
    staleTime: 0,
    gcTime: 0,
  });
}

export function useDeleteSong(songId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => deleteSongPermanently(songId),
    onSuccess: () => {
      // As consultas desta música não recarregam: a tela dela ainda pode estar aberta e daria
      // "não encontrada" antes do aviso. Quem chama navega e remove o cache dela.
      void client.invalidateQueries({
        predicate: ({ queryKey }) => !(queryKey[0] === 'songs' && queryKey[2] === songId),
      });
    },
  });
}
