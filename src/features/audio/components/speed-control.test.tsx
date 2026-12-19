// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SpeedControl } from './speed-control';

afterEach(cleanup);

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('<SpeedControl>', () => {
  it('no áudio anda de 5 em 5% e vai de 50% a 150%', () => {
    const onChange = vi.fn();
    const { rerender } = render(<SpeedControl speed={1} onChange={onChange} />);
    click('Aumentar velocidade');
    click('Diminuir velocidade');
    expect(onChange.mock.calls).toEqual([[1.05], [0.95]]);
    expect(screen.getByLabelText('Velocidade atual').textContent).toBe('100%');

    rerender(<SpeedControl speed={1.5} onChange={onChange} />);
    const more = screen.getByRole('button', { name: 'Aumentar velocidade' });
    expect((more as HTMLButtonElement).disabled).toBe(true);
  });

  it('só com o vídeo: passos de 25%, como o YouTube aceita', () => {
    const onChange = vi.fn();
    render(<SpeedControl speed={1} onChange={onChange} videoOnly />);
    click('Aumentar velocidade');
    click('Diminuir velocidade');
    expect(onChange.mock.calls).toEqual([[1.25], [0.75]]);
    expect(screen.getByText('O vídeo do YouTube só muda em passos de 25%.')).toBeTruthy();
  });
});
