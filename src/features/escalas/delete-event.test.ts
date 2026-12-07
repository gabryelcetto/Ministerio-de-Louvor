// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fake } from '@/test/fake-supabase';
import { baseState, SERVICE_ID } from '@/test/fixtures';
import { canDeleteEvent, deleteEventPermanently, parseEventImpact } from './delete-event';

vi.mock('@/services/supabase', async () => ({
  supabase: (await import('@/test/fake-supabase')).fake.client,
}));

const NOW = Date.parse('2026-12-07T18:00:00Z');
const at = (hours: number) => new Date(NOW + hours * 3_600_000).toISOString();
const event = (starts: number, ends: number | null, status: 'scheduled' | 'cancelled') => ({
  status,
  starts_at: at(starts),
  ends_at: ends === null ? null : at(ends),
});

describe('quando o evento pode ser excluído', () => {
  it('cancelado: sempre', () => {
    expect(canDeleteEvent(event(48, null, 'cancelled'), NOW)).toBe(true);
  });

  it('ativo: só depois do término', () => {
    expect(canDeleteEvent(event(48, null, 'scheduled'), NOW)).toBe(false);
    expect(canDeleteEvent(event(-5, 1, 'scheduled'), NOW)).toBe(false);
    expect(canDeleteEvent(event(-2, -1, 'scheduled'), NOW)).toBe(true);
  });

  it('sem horário de término, dura 3 horas', () => {
    expect(canDeleteEvent(event(-2, null, 'scheduled'), NOW)).toBe(false);
    expect(canDeleteEvent(event(-3, null, 'scheduled'), NOW)).toBe(false);
    expect(canDeleteEvent(event(-4, null, 'scheduled'), NOW)).toBe(true);
  });
});

describe('exclusão do evento', () => {
  const paths = [`rehearsal/${SERVICE_ID}/a.webm`, `rehearsal/${SERVICE_ID}/b.webm`];

  beforeEach(() => {
    fake.reset(baseState('admin'));
    fake.state.rpc.delete_event_permanently = paths;
  });

  it('lê o impacto do banco; resposta estranha não libera a exclusão', () => {
    expect(
      parseEventImpact({
        assignments: 2,
        songs: 3,
        recordings: 1,
        scheduled_announcements: 1,
        can_delete: true,
        reason: null,
      }),
    ).toEqual({
      people: 2,
      songs: 3,
      recordings: 1,
      scheduledAnnouncements: 1,
      canDelete: true,
      reason: null,
    });
    expect(parseEventImpact(null)).toMatchObject({ canDelete: false, recordings: 0 });
  });

  it('apaga no banco e depois os arquivos', async () => {
    await expect(deleteEventPermanently(SERVICE_ID)).resolves.toEqual({ leftover: [] });
    expect(fake.writes('audit_logs', 'insert')).toEqual([]);
  });

  it('o que não sair do Storage é devolvido e registrado', async () => {
    const from = fake.client.storage.from;
    const spy = vi.spyOn(fake.client.storage, 'from').mockImplementation((bucket) => ({
      ...from(bucket),
      remove: async () => ({ data: [{ name: paths[0]! }], error: null }),
    }));
    await expect(deleteEventPermanently(SERVICE_ID)).resolves.toEqual({ leftover: [paths[1]] });
    expect(fake.writes('audit_logs', 'insert')).toEqual([
      {
        action: 'storage_cleanup_pending',
        entity: 'storage',
        entity_id: SERVICE_ID,
        details: { paths: [paths[1]] },
      },
    ]);
    spy.mockRestore();
  });

  it('o banco recusou: nenhum arquivo é tocado', async () => {
    const spy = vi.spyOn(fake.client.storage, 'from');
    fake.fail('rpc', 'delete_event_permanently', { code: 'P0001', message: 'Não terminou.' });
    await expect(deleteEventPermanently(SERVICE_ID)).rejects.toMatchObject({ code: 'P0001' });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
