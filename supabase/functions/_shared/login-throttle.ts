/**
 * Limite de tentativas de login: validação, chave e mensagens. TypeScript puro, usado pelas Edge
 * Functions `login` e `change-password` (Deno) e pelo app. A regra de escalonamento mora no banco
 * (migration 20261208120000_login_throttle.sql).
 */
export const EMAIL_MAX_LENGTH = 254;
export const PASSWORD_INPUT_MAX_LENGTH = 256;

/** Resposta quando o Auth falha por outro motivo (não conta como tentativa). */
export const LOGIN_UNAVAILABLE = 'Não foi possível entrar agora. Tente de novo em alguns minutos.';
export const WRONG_LOGIN = 'E-mail ou senha incorretos.';
export const WRONG_CURRENT_PASSWORD = 'A senha atual está incorreta.';

export interface LoginInput {
  email: string;
  password: string;
}

export type LoginParse = { ok: true; value: LoginInput } | { ok: false; error: string };

export function parseLoginInput(raw: unknown): LoginParse {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Dados inválidos.' };
  }
  const body = raw as Record<string, unknown>;
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  if (email.length > EMAIL_MAX_LENGTH || !/^[^\s@]+@[^\s@]+$/.test(email)) {
    return { ok: false, error: 'E-mail inválido.' };
  }
  const password = body.password;
  if (typeof password !== 'string' || password === '') {
    return { ok: false, error: 'Informe a senha.' };
  }
  if (password.length > PASSWORD_INPUT_MAX_LENGTH) {
    return { ok: false, error: 'Senha longa demais.' };
  }
  return { ok: true, value: { email, password } };
}

/** Chave do limite: sha256 (hex) do e-mail sem espaços e em minúsculas. */
export async function loginKey(email: string): Promise<string> {
  const bytes = new TextEncoder().encode(email.trim().toLowerCase());
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** 15 → "15 s"; 90 → "1 min 30 s"; 900 → "15 min". */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  if (minutes === 0) return `${rest} s`;
  return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
}

export function waitMessage(seconds: number): string {
  const total = Math.max(1, Math.ceil(seconds));
  const time =
    total >= 60 ? formatDuration(total) : `${total} ${total === 1 ? 'segundo' : 'segundos'}`;
  return `Muitas tentativas. Aguarde ${time} para tentar de novo.`;
}

export function attemptsLeftMessage(wrong: string, attemptsLeft: number): string {
  return `${wrong} Você ainda tem ${attemptsLeft} ${attemptsLeft === 1 ? 'tentativa' : 'tentativas'}.`;
}

export interface FailureBody {
  error: string;
  attemptsLeft: number;
  retryAfterSeconds?: number;
}

/** Corpo da resposta de senha errada, a partir do que o banco devolveu. */
export function failureBody(
  wrong: string,
  result: { wait_seconds: number; attempts_left: number },
): FailureBody {
  if (result.wait_seconds > 0) {
    return {
      error: waitMessage(result.wait_seconds),
      attemptsLeft: 0,
      retryAfterSeconds: result.wait_seconds,
    };
  }
  return {
    error: attemptsLeftMessage(wrong, result.attempts_left),
    attemptsLeft: result.attempts_left,
  };
}

/** O que o `login_gate` e companhia precisam do cliente com a service role. */
export interface ThrottleClient {
  rpc(
    fn: string,
    args: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>;
}

export type Throttled =
  | { kind: 'ok' }
  | { kind: 'blocked'; retryAfterSeconds: number }
  | { kind: 'wrong'; body: FailureBody }
  | { kind: 'unavailable'; reason: string };

/**
 * Uma tentativa de senha sob o limite. `signIn` chama o Auth e devolve o erro (ou null). Só
 * `invalid_credentials` conta; qualquer outra falha devolve a vaga sem contar.
 */
export async function withLoginThrottle(
  db: ThrottleClient,
  key: string,
  wrong: string,
  signIn: () => Promise<{ code?: string } | null>,
): Promise<Throttled> {
  const gate = await db.rpc('login_gate', { p_key: key });
  if (gate.error) return { kind: 'unavailable', reason: `login_gate: ${gate.error.code}` };
  const wait = Number(gate.data);
  if (wait > 0) return { kind: 'blocked', retryAfterSeconds: wait };

  let failure: { code?: string } | null;
  try {
    failure = await signIn();
  } catch {
    failure = { code: 'network' };
  }
  if (!failure) {
    // Se a limpeza falhar, a pessoa entra mesmo assim: a senha está certa.
    await db.rpc('login_register_success', { p_key: key });
    return { kind: 'ok' };
  }
  if (failure.code !== 'invalid_credentials') {
    await db.rpc('login_release', { p_key: key });
    return { kind: 'unavailable', reason: `auth: ${failure.code}` };
  }
  const registered = await db.rpc('login_register_failure', { p_key: key });
  const row = (registered.data as { wait_seconds: number; attempts_left: number }[] | null)?.[0];
  if (registered.error || !row) {
    return { kind: 'unavailable', reason: `login_register_failure: ${registered.error?.code}` };
  }
  return { kind: 'wrong', body: failureBody(wrong, row) };
}
