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
  /** Tom do vídeo, descoberto ouvindo (só quem edita links grava). */
  detectedKey?: string | null;
  keySource?: 'auto' | 'manual' | null;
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

/** Grava o tom do link (RPC set_link_key: o banco confere songs.manage). `key` null limpa. */
export async function setLinkKey(linkId: string, key: string | null): Promise<void> {
  const { error } = await supabase.rpc('set_link_key', {
    p_link_id: linkId,
    p_key: key as string,
    p_source: (key ? 'auto' : null) as string,
  });
  if (error) throw error;
}

export function useSetLinkKey(songId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ linkId, key }: { linkId: string; key: string | null }) =>
      setLinkKey(linkId, key),
    onSuccess: () => client.invalidateQueries({ queryKey: songKeys.detail(songId) }),
  });
}
