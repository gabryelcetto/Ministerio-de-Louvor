import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { invalidateSchedules } from '@/features/escalas';
import { requireAffected } from '@/lib/errors';
import { supabase } from '@/services/supabase';

/** "Meu tom" de cada música (o RLS só mostra o da própria pessoa). */
export async function fetchMyKey(songId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('member_song_keys')
    .select('key')
    .eq('song_id', songId)
    .maybeSingle();
  if (error) throw error;
  return data?.key ?? null;
}

/** `null` remove. */
export async function saveMyKey(songId: string, key: string | null): Promise<void> {
  const { data, error } = key
    ? await supabase
        .from('member_song_keys')
        .upsert({ song_id: songId, key }, { onConflict: 'user_id,song_id' })
        .select('song_id')
    : await supabase.from('member_song_keys').delete().eq('song_id', songId).select('song_id');
  if (error) throw error;
  requireAffected(data);
}

/** Tom do culto de uma música da escala (schedules.manage). */
export async function saveEventKey(eventId: string, songId: string, key: string): Promise<void> {
  const { data, error } = await supabase
    .from('event_songs')
    .update({ key_for_event: key })
    .eq('event_id', eventId)
    .eq('song_id', songId)
    .select('id');
  if (error) throw error;
  requireAffected(data);
}

/** Tom original da música (songs.manage). */
export async function saveOriginalKey(songId: string, key: string): Promise<void> {
  const { data, error } = await supabase
    .from('songs')
    .update({ original_key: key })
    .eq('id', songId)
    .select('id');
  if (error) throw error;
  requireAffected(data);
}

const myKeyQuery = (songId: string) => ['songs', 'my-key', songId];

export function useMyKey(songId: string): string | null {
  return useQuery({ queryKey: myKeyQuery(songId), queryFn: () => fetchMyKey(songId) }).data ?? null;
}

export function useSaveMyKey(songId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (key: string | null) => saveMyKey(songId, key),
    onSuccess: () => client.invalidateQueries({ queryKey: myKeyQuery(songId) }),
  });
}

export function useSaveEventKey(eventId: string | undefined, songId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (key: string) => saveEventKey(eventId!, songId, key),
    onSuccess: () => invalidateSchedules(client),
  });
}

export function useSaveOriginalKey(songId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (key: string) => saveOriginalKey(songId, key),
    onSuccess: () => client.invalidateQueries({ queryKey: ['songs'] }),
  });
}
