import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  transferOwnership,
  useRecoveryCodesLeft,
  useRequireMfa,
  useSetRequireMfa,
  useTransferCandidates,
} from '../api';
import { useSecondFactor } from '../hooks';
import { Field, hint, Panel, Problem } from './parts';

/** Só o dono: exigir 2FA de quem administra. */
export function RequireMfaCard() {
  const required = useRequireMfa();
  const save = useSetRequireMfa();
  const { factorId, verified } = useSecondFactor();
  const left = useRecoveryCodesLeft(Boolean(factorId));
  const ready = verified && (left.data ?? 0) > 0;
  const on = required.data === true;
  return (
    <Panel title="Segurança da equipe">
      <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
        <input
          type="checkbox"
          checked={on}
          disabled={required.isPending || save.isPending || (!on && !ready)}
          onChange={() => save.mutate(!on)}
          className="size-5 accent-[var(--primary)]"
        />
        Exigir 2FA de admin e dono
      </label>
      <p className={hint}>
        {on
          ? 'Sem o código do 2FA, quem administra entra só como integrante.'
          : ready
            ? 'Quem administra e não tiver 2FA perde os poderes até ativar.'
            : 'Para ligar: ative o seu 2FA, gere os códigos de recuperação e entre confirmando o código.'}
      </p>
      <Problem error={save.error} />
    </Panel>
  );
}

/** Só o dono: passar a posse para outra pessoa. */
export function TransferOwnershipCard({ userId }: { userId: string }) {
  const selectId = useId();
  const queryClient = useQueryClient();
  const { verified } = useSecondFactor();
  const [open, setOpen] = useState(false);
  const candidates = useTransferCandidates(userId, open);
  const [targetId, setTargetId] = useState('');
  const [typedName, setTypedName] = useState('');
  const [password, setPassword] = useState('');
  const transfer = useMutation({
    mutationFn: () => transferOwnership(targetId, typedName, password),
    onSuccess: () => queryClient.invalidateQueries(),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    transfer.mutate();
  };
  return (
    <Panel title="Transferir o ministério">
      <p className={hint}>
        Passa a posse para outra pessoa, que vira administradora. Você continua administrando.
      </p>
      {!verified ? (
        <p className={hint}>Ative o 2FA e entre confirmando o código para transferir.</p>
      ) : !open ? (
        <Button
          type="button"
          variant="outline"
          className="self-start"
          onClick={() => setOpen(true)}
        >
          Transferir a posse
        </Button>
      ) : (
        <form onSubmit={submit} aria-label="Transferir a posse" className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor={selectId}>Quem vai receber</Label>
            <select
              id={selectId}
              required
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              className="h-11 rounded-lg border border-input bg-card px-3 text-sm"
            >
              <option value="">Escolha…</option>
              {candidates.data?.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.full_name}
                </option>
              ))}
            </select>
          </div>
          <Field
            label="Digite o nome dessa pessoa"
            required
            value={typedName}
            onChange={(e) => setTypedName(e.target.value)}
          />
          <Field
            label="Sua senha"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Problem error={transfer.error} />
          <div className="flex gap-2">
            <Button type="submit" variant="destructive" disabled={transfer.isPending}>
              Transferir
            </Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
          </div>
        </form>
      )}
    </Panel>
  );
}
