// @vitest-environment happy-dom
// Foto nas listas: uma chamada para a página, preguiçosa, com a inicial de reserva.
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { fake } from '@/test/fake-supabase';
import { renderApp } from '@/test/render-app';

vi.mock('@/services/supabase', async () => ({
  supabase: (await import('@/test/fake-supabase')).fake.client,
}));

describe('avatar na lista de integrantes', () => {
  it('pede os links numa chamada só; a imagem que falha deixa a inicial', async () => {
    const storage = fake.client.storage.from('avatars');
    const signed = vi.fn(storage.createSignedUrls);
    vi.spyOn(fake.client.storage, 'from').mockImplementation(() => ({
      ...storage,
      createSignedUrls: signed,
    }));
    renderApp('/integrantes');
    await waitFor(() =>
      expect(document.querySelectorAll('img[loading="lazy"]').length).toBeGreaterThan(1),
    );
    expect(signed).toHaveBeenCalledTimes(1);
    const image = document.querySelector<HTMLImageElement>('img[loading="lazy"]')!;
    expect(image.width).toBe(40);
    const box = image.parentElement!;
    fireEvent.error(image);
    expect(box.querySelector('img')).toBeNull();
    expect(box.textContent).toMatch(/^\p{L}$/u);
    expect(screen.getByRole('searchbox', { name: 'Buscar integrante' })).toBeTruthy();
  });
});
