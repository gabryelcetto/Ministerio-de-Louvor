import { describe, expect, it, vi } from 'vitest';
import {
  adminChangeEmail,
  changeEmail,
  confirmPassword,
  deleteMyAccount,
  exportMyData,
  mfaRecovery,
  revokeSessions,
  transferOwnership,
  type AccountContext,
} from '../../supabase/functions/_shared/account-handlers';
import {
  deviceFamily,
  generateRecoveryCodes,
  hashRecoveryCode,
  jwtAal,
  parseRecovery,
} from '../../supabase/functions/_shared/account';
import { allowsPush } from '../../supabase/functions/_shared/push';

const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

function context(extra: Partial<AccountContext> = {}) {
  const calls: string[] = [];
  const log =
    <T>(name: string, value: T) =>
    async (...args: unknown[]) => {
      calls.push(`${name}${args.length ? ` ${JSON.stringify(args)}` : ''}`);
      return value;
    };
  const ctx: AccountContext = {
    userId: ME,
    email: 'eu@exemplo.org',
    aal: 'aal1',
    stepUpNeeded: false,
    userRpc: log('userRpc', { data: { email: 'eu@exemplo.org' }, error: null }),
    adminRpc: log('adminRpc', { error: null }),
    checkPassword: log('checkPassword', null),
    useRecoveryCode: log('useRecoveryCode', null),
    replaceRecoveryCodes: log('replaceRecoveryCodes', true),
    removeSecondFactor: log('removeSecondFactor', true),
    updateUser: log('updateUser', { error: null }),
    signOut: log('signOut', true),
    grantReauth: log('grantReauth', true),
    removeAvatar: log('removeAvatar', undefined),
    addDataRequest: log('addDataRequest', undefined),
    recordEvent: log('recordEvent', undefined),
    audit: log('audit', undefined),
    randomSecret: () => 'abc',
    ...extra,
  };
  const names = () => calls.map((c) => c.split(' ')[0]);
  return { ctx, calls, names };
}

const wrongPassword = async () => ({
  status: 400,
  body: { error: 'A senha atual está incorreta.' },
});

describe('trocar o e-mail', () => {
  const body = { email: 'Novo@Exemplo.org ', currentPassword: 'x' };

  it('confere a senha, troca, encerra as outras sessões, registra e audita', async () => {
    const { ctx, names, calls } = context();
    expect((await changeEmail(body, ctx)).status).toBe(200);
    expect(names()).toEqual(['checkPassword', 'updateUser', 'signOut', 'recordEvent', 'audit']);
    expect(calls[1]).toContain('"email":"novo@exemplo.org","email_confirm":true');
    expect(calls[1]).toContain(ME);
    // Auditoria sem e-mail nem outro dado pessoal.
    expect(calls.at(-1)).toBe(`audit ["account.email_changed","${ME}"]`);
  });

  it('senha errada não troca nada', async () => {
    const { ctx, names } = context({ checkPassword: wrongPassword });
    expect((await changeEmail(body, ctx)).status).toBe(400);
    expect(names()).toEqual([]);
  });

  it('e-mail em uso vira mensagem clara', async () => {
    const { ctx } = context({
      updateUser: async () => ({ error: { code: 'email_exists', message: 'x' } }),
    });
    expect(await changeEmail(body, ctx)).toEqual({
      status: 409,
      body: { error: 'Este e-mail já está em uso.' },
    });
  });

  it('recusa e-mail inválido, o mesmo e-mail e quem tem 2FA sem ter confirmado', async () => {
    expect((await changeEmail({ email: 'x', currentPassword: 'x' }, context().ctx)).status).toBe(
      400,
    );
    expect(
      (await changeEmail({ email: 'eu@exemplo.org', currentPassword: 'x' }, context().ctx)).status,
    ).toBe(400);
    const { ctx, names } = context({ stepUpNeeded: true });
    expect((await changeEmail(body, ctx)).status).toBe(403);
    expect(names()).toEqual([]);
  });
});

