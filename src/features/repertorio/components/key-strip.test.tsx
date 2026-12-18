// @vitest-environment happy-dom
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StripEntry } from '../tone/play-key';
import { KeyStrip } from './key-strip';

const items: StripEntry[] = ['D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B', 'C', 'Db'].map(
  (key, i) => ({
    key,
    diff: i === 5 ? 'orig.' : i > 5 ? `+${i - 5}` : `−${5 - i}`,
    semitones: i - 5,
    marks: [],
  }),
);

describe('KeyStrip', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'vibrate');
    vi.unstubAllGlobals();
  });

  it('mostra 12 tons com a diferença para o original e marca o escolhido', () => {
    render(<KeyStrip items={items} selected={7} onSelect={() => undefined} />);
    expect(screen.getAllByRole('radio')).toHaveLength(12);
    expect(screen.getByRole('radio', { checked: true }).getAttribute('aria-label')).toBe(
      'Tom A, +2',
    );
    expect(screen.getByRole('radio', { name: 'Tom G, original' })).toBeTruthy();
  });

  it('marcadores com ícone e texto, também no nome acessível', () => {
    const marked = items.map((item, i) =>
      i === 7 ? { ...item, marks: ['meu' as const, 'oficial' as const] } : item,
    );
    render(<KeyStrip items={marked} selected={7} onSelect={() => undefined} />);
    const chosen = screen.getByRole('radio', { name: 'Tom A, +2, meu tom, oficial' });
    expect(chosen.textContent).toContain('meu+1');
    expect(chosen.querySelector('svg')).toBeTruthy();
  });

  it('tocar num tom escolhe e vibra 10 ms; o mesmo tom não faz nada', async () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    const onSelect = vi.fn();
    render(<KeyStrip items={items} selected={7} onSelect={onSelect} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Tom A, +2' }));
    expect(onSelect).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('radio', { name: 'Tom C, +5' }));
    expect(onSelect).toHaveBeenCalledWith(10);
    expect(vibrate).toHaveBeenCalledWith(10);
  });

  it('com "reduzir movimento" não vibra', async () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const onSelect = vi.fn();
    render(<KeyStrip items={items} selected={7} onSelect={onSelect} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Tom Bb, +3' }));
    expect(onSelect).toHaveBeenCalledWith(8);
    expect(vibrate).not.toHaveBeenCalled();
  });

  it('← e → andam um tom, sem passar das pontas', () => {
    const onSelect = vi.fn();
    const { rerender } = render(<KeyStrip items={items} selected={7} onSelect={onSelect} />);
    const group = screen.getByRole('radiogroup', { name: 'Escolher tom' });
    fireEvent.keyDown(group, { key: 'ArrowRight' });
    expect(onSelect).toHaveBeenLastCalledWith(8);
    fireEvent.keyDown(group, { key: 'ArrowLeft' });
    expect(onSelect).toHaveBeenLastCalledWith(6);
    onSelect.mockClear();
    rerender(<KeyStrip items={items} selected={11} onSelect={onSelect} />);
    fireEvent.keyDown(screen.getByRole('radiogroup'), { key: 'ArrowRight' });
    expect(onSelect).not.toHaveBeenCalled();
  });
});
