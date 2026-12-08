// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FunctionsFetchError } from '@supabase/supabase-js';
import { fake, functionError } from '@/test/fake-supabase';
import { renderApp } from '@/test/render-app';
import { waitMessage } from '@/lib/messages';

vi.mock('@/services/supabase', async () => ({
  supabase: (await import('@/test/fake-supabase')).fake.client,
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

async function open() {
  const utils = renderApp('/login', { as: null });
  await screen.findByLabelText('E-mail');
  fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'isa@teste.local' } });
  fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'errada' } });
  return utils;
}

const button = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Entrar' });
const submit = () => fireEvent.click(button());
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('login com limite de tentativas', () => {
  it.each([
    [429, {}],
    [401, { attemptsLeft: 0 }],
  ])('espera (%i): conta no botão, anuncia no início e no fim', async (status, extra) => {
    let calls = 0;
    await open();
    fake.onInvoke(async () => {
      calls++;
      const body = { error: waitMessage(90), retryAfterSeconds: 90, ...extra };
      return { data: null, error: functionError(status, body) };
    });
    vi.useFakeTimers();
    submit();
    await advance(10);

    const region = screen.getByRole('status');
    expect(region.textContent).toBe('Muitas tentativas. Aguarde 1 min 30 s para tentar de novo.');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(button().disabled).toBe(true);
    const countdown = screen.getByText('Aguarde 1 min 30 s');
    expect(countdown.getAttribute('aria-hidden')).toBe('true');

    await advance(31_000);
    expect(screen.getByText('Aguarde 59 s')).toBeTruthy();
    // A região anunciada não muda a cada segundo.
    expect(region.textContent).toContain('1 min 30 s');
    fireEvent.submit(button().form!);
    await advance(10);
    expect(calls).toBe(1);

    await advance(60_000);
    expect(button().disabled).toBe(false);
    expect(screen.queryByText(/^Aguarde/)).toBeNull();
    expect(region.textContent).toBe('Você já pode tentar de novo.');
    expect(document.activeElement).toBe(screen.getByLabelText('Senha'));
  });

  it('senha errada sem espera: mostra as tentativas e o botão continua ativo', async () => {
    await open();
    fake.onInvoke(async () => ({
      data: null,
      error: functionError(401, {
        error: 'E-mail ou senha incorretos. Você ainda tem 1 tentativa.',
        attemptsLeft: 1,
      }),
    }));
    submit();
    expect((await screen.findByRole('alert')).textContent).toBe(
      'E-mail ou senha incorretos. Você ainda tem 1 tentativa.',
    );
    expect(button().disabled).toBe(false);
  });

  it('sem rede: mensagem de conexão, sem espera', async () => {
    await open();
    fake.onInvoke(async () => ({
      data: null,
      error: new FunctionsFetchError(new TypeError('Failed to fetch')),
    }));
    submit();
    expect((await screen.findByRole('alert')).textContent).toBe('Sem conexão. Tente de novo.');
    expect(button().disabled).toBe(false);
  });

  it('resposta que não é JSON: mensagem genérica', async () => {
    await open();
    fake.onInvoke(async () => ({ data: null, error: functionError(503, undefined) }));
    submit();
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Não foi possível entrar. Tente novamente.',
    );
  });

  it('senha certa: guarda a sessão devolvida pela função', async () => {
    const setSession = vi.spyOn(fake.client.auth, 'setSession');
    await open();
    submit();
    await vi.waitFor(() =>
      expect(setSession).toHaveBeenCalledWith({
        access_token: 'token-teste',
        refresh_token: 'refresh-teste',
      }),
    );
  });
});
