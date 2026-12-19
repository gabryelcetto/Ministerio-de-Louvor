import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/services/supabase';

/**
 * Links das fotos de uma lista inteira, numa chamada só. A foto é `<id>/avatar.webp` (ou .jpg):
 * pede os dois e fica com o que existir.
 */
export async function fetchAvatarUrls(ids: readonly string[]): Promise<Map<string, string>> {
  const paths = ids.flatMap((id) => [`${id}/avatar.webp`, `${id}/avatar.jpg`]);
  const { data, error } = await supabase.storage.from('avatars').createSignedUrls(paths, 3600);
  if (error) throw error;
  const urls = new Map<string, string>();
  for (const item of data) {
    if (item.signedUrl && !item.error && item.path)
      urls.set(item.path.split('/')[0]!, item.signedUrl);
  }
  return urls;
}

export function useAvatarUrls(ids: readonly string[]) {
  const sorted = [...ids].sort();
  return useQuery({
    queryKey: ['avatar', 'list', sorted],
    queryFn: () => fetchAvatarUrls(sorted),
    enabled: sorted.length > 0,
    staleTime: 30 * 60_000,
  });
}
