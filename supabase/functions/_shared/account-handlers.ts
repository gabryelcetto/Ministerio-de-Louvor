/**
 * O que cada Edge Function da conta faz, sem Deno e sem rede: tudo chega por `AccountContext`
 * (montado em `functions/_account/serve.ts`). O id de quem chama vem SEMPRE do JWT validado,
 * nunca do corpo do pedido.
 */
import {
  generateRecoveryCodes,
  hashRecoveryCode,
  parseAdminChangeEmail,
  parseChangeEmail,
  parseCurrentPassword,
  parseDelete,
  parseRecovery,
  parseRevoke,
  parseTransfer,
} from './account.ts';

export interface Reply {
  status: number;
  body: Record<string, unknown>;
}

export interface DbError {
  code?: string;
  message: string;
}

export interface AccountContext {
  userId: string;
  email: string;
  /** A conta tem 2FA e esta sessão ainda não confirmou o código. */
  stepUpNeeded: boolean;
  aal: 'aal1' | 'aal2';
  /** RPC como o próprio usuário (RLS e has_permission decidem). */
  userRpc(
    name: string,
    args?: Record<string, unknown>,
  ): Promise<{ data: unknown; error: DbError | null }>;
  /** RPC com a service role (só o que não dá para fazer como usuário). */
  adminRpc(name: string, args: Record<string, unknown>): Promise<{ error: DbError | null }>;
  /** Senha atual com o limite de tentativas do login; `null` = certa. */
  checkPassword(password: string): Promise<Reply | null>;
  /** Um código de recuperação, sob o mesmo tipo de limite; `null` = valeu (e foi gasto). */
  useRecoveryCode(hash: string): Promise<Reply | null>;
  replaceRecoveryCodes(hashes: string[]): Promise<boolean>;
  removeSecondFactor(): Promise<boolean>;
  updateUser(id: string, attributes: Record<string, unknown>): Promise<{ error: DbError | null }>;
  signOut(scope: 'others' | 'global'): Promise<boolean>;
  /** Libera esta sessão, por 2 minutos, para mudar papel de acesso. */
  grantReauth(): Promise<boolean>;
  removeAvatar(): Promise<void>;
  addDataRequest(kind: 'export' | 'delete'): Promise<void>;
  recordEvent(userId: string, kind: 'email' | 'mfa' | 'sessoes'): Promise<void>;
  /** Auditoria sem dado pessoal: só a ação e o id. */
  audit(action: string, targetId: string): Promise<void>;
  randomSecret(): string;
}

const ok = (body: Record<string, unknown> = { ok: true }): Reply => ({ status: 200, body });
const fail = (status: number, error: string): Reply => ({ status, body: { error } });

const STEP_UP = 'Confirme o código do 2FA (saia e entre de novo) para continuar.';

/** Erro do banco: as nossas mensagens (em português, com acento) passam; as outras, não. */
export function dbFailure(error: DbError, fallback: string): Reply {
  const status =
    error.code === '42501'
      ? 403
      : error.code === 'P0002'
        ? 404
        : error.code === '22023'
          ? 400
          : 500;
  return fail(status, status !== 500 && /[À-ÿ]/u.test(error.message) ? error.message : fallback);
}

function emailFailure(error: DbError): Reply {
  if (error.code === 'email_exists' || /already (been )?registered/i.test(error.message)) {
    return fail(409, 'Este e-mail já está em uso.');
  }
  return fail(500, 'Não foi possível trocar o e-mail. Tente de novo.');
}

export async function confirmPassword(body: unknown, ctx: AccountContext): Promise<Reply> {
  const input = parseCurrentPassword(body);
  if (!input.ok) return fail(400, input.error);
  if (ctx.stepUpNeeded) return fail(403, STEP_UP);
  const wrong = await ctx.checkPassword(input.value.currentPassword);
  if (wrong) return wrong;
  return (await ctx.grantReauth())
    ? ok()
    : fail(500, 'Não foi possível confirmar a senha. Tente de novo.');
}

export async function changeEmail(body: unknown, ctx: AccountContext): Promise<Reply> {
  const input = parseChangeEmail(body);
  if (!input.ok) return fail(400, input.error);
  if (input.value.email === ctx.email.toLowerCase()) return fail(400, 'Este já é o seu e-mail.');
  if (ctx.stepUpNeeded) return fail(403, STEP_UP);
  const wrong = await ctx.checkPassword(input.value.currentPassword);
  if (wrong) return wrong;
  const { error } = await ctx.updateUser(ctx.userId, {
    email: input.value.email,
    email_confirm: true,
  });
  if (error) return emailFailure(error);
  await ctx.signOut('others');
  await ctx.recordEvent(ctx.userId, 'email');
  await ctx.audit('account.email_changed', ctx.userId);
  return ok();
}

