/** Que tutorial pertence a cada endereço (sem React). */
import type { TourKey } from './types';

const EXACT: Record<string, TourKey> = {
  '/': 'inicio',
  '/escalas': 'escalas',
  '/repertorio': 'repertorio',
  '/agenda': 'agenda',
  '/comunicados': 'comunicados',
  '/mais': 'mais',
};

export function tourForPath(pathname: string): TourKey | null {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const exact = EXACT[clean];
  if (exact) return exact;
  // Tela de uma música (não a de cadastro nem o histórico).
  const song = /^\/repertorio\/([^/]+)$/.exec(clean);
  return song && song[1] !== 'nova' ? 'musica' : null;
}
