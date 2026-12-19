// "Exigir 2FA de admin e dono" nas funções: ninguém fica trancado com o interruptor desligado.
import { describe, expect, it } from 'vitest';
import { adminMfaProblem, MFA_CONFIRM, MFA_ENROLL } from '../../supabase/functions/_shared/mfa.ts';

const reader = (value: string | null, profile: Record<string, unknown>) => ({
  from: (table: string) => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => ({
          data: table === 'profiles' ? profile : value === null ? null : { value },
        }),
      }),
    }),
  }),
});
const admin = { access_role: 'admin', is_owner: false };
const owner = { access_role: 'member', is_owner: true };
const member = { access_role: 'member', is_owner: false };
const ask = (value: string | null, profile: Record<string, unknown>, hasFactor = false) =>
  adminMfaProblem(reader(value, profile), 'id', { aal: 'aal1', hasFactor });

describe('2FA de admin e dono nas funções', () => {
  it('interruptor desligado (ou ausente): ninguém é bloqueado', async () => {
    for (const value of [null, 'false']) {
      expect(await ask(value, admin)).toBeNull();
      expect(await ask(value, owner)).toBeNull();
    }
  });

  it('ligado e sem fator: manda cadastrar o 2FA; com fator, pede o código', async () => {
    expect(await ask('true', admin)).toBe(MFA_ENROLL);
    expect(await ask('true', owner)).toBe(MFA_ENROLL);
    expect(await ask('true', admin, true)).toBe(MFA_CONFIRM);
  });

  it('integrante e sessão aal2 passam', async () => {
    expect(await ask('true', member)).toBeNull();
    expect(
      await adminMfaProblem(reader('true', admin), 'id', { aal: 'aal2', hasFactor: true }),
    ).toBeNull();
  });
});
