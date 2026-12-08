import { afterEach, describe, expect, it, vi } from 'vitest';
import { announceUpdate, dismissUpdate, getPendingUpdate, subscribeUpdate } from './app-update';

afterEach(() => dismissUpdate());

describe('aviso de versão nova', () => {
  it('começa sem aviso', () => {
    expect(getPendingUpdate()).toBeNull();
  });

  it('guarda como atualizar e avisa quem está ouvindo, ao chegar e ao fechar', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeUpdate(listener);
    const apply = vi.fn();

    announceUpdate(apply);
    expect(getPendingUpdate()).toBe(apply);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(apply).not.toHaveBeenCalled();

    dismissUpdate();
    expect(getPendingUpdate()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
  });

  it('quem parou de ouvir não é mais chamado', () => {
    const listener = vi.fn();
    subscribeUpdate(listener)();
    announceUpdate(() => {});
    expect(listener).not.toHaveBeenCalled();
  });
});
