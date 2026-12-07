import { describe, expect, it } from 'vitest';
import { titleMatches } from './title-match';

describe('titleMatches', () => {
  it('ignora maiúsculas, espaços nas pontas e a forma do acento', () => {
    expect(titleMatches('  ensaio de SÁBADO ', 'Ensaio de sábado')).toBe(true);
    expect(titleMatches('Ensaio de sábado'.normalize('NFD'), 'Ensaio de sábado')).toBe(true);
    expect(titleMatches('ensaio', ' Ensaio ')).toBe(true);
  });

  it('não aceita outro título, parte dele nem vazio', () => {
    expect(titleMatches('Ensaio de sabado', 'Ensaio de sábado')).toBe(false);
    expect(titleMatches('Ensaio', 'Ensaio de sábado')).toBe(false);
    expect(titleMatches('   ', '  ')).toBe(false);
    expect(titleMatches('', '')).toBe(false);
  });
});
