/** Tipos do tutorial guiado. As definições das telas ficam em src/features/tour/tours.ts. */
import type { PermissionKey } from '@/types/app.types';

export const TOUR_KEYS = [
  'inicio',
  'escalas',
  'repertorio',
  'musica',
  'agenda',
  'comunicados',
  'mais',
] as const;

export type TourKey = (typeof TOUR_KEYS)[number];

export interface TourStep {
  id: string;
  title: string;
  body: string;
  /** Valor do atributo data-tour a destacar. Sem alvo: cartão no centro. */
  target?: string;
  /** Versão do tutorial em que o passo entrou. */
  since: number;
  /** Só para quem tem pelo menos uma destas permissões. */
  anyPermission?: readonly PermissionKey[];
}

export interface TourDefinition {
  key: TourKey;
  /** Nome da tela, como aparece em Ajuda → Tutoriais. */
  label: string;
  /** Endereço aberto por Ajuda → Tutoriais. */
  path: string;
  /** Versão atual. Suba ao acrescentar passos (com `since` igual à nova versão). */
  version: number;
  steps: readonly TourStep[];
}

export type TourOutcome = 'completed' | 'skipped';
