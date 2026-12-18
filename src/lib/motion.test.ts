import { afterEach, describe, expect, it, vi } from 'vitest';
import { prefersReducedMotion, shake, tick } from './motion';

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

  it('abana de novo a cada erro: tira e repõe a classe', () => {
    setReduced(false);
    const log: string[] = [];
    const element = {
      classList: {
        add: (c: string) => log.push(`+${c}`),
        remove: (c: string) => log.push(`-${c}`),
      },
      get offsetWidth() {
        log.push('reflow');
        return 0;
      },
    } as unknown as HTMLElement;
    shake(element);
    shake(element);
    expect(log).toEqual(['-shake', 'reflow', '+shake', '-shake', 'reflow', '+shake']);
  });

  it('não abana com "reduzir movimento" nem sem elemento', () => {
    setReduced(true);
    const add = vi.fn();
    shake({ classList: { add, remove: add }, offsetWidth: 0 } as unknown as HTMLElement);
    expect(add).not.toHaveBeenCalled();
    setReduced(false);
    expect(() => shake(null)).not.toThrow();
  });

  it('não quebra onde vibrate não existe', () => {
    setReduced(false);
    expect(() => tick()).not.toThrow();
  });
});
