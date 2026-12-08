import { describe, expect, it } from 'vitest';
import {
  attemptsLeftMessage,
  failureBody,
  formatDuration,
  loginKey,
  parseLoginInput,
  waitMessage,
  withLoginThrottle,
  type ThrottleClient,
} from '../../supabase/functions/_shared/login-throttle.ts';

describe('entrada do login', () => {
  it('aceita e-mail e senha, tirando os espaços do e-mail', () => {
    expect(parseLoginInput({ email: '  Isa@Teste.local ', password: ' x ' })).toEqual({
      ok: true,
      value: { email: 'Isa@Teste.local', password: ' x ' },
    });
  });

  it('recusa formato e tamanho errados', () => {
    const error = (raw: unknown) => {
      const parsed = parseLoginInput(raw);
      return parsed.ok ? null : parsed.error;
    };
    for (const raw of [null, undefined, 'x', 5, []]) expect(error(raw)).toBe('Dados inválidos.');
    for (const email of [undefined, 5, '', 'semarroba', 'a b@c', '@c', 'a@', 'a@@c']) {
      expect(error({ email, password: 'x' })).toBe('E-mail inválido.');
    }
    const long = (n: number) => `${'a'.repeat(n - 2)}@b`;
    expect(error({ email: long(254), password: 'x' })).toBeNull();
    expect(error({ email: long(255), password: 'x' })).toBe('E-mail inválido.');
    for (const password of [undefined, 5, '']) {
      expect(error({ email: 'a@b', password })).toBe('Informe a senha.');
    }
    expect(error({ email: 'a@b', password: 'x'.repeat(256) })).toBeNull();
    expect(error({ email: 'a@b', password: 'x'.repeat(257) })).toBe('Senha longa demais.');
  });

  it('a chave é o sha256 do e-mail normalizado', async () => {
    const key = await loginKey('abc');
    expect(key).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(await loginKey('  ABC ')).toBe(key);
    expect(await loginKey('abd')).not.toBe(key);
  });
});

describe('mensagens do limite', () => {
  it('formata o tempo', () => {
    expect([0, 1, 15, 59, 60, 90, 120, 900, 14.2].map(formatDuration)).toEqual([
      '0 s',
      '1 s',
      '15 s',
      '59 s',
      '1 min',
      '1 min 30 s',
      '2 min',
      '15 min',
      '15 s',
    ]);
    expect(formatDuration(-3)).toBe('0 s');
  });

  it('mensagem de espera', () => {
    expect(waitMessage(15)).toBe('Muitas tentativas. Aguarde 15 segundos para tentar de novo.');
    expect(waitMessage(1)).toBe('Muitas tentativas. Aguarde 1 segundo para tentar de novo.');
    expect(waitMessage(0)).toBe('Muitas tentativas. Aguarde 1 segundo para tentar de novo.');
    expect(waitMessage(59)).toBe('Muitas tentativas. Aguarde 59 segundos para tentar de novo.');
    expect(waitMessage(60)).toBe('Muitas tentativas. Aguarde 1 min para tentar de novo.');
    expect(waitMessage(90)).toBe('Muitas tentativas. Aguarde 1 min 30 s para tentar de novo.');
  });

  it('tentativas restantes, no singular e no plural', () => {
    expect(attemptsLeftMessage('Errado.', 2)).toBe('Errado. Você ainda tem 2 tentativas.');
    expect(attemptsLeftMessage('Errado.', 1)).toBe('Errado. Você ainda tem 1 tentativa.');
  });

  it('corpo da senha errada: com ou sem espera', () => {
    expect(failureBody('Errado.', { wait_seconds: 0, attempts_left: 1 })).toEqual({
      error: 'Errado. Você ainda tem 1 tentativa.',
      attemptsLeft: 1,
    });
    expect(failureBody('Errado.', { wait_seconds: 15, attempts_left: 0 })).toEqual({
      error: waitMessage(15),
      attemptsLeft: 0,
      retryAfterSeconds: 15,
    });
  });
});

describe('tentativa sob o limite', () => {
  type Reply = { data?: unknown; error?: { code?: string; message: string } };
  function setup(replies: Record<string, Reply> = {}) {
    const calls: string[] = [];
    const db: ThrottleClient = {
      async rpc(fn, args) {
        expect(args).toEqual({ p_key: 'k' });
        calls.push(fn);
        const base: Reply = fn === 'login_gate' ? { data: 0 } : {};
        const reply = replies[fn] ?? base;
        return { data: reply.data ?? null, error: reply.error ?? null };
      },
    };
    let signIns = 0;
    const run = (failure: { code?: string } | null | 'throw' = null) =>
      withLoginThrottle(db, 'k', 'Errado.', async () => {
        signIns++;
        if (failure === 'throw') throw new TypeError('fetch failed');
        return failure;
      });
    return { calls, run, signIns: () => signIns };
  }

  it('bloqueado: não chama o Auth nem conta', async () => {
    const t = setup({ login_gate: { data: 30 } });
    expect(await t.run()).toEqual({ kind: 'blocked', retryAfterSeconds: 30 });
    expect(t.signIns()).toBe(0);
    expect(t.calls).toEqual(['login_gate']);
  });

  it('senha certa: zera o histórico, mesmo que a limpeza falhe', async () => {
    const t = setup({ login_register_success: { error: { message: 'x' } } });
    expect(await t.run()).toEqual({ kind: 'ok' });
    expect(t.calls).toEqual(['login_gate', 'login_register_success']);
  });

  it('invalid_credentials: conta o erro', async () => {
    const t = setup({
      login_register_failure: { data: [{ wait_seconds: 0, attempts_left: 2 }] },
    });
    expect(await t.run({ code: 'invalid_credentials' })).toEqual({
      kind: 'wrong',
      body: { error: 'Errado. Você ainda tem 2 tentativas.', attemptsLeft: 2 },
    });
    expect(t.calls).toEqual(['login_gate', 'login_register_failure']);
  });

  it.each([
    { code: 'over_request_rate_limit' },
    { code: 'unexpected_failure' },
    {},
    'throw',
  ] as const)('outra falha do Auth não conta: %o', async (failure) => {
    const t = setup();
    expect((await t.run(failure)).kind).toBe('unavailable');
    expect(t.calls).toEqual(['login_gate', 'login_release']);
  });

  it('banco fora no gate ou no registro: indisponível', async () => {
    const closed = setup({ login_gate: { error: { code: 'PGRST', message: 'x' } } });
    expect((await closed.run()).kind).toBe('unavailable');
    expect(closed.signIns()).toBe(0);
    for (const reply of [{ error: { message: 'x' } }, { data: [] }]) {
      const t = setup({ login_register_failure: reply });
      expect((await t.run({ code: 'invalid_credentials' })).kind).toBe('unavailable');
    }
  });
});
