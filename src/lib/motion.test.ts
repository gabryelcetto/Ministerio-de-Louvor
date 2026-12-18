import { afterEach, describe, expect, it, vi } from 'vitest';
import { prefersReducedMotion, tick } from './motion';

function setReduced(reduced: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: reduced })),
  );
}

describe('motion', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'vibrate');
  });

  it('lê a preferência de reduzir movimento', () => {
    setReduced(true);
    expect(prefersReducedMotion()).toBe(true);
    setReduced(false);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('vibra 10 ms só quando existe vibrate e o movimento é permitido', () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    setReduced(false);
    tick();
    expect(vibrate).toHaveBeenCalledWith(10);
    vibrate.mockClear();
    setReduced(true);
    tick();
    expect(vibrate).not.toHaveBeenCalled();
  });

  it('não quebra onde vibrate não existe', () => {
    setReduced(false);
    expect(() => tick()).not.toThrow();
  });
});
