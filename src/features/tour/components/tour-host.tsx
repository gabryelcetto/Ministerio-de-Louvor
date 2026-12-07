/**
 * Decide quando o tutorial da tela aberta começa. Mora no layout autenticado: antes disso o
 * app nem monta (primeiro acesso e aceite de privacidade são telas próprias).
 */
import { useQueryClient } from '@tanstack/react-query';
import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { useMyPermissions } from '@/features/auth';
import { useTheme } from '@/hooks/use-theme';
import { canStartTour, hasOpenModal } from '@/lib/tour/gate';
import { seenVersion } from '@/lib/tour/progress';
import { tourForPath } from '@/lib/tour/routes';
import { stepsToShow } from '@/lib/tour/steps';
import type { TourKey, TourStep } from '@/lib/tour/types';
import { saveProgress, useTourProgress } from '../api';
import { useTourContext, type TourContextValue } from '../context';
import { TOURS } from '../tours';
import { findTarget } from './find-target';

// A interface do tutorial só é baixada quando há tutorial para mostrar.
const TourOverlay = lazy(() => import('./tour-overlay'));

/** De quanto em quanto tempo confere se a tela está pronta (precisa estar 2 vezes seguidas). */
const TICK_MS = 300;

export function TourHost() {
  const context = useTourContext();
  const { pathname } = useLocation();
  const clear = context?.clear;
  // Saiu do app (Sair): o pedido não passa para a próxima pessoa.
  useEffect(() => clear, [clear]);
  if (!context) return null;
  // key: mudar de tela descarta o tutorial em andamento, sem marcar como visto.
  return <TourVisit key={pathname} tourKey={tourForPath(pathname)} context={context} />;
}

function TourVisit({ tourKey, context }: { tourKey: TourKey | null; context: TourContextValue }) {
  const client = useQueryClient();
  const { chosen } = useTheme();
  const permissions = useMyPermissions().data;
  const { userId, ready, progress } = useTourProgress();
  const [steps, setSteps] = useState<TourStep[] | null>(null);
  const evaluated = useRef(false);
  const { requested, clear } = context;
  const replay = tourKey !== null && requested === tourKey;
  const running = steps !== null;

  useEffect(() => {
    if (!tourKey || running || (evaluated.current && !replay)) return;
    let streak = 0;
    const timer = window.setInterval(() => {
      const ok = canStartTour({
        running: false,
        themeChosen: chosen,
        permissionsReady: permissions !== undefined,
        progressReady: replay || ready,
        fetching: client.isFetching() > 0 || document.querySelector('[data-loading]') !== null,
        modalOpen: hasOpenModal(document),
      });
      streak = ok ? streak + 1 : 0;
      if (streak < 2) return;
      window.clearInterval(timer);
      evaluated.current = true;
      if (replay) clear();
      else if (!progress) return;
      const next = stepsToShow(TOURS[tourKey], {
        seen: progress ? seenVersion(progress, tourKey) : null,
        replay,
        permissions: permissions ?? [],
        hasTarget: (target) => findTarget(target) !== null,
      });
      if (next.length > 0) setSteps(next);
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [tourKey, running, replay, chosen, permissions, ready, progress, client, clear]);

  if (!steps || !tourKey) return null;
  return (
    <OverlayBoundary>
      <Suspense fallback={null}>
        <TourOverlay
          steps={steps}
          onClose={(outcome) => {
            setSteps(null);
            if (userId) {
              void saveProgress(client, userId, tourKey, TOURS[tourKey].version, outcome);
            }
          }}
        />
      </Suspense>
    </OverlayBoundary>
  );
}

/** Se a parte do tutorial não puder ser baixada (sem internet), a tela continua normal. */
class OverlayBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
