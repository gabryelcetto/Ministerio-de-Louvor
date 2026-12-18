// @vitest-environment happy-dom
// Configurações em abas, 2FA na entrada e exclusão da conta (app inteiro, Supabase de mentira).
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { fake } from '@/test/fake-supabase';
import { findHeading, renderApp } from '@/test/render-app';

vi.mock('@/services/supabase', async () => ({
  supabase: (await import('@/test/fake-supabase')).fake.client,
}));

describe('conta e segurança', () => {
  it('as abas trocam o conteúdo de Configurações', async () => {
    const { user } = renderApp('/configuracoes', { as: 'member' });
    await findHeading('Configurações');
    expect(await screen.findByRole('heading', { name: 'Foto' })).toBeTruthy();
    await user.click(screen.getByRole('link', { name: 'Segurança' }));
    expect(await screen.findByRole('button', { name: 'Ativar 2FA' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Trocar e-mail' })).toBeTruthy();
    expect(screen.queryByText('Exigir 2FA de admin e dono')).toBeNull();
    await user.click(screen.getByRole('link', { name: 'Avisos' }));
    expect(await screen.findByRole('checkbox', { name: 'Escalas' })).toBeTruthy();
    await user.click(screen.getByRole('link', { name: 'Meus dados' }));
    expect(await screen.findByRole('button', { name: 'Baixar meus dados' })).toBeTruthy();
  });

  it('com 2FA, a entrada pede o código antes de abrir o app', async () => {
    const { user } = renderApp('/configuracoes', {
      as: 'member',
      setup: (s) => {
        s.session!.user.factors = [{ id: 'f1', status: 'verified', factor_type: 'totp' }] as never;
      },
    });
    expect(await screen.findByRole('heading', { name: 'Confirme que é você' })).toBeTruthy();
    const code = screen.getByLabelText('Código do app autenticador');
    await user.type(code, '000000');
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText(/Código incorreto ou vencido/)).toBeTruthy();
    await user.clear(code);
    await user.type(code, '123456');
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    await findHeading('Configurações');
  });

  it('excluir a conta pede a senha e a palavra EXCLUIR', async () => {
    const { user } = renderApp('/configuracoes?aba=dados', { as: 'member' });
    await findHeading('Configurações');
    const sent: unknown[] = [];
    fake.onInvoke(async (name, { body }) => {
      sent.push({ name, body });
      return { data: { ok: true }, error: null };
    });
    await user.click(await screen.findByRole('button', { name: 'Excluir minha conta' }));
    const confirm = screen.getByRole('button', { name: 'Excluir para sempre' });
    await user.type(screen.getByLabelText('Sua senha'), 'SenhaAtual2026');
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    await user.type(screen.getByLabelText('Digite EXCLUIR para confirmar'), 'EXCLUIR');
    await user.click(confirm);
    await waitFor(() =>
      expect(sent).toEqual([
        {
          name: 'delete-my-account',
          body: { currentPassword: 'SenhaAtual2026', confirm: 'EXCLUIR' },
        },
      ]),
    );
  });
});