describe('admin corrige o e-mail', () => {
  const body = { userId: OTHER, email: 'certo@exemplo.org', currentPassword: 'x' };

  it('o banco decide quem pode antes de conferir a senha', async () => {
    const { ctx, names } = context({
      userRpc: async () => ({ data: null, error: { code: '42501', message: 'Sem permissão.' } }),
    });
    expect((await adminChangeEmail(body, ctx)).status).toBe(403);
    expect(names()).toEqual([]);
  });

  it('troca o da pessoa e encerra as sessões DELA', async () => {
    const { ctx, calls } = context();
    expect((await adminChangeEmail(body, ctx)).status).toBe(200);
    expect(calls.find((c) => c.startsWith('updateUser'))).toContain(OTHER);
    expect(calls.find((c) => c.startsWith('adminRpc'))).toContain('revoke_user_sessions');
    expect(calls.find((c) => c.startsWith('adminRpc'))).toContain(OTHER);
    expect(calls.find((c) => c.startsWith('signOut'))).toBeUndefined();
  });
});

describe('sair dos aparelhos e baixar os dados', () => {
  it('"outros" mantém esta sessão; "todos" encerra tudo', async () => {
    const others = context();
    await revokeSessions({ scope: 'others' }, others.ctx);
    expect(others.calls).toContain('signOut ["others"]');
    const all = context();
    await revokeSessions({ scope: 'all' }, all.ctx);
    expect(all.calls).toContain('signOut ["global"]');
    expect((await revokeSessions({ scope: 'x' }, context().ctx)).status).toBe(400);
  });

  it('exporta só pelo RPC do próprio usuário (o id do pedido é ignorado) e registra', async () => {
    const { ctx, calls } = context();
    const reply = await exportMyData({ userId: OTHER }, ctx);
    expect(reply.body).toEqual({ data: { email: 'eu@exemplo.org' } });
    expect(calls[0]).toBe('userRpc ["export_my_data"]');
    expect(calls).toContain('addDataRequest ["export"]');
    expect(JSON.stringify(calls)).not.toContain(OTHER);
  });
});

describe('excluir a conta', () => {
  const body = { currentPassword: 'x', confirm: 'EXCLUIR', userId: OTHER };

  it('exige a palavra digitada e a senha', async () => {
    expect((await deleteMyAccount({ currentPassword: 'x' }, context().ctx)).status).toBe(400);
    const wrong = context({ checkPassword: wrongPassword });
    expect((await deleteMyAccount(body, wrong.ctx)).status).toBe(400);
    expect(wrong.names()).toEqual([]);
  });

  it('anonimiza no banco, bloqueia o acesso com e-mail e senha aleatórios, sem apagar o usuário', async () => {
    const { ctx, calls, names } = context();
    expect((await deleteMyAccount(body, ctx)).status).toBe(200);
    expect(names()).toEqual([
      'checkPassword',
      'adminRpc',
      'addDataRequest',
      'removeAvatar',
      'updateUser',
    ]);
    expect(calls[1]).toBe(`adminRpc ["anonymize_account",{"p_user_id":"${ME}"}]`);
    expect(calls[4]).toContain('excluida-abc@exemplo.invalid');
    expect(calls[4]).toContain('"ban_duration":"876000h"');
  });

  it('dono ou último admin: o banco recusa e nada muda no acesso', async () => {
    const { ctx, names } = context({
      adminRpc: async () => ({
        error: { code: '42501', message: 'Você é o último administrador.' },
      }),
    });
    expect(await deleteMyAccount(body, ctx)).toEqual({
      status: 403,
      body: { error: 'Você é o último administrador.' },
    });
    expect(names()).toEqual(['checkPassword']);
  });
});

describe('confirmar a senha (mudar papel de acesso)', () => {
  it('só libera a sessão com a senha certa e o 2FA confirmado', async () => {
    const good = context();
    expect((await confirmPassword({ currentPassword: 'x' }, good.ctx)).status).toBe(200);
    expect(good.names()).toEqual(['checkPassword', 'grantReauth']);
    const bad = context({ checkPassword: wrongPassword });
    expect((await confirmPassword({ currentPassword: 'x' }, bad.ctx)).status).toBe(400);
    expect(bad.names()).toEqual([]);
    const stepUp = context({ stepUpNeeded: true });
    expect((await confirmPassword({ currentPassword: 'x' }, stepUp.ctx)).status).toBe(403);
    expect((await confirmPassword({}, context().ctx)).status).toBe(400);
  });
});

