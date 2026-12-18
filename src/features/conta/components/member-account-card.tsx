import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { formatDateTime } from '@/lib/dates';
import { adminChangeEmail, useMemberLastAccess } from '../api';
import { Field, hint, Panel, Problem } from './parts';

/** Para quem gerencia integrantes: último acesso e correção do e-mail. */
export function MemberAccountCard({
  memberId,
  name,
  canChangeEmail,
}: {
  memberId: string;
  name: string;
  canChangeEmail: boolean;
}) {
  const queryClient = useQueryClient();
  const access = useMemberLastAccess(memberId);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const save = useMutation({
    mutationFn: () => adminChangeEmail(memberId, email, password),
    onSuccess: () => {
      setOpen(false);
      setEmail('');
      setPassword('');
      void queryClient.invalidateQueries({ queryKey: ['member-last-access', memberId] });
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };
  return (
    <Panel title="Acesso">
      <p className="text-sm">
        Último acesso:{' '}
        <strong>
          {access.isPending
            ? 'carregando…'
            : access.isError
              ? 'não foi possível carregar'
              : access.data
                ? formatDateTime(access.data)
                : 'nunca entrou'}
        </strong>
      </p>
      {save.isSuccess && (
        <p role="status" className="text-sm">
          E-mail corrigido. A pessoa precisa entrar de novo.
        </p>
      )}
      {canChangeEmail &&
        (open ? (
          <form
            onSubmit={submit}
            aria-label={`Corrigir o e-mail de ${name}`}
            className="flex flex-col gap-3"
          >
            <p className={hint}>
              O app não envia confirmação: confira a digitação. A pessoa sai de todos os aparelhos.
            </p>
            <Field
              label="Novo e-mail da pessoa"
              type="email"
              required
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Field
              label="Confirme com a sua senha"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <Problem error={save.error} />
            <div className="flex gap-2">
              <Button type="submit" disabled={save.isPending}>
                Salvar e-mail
              </Button>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
            </div>
          </form>
        ) : (
          <Button
            type="button"
            variant="outline"
            className="self-start"
            onClick={() => setOpen(true)}
          >
            Corrigir e-mail
          </Button>
        ))}
    </Panel>
  );
}
