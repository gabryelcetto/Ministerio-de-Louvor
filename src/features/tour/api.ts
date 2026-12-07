/**
 * O que a pessoa já viu: tabela tour_progress (fonte da verdade) + cópia no aparelho, para não
 * repetir sem internet. Nada aqui lança erro para a tela: sem banco, o app segue normal.
 */
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth';
import { requireAffected } from '@/lib/errors';
import {
  markSynced,
  mergeProgress,
  parseProgress,
  recordSeen,
  type Progress,
} from '@/lib/tour/progress';
import type { TourKey, TourOutcome } from '@/lib/tour/types';
import { supabase } from '@/services/supabase';

export const progressKey = (userId: string | undefined) => ['tour', 'progress', userId] as const;
const storageKey = (userId: string) => `louvor.tours.${userId}`;

export function readMirror(userId: string): Progress | null {
  try {
    return parseProgress(localStorage.getItem(storageKey(userId)));
  } catch {
    return null;
  }
}

function writeMirror(userId: string, progress: Progress): void {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(progress));
  } catch {
    // Armazenamento bloqueado ou cheio: vale o banco.
  }
}

async function send(
  userId: string,
  key: string,
  version: number,
  outcome: TourOutcome,
): Promise<void> {
  const { data, error } = await supabase
    .from('tour_progress')
    .upsert({ tour_key: key, version, outcome }, { onConflict: 'user_id,tour_key' })
    .select('tour_key');
  if (error) throw error;
  requireAffected(data);
  const mirror = readMirror(userId);
  if (mirror) writeMirror(userId, markSynced(mirror, key, version));
}

export async function fetchProgress(userId: string): Promise<Progress> {
  const { data, error } = await supabase
    .from('tour_progress')
    .select('tour_key, version, outcome')
    .eq('user_id', userId);
  if (error) throw error;
  const { progress, toSend } = mergeProgress(data ?? [], readMirror(userId));
  writeMirror(userId, progress);
  // O que ficou só no aparelho (visto sem internet) sobe agora.
  for (const key of toSend) {
    const entry = progress[key];
    if (entry) void send(userId, key, entry.version, entry.outcome).catch(() => {});
  }
  return progress;
}

export function useTourProgress() {
  const { session } = useSession();
  const userId = session?.user.id;
  const query = useQuery({
    queryKey: progressKey(userId),
    queryFn: () => fetchProgress(userId as string),
    enabled: Boolean(userId),
    retry: false,
    staleTime: 5 * 60_000,
  });
  // Sem internet (consulta parada) ou com erro, vale a cópia do aparelho. Sem cópia, não há
  // como saber o que a pessoa já viu: não mostra.
  const ready = query.isSuccess || query.isError || query.fetchStatus === 'paused';
  const progress = query.data ?? (ready && userId ? readMirror(userId) : null);
  return { userId, ready, progress };
}

/** Concluiu ou pulou: anota no aparelho na hora e grava no banco quando der. */
export async function saveProgress(
  client: QueryClient,
  userId: string,
  key: TourKey,
  version: number,
  outcome: TourOutcome,
): Promise<void> {
  const current = readMirror(userId) ?? client.getQueryData<Progress>(progressKey(userId)) ?? {};
  const next = recordSeen(current, key, version, outcome);
  writeMirror(userId, next);
  await client.cancelQueries({ queryKey: progressKey(userId) });
  client.setQueryData(progressKey(userId), next);
  await send(userId, key, version, outcome).catch(() => {});
}

/** "Rever todos": apaga o progresso (no banco e no aparelho). */
export function useResetTours() {
  const { session } = useSession();
  const client = useQueryClient();
  const userId = session?.user.id;
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('reset_my_tours');
      if (error) throw error;
      if (!userId) return;
      writeMirror(userId, {});
      await client.cancelQueries({ queryKey: progressKey(userId) });
      client.setQueryData(progressKey(userId), {});
    },
  });
}

/** Para abrir o tutorial de Música é preciso uma música: a primeira do repertório. */
export async function firstSongPath(): Promise<string> {
  const { data } = await supabase
    .from('songs')
    .select('id')
    .is('archived_at', null)
    .order('title')
    .limit(1);
  const id = data?.[0]?.id;
  return id ? `/repertorio/${id}` : '/repertorio';
}