describe('transferir a posse', () => {
  const body = { targetId: OTHER, typedName: 'Maria', currentPassword: 'x' };

  it('só com o 2FA confirmado nesta sessão', async () => {
    const { ctx, names } = context();
    expect((await transferOwnership(body, ctx)).status).toBe(403);
    expect(names()).toEqual([]);
  });

  it('manda o id de quem chamou (do JWT), o destino e o nome digitado', async () => {
    const { ctx, calls } = context({ aal: 'aal2' });
    expect((await transferOwnership({ ...body, p_caller: OTHER }, ctx)).status).toBe(200);
    expect(calls[1]).toBe(
      `adminRpc ["transfer_ownership",{"p_caller":"${ME}","p_target":"${OTHER}","p_typed_name":"Maria"}]`,
    );
  });
});

describe('códigos de recuperação', () => {
  it('gerar: exige 2FA e senha; devolve 10 códigos e grava só os hashes', async () => {
    expect(
      (await mfaRecovery({ action: 'generate', currentPassword: 'x' }, context().ctx)).status,
    ).toBe(403);
    const replace = vi.fn<AccountContext['replaceRecoveryCodes']>(async () => true);
    const { ctx } = context({ aal: 'aal2', replaceRecoveryCodes: replace });
    const reply = await mfaRecovery({ action: 'generate', currentPassword: 'x' }, ctx);
    const codes = reply.body.codes as string[];
    expect(codes).toHaveLength(10);
    const hashes = replace.mock.calls[0]![0];
    expect(hashes).toHaveLength(10);
    expect(hashes.every((h) => /^[0-9a-f]{64}$/.test(h))).toBe(true);
    expect(JSON.stringify(hashes)).not.toContain(codes[0]!.replace(/-/g, ''));
  });

  it('usar: código certo remove o 2FA para recadastrar', async () => {
    const [code] = generateRecoveryCodes();
    const { ctx, names, calls } = context();
    expect((await mfaRecovery({ action: 'use', code }, ctx)).status).toBe(200);
    expect(names()).toEqual([
      'useRecoveryCode',
      'removeSecondFactor',
      'replaceRecoveryCodes',
      'recordEvent',
      'audit',
    ]);
    expect(calls[0]).toContain(await hashRecoveryCode(ME, code!.toLowerCase()));
  });

  it('usar: código errado não mexe no 2FA', async () => {
    const { ctx, names } = context({
      useRecoveryCode: async () => ({ status: 400, body: { error: 'Código incorreto.' } }),
    });
    await mfaRecovery({ action: 'use', code: 'ABCD-EFGH-JKMN-PQRS' }, ctx);
    expect(names()).toEqual([]);
  });

  it('são diferentes entre si, sem caracteres confundíveis', () => {
    const codes = generateRecoveryCodes();
    expect(new Set(codes).size).toBe(10);
    expect(codes.join('')).not.toMatch(/[01OIL]/);
    expect(parseRecovery({ action: 'use', code: 'curto' }).ok).toBe(false);
  });
});

describe('aparelho, nível da sessão e avisos', () => {
  it('guarda só a família do navegador e do sistema', () => {
    expect(
      deviceFamily('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126 Mobile Safari'),
    ).toEqual({ browser: 'Chrome', os: 'Android' });
    expect(deviceFamily('Mozilla/5.0 (iPhone; CPU iPhone OS 17) Version/17 Safari/604')).toEqual({
      browser: 'Safari',
      os: 'iOS',
    });
    expect(deviceFamily(null)).toEqual({ browser: 'outro', os: 'outro' });
  });

  it('lê o aal do token', () => {
    const token = (aal: string) => `x.${btoa(JSON.stringify({ aal }))}.y`;
    expect(jwtAal(token('aal2'))).toBe('aal2');
    expect(jwtAal(token('aal1'))).toBe('aal1');
    expect(jwtAal('lixo')).toBe('aal1');
  });

  it('send-push respeita as preferências; suporte e plano sempre chegam', () => {
    const off = { escala: false, comunicados: false, lembretes: false };
    expect(allowsPush('assignment_added', off)).toBe(false);
    expect(allowsPush('event_songs_updated', off)).toBe(false);
    expect(allowsPush('announcement', off)).toBe(false);
    expect(allowsPush('announcement_reminder', { ...off, lembretes: true })).toBe(true);
    expect(allowsPush('feedback_answer', off)).toBe(true);
    expect(allowsPush('usage_alert', off)).toBe(true);
    expect(allowsPush('announcement', null)).toBe(true);
  });
});
