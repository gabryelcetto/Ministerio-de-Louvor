// @vitest-environment happy-dom
// Link do repertório: só o admin põe; todos abrem. Endereços fictícios.
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { fake } from '@/test/fake-supabase';
import { SONG_ID } from '@/test/fixtures';
import { renderApp } from '@/test/render-app';

vi.mock('@/services/supabase', async () => ({
  supabase: (await import('@/test/fake-supabase')).fake.client,
}));

const saved = [
  {
    key: 'repertoire_link',
    value: JSON.stringify({ title: 'Acervo de teste', url: 'https://exemplo.invalid/acervo' }),
  },
];

describe('link do repertório', () => {
  it('admin adiciona na Nova música sem enviar o formulário', async () => {
    const { user, router } = renderApp('/repertorio/nova', { as: 'admin' });
    await user.click(await screen.findByRole('button', { name: 'Adicionar atalho' }));
    await user.type(screen.getByLabelText('Título do botão'), 'Acervo de teste');
    await user.type(screen.getByLabelText('Endereço (link)'), 'exemplo{Enter}');
    expect(screen.getByRole('alert').textContent).toContain('https://');
    await user.clear(screen.getByLabelText('Endereço (link)'));
    await user.type(screen.getByLabelText('Endereço (link)'), 'https://exemplo.invalid/a{Enter}');
    await waitFor(() =>
      expect(fake.calls.filter((c) => c.name === 'set_app_setting')).toHaveLength(1),
    );
    expect(router.state.location.pathname).toBe('/repertorio/nova');
    expect(fake.writes('songs', 'insert')).toHaveLength(0);
  });

  it('integrante abre o link na aba Ouvir, sem editar', async () => {
    renderApp(`/repertorio/${SONG_ID}?aba=ouvir`, {
      as: 'member',
      setup: (state) => {
        state.tables!.app_settings = saved;
      },
    });
    const link = await screen.findByRole('link', { name: /Acervo de teste/ });
    expect(link.getAttribute('href')).toBe('https://exemplo.invalid/acervo');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(screen.queryByRole('button', { name: /(Editar|Adicionar) link$/ })).toBeNull();
  });
});
