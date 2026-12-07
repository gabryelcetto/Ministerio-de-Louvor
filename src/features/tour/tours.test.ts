import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TOUR_KEYS } from '@/lib/tour/types';
import { tourForPath } from '@/lib/tour/routes';
import { TOURS } from './tours';

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx$/.test(entry.name) && !/\.test\./.test(entry.name) ? [path] : [];
  });
}

/** data-tour="x", data-tour={… 'x' : undefined}, tourId="x" e tourId: 'x'. */
function markedTargets(): Set<string> {
  const found = new Set<string>();
  const patterns = [
    /(?:data-tour|tourId)="([a-z-]+)"/g,
    /data-tour=\{[^}]*?'([a-z-]+)'/g,
    /tourId: '([a-z-]+)'/g,
  ];
  for (const file of sources('src')) {
    const code = readFileSync(file, 'utf8');
    for (const pattern of patterns) {
      for (const match of code.matchAll(pattern)) found.add(match[1] as string);
    }
  }
  return found;
}

describe('definições dos tutoriais', () => {
  const marked = markedTargets();

  it('todo alvo existe em algum data-tour do código', () => {
    const missing = Object.values(TOURS)
      .flatMap((tour) => tour.steps)
      .flatMap((step) => (step.target && !marked.has(step.target) ? [step.target] : []));
    expect(missing).toEqual([]);
  });

  it.each(TOUR_KEYS)('%s: 3 a 5 passos, textos curtos e versões coerentes', (key) => {
    const tour = TOURS[key];
    expect(tour.key).toBe(key);
    expect(tour.steps.length).toBeGreaterThanOrEqual(3);
    expect(tour.steps.length).toBeLessThanOrEqual(5);
    // Quem não tem permissão de administração também vê pelo menos 3.
    const forAll = tour.steps.filter(
      (s) => !s.anyPermission || s.anyPermission[0] === 'songs.manage',
    );
    expect(forAll.length).toBeGreaterThanOrEqual(3);
    expect(new Set(tour.steps.map((s) => s.id)).size).toBe(tour.steps.length);
    for (const step of tour.steps) {
      expect(step.since).toBeGreaterThanOrEqual(1);
      expect(step.since).toBeLessThanOrEqual(tour.version);
      expect(step.body.split(/[.!?](?:\s|$)/).filter(Boolean).length).toBeLessThanOrEqual(2);
    }
  });

  it('o E2E marca como vistos todos os tutoriais que existem', () => {
    const code = readFileSync('e2e/tours.mjs', 'utf8');
    const list = /TOUR_KEYS = \[([^\]]*)\]/.exec(code)?.[1] ?? '';
    expect([...list.matchAll(/'([a-z-]+)'/g)].map((m) => m[1])).toEqual([...TOUR_KEYS]);
  });

  it('cada endereço de tutorial leva a ele (Música abre a partir do Repertório)', () => {
    for (const key of TOUR_KEYS.filter((k) => k !== 'musica')) {
      expect(tourForPath(TOURS[key].path)).toBe(key);
    }
  });
});
