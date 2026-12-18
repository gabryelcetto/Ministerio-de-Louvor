/**
 * Conta e segurança: validação, mensagens e peças puras usadas pelas Edge Functions (Deno) e pelo
 * app. Sem Deno, sem React, sem rede.
 */
import { EMAIL_MAX_LENGTH, PASSWORD_INPUT_MAX_LENGTH } from './login-throttle.ts';

export const DELETE_CONFIRMATION = 'EXCLUIR';
export const RECOVERY_CODE_COUNT = 10;
/** Sem 0/O, 1/I/L: fácil de copiar à mão. 16 símbolos de 31 ≈ 79 bits. */
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const CODE_LENGTH = 16;

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const record = (raw: unknown): Record<string, unknown> | null =>
  raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseEmail(raw: unknown): string | null {
  const email = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return email.length <= EMAIL_MAX_LENGTH && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ? email
    : null;
}

function parsePassword(raw: unknown): string | null {
  return typeof raw === 'string' && raw !== '' && raw.length <= PASSWORD_INPUT_MAX_LENGTH
    ? raw
    : null;
}

/** Só a senha atual (confirmação antes de mudar o papel de acesso de alguém). */
export function parseCurrentPassword(raw: unknown): Parsed<{ currentPassword: string }> {
  const currentPassword = parsePassword(record(raw)?.currentPassword);
  if (!currentPassword) return { ok: false, error: 'Informe a sua senha atual.' };
  return { ok: true, value: { currentPassword } };
}

export function parseChangeEmail(raw: unknown): Parsed<{ email: string; currentPassword: string }> {
  const body = record(raw);
  if (!body) return { ok: false, error: 'Dados inválidos.' };
  const email = parseEmail(body.email);
  if (!email) return { ok: false, error: 'E-mail inválido.' };
  const currentPassword = parsePassword(body.currentPassword);
  if (!currentPassword) return { ok: false, error: 'Informe a sua senha atual.' };
  return { ok: true, value: { email, currentPassword } };
}

export function parseAdminChangeEmail(
  raw: unknown,
): Parsed<{ userId: string; email: string; currentPassword: string }> {
  const base = parseChangeEmail(raw);
  if (!base.ok) return base;
  const userId = record(raw)?.userId;
  if (typeof userId !== 'string' || !UUID.test(userId)) {
    return { ok: false, error: 'Integrante inválido.' };
  }
  return { ok: true, value: { ...base.value, userId } };
}

export function parseRevoke(raw: unknown): Parsed<{ scope: 'others' | 'all' }> {
  const scope = record(raw)?.scope;
  return scope === 'others' || scope === 'all'
    ? { ok: true, value: { scope } }
    : { ok: false, error: 'Dados inválidos.' };
}

export function parseDelete(raw: unknown): Parsed<{ currentPassword: string }> {
  const body = record(raw);
  if (!body) return { ok: false, error: 'Dados inválidos.' };
  if (body.confirm !== DELETE_CONFIRMATION) {
    return { ok: false, error: `Digite ${DELETE_CONFIRMATION} para confirmar.` };
  }
  const currentPassword = parsePassword(body.currentPassword);
  if (!currentPassword) return { ok: false, error: 'Informe a sua senha atual.' };
  return { ok: true, value: { currentPassword } };
}

export function parseTransfer(
  raw: unknown,
): Parsed<{ targetId: string; typedName: string; currentPassword: string }> {
  const body = record(raw);
  if (!body) return { ok: false, error: 'Dados inválidos.' };
  const { targetId, typedName } = body;
  if (typeof targetId !== 'string' || !UUID.test(targetId)) {
    return { ok: false, error: 'Escolha quem vai receber.' };
  }
  if (typeof typedName !== 'string' || !typedName.trim() || typedName.length > 160) {
    return { ok: false, error: 'Digite o nome de quem vai receber.' };
  }
  const currentPassword = parsePassword(body.currentPassword);
  if (!currentPassword) return { ok: false, error: 'Informe a sua senha atual.' };
  return { ok: true, value: { targetId, typedName, currentPassword } };
}

