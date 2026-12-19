// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { fake, type FakeState } from '@/test/fake-supabase';
import { REHEARSAL_ID, SERVICE_ID } from '@/test/fixtures';
import { findHeading, renderApp } from '@/test/render-app';

vi.mock('@/services/supabase', async () => ({
  supabase: (await import('@/test/fake-supabase')).fake.client,
}));
vi.mock('@/lib/audio/soundtouch', () => ({
  audioContextInfo: () => null,
  onAudioContextState: () => () => undefined,
  preloadSoundTouch: () => () => undefined,
  unlockAudioContext: () => undefined,
  isSoundTouchSupported: () => false,
  attachSoundTouch: vi.fn(),
}));

const TITLE = 'Ensaio geral';
const GONE = '99999999-0000-4000-8000-000000000000';
const impact = (extra: Record<string, unknown> = {}) => ({
  assignments: 2,
  songs: 1,
  recordings: 0,
  scheduled_announcements: 0,
  can_delete: true,
  reason: null,
  ...extra,
});

/** O ensaio do exemplo, cancelado. */
function cancelled(rpc: Record<string, unknown> = {}) {
  return (state: Partial<FakeState>) => {
    state.tables!.events![1]!.status = 'cancelled';
    Object.assign(state.rpc!, {
      delete_event_impact: impact(),
      delete_event_permanently: [],
      ...rpc,
    });
  };
}

const rpcCalls = (name: string) => fake.calls.filter((c) => c.kind === 'rpc' && c.name === name);

async function menuLabels(user: ReturnType<typeof renderApp>['user']) {
  await user.click(await screen.findByRole('button', { name: 'Mais opções' }));
  return screen.getAllByRole('menuitem').map((i) => i.textContent);
}

