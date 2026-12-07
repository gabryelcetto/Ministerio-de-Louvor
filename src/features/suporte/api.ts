import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession, usePermission } from '@/features/auth';
import { displayName } from '@/features/escalas';
import type { FeedbackContext, FeedbackKind, FeedbackStatus } from '@/lib/feedback';
import { nextOffset, pageRange } from '@/lib/paging';
import { supabase } from '@/services/supabase';
import type { Json } from '@/types/app.types';

export interface FeedbackItem {
  id: string;
  kind: FeedbackKind;
  body: string;
  status: FeedbackStatus;
  admin_reply: string | null;
  replied_at: string | null;
  created_at: string;
}

export interface InboxItem extends FeedbackItem {
  context: Json | null;
  author: string;
}

/** "Minhas mensagens": o filtro por pessoa vale também para quem pode ler todas. */
export async function fetchMyFeedback(userId: string, offset = 0): Promise<FeedbackItem[]> {
  const [from, to] = pageRange(offset);
  const { data, error } = await supabase
    .from('feedback')
    .select('id, kind, body, status, admin_reply, replied_at, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .range(from, to);
  if (error) throw error;
  return data;
}

export interface InboxFilters {
  kind: FeedbackKind | '';
  status: FeedbackStatus | '';
}

export async function fetchInbox(filters: InboxFilters, offset = 0): Promise<InboxItem[]> {
  const [from, to] = pageRange(offset);
  let query = supabase
    .from('feedback')
    .select(
      'id, kind, body, context, status, admin_reply, replied_at, created_at, author:profiles!feedback_user_id_fkey(full_name, display_name)',
    );
  if (filters.kind) query = query.eq('kind', filters.kind);
  if (filters.status) query = query.eq('status', filters.status);
  const { data, error } = await query.order('created_at', { ascending: false }).range(from, to);
  if (error) throw error;
  return data.map((row) => ({
    ...row,
    author: row.author ? displayName(row.author) : 'Integrante',
  }));
}

export async function fetchNewFeedbackCount(): Promise<number> {
  const { count, error } = await supabase
    .from('feedback')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'new');
  if (error) throw error;
  return count ?? 0;
}

export async function submitFeedback(input: {
  kind: FeedbackKind;
  body: string;
  context: FeedbackContext | null;
}): Promise<void> {
  const { error } = await supabase.rpc('submit_feedback', {
    p_kind: input.kind,
    p_body: input.body,
    ...(input.context ? { p_context: { ...input.context } } : {}),
  });
  if (error) throw error;
}

export async function answerFeedback(input: {
  id: string;
  status: FeedbackStatus;
  reply: string;
}): Promise<void> {
  const { error } = await supabase.rpc('answer_feedback', {
    p_id: input.id,
    p_status: input.status,
    p_reply: input.reply,
  });
  if (error) throw error;
}

export async function fetchSupportWhatsapp(): Promise<string | null> {
  const { data, error } = await supabase
    .from('app_settings')
    .select('value')
    .eq('key', 'support_whatsapp')
    .maybeSingle();
  if (error) throw error;
  return data?.value ?? null;
}

/** Texto vazio remove o número. */
export async function saveSupportWhatsapp(value: string): Promise<void> {
  const { error } = await supabase.rpc('set_app_setting', {
    p_key: 'support_whatsapp',
    p_value: value,
  });
  if (error) throw error;
}

// ------------------------------------------------------------------------------------ hooks
export function useMyFeedback() {
  const { session } = useSession();
  const userId = session?.user.id;
  return useInfiniteQuery({
    queryKey: ['feedback', 'mine', userId],
    queryFn: ({ pageParam }) => fetchMyFeedback(userId as string, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last, all) => nextOffset(last, all),
    select: (data) => data.pages.flat(),
    enabled: Boolean(userId),
    // Quem chega pelo aviso da resposta precisa ver a resposta.
    refetchOnMount: 'always',
  });
}

export function useInbox(filters: InboxFilters, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: ['feedback', 'inbox', filters.kind, filters.status],
    queryFn: ({ pageParam }) => fetchInbox(filters, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last, all) => nextOffset(last, all),
    select: (data) => data.pages.flat(),
    enabled,
    refetchOnMount: 'always',
  });
}

/** Mensagens novas (selo no menu "Mais"); só consulta para quem tem feedback.manage. */
export function useNewFeedbackCount(): number {
  const canManage = usePermission('feedback.manage');
  const query = useQuery({
    queryKey: ['feedback', 'new-count'],
    queryFn: fetchNewFeedbackCount,
    enabled: canManage,
    refetchOnMount: 'always',
  });
  return canManage ? (query.data ?? 0) : 0;
}

export function useSubmitFeedback() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: submitFeedback,
    onSuccess: () => client.invalidateQueries({ queryKey: ['feedback'] }),
  });
}

export function useAnswerFeedback() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: answerFeedback,
    onSuccess: () => client.invalidateQueries({ queryKey: ['feedback'] }),
  });
}

export function useSupportWhatsapp() {
  return useQuery({
    queryKey: ['app-settings', 'support_whatsapp'],
    queryFn: fetchSupportWhatsapp,
  });
}

export function useSaveSupportWhatsapp() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: saveSupportWhatsapp,
    onSuccess: () => client.invalidateQueries({ queryKey: ['app-settings'] }),
  });
}
