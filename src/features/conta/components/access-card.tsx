import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorState, LoadingState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { formatDateTime } from '@/lib/dates';
import { deviceFamily } from '../../../../supabase/functions/_shared/account';
import { revokeSessions, useAccessEvents } from '../api';
import { deviceLabel, KIND_LABEL, newDevices } from '../devices';
import { hint, Panel, Problem } from './parts';

const SEEN_KEY = 'louvor.acessos-vistos';
const readSeen = (): string[] => {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
};

/** Acessos recentes, aviso de aparelho novo e "sair dos outros / de todos". */
export function AccessCard({ userId }: { userId: string }) {
  const events = useAccessEvents(userId);
  const [seen, setSeen] = useState(readSeen);
  const [confirmAll, setConfirmAll] = useState(false);
  const revoke = useMutation({ mutationFn: revokeSessions });
  const fresh = newDevices(events.data ?? [], deviceFamily(navigator.userAgent), seen);

  const acknowledge = (id: string) => {
    const next = [...seen, id].slice(-30);
    localStorage.setItem(SEEN_KEY, JSON.stringify(next));
    setSeen(next);
  };

  return (
    <Panel title="Acessos recentes">
      {fresh.map((event) => (
        <div key={event.id} role="alert" className="rounded-lg border border-input bg-muted p-3">
          <p className="text-sm font-semibold">
            Um aparelho novo entrou: {deviceLabel(event)}, {formatDateTime(event.created_at)}.
          </p>
          <p className={hint}>Não foi você? Saia de todos e troque a senha.</p>
          <Button type="button" variant="outline" size="sm" onClick={() => acknowledge(event.id)}>
            Fui eu
          </Button>
        </div>
      ))}
      {events.isPending ? (
        <LoadingState label="Carregando acessos…" />
      ) : events.isError ? (
        <ErrorState onRetry={() => void events.refetch()} />
      ) : events.data.length === 0 ? (
        <p className={hint}>Os próximos acessos aparecem aqui (guardados por 90 dias).</p>
      ) : (
        <ul className="flex flex-col divide-y">
          {events.data.slice(0, 10).map((event) => (
            <li key={event.id} className="py-2 text-sm">
              <span className="font-medium">{KIND_LABEL[event.kind] ?? event.kind}</span>
              <span className="block text-muted-foreground">
                {formatDateTime(event.created_at)} · {deviceLabel(event)}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          needsNetwork
          disabled={revoke.isPending}
          onClick={() => revoke.mutate('others')}
        >
          Sair dos outros aparelhos
        </Button>
        <Button
          type="button"
          variant={confirmAll ? 'destructive' : 'ghost'}
          needsNetwork
          disabled={revoke.isPending}
          onClick={() => (confirmAll ? revoke.mutate('all') : setConfirmAll(true))}
        >
          {confirmAll ? 'Toque de novo para sair de todos' : 'Sair de todos'}
        </Button>
      </div>
      {revoke.isSuccess && revoke.variables === 'others' && (
        <p role="status" className="text-sm">
          Os outros aparelhos saíram da conta.
        </p>
      )}
      <Problem error={revoke.error} />
    </Panel>
  );
}
