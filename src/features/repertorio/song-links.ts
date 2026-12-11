/** Links "onde ouvir" de uma música salva. Quem grava precisa de songs.manage (RLS). */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { requireAffected } from '@/lib/errors';
import type { LinkPlatform } from '@/lib/song-links';
import { supabase } from '@/services/supabase';
import { songKeys } from './editing';

export interface SongLink {
  id: string;
  platform: LinkPlatform;
  url: string;
  position: number;
}

/** Plataforma, quem incluiu e a data são do banco (o cliente nem tem GRANT para enviar). */
export async function addSongLink(songId: string, url: string, position: number): Promise<void> {
  const { data, error } = await supabase
    .from('song_links')
    .insert({ song_id: songId, url, position })
    .select('id');
  if (error) throw error;
  requireAffected(data);
}

export async function removeSongLink(linkId: string): Promise<void> {
  const { data, error } = await supabase.from('song_links').delete().eq('id', linkId).select('id');
  if (error) throw error;
  requireAffected(data);
}

export function useAddSongLink(songId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ url, position }: { url: string; position: number }) =>
      addSongLink(songId, url, position),
    onSuccess: () => client.invalidateQueries({ queryKey: songKeys.detail(songId) }),
  });
}

export function useRemoveSongLink(songId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: removeSongLink,
    onSuccess: () => client.invalidateQueries({ queryKey: songKeys.detail(songId) }),
  });
}
