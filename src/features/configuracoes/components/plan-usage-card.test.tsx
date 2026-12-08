// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanUsage } from '../usage';
import { PlanUsageCard } from './plan-usage-card';

const state = vi.hoisted(() => ({
  allowed: true,
  fetchPlanUsage: vi.fn(),
}));
vi.mock('@/features/auth', () => ({ usePermission: () => state.allowed }));
vi.mock('../usage-api', async () => {
  const { useQuery } = await import('@tanstack/react-query');
  return {
    usePlanUsage: (enabled: boolean) =>
      useQuery({ queryKey: ['plan-usage'], queryFn: state.fetchPlanUsage, enabled, retry: false }),
  };
});

const MB = 1024 * 1024;
function usage(overrides: Partial<PlanUsage> = {}): PlanUsage {
  return {
    database: {
      usedBytes: 14 * MB,
      limitBytes: 500 * MB,
      percent: 2.8,
      alertPercent: 85,
      alerting: false,
    },
    storage: {
      usedBytes: 800 * MB,
      limitBytes: 1024 * MB,
      percent: 78.1,
      alertPercent: 85,
      alerting: false,
    },
    ...overrides,
  };
}

function renderCard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <PlanUsageCard />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  state.allowed = true;
  state.fetchPlanUsage.mockReset().mockResolvedValue(usage());
});

describe('Uso do plano gratuito', () => {
  it('sem a permissão: o cartão não aparece e nada é consultado', () => {
    state.allowed = false;
    const { container } = renderCard();
    expect(container.innerHTML).toBe('');
    expect(state.fetchPlanUsage).not.toHaveBeenCalled();
  });

  it('mostra "Calculando…" enquanto carrega', () => {
    state.fetchPlanUsage.mockReturnValue(new Promise(() => {}));
    renderCard();
    expect(screen.getByRole('heading', { name: 'Uso do plano gratuito' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Calculando…');
  });

  it('mostra as duas barras com usado, limite e porcentagem', async () => {
    renderCard();
    const database = await screen.findByRole('progressbar', {
      name: 'Banco de dados: espaço usado',
    });
    const storage = screen.getByRole('progressbar', { name: 'Áudios: espaço usado' });
    expect(database.getAttribute('aria-valuenow')).toBe('3');
    expect(storage.getAttribute('aria-valuenow')).toBe('78');
    expect(screen.getByText('14 MB').parentElement?.textContent).toBe('14 MB de 500 MB (2,8%)');
    expect(screen.getByText('800 MB').parentElement?.textContent).toBe('800 MB de 1 GB (78,1%)');
    // Sem alerta: barras na cor normal e sem o aviso.
    expect(database.dataset.alerting).toBe('false');
    expect(database.firstElementChild?.className).toContain('bg-primary');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('explica o que acontece no limite, o que fazer e quando chega o aviso', async () => {
    renderCard();
    const text = await screen.findByText(/o app para de salvar até liberar espaço/);
    expect(text.textContent).toContain('apague gravações de ensaio e áudios antigos');
    expect(text.textContent).toContain('fale com o responsável técnico');
    expect(text.textContent).toContain('chega a 85%');
  });

  it('acima do limiar: barra na cor de alerta e aviso no topo', async () => {
    state.fetchPlanUsage.mockResolvedValue(
      usage({
        database: {
          usedBytes: 450 * MB,
          limitBytes: 500 * MB,
          percent: 90,
          alertPercent: 85,
          alerting: true,
        },
      }),
    );
    renderCard();
    expect((await screen.findByRole('alert')).textContent).toContain('Perto do limite.');
    const database = screen.getByRole('progressbar', { name: 'Banco de dados: espaço usado' });
    const storage = screen.getByRole('progressbar', { name: 'Áudios: espaço usado' });
    expect(database.firstElementChild?.className).toContain('bg-destructive');
    expect(storage.firstElementChild?.className).toContain('bg-primary');
    expect((database.firstElementChild as HTMLElement).style.width).toBe('90%');
  });

  it('acima de 100%: a barra não transborda', async () => {
    state.fetchPlanUsage.mockResolvedValue(
      usage({
        storage: {
          usedBytes: 1100 * MB,
          limitBytes: 1024 * MB,
          percent: 107.4,
          alertPercent: 85,
          alerting: true,
        },
      }),
    );
    renderCard();
    const storage = await screen.findByRole('progressbar', { name: 'Áudios: espaço usado' });
    expect(storage.getAttribute('aria-valuenow')).toBe('100');
    expect((storage.firstElementChild as HTMLElement).style.width).toBe('100%');
    expect(screen.getByText(/107,4%/)).toBeTruthy();
  });

  it('erro: mostra a falha e tenta de novo', async () => {
    state.fetchPlanUsage.mockRejectedValueOnce(new Error('falhou'));
    const user = userEvent.setup();
    renderCard();
    await user.click(await screen.findByRole('button', { name: /Tentar/ }));
    expect(
      await screen.findByRole('progressbar', { name: 'Banco de dados: espaço usado' }),
    ).toBeTruthy();
    expect(state.fetchPlanUsage).toHaveBeenCalledTimes(2);
  });
});