export async function adminChangeEmail(body: unknown, ctx: AccountContext): Promise<Reply> {
  const input = parseAdminChangeEmail(body);
  if (!input.ok) return fail(400, input.error);
  if (ctx.stepUpNeeded) return fail(403, STEP_UP);
  const { userId, email, currentPassword } = input.value;
  const allowed = await ctx.userRpc('prepare_member_email_change', { p_user_id: userId });
  if (allowed.error) return dbFailure(allowed.error, 'Não foi possível trocar o e-mail.');
  const wrong = await ctx.checkPassword(currentPassword);
  if (wrong) return wrong;
  const { error } = await ctx.updateUser(userId, { email, email_confirm: true });
  if (error) return emailFailure(error);
  const revoked = await ctx.adminRpc('revoke_user_sessions', { p_user_id: userId });
  await ctx.recordEvent(userId, 'email');
  await ctx.audit('members.email_changed', userId);
  return revoked.error
    ? fail(500, 'O e-mail foi trocado, mas não foi possível encerrar as sessões da pessoa.')
    : ok();
}

export async function revokeSessions(body: unknown, ctx: AccountContext): Promise<Reply> {
  const input = parseRevoke(body);
  if (!input.ok) return fail(400, input.error);
  // O registro vem antes: depois de "sair de todos" esta sessão já não existe.
  await ctx.recordEvent(ctx.userId, 'sessoes');
  const done = await ctx.signOut(input.value.scope === 'all' ? 'global' : 'others');
  return done ? ok() : fail(500, 'Não foi possível encerrar as sessões. Tente de novo.');
}

export async function exportMyData(_body: unknown, ctx: AccountContext): Promise<Reply> {
  if (ctx.stepUpNeeded) return fail(403, STEP_UP);
  const { data, error } = await ctx.userRpc('export_my_data');
  if (error) return dbFailure(error, 'Não foi possível juntar os seus dados.');
  await ctx.addDataRequest('export');
  return ok({ data });
}

export async function deleteMyAccount(body: unknown, ctx: AccountContext): Promise<Reply> {
  const input = parseDelete(body);
  if (!input.ok) return fail(400, input.error);
  if (ctx.stepUpNeeded) return fail(403, STEP_UP);
  const wrong = await ctx.checkPassword(input.value.currentPassword);
  if (wrong) return wrong;
  // Primeiro o banco (confere dono e último admin, numa transação); depois o Auth.
  const { error } = await ctx.adminRpc('anonymize_account', { p_user_id: ctx.userId });
  if (error) return dbFailure(error, 'Não foi possível excluir a conta.');
  await ctx.addDataRequest('delete');
  await ctx.removeAvatar();
  // NUNCA apaga auth.users (o perfil e o histórico cairiam em cascata): a conta fica bloqueada,
  // com e-mail e senha aleatórios.
  const updated = await ctx.updateUser(ctx.userId, {
    email: `excluida-${ctx.randomSecret()}@exemplo.invalid`,
    email_confirm: true,
    password: `Aa1-${ctx.randomSecret()}`,
    user_metadata: {},
    ban_duration: '876000h',
  });
  return updated.error
    ? fail(500, 'Os seus dados foram apagados, mas o acesso não foi bloqueado. Avise um admin.')
    : ok();
}

export async function transferOwnership(body: unknown, ctx: AccountContext): Promise<Reply> {
  const input = parseTransfer(body);
  if (!input.ok) return fail(400, input.error);
  if (ctx.aal !== 'aal2') {
    return fail(403, 'Ative o 2FA e entre com o código para transferir a posse.');
  }
  const wrong = await ctx.checkPassword(input.value.currentPassword);
  if (wrong) return wrong;
  const { error } = await ctx.adminRpc('transfer_ownership', {
    p_caller: ctx.userId,
    p_target: input.value.targetId,
    p_typed_name: input.value.typedName,
  });
  return error ? dbFailure(error, 'Não foi possível transferir a posse.') : ok();
}

export async function mfaRecovery(body: unknown, ctx: AccountContext): Promise<Reply> {
  const input = parseRecovery(body);
  if (!input.ok) return fail(400, input.error);
  if (input.value.action === 'generate') {
    if (ctx.aal !== 'aal2') return fail(403, 'Ative o 2FA antes de gerar os códigos.');
    const wrong = await ctx.checkPassword(input.value.currentPassword);
    if (wrong) return wrong;
    const codes = generateRecoveryCodes();
    const hashes = await Promise.all(codes.map((code) => hashRecoveryCode(ctx.userId, code)));
    if (!(await ctx.replaceRecoveryCodes(hashes))) {
      return fail(500, 'Não foi possível gerar os códigos. Tente de novo.');
    }
    await ctx.recordEvent(ctx.userId, 'mfa');
    await ctx.audit('account.recovery_codes_generated', ctx.userId);
    return ok({ codes });
  }
  const wrong = await ctx.useRecoveryCode(await hashRecoveryCode(ctx.userId, input.value.code));
  if (wrong) return wrong;
  if (!(await ctx.removeSecondFactor())) {
    return fail(500, 'O código valeu, mas não foi possível remover o 2FA. Fale com um admin.');
  }
  await ctx.replaceRecoveryCodes([]);
  await ctx.recordEvent(ctx.userId, 'mfa');
  await ctx.audit('account.mfa_recovered', ctx.userId);
  return ok();
}
