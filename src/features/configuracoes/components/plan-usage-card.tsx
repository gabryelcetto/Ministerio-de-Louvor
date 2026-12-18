import { Gauge, TriangleAlert } from 'lucide-react';
import { ErrorState, LoadingState } from '@/components/common/states';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { usePermission } from '@/features/auth';
import { formatBytes } from '@/lib/audio/limits';
import { cn } from '@/lib/utils';
import { barPercent, formatPercent, type ResourceUsage } from '../usage';
import { usePlanUsage } from '../usage-api';

/**
 * Quanto do plano gratuito já foi usado (banco e áudios). Só para quem tem permissions.manage:
 * são as mesmas pessoas que recebem a notificação quando um dos dois passa do limiar.
 */
export function PlanUsageCard() {
  const allowed = usePermission('permissions.manage');
  const usage = usePlanUsage(allowed);
  if (!allowed) return null;

  return (
    <Card id="uso-do-plano" className="scroll-mt-20">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Gauge aria-hidden="true" className="size-5" />
          Uso do plano gratuito
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {usage.isPending ? (
          <LoadingState label="Calculando…" />
        ) : usage.isError ? (
          <ErrorState onRetry={() => void usage.refetch()} />
        ) : (
          <>
            {(usage.data.database.alerting || usage.data.storage.alerting) && (
              <p
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-destructive/40 p-3 text-sm"
              >
                <TriangleAlert
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-destructive"
                />
                <span>
                  <strong>Perto do limite.</strong> Libere espaço agora, antes de o app parar de
                  salvar.
                </span>
              </p>
            )}
            <UsageBar label="Banco de dados" usage={usage.data.database} />
            <UsageBar label="Áudios" usage={usage.data.storage} />
            <p className="text-[0.8125rem] text-muted-foreground">
              Se o banco passar do limite, o app para de salvar até liberar espaço. O que fazer:
              apague gravações de ensaio e áudios antigos e fale com o responsável técnico. Os
              administradores recebem uma notificação quando um dos dois chega a{' '}
              {formatPercent(usage.data.database.alertPercent)}.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function UsageBar({ label, usage }: { label: string; usage: ResourceUsage }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="font-medium">{label}</span>
        <span>
          <strong>{formatBytes(usage.usedBytes)}</strong> de {formatBytes(usage.limitBytes)} (
          {formatPercent(usage.percent)})
        </span>
      </p>
      <div
        role="progressbar"
        aria-label={`${label}: espaço usado`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(100, Math.round(usage.percent))}
        aria-valuetext={`${formatPercent(usage.percent)} de ${formatBytes(usage.limitBytes)}`}
        data-alerting={usage.alerting}
        className="h-3 w-full overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn('h-full rounded-full', usage.alerting ? 'bg-destructive' : 'bg-primary')}
          style={{ width: `${barPercent(usage.percent)}%` }}
        />
      </div>
    </div>
  );
}
