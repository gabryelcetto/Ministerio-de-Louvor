import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fake } from '@/test/fake-supabase';

vi.mock('@/services/supabase', async () => ({
  supabase: (await import('@/test/fake-supabase')).fake.client,
}));

const { deleteSongPermanently, parseDeleteImpact, titleMatches } = await import('./delete-song');

beforeEach(() => {
  fake.reset({ rpc: { delete_song_permanently: ['reference/s1/a.mp3'] } });
});

describe('confirmação digitando o título', () => {
  it('ignora maiúsculas e espaços nas pontas', () => {
    expect(titleMatches('  grande É O SENHOR ', 'Grande é o Senhor')).toBe(true);
    expect(titleMatches('Grande é o Senhor', ' Grande é o Senhor ')).toBe(true);
  });

  it('acentos, espaços do meio e vazio contam', () => {
    expect(titleMatches('Grande e o Senhor', 'Grande é o Senhor')).toBe(false);
    expect(titleMatches('Grande  é o Senhor', 'Grande é o Senhor')).toBe(false);
    expect(titleMatches('Grande é', 'Grande é o Senhor')).toBe(false);
    expect(titleMatches('   ', '   ')).toBe(false);
  });

  it('acento composto ou decomposto é o mesmo texto', () => {
    expect(titleMatches('Ca\u0302ntico', 'Cântico')).toBe(true);
  });
});

describe('impacto da exclusão', () => {
  it('converte a resposta do banco', () => {
    expect(
      parseDeleteImpact({
        future_events: [{ id: 'e1', title: 'Culto', starts_at: '2099-01-01T22:00:00Z' }],
        past_events: 2,
        cancelled_events: 1,
        reference_audios: 3,
      }),
    ).toEqual({
      futureEvents: [{ id: 'e1', title: 'Culto', startsAt: '2099-01-01T22:00:00Z' }],
      pastEvents: 2,
      cancelledEvents: 1,
      referenceAudios: 3,
    });
  });

  it('resposta vazia vira zero', () => {
    expect(parseDeleteImpact(null)).toEqual({
      futureEvents: [],
      pastEvents: 0,
      cancelledEvents: 0,
      referenceAudios: 0,
    });
  });
});

describe('ordem: banco primeiro, arquivos depois', () => {
  it('apaga os arquivos que o banco devolveu', async () => {
    await expect(deleteSongPermanently('s1')).resolves.toEqual({ leftover: [] });
    expect(fake.writes('audit_logs', 'insert')).toEqual([]);
  });

  it('se o banco recusa, nenhum arquivo é tocado', async () => {
    const remove = vi.spyOn(fake.client.storage, 'from');
    fake.fail('rpc', 'delete_song_permanently', { code: 'P0001', message: 'Não é possível.' });
    await expect(deleteSongPermanently('s1')).rejects.toMatchObject({ code: 'P0001' });
    expect(remove).not.toHaveBeenCalled();
    remove.mockRestore();
  });

  it('arquivo que fica é devolvido e registrado para limpeza', async () => {
    const from = vi.spyOn(fake.client.storage, 'from').mockReturnValue({
      remove: async () => ({ data: [], error: null }),
    } as never);
    await expect(deleteSongPermanently('s1')).resolves.toEqual({
      leftover: ['reference/s1/a.mp3'],
    });
    expect(fake.writes('audit_logs', 'insert')).toEqual([
      {
        action: 'storage_cleanup_pending',
        entity: 'storage',
        entity_id: 's1',
        details: { paths: ['reference/s1/a.mp3'] },
      },
    ]);
    from.mockRestore();
  });

  it('erro ou queda no Storage não desfaz a exclusão: avisa os arquivos', async () => {
    const from = vi.spyOn(fake.client.storage, 'from').mockReturnValue({
      remove: async () => {
        throw new TypeError('Failed to fetch');
      },
    } as never);
    fake.fail('from', 'audit_logs', { message: 'sem rede' });
    await expect(deleteSongPermanently('s1')).resolves.toEqual({
      leftover: ['reference/s1/a.mp3'],
    });
    from.mockRestore();
  });
});
