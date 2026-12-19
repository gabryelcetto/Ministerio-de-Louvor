import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/services/supabase';

/** O atalho que o admin põe no repertório: um título e um endereço https. */
export interface RepertoireLink {
  title: string;
  url: string;
}

const KEY = 'repertoire_link';
const queryKey = ['app-settings', KEY];

export function parseRepertoireLink(value: string | null | undefined): RepertoireLink | null {
  try {
    const { title, url } = JSON.parse(value ?? '') as Partial<RepertoireLink>;
    return typeof title === 'string' && typeof url === 'string' && url.startsWith('https://')
      ? { title, url }
      : null;
  } catch {
    return null;
  }
}

export function useRepertoireLink() {
  return useQuery({
    queryKey,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', KEY)
        .maybeSingle();
      if (error) throw error;
      return parseRepertoireLink(data?.value);
    },
  });
}

/** `null` tira o link. Quem pode é o banco que diz (só admin). */
export function useSaveRepertoireLink() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (link: RepertoireLink | null) => {
      const { error } = await supabase.rpc('set_app_setting', {
        p_key: KEY,
        p_value: link ? JSON.stringify(link) : '',
      });
      if (error) throw error;
    },
    onSuccess: () => client.invalidateQueries({ queryKey }),
  });
}