export type RecoveryInput =
  { action: 'generate'; currentPassword: string } | { action: 'use'; code: string };

export function parseRecovery(raw: unknown): Parsed<RecoveryInput> {
  const body = record(raw);
  if (body?.action === 'generate') {
    const currentPassword = parsePassword(body.currentPassword);
    return currentPassword
      ? { ok: true, value: { action: 'generate', currentPassword } }
      : { ok: false, error: 'Informe a sua senha atual.' };
  }
  if (body?.action === 'use') {
    const code = typeof body.code === 'string' ? normalizeCode(body.code) : '';
    return code.length === CODE_LENGTH
      ? { ok: true, value: { action: 'use', code } }
      : { ok: false, error: 'O código tem 16 letras e números.' };
  }
  return { ok: false, error: 'Dados inválidos.' };
}

// ------------------------------------------------------------------------ Códigos de recuperação

export const normalizeCode = (code: string): string => code.toUpperCase().replace(/[^0-9A-Z]/g, '');

/** "ABCD-EFGH-JKMN-PQRS". `random` preenche bytes aleatórios (padrão: `crypto`). */
export function generateRecoveryCodes(
  random: (bytes: Uint8Array<ArrayBuffer>) => void = (bytes) => void crypto.getRandomValues(bytes),
): string[] {
  // Rejeita os bytes do fim da faixa para todos os símbolos terem a mesma chance.
  const limit = 256 - (256 % CODE_ALPHABET.length);
  const symbol = (): string => {
    const byte = new Uint8Array(1);
    do random(byte);
    while (byte[0]! >= limit);
    return CODE_ALPHABET[byte[0]! % CODE_ALPHABET.length]!;
  };
  return Array.from({ length: RECOVERY_CODE_COUNT }, () => {
    const raw = Array.from({ length: CODE_LENGTH }, symbol).join('');
    return raw.match(/.{4}/g)!.join('-');
  });
}

/** O que vai para o banco: SHA-256 de "id:CÓDIGO" (o mesmo código em outra conta dá outro hash). */
export async function hashRecoveryCode(userId: string, code: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${userId}:${normalizeCode(code)}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

// ----------------------------------------------------------------------------- Aparelho e sessão

export interface Device {
  browser: string;
  os: string;
}

/** Só a família (sem versão): o bastante para a pessoa reconhecer, sem identificar o aparelho. */
export function deviceFamily(userAgent: string | null | undefined): Device {
  const ua = userAgent ?? '';
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\/|Opera/.test(ua)
      ? 'Opera'
      : /SamsungBrowser/.test(ua)
        ? 'Samsung'
        : /Firefox|FxiOS/.test(ua)
          ? 'Firefox'
          : /Chrome|CriOS/.test(ua)
            ? 'Chrome'
            : /Safari/.test(ua)
              ? 'Safari'
              : 'outro';
  const os = /Android/.test(ua)
    ? 'Android'
    : /iPhone|iPad|iPod/.test(ua)
      ? 'iOS'
      : /Windows/.test(ua)
        ? 'Windows'
        : /Mac OS X/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : 'outro';
  return { browser, os };
}

/** Nível da sessão (`aal1`/`aal2`) de um JWT já validado pelo Auth. */
/** A sessão do token (a confirmação de senha vale só para ela). */
export function jwtSessionId(token: string): string | null {
  try {
    const part = token.split('.')[1] ?? '';
    const payload = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))) as {
      session_id?: unknown;
    };
    return typeof payload.session_id === 'string' ? payload.session_id : null;
  } catch {
    return null;
  }
}

export function jwtAal(token: string): 'aal1' | 'aal2' {
  try {
    const part = token.split('.')[1] ?? '';
    const payload = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))) as {
      aal?: unknown;
    };
    return payload.aal === 'aal2' ? 'aal2' : 'aal1';
  } catch {
    return 'aal1';
  }
}
