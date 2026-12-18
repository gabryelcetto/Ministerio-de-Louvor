/**
 * Tempos das linhas (tabela song_timings). Ler: qualquer integrante ativo. Gravar: quem tem
 * songs.manage (RLS). Não há upsert: o cliente só tem UPDATE em marks/offset_ms/chords_fp/origin
 * (a fonte não muda depois de criada), então a gravação procura a linha e escolhe insert ou update.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clampOffsetMs, parseMarks, type Mark } from '@/lib/follow-timing';
import { requireAffected } from '@/lib/errors';
import { supabase } from '@/services/supabase';
import type { Json } from '@/types/database.types';

export type SourceKind = 'link' | 'audio';

export interface SongTimings {
  id: string;
  sourceKind: SourceKind;
  sourceId: string;
  marks: Mark[];
  offsetMs: number;
  /** Impressão digital da letra no momento da marcação (null = desconhecida). */
  chordsFp: string | null;
  origin: 'manual' | 'lrclib';
  updatedAt: string;
}

export const timingsKey = (songId: string) => ['song-timings', songId] as const;

async function fetchTimings(songId: string): Promise<SongTimings[]> {
  const { data, error } = await supabase
    .from('song_timings')
    .select('id, source_kind, source_id, marks, offset_ms, chords_fp, origin, updated_at')
    .eq('song_id', songId);
  if (error) throw error;
  return data.map((row) => ({
    id: row.id,
    sourceKind: row.source_kind === 'audio' ? 'audio' : 'link',
    sourceId: row.source_id,
    marks: parseMarks(row.marks),
    offsetMs: clampOffsetMs(row.offset_ms),
    chordsFp: row.chords_fp,
    origin: row.origin === 'lrclib' ? 'lrclib' : 'manual',
    updatedAt: row.updated_at,
  }));
}

export function useSongTimings(songId: string) {
  return useQuery({
    queryKey: timingsKey(songId),
    queryFn: () => fetchTimings(songId),
    staleTime: 60_000,
  });
}

/** O tempo da fonte escolhida (null = ainda sem tempos). */
export function timingsFor(
  all: readonly SongTimings[] | undefined,
  kind: SourceKind,
  sourceId: string,
): SongTimings | null {
  return all?.find((t) => t.sourceKind === kind && t.sourceId === sourceId) ?? null;
}

export interface SaveTimingsInput {
  songId: string;
  sourceKind: SourceKind;
  sourceId: string;
  marks: Mark[];
  offsetMs: number;
  chordsFp: string | null;
}

export async function saveSongTimings(input: SaveTimingsInput): Promise<void> {
  const values = {
    marks: input.marks as unknown as NonNullable<Json>,
    offset_ms: clampOffsetMs(input.offsetMs),
    chords_fp: input.chordsFp,
    origin: 'manual' as const,
  };
  const { data: existing, error: findError } = await supabase
    .from('song_timings')
    .select('id')
    .eq('song_id', input.songId)
    .eq('source_kind', input.sourceKind)
    .eq('source_id', input.sourceId)
    .maybeSingle();
  if (findError) throw findError;

  if (existing) {
    const { data, error } = await supabase
      .from('song_timings')
      .update(values)
      .eq('id', existing.id)
      .select('id');
    if (error) throw error;
    requireAffected(data);
    return;
  }
  const { data, error } = await supabase
    .from('song_timings')
    .insert({
      song_id: input.songId,
      source_kind: input.sourceKind,
      source_id: input.sourceId,
      ...values,
    })
    .select('id');
  if (error) throw error;
  requireAffected(data);
}

export async function deleteSongTimings(id: string): Promise<void> {
  const { data, error } = await supabase.from('song_timings').delete().eq('id', id).select('id');
  if (error) throw error;
  requireAffected(data);
}

export function useSaveSongTimings(songId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: Omit<SaveTimingsInput, 'songId'>) => saveSongTimings({ ...input, songId }),
    onSuccess: () => client.invalidateQueries({ queryKey: timingsKey(songId) }),
  });
}

export function useDeleteSongTimings(songId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteSongTimings(id),
    onSuccess: () => client.invalidateQueries({ queryKey: timingsKey(songId) }),
  });
}
