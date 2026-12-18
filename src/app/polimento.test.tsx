// @vitest-environment happy-dom
// Polimento de toque: abanar no erro, rodapé que sai da frente e nada animado com "reduzir
// movimento".
import { readFileSync } from 'node:fs';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buttonVariants } from '@/components/ui/button';
import { SONG_ID } from '@/test/fixtures';
import { findHeading, renderApp } from '@/test/render-app';

vi.mock('@/services/supabase', async () => ({
  supabase: (await import('@/test/fake-supabase')).fake.client,
}));

afterEach(() => {
  vi.restoreAllMocks();
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
});

describe('abanar no erro', () => {
  it('o formulário de login abana a cada tentativa que falha, com a mensagem em texto', async () => {
    renderApp('/login', { as: null });
    const button = await screen.findByRole('button', { name: 'Entrar' });
    const form = button.closest('form')!;
    const add = vi.spyOn(form.classList, 'add');
    fireEvent.click(button);
    await waitFor(() => expect(add).toHaveBeenCalledWith('shake'));
    expect(screen.getByText('Informe o e-mail.')).toBeTruthy();
    fireEvent.click(button);
    await waitFor(() => expect(add.mock.calls.filter(([c]) => c === 'shake')).toHaveLength(2));
  });
});

describe('rodapé da música na aba Cifra', () => {
  const scrollTo = (y: number) => {
    Object.defineProperty(window, 'scrollY', { configurable: true, value: y });
    act(() => {
      fireEvent.scroll(window);
    });
  };
  async function open(aba: 'cifra' | 'letra') {
    renderApp(`/repertorio/${SONG_ID}?aba=${aba}`, { as: 'member' });
    await findHeading('Grande é o Senhor');
    return screen.findByRole('region', { name: 'Controles da música' });
  }
  const hidden = (dock: HTMLElement) => dock.className.includes('translate-y-full');

  it('some ao rolar para baixo e volta ao rolar para cima ou tocar na tela', async () => {
    const dock = await open('cifra');
    scrollTo(300);
    expect(hidden(dock)).toBe(true);
    scrollTo(200);
    expect(hidden(dock)).toBe(false);
    scrollTo(400);
    expect(hidden(dock)).toBe(true);
    act(() => {
      fireEvent.pointerUp(window);
    });
    expect(hidden(dock)).toBe(false);
  });

  it('um tremido do dedo não conta', async () => {
    const dock = await open('cifra');
    scrollTo(300);
    scrollTo(296);
    expect(hidden(dock)).toBe(true);
  });

  it('não some com o player aberto nem com a faixa de tom aberta', async () => {
    const dock = await open('cifra');
    const player = document.createElement('div');
    player.setAttribute('data-player-open', 'true');
    document.body.append(player);
    scrollTo(300);
    expect(hidden(dock)).toBe(false);
    player.remove();
    fireEvent.click(screen.getByRole('button', { name: /^Tom/ }));
    scrollTo(600);
    expect(hidden(dock)).toBe(false);
  });

  it('na aba Letra fica onde está', async () => {
    const dock = await open('letra');
    scrollTo(300);
    expect(hidden(dock)).toBe(false);
  });
});

describe('reduzir movimento', () => {
  it('abanar e entrada só existem com movimento permitido; o botão também', () => {
    const css = readFileSync('src/index.css', 'utf8').replace(/\r/g, '');
    const start = css.indexOf('@media (prefers-reduced-motion: no-preference)');
    const block = css.slice(start, css.indexOf('@keyframes shake'));
    expect(block).toContain('.shake {');
    expect(block).toContain('.entra {');
    expect(css.match(/\.(shake|entra) \{/g)).toHaveLength(2);
    expect(buttonVariants()).toContain('motion-safe:active:scale-[.97]');
    expect(buttonVariants()).not.toMatch(/(^| )active:scale/);
  });
});
