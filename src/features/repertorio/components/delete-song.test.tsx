// @vitest-environment happy-dom
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { fake, type FakeState } from '@/test/fake-supabase';
import { SERVICE_ID, SONG_ID } from '@/test/fixtures';
import { findHeading, renderApp } from '@/test/render-app';

vi.mock('@/services/supabase', async () => ({
  supabase: (await import('@/test/fake-supabase')).fake.client,
}));

const TITLE = 'Grande é o Senhor';
const impact = (extra: Record<string, unknown> = {}) => ({
  future_events: [],
  past_events: 2,
  cancelled_events: 0,
  reference_audios: 1,
  ...extra,
});

/** A primeira música do exemplo, arquivada. */
function archived(rpc: Record<string, unknown> = {}) {
  return (state: Partial<FakeState>) => {
    state.tables!.songs![0]!.archived_at = '2026-10-01T00:00:00Z';
    Object.assign(state.rpc!, {
      delete_song_impact: impact(),
      delete_song_permanently: [`reference/${SONG_ID}/voz.mp3`],
      ...rpc,
    });
  };
}

const rpcCalls = (name: string) => fake.calls.filter((c) => c.kind === 'rpc' && c.name === name);

async function openFromMenu(user: Awaited<ReturnType<typeof renderApp>>['user']) {
  await findHeading(TITLE);
  await user.click(await screen.findByRole('button', { name: 'Mais opções' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Excluir definitivamente' }));
  return screen.getByRole('dialog', { name: 'Excluir definitivamente?' });
}

const confirmButton = (dialog: HTMLElement) =>
  within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Excluir definitivamente' });

describe('Excluir música definitivamente', () => {
  it('não aparece em música que não está arquivada', async () => {
    const { user } = renderApp(`/repertorio/${SONG_ID}`, { as: 'admin' });
    await findHeading(TITLE);
    await user.click(await screen.findByRole('button', { name: 'Mais opções' }));
    expect(screen.getByRole('menuitem', { name: 'Excluir' })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Excluir definitivamente' })).toBeNull();
  });

  it('não aparece para quem não tem songs.delete', async () => {
    const { user } = renderApp(`/repertorio/${SONG_ID}`, { as: 'member', setup: archived() });
    await findHeading(TITLE);
    await user.click(await screen.findByRole('button', { name: 'Mais opções' }));
    expect(screen.queryByRole('menuitem', { name: 'Excluir definitivamente' })).toBeNull();
  });

  it('mostra o impacto, exige o título e avisa na lista depois', async () => {
    const { user, router } = renderApp(`/repertorio/${SONG_ID}`, {
      as: 'admin',
      setup: archived(),
    });
    const dialog = await openFromMenu(user);
    expect(
      await within(dialog).findByText('2 eventos passados perdem esta música do repertório.'),
    ).toBeTruthy();
    expect(within(dialog).getByText('1 áudio de referência também será apagado.')).toBeTruthy();
    expect(confirmButton(dialog).disabled).toBe(true);

    const input = within(dialog).getByRole('textbox');
    await user.type(input, 'Grande é o');
    expect(confirmButton(dialog).disabled).toBe(true);
    await user.clear(input);
    await user.type(input, '  grande é o senhor ');
    expect(confirmButton(dialog).disabled).toBe(false);

    await user.dblClick(confirmButton(dialog));
    await waitFor(() => expect(router.state.location.pathname).toBe('/repertorio'));
    expect(router.state.location.search).toContain('filtro=arquivadas');
    expect(await screen.findByText(`“${TITLE}” foi excluída definitivamente.`)).toBeTruthy();
    expect(rpcCalls('delete_song_permanently')).toHaveLength(1);
    expect(screen.queryByRole('list', { name: 'Arquivos que ficaram' })).toBeNull();
  });

  it('música em evento futuro: diz quais e não deixa confirmar', async () => {
    const { user } = renderApp(`/repertorio/${SONG_ID}`, {
      as: 'admin',
      setup: archived({
        delete_song_impact: impact({
          future_events: [
            { id: SERVICE_ID, title: 'Culto de domingo', starts_at: '2099-03-08T22:00:00Z' },
          ],
        }),
      }),
    });
    const dialog = await openFromMenu(user);
    const link = await within(dialog).findByRole('link', { name: /Culto de domingo.*19:00/ });
    expect(link.getAttribute('href')).toBe(`/escalas/${SERVICE_ID}`);
    expect(within(dialog).queryByRole('textbox')).toBeNull();
    expect(confirmButton(dialog).disabled).toBe(true);
    await user.click(within(dialog).getByRole('button', { name: 'Fechar' }));
    expect(rpcCalls('delete_song_permanently')).toHaveLength(0);
  });

  it('carregando o impacto: não deixa confirmar', async () => {
    const { user } = renderApp(`/repertorio/${SONG_ID}`, { as: 'admin', setup: archived() });
    await findHeading(TITLE);
    // A consulta do impacto fica pendurada.
    const rpc = fake.client.rpc;
    const spy = vi
      .spyOn(fake.client, 'rpc')
      .mockImplementation((name, args) =>
        name === 'delete_song_impact' ? new Promise(() => {}) : rpc(name, args),
      );
    const dialog = await openFromMenu(user);
    expect(within(dialog).getByText('Conferindo onde a música é usada…')).toBeTruthy();
    expect(confirmButton(dialog).disabled).toBe(true);
    spy.mockRestore();
  });

  it('erro ao conferir: mensagem e "Tentar de novo"', async () => {
    const { user } = renderApp(`/repertorio/${SONG_ID}`, { as: 'admin', setup: archived() });
    await findHeading(TITLE);
    fake.fail('rpc', 'delete_song_impact', { message: 'TypeError: Failed to fetch' });
    const dialog = await openFromMenu(user);
    expect(await within(dialog).findByText('Sem conexão. Tente de novo.')).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
    expect(confirmButton(dialog).disabled).toBe(true);
  });

  it('o banco recusa na hora de excluir: mostra a mensagem dele em português', async () => {
    const { user, router } = renderApp(`/repertorio/${SONG_ID}`, {
      as: 'admin',
      setup: archived(),
    });
    const dialog = await openFromMenu(user);
    await user.type(await within(dialog).findByRole('textbox'), TITLE);
    fake.fail('rpc', 'delete_song_permanently', {
      code: 'P0001',
      message: 'Não é possível excluir: a música está no repertório de Culto (08/03/2099).',
    });
    await user.dblClick(confirmButton(dialog));
    expect(
      await within(dialog).findByText(
        'Não é possível excluir: a música está no repertório de Culto (08/03/2099).',
      ),
    ).toBeTruthy();
    expect(router.state.location.pathname).toBe(`/repertorio/${SONG_ID}`);
  });

  it('arquivo que não saiu do Storage aparece no aviso', async () => {
    const { user } = renderApp(`/repertorio/${SONG_ID}`, { as: 'admin', setup: archived() });
    const dialog = await openFromMenu(user);
    await user.type(await within(dialog).findByRole('textbox'), TITLE);
    const from = vi.spyOn(fake.client.storage, 'from').mockReturnValue({
      remove: async () => ({ data: [], error: null }),
      createSignedUrls: async () => ({ data: [], error: null }),
    } as never);
    await user.dblClick(confirmButton(dialog));
    const list = await screen.findByRole('list', { name: 'Arquivos que ficaram' });
    expect(within(list).getByText(`reference/${SONG_ID}/voz.mp3`)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Fechar aviso' }));
    expect(screen.queryByText(`“${TITLE}” foi excluída definitivamente.`)).toBeNull();
    from.mockRestore();
  });

  it('pela visão "Arquivadas" do repertório', async () => {
    const { user } = renderApp('/repertorio?filtro=arquivadas', {
      as: 'admin',
      setup: archived(),
    });
    await user.click(
      await screen.findByRole('button', { name: `Excluir definitivamente : ${TITLE}` }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Excluir definitivamente?' });
    await user.type(await within(dialog).findByRole('textbox'), TITLE);
    await user.dblClick(confirmButton(dialog));
    expect(await screen.findByText(`“${TITLE}” foi excluída definitivamente.`)).toBeTruthy();
    expect(rpcCalls('delete_song_permanently')[0]!.ops[0]!.args[0]).toEqual({
      p_song_id: SONG_ID,
    });
  });
});
