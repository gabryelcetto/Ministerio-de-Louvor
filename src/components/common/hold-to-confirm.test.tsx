// @vitest-environment happy-dom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ARM_MS, HOLD_MS, HoldToConfirm } from './hold-to-confirm';

describe('HoldToConfirm', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const setup = (disabled = false) => {
    const onConfirm = vi.fn();
    render(
      <HoldToConfirm onConfirm={onConfirm} disabled={disabled}>
        Apagar
      </HoldToConfirm>,
    );
    return { onConfirm, button: screen.getByRole('button', { name: 'Apagar' }) };
  };

  it('segurar o tempo todo confirma (e o clique de soltar não confirma de novo)', () => {
    const { onConfirm, button } = setup();
    fireEvent.pointerDown(button);
    act(() => void vi.advanceTimersByTime(HOLD_MS - 50));
    expect(onConfirm).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(60));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.pointerUp(button);
    fireEvent.click(button);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('soltar antes do tempo cancela', () => {
    const { onConfirm, button } = setup();
    fireEvent.pointerDown(button);
    act(() => void vi.advanceTimersByTime(300));
    fireEvent.pointerUp(button);
    act(() => void vi.advanceTimersByTime(HOLD_MS));
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('alternativa por toque: o primeiro arma, o segundo confirma; passou o prazo, desarma', () => {
    const { onConfirm, button } = setup();
    fireEvent.click(button);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByText('Toque de novo para confirmar.')).toBeTruthy();
    fireEvent.click(button);
    expect(onConfirm).toHaveBeenCalledTimes(1);

    fireEvent.click(button);
    act(() => void vi.advanceTimersByTime(ARM_MS + 10));
    expect(screen.getByText(/Segure o botão/)).toBeTruthy();
    fireEvent.click(button);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('desligado não faz nada', () => {
    const { onConfirm, button } = setup(true);
    fireEvent.pointerDown(button);
    fireEvent.click(button);
    act(() => void vi.advanceTimersByTime(HOLD_MS));
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
