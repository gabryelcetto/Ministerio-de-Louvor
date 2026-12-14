// @vitest-environment happy-dom
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fake } from '@/test/fake-supabase';
import { ADMIN_ID, MEMBER_ID, SONG_ID } from '@/test/fixtures';
import { findHeading, renderApp, type RenderAppOptions } from '@/test/render-app';
import { TOURS } from './tours';

vi.mock('@/services/supabase', async () => ({
  supabase: (await import('@/test/fake-supabase')).fake.client,
}));

afterEach(cleanup);

/** Conta nova: nenhum tutorial visto. */
const fresh: RenderAppOptions['setup'] = (state) => {
  state.tables!.tour_progress = [];
};

const findTour = (name: string) => screen.findByRole('dialog', { name }, { timeout: 4000 });
const queryTour = () => screen.queryByRole('button', { name: 'Pular tutorial' });
/** Tempo de sobra para o tutorial ter aparecido, se fosse aparecer. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 1200));
const saved = () => fake.writes('tour_progress', 'upsert');

describe('tutorial guiado', () => {
  it('aparece na primeira visita, anda, volta e conclui', async () => {
    const { user } = renderApp('/', { setup: fresh });
    const dialog = await findTour('Este é o seu Início');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-describedby')).toBeTruthy();
    const card = within(dialog);
    expect(card.getByText(/^Passo 1 de \d$/)).toBeTruthy();
    expect(card.queryByRole('button', { name: 'Voltar' })).toBeNull();
    expect(document.activeElement).toBe(card.getByRole('button', { name: 'Próximo' }));

    await user.click(card.getByRole('button', { name: 'Próximo' }));
    expect(card.getByRole('heading', { name: 'Sua próxima escala' })).toBeTruthy();
    expect(card.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('2');
    expect(card.getByText(/^Passo 2 de \d: Sua próxima escala\./)).toBeTruthy();
    await user.click(card.getByRole('button', { name: 'Voltar' }));
    expect(card.getByRole('heading', { name: 'Este é o seu Início' })).toBeTruthy();

    while (card.queryByRole('button', { name: 'Próximo' })) {
      await user.click(card.getByRole('button', { name: 'Próximo' }));
    }
    await user.click(card.getByRole('button', { name: 'Concluir' }));
    await waitFor(() => expect(queryTour()).toBeNull());
    await waitFor(() =>
      expect(saved()).toEqual([{ tour_key: 'inicio', version: 1, outcome: 'completed' }]),
    );
    expect(localStorage.getItem(`louvor.tours.${ADMIN_ID}`)).toContain('"inicio"');
    await settle();
    expect(queryTour()).toBeNull();
  });

  it('teclado: o foco fica preso no cartão e Esc pula', async () => {
    const { user } = renderApp('/agenda', { setup: fresh });
    const dialog = await findTour('Navegue pelos meses');
    const skip = within(dialog).getByRole('button', { name: 'Pular tutorial' });
    const next = within(dialog).getByRole('button', { name: 'Próximo' });
    await user.tab();
    expect(document.activeElement).toBe(skip);
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(next);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(queryTour()).toBeNull());
    await waitFor(() =>
      expect(saved()).toEqual([{ tour_key: 'agenda', version: 1, outcome: 'skipped' }]),
    );
  });

  it('passos de administração só para quem tem a permissão', async () => {
    const { user } = renderApp('/agenda', { as: 'member', setup: fresh });
    const dialog = await findTour('Navegue pelos meses');
    expect(within(dialog).getByText('Passo 1 de 3')).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Pular tutorial' }));
    cleanup();

    renderApp('/agenda', { setup: fresh });
    expect(within(await findTour('Navegue pelos meses')).getByText('Passo 1 de 4')).toBeTruthy();
  });

  it('alvo que não está na tela: o passo é pulado sem erro', async () => {
    // Sem nada pendente, o Início não tem "Precisa de atenção".
    renderApp('/', {
      setup: (state) => {
        fresh!(state);
        const dashboard = state.rpc!.get_dashboard as Record<string, unknown>;
        state.rpc!.get_dashboard = { ...dashboard, attention: [], attention_total: 0 };
      },
    });
    const dialog = await findTour('Este é o seu Início');
    expect(within(dialog).getByText('Passo 1 de 4')).toBeTruthy();
  });

  it('já visto: não aparece; versão nova mostra só o passo novo', async () => {
    renderApp('/agenda');
    await findHeading('Agenda');
    await settle();
    expect(queryTour()).toBeNull();
    cleanup();

    const original = TOURS.agenda;
    TOURS.agenda = {
      ...original,
      version: 2,
      steps: [...original.steps, { id: 'novidade', since: 2, title: 'Novidade', body: 'Texto.' }],
    };
    try {
      renderApp('/agenda', {
        setup: (state) => {
          state.tables!.tour_progress = [{ tour_key: 'agenda', version: 1, outcome: 'completed' }];
        },
      });
      const dialog = await findTour('Novidade');
      expect(within(dialog).getByText('Passo 1 de 1')).toBeTruthy();
    } finally {
      TOURS.agenda = original;
    }
  });

  it('espera a escolha do tema (nunca um diálogo sobre outro)', async () => {
    const { user } = renderApp('/', { setup: fresh, theme: null });
    const theme = await screen.findByRole(
      'dialog',
      { name: 'Como você prefere ver o app?' },
      { timeout: 3000 },
    );
    await settle();
    expect(queryTour()).toBeNull();
    await user.click(within(theme).getByRole('button', { name: 'Continuar' }));
    expect(await findTour('Este é o seu Início')).toBeTruthy();
  });

  it('antes do aceite de privacidade não há tutorial', async () => {
    renderApp('/', {
      as: 'member',
      setup: (state) => {
        fresh!(state);
        state.tables!.profiles!.find((p) => p.id === MEMBER_ID)!.privacy_version = null;
      },
    });
    await screen.findByRole('button', { name: /aceito|concordo|continuar/i }, { timeout: 3000 });
    await settle();
    expect(queryTour()).toBeNull();
  });

  it('mudar de tela cancela sem marcar como visto', async () => {
    const { router } = renderApp('/agenda', { setup: fresh });
    await findTour('Navegue pelos meses');
    await router.navigate('/ajuda');
    await waitFor(() => expect(queryTour()).toBeNull());
    expect(saved()).toEqual([]);
    await router.navigate('/agenda');
    expect(await findTour('Navegue pelos meses')).toBeTruthy();
  });

  it('sem resposta do banco e sem cópia no aparelho, não mostra nada', async () => {
    renderApp('/agenda', {
      setup: (state) => {
        fresh!(state);
        queueMicrotask(() => fake.fail('from', 'tour_progress', { message: 'Failed to fetch' }));
      },
    });
    await findHeading('Agenda');
    await settle();
    expect(queryTour()).toBeNull();
  });

  it('"?" reabre um tutorial já visto', async () => {
    const { user } = renderApp('/agenda');
    await findHeading('Agenda');
    await user.click(screen.getByRole('button', { name: 'Rever o tutorial desta tela' }));
    expect(await findTour('Navegue pelos meses')).toBeTruthy();
  });

  it('o "?" também está nas telas internas com tutorial', async () => {
    renderApp(`/repertorio/${SONG_ID}`);
    expect(
      await screen.findByRole('button', { name: 'Rever o tutorial desta tela' }, { timeout: 3000 }),
    ).toBeTruthy();
  });

  it('Ajuda → Tutoriais: abre a tela escolhida já com o tutorial', async () => {
    const { user, router } = renderApp('/ajuda');
    await user.click(
      await screen.findByRole('button', { name: 'Rever o tutorial: Música' }, { timeout: 3000 }),
    );
    expect(await findTour('Cifra, letra, som e detalhes')).toBeTruthy();
    expect(router.state.location.pathname).toMatch(/^\/repertorio\/.+/);
  });

  it('Ajuda → "Rever todos" apaga o progresso e volta ao Início', async () => {
    const { user, router } = renderApp('/ajuda');
    await user.click(await screen.findByRole('button', { name: 'Rever todos' }, { timeout: 3000 }));
    expect(await findTour('Este é o seu Início')).toBeTruthy();
    expect(router.state.location.pathname).toBe('/');
    expect(fake.calls.some((c) => c.kind === 'rpc' && c.name === 'reset_my_tours')).toBe(true);
  });
});
