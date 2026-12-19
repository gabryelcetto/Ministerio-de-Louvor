/**
 * "Exigir 2FA de admin e dono" nas Edge Functions que trocam senha ou cadastram gente. O banco já
 * nega a permissão (has_permission); aqui a mensagem diz o que fazer. Sem Deno, sem React.
 */
export const MFA_CONFIRM = 'Confirme o código do 2FA (saia e entre de novo) para continuar.';
export const MFA_ENROLL = 'Cadastre o 2FA em Configurações para continuar.';

export function mfaProblem(input: {
  /** O dono ligou a exigência? */
  required: boolean;
  /** Quem chamou é admin ou dono? */
  isAdmin: boolean;
  aal: 'aal1' | 'aal2';
  hasFactor: boolean;
}): string | null {
  if (!input.required || !input.isAdmin || input.aal === 'aal2') return null;
  return input.hasFactor ? MFA_CONFIRM : MFA_ENROLL;
}

/** Só o `from` do supabase-js (tipar a cadeia inteira estoura o `deno check`). */
interface Reader {
  // deno-lint-ignore no-explicit-any
  from(table: string): any;
}

/** Lê o perfil e o interruptor COMO O USUÁRIO e devolve o que falta (ou null). */
export async function adminMfaProblem(
  asUser: Reader,
  userId: string,
  session: { aal: 'aal1' | 'aal2'; hasFactor: boolean },
): Promise<string | null> {
  if (session.aal === 'aal2') return null;
  const [setting, profile] = await Promise.all([
    asUser.from('app_settings').select('value').eq('key', 'require_mfa_admins').maybeSingle(),
    asUser.from('profiles').select('access_role, is_owner').eq('id', userId).maybeSingle(),
  ]);
  const who = profile.data as { access_role?: string; is_owner?: boolean } | null;
  return mfaProblem({
    ...session,
    required: (setting.data as { value?: string } | null)?.value === 'true',
    isAdmin: Boolean(who?.is_owner) || who?.access_role === 'admin',
  });
}
