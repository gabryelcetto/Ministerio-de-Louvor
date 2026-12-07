/** Quais passos mostrar e como andar entre eles (sem React). */
import type { TourDefinition, TourStep } from './types';

/** Há algo novo para esta pessoa? `seen` = maior versão já vista (null = nunca viu). */
export function isUnseen(tour: Pick<TourDefinition, 'version'>, seen: number | null): boolean {
  return seen === null || seen < tour.version;
}

/** Quem nunca viu recebe tudo; quem já viu até a versão N só os passos que entraram depois. */
export function newSteps(steps: readonly TourStep[], seen: number | null): TourStep[] {
  return steps.filter((step) => seen === null || step.since > seen);
}

export interface StepContext {
  permissions: readonly string[];
  hasTarget: (target: string) => boolean;
}

/**
 * Tira os passos de quem não tem a permissão e os que apontam para algo que não está na tela.
 * Se havia alvos e nenhum existe (a tela não montou o que se esperava), não sobra passo nenhum:
 * um cartão solto não explicaria nada.
 */
export function availableSteps(steps: readonly TourStep[], context: StepContext): TourStep[] {
  const allowed = steps.filter(
    (step) =>
      !step.anyPermission || step.anyPermission.some((p) => context.permissions.includes(p)),
  );
  const visible = allowed.filter((step) => !step.target || context.hasTarget(step.target));
  const targeted = allowed.some((step) => step.target);
  return targeted && !visible.some((step) => step.target) ? [] : visible;
}

export interface TourRun extends StepContext {
  seen: number | null;
  /** Pedido pela pessoa ("?" ou Ajuda): mostra todos os passos, mesmo já vistos. */
  replay: boolean;
}

export function stepsToShow(tour: TourDefinition, run: TourRun): TourStep[] {
  if (!run.replay && !isUnseen(tour, run.seen)) return [];
  return availableSteps(run.replay ? [...tour.steps] : newSteps(tour.steps, run.seen), run);
}

/**
 * Próximo passo (direção 1) ou anterior (-1) cujo alvo ainda existe. null = não há: no avanço,
 * o tutorial acabou.
 */
export function neighborStep(
  steps: readonly TourStep[],
  index: number,
  direction: 1 | -1,
  hasTarget: (target: string) => boolean,
): number | null {
  for (let i = index + direction; i >= 0 && i < steps.length; i += direction) {
    const target = steps[i]?.target;
    if (!target || hasTarget(target)) return i;
  }
  return null;
}
