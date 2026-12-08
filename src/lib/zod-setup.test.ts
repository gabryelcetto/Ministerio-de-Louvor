import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import './zod-setup';

describe('zod-setup', () => {
  it('desliga a compilação em tempo de execução', () => {
    expect(z.config().jitless).toBe(true);
    expect(z.object({ nome: z.string() }).parse({ nome: 'Ana' })).toEqual({ nome: 'Ana' });
  });

  it('é o primeiro import do main.tsx', () => {
    const main = readFileSync('src/main.tsx', 'utf8');
    expect(/^import .*$/m.exec(main)?.[0]).toBe("import '@/lib/zod-setup';");
  });
});
