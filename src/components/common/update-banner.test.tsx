// @vitest-environment happy-dom
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { announceUpdate, dismissUpdate } from '@/lib/app-update';
import { UpdateBanner } from './update-banner';

afterEach(() => act(() => dismissUpdate()));

describe('Faixa de versão nova', () => {
  it('sem atualização: só a região de anúncio, vazia', () => {
    render(<UpdateBanner />);
    expect(screen.getByRole('status').textContent).toBe('');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('aparece quando o service worker avisa, sem roubar o foco nem atualizar sozinha', () => {
    const apply = vi.fn();
    render(
      <>
        <input aria-label="campo" autoFocus />
        <UpdateBanner />
      </>,
    );
    act(() => announceUpdate(apply));
    expect(screen.getByRole('status').textContent).toContain('Nova versão disponível');
    expect(screen.getByRole('button', { name: 'Atualizar' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Fechar aviso' })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText('campo'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(apply).not.toHaveBeenCalled();
  });

  it('o aviso que chegou antes de a tela montar também aparece', () => {
    announceUpdate(() => {});
    render(<UpdateBanner />);
    expect(screen.getByText('Nova versão disponível')).toBeTruthy();
  });

  it('"Atualizar" ativa a versão nova', async () => {
    const apply = vi.fn();
    const user = userEvent.setup();
    render(<UpdateBanner />);
    act(() => announceUpdate(apply));
    await user.click(screen.getByRole('button', { name: 'Atualizar' }));
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it('fechar esconde sem atualizar e devolve o foco para onde estava', async () => {
    const apply = vi.fn();
    const user = userEvent.setup();
    render(
      <>
        <button type="button">antes</button>
        <UpdateBanner />
      </>,
    );
    act(() => announceUpdate(apply));
    screen.getByRole('button', { name: 'antes' }).focus();
    await user.tab(); // Atualizar
    await user.tab(); // Fechar
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Fechar aviso' }));
    await user.keyboard('{Enter}');
    expect(screen.queryByText('Nova versão disponível')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'antes' }));
    expect(apply).not.toHaveBeenCalled();
  });
});