async function openDialog(user: ReturnType<typeof renderApp>['user']) {
  await findHeading(TITLE);
  await user.click(await screen.findByRole('button', { name: 'Mais opções' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Excluir evento' }));
  return screen.getByRole('dialog', { name: 'Excluir este evento?' });
}

const confirmButton = (dialog: HTMLElement) =>
  within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Excluir evento' });

describe('Excluir evento', () => {
  it('evento futuro ativo: não aparece (só "Cancelar evento")', async () => {
    const { user } = renderApp(`/escalas/${SERVICE_ID}`, { as: 'admin' });
    await findHeading('Culto de domingo');
    const labels = await menuLabels(user);
    expect(labels).toContain('Cancelar evento');
    expect(labels).not.toContain('Excluir evento');
  });

  it('evento que já terminou: aparece mesmo sem cancelar', async () => {
    const { user } = renderApp(`/escalas/${REHEARSAL_ID}`, {
      as: 'admin',
      setup: (state) => {
        state.tables!.events![1]!.starts_at = '2026-01-10T22:00:00Z';
      },
    });
    await findHeading(TITLE);
    expect(await menuLabels(user)).toContain('Excluir evento');
  });

  it('não aparece para quem não tem events.manage', async () => {
    const { user } = renderApp(`/escalas/${REHEARSAL_ID}`, { as: 'member', setup: cancelled() });
    await findHeading(TITLE);
    expect(await menuLabels(user)).not.toContain('Excluir evento');
  });

  it('sem gravações: confirmação simples, volta para as escalas e avisa', async () => {
    const { user, router } = renderApp(`/escalas/${REHEARSAL_ID}`, {
      as: 'admin',
      setup: cancelled(),
    });
    const dialog = await openDialog(user);
    expect(
      await within(dialog).findByText('2 pessoas escaladas: o evento sai do histórico delas.'),
    ).toBeTruthy();
    expect(
      within(dialog).getByText('1 música no repertório. Ela continua cadastrada.'),
    ).toBeTruthy();
    expect(within(dialog).queryByRole('textbox')).toBeNull();
    expect(confirmButton(dialog).disabled).toBe(false);

    await user.click(confirmButton(dialog));
    await waitFor(() => expect(router.state.location.pathname).toBe('/escalas'));
    expect(await screen.findByText(`“${TITLE}” foi excluído definitivamente.`)).toBeTruthy();
    expect(rpcCalls('delete_event_permanently')).toHaveLength(1);
    // Depois de excluir, nada pergunta de novo pelo impacto (o banco diria "não encontrado").
    expect(rpcCalls('delete_event_impact')).toHaveLength(1);
    expect(screen.queryByRole('list', { name: 'Arquivos que ficaram' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Fechar aviso' }));
    expect(screen.queryByText(`“${TITLE}” foi excluído definitivamente.`)).toBeNull();
  });

  it('com gravações: exige o título e mostra o arquivo que não saiu', async () => {
    const path = `rehearsal/${REHEARSAL_ID}/a.webm`;
    const from = fake.client.storage.from;
    const spy = vi.spyOn(fake.client.storage, 'from').mockImplementation((bucket) => ({
      ...from(bucket),
      remove: async () => ({ data: [], error: null }),
    }));
    const { user } = renderApp(`/escalas/${REHEARSAL_ID}`, {
      as: 'admin',
      setup: cancelled({
        delete_event_impact: impact({ recordings: 2, scheduled_announcements: 1 }),
        delete_event_permanently: [path],
      }),
    });
    const dialog = await openDialog(user);
    expect(await within(dialog).findByText('2 gravações do ensaio serão apagadas.')).toBeTruthy();
    expect(within(dialog).getByText(/1 comunicado agendado para esta equipe/)).toBeTruthy();
    expect(confirmButton(dialog).disabled).toBe(true);
    const input = within(dialog).getByRole('textbox');
    await user.type(input, 'Ensaio');
    expect(confirmButton(dialog).disabled).toBe(true);
    await user.clear(input);
    await user.type(input, '  ENSAIO GERAL ');
    expect(confirmButton(dialog).disabled).toBe(false);

    await user.click(confirmButton(dialog));
    const list = await screen.findByRole('list', { name: 'Arquivos que ficaram' });
    expect(list.textContent).toBe(path);
    spy.mockRestore();
  });

  it('o banco diz que não pode (alguém reativou): mostra o motivo', async () => {
    const reason = 'Este evento ainda não terminou. Cancele o evento antes de excluir.';
    const { user } = renderApp(`/escalas/${REHEARSAL_ID}`, {
      as: 'admin',
      setup: cancelled({ delete_event_impact: impact({ can_delete: false, reason }) }),
    });
    const dialog = await openDialog(user);
    expect(await within(dialog).findByText(reason)).toBeTruthy();
    expect(confirmButton(dialog).disabled).toBe(true);
    await user.click(within(dialog).getByRole('button', { name: 'Fechar' }));
    expect(rpcCalls('delete_event_permanently')).toHaveLength(0);
  });

  it('carregando o impacto: não deixa confirmar', async () => {
    const { user } = renderApp(`/escalas/${REHEARSAL_ID}`, { as: 'admin', setup: cancelled() });
    await findHeading(TITLE);
    // A consulta do impacto fica pendurada.
    const rpc = fake.client.rpc;
    const spy = vi
      .spyOn(fake.client, 'rpc')
      .mockImplementation((name, args) =>
        name === 'delete_event_impact' ? new Promise(() => {}) : rpc(name, args),
      );
    const dialog = await openDialog(user);
    expect(within(dialog).getByText('Conferindo o que o evento tem…')).toBeTruthy();
    expect(confirmButton(dialog).disabled).toBe(true);
    spy.mockRestore();
  });

  it('erro ao conferir: mensagem e "Tentar de novo"', async () => {
    const { user } = renderApp(`/escalas/${REHEARSAL_ID}`, { as: 'admin', setup: cancelled() });
    await findHeading(TITLE);
    fake.fail('rpc', 'delete_event_impact', { message: 'TypeError: Failed to fetch' });
    const dialog = await openDialog(user);
    expect(await within(dialog).findByText('Sem conexão. Tente de novo.')).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
    expect(confirmButton(dialog).disabled).toBe(true);
  });

  it('erro ao excluir: mensagem em português e o evento continua aberto', async () => {
    const { user, router } = renderApp(`/escalas/${REHEARSAL_ID}`, {
      as: 'admin',
      setup: cancelled(),
    });
    const dialog = await openDialog(user);
    await waitFor(() => expect(confirmButton(dialog).disabled).toBe(false));
    fake.fail('rpc', 'delete_event_permanently', {
      code: '42501',
      message: 'Você não tem permissão para excluir eventos.',
    });
    await user.click(confirmButton(dialog));
    expect(
      await within(dialog).findByText('Você não tem permissão para excluir eventos.'),
    ).toBeTruthy();
    expect(router.state.location.pathname).toBe(`/escalas/${REHEARSAL_ID}`);
  });
});

describe('evento que não existe mais', () => {
  it.each(['', '/editar', '/repertorio'])(
    'avisa e leva de volta às escalas (%s)',
    async (suffix) => {
      const { user, router } = renderApp(`/escalas/${GONE}${suffix}`, { as: 'admin' });
      expect(await findHeading('Evento não encontrado')).toBeTruthy();
      await user.click(screen.getByRole('link', { name: 'Voltar para as escalas' }));
      await waitFor(() => expect(router.state.location.pathname).toBe('/escalas'));
    },
  );
});
