/**
 * Conta e segurança: chamadas às Edge Functions, ao 2FA do Auth e às tabelas da própria pessoa.
 * Quem autoriza é sempre o servidor (JWT, senha, RLS e has_permission).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { requireAffected, UserFacingError } from '@/lib/errors';
import { invokeEdgeFunction } from '@/services/edge-function';
import { supabase } from '@/services/supabase';
import type { PushPrefs } from '../../../supabase/functions/_shared/push';
import { resizeAvatar } from './avatar';
import type { AccessEvent } from './devices';

const invoke = <T = { ok: true }>(name: string, body: unknown, fallback: string) =>
  invokeEdgeFunction<T>(name, body, fallback);

export const changeEmail = (email: string, currentPassword: string) =>
  invoke('change-email', { email, currentPassword }, 'Não foi possível trocar o e-mail.');

export const adminChangeEmail = (userId: string, email: string, currentPassword: string) =>
  invoke(
    'admin-change-email',
    { userId, email, currentPassword },
    'Não foi possível trocar o e-mail.',
  );

export async function revokeSessions(scope: 'others' | 'all') {
  await invoke('revoke-sessions', { scope }, 'Não foi possível encerrar as sessões.');
  if (scope === 'all') await supabase.auth.signOut({ scope: 'local' });
}

export async function downloadMyData() {
  const { data } = await invoke<{ data: unknown }>(
    'export-my-data',
    {},
    'Não foi possível juntar os seus dados.',
  );
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = 'meus-dados.json';
  link.click();
  URL.revokeObjectURL(url);
}

export async function deleteMyAccount(currentPassword: string, confirm: string) {
  await invoke(
    'delete-my-account',
    { currentPassword, confirm },
    'Não foi possível excluir a conta.',
  );
  await supabase.auth.signOut({ scope: 'local' });
}

export const transferOwnership = (targetId: string, typedName: string, currentPassword: string) =>
  invoke(
    'transfer-ownership',
    { targetId, typedName, currentPassword },
    'Não foi possível transferir a posse.',
  );

export async function generateRecoveryCodes(currentPassword: string): Promise<string[]> {
  const { codes } = await invoke<{ codes: string[] }>(
    'mfa-recovery',
    { action: 'generate', currentPassword },
    'Não foi possível gerar os códigos.',
  );
  return codes;
}

export async function recoverSecondFactor(code: string) {
  await invoke('mfa-recovery', { action: 'use', code }, 'Não foi possível usar o código.');
  // A sessão precisa saber que o 2FA saiu.
  await supabase.auth.refreshSession();
}

// ------------------------------------------------------------------------------------------- 2FA

const CODE_ERROR = 'Código incorreto ou vencido. Confira no app autenticador e tente de novo.';

/** Confirma o código de 6 dígitos (vale para ativar o fator e para entrar). */
export async function verifyTotp(factorId: string, code: string) {
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
  if (error) throw new UserFacingError(CODE_ERROR);
}

export async function enrollTotp() {
  const factors = await supabase.auth.mfa.listFactors();
  // Uma ativação abandonada deixa um fator não verificado, que impede começar outra.
  for (const factor of factors.data?.all ?? []) {
    if (factor.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: factor.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp' });
  if (error) throw error;
  return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
}

export async function disableTotp(factorId: string) {
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) throw error;
  await supabase.auth.refreshSession();
}

export function useRecoveryCodesLeft(enabled: boolean) {
  return useQuery({
    queryKey: ['recovery-codes-left'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_recovery_codes_left');
      if (error) throw error;
      return data;
    },
  });
}

export function useRequireMfa() {
  return useQuery({
    queryKey: ['require-mfa'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'require_mfa_admins')
        .maybeSingle();
      if (error) throw error;
      return data?.value === 'true';
    },
  });
}

export function useSetRequireMfa() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (on: boolean) => {
      const { error } = await supabase.rpc('set_require_mfa', { p_on: on });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

// ----------------------------------------------------------------------- Acessos e preferências

export function useAccessEvents(userId: string) {
  return useQuery({
    queryKey: ['auth-events', userId],
    queryFn: async (): Promise<AccessEvent[]> => {
      const { data, error } = await supabase
        .from('auth_events')
        .select('id, kind, browser, os, created_at')
        .order('created_at', { ascending: false })
        .limit(30);
      if (error) throw error;
      return data;
    },
  });
}

export function usePushPrefs(userId: string) {
  return useQuery({
    queryKey: ['notification-prefs', userId],
    queryFn: async (): Promise<PushPrefs> => {
      const { data, error } = await supabase
        .from('notification_prefs')
        .select('escala, comunicados, lembretes')
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throw error;
      return data ?? { escala: true, comunicados: true, lembretes: true };
    },
  });
}

export function useSavePushPrefs(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (prefs: PushPrefs) => {
      const { data, error } = await supabase
        .from('notification_prefs')
        .upsert({ user_id: userId, ...prefs, updated_at: new Date().toISOString() })
        .select('user_id');
      if (error) throw error;
      requireAffected(data);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['notification-prefs', userId] }),
  });
}

export function useMemberLastAccess(memberId: string) {
  return useQuery({
    queryKey: ['member-last-access', memberId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('member_last_access', { p_user_id: memberId });
      if (error) throw error;
      return data;
    },
  });
}

/** Integrantes ativos, menos eu (para escolher quem recebe a posse). */
export function useTransferCandidates(userId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['transfer-candidates'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, display_name')
        .eq('status', 'active')
        .neq('id', userId)
        .order('full_name');
      if (error) throw error;
      return data;
    },
  });
}

// ------------------------------------------------------------------------------------------ Foto

const AVATARS = 'avatars';
const avatarKey = (userId: string) => ['avatar', userId] as const;

export function useAvatarUrl(userId: string) {
  return useQuery({
    queryKey: avatarKey(userId),
    staleTime: 30 * 60_000,
    queryFn: async (): Promise<string | null> => {
      const files = await supabase.storage.from(AVATARS).list(userId);
      const file = files.data?.find((f) => f.name.startsWith('avatar.'));
      if (!file) return null;
      const signed = await supabase.storage
        .from(AVATARS)
        .createSignedUrl(`${userId}/${file.name}`, 3600);
      return signed.data?.signedUrl ?? null;
    },
  });
}

export function useAvatarActions(userId: string) {
  const queryClient = useQueryClient();
  // Também a foto nas listas de integrantes (['avatar', 'list', …]).
  const done = () => queryClient.invalidateQueries({ queryKey: ['avatar'] });
  const paths = [`${userId}/avatar.webp`, `${userId}/avatar.jpg`];
  const upload = useMutation({
    mutationFn: async (file: File) => {
      if (!file.type.startsWith('image/')) throw new UserFacingError('Escolha uma imagem.');
      const { blob, ext } = await resizeAvatar(file).catch(() => {
        throw new UserFacingError('Não foi possível ler essa imagem. Tente outra.');
      });
      // Tira a anterior (pode ter a outra extensão) antes de gravar a nova.
      await supabase.storage.from(AVATARS).remove(paths);
      const { error } = await supabase.storage
        .from(AVATARS)
        .upload(`${userId}/avatar.${ext}`, blob, { contentType: blob.type, upsert: true });
      if (error) throw error;
    },
    onSettled: done,
  });
  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.storage.from(AVATARS).remove(paths);
      if (error) throw error;
    },
    onSettled: done,
  });
  return { upload, remove };
}
