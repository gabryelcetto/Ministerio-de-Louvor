import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/services/supabase';
import { changeEmail } from '../api';
import { Field, hint, Panel, Problem } from './parts';

export function EmailCard({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const [next, setNext] = useState('');
  const [password, setPassword] = useState('');
  const save = useMutation({
    mutationFn: async () => {
      await changeEmail(next, password);
      await supabase.auth.refreshSession();
    },
    onSuccess: () => {
      setOpen(false);
      setNext('');
      setPassword('');
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };
  return (
    <Panel title="E-mail de acesso">
      <p className="text-sm font-medium break-all">{email}</p>
      {save.isSuccess && (
        <p role="status" className="text-sm">
          E-mail trocado. Os outros aparelhos saíram da conta.
        </p>
      )}
      {open ? (
        <form onSubmit={submit} aria-label="Trocar e-mail" className="flex flex-col gap-3">
          <p className={hint}>
            O app não envia mensagens de confirmação: o e-mail serve só para entrar e não prova que
            a caixa é sua. Confira a digitação.
          </p>
          <Field
            label="Novo e-mail"
            type="email"
            autoComplete="email"
            required
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
          <Field
            label="Confirme com a sua senha"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Problem error={save.error} />
          <div className="flex gap-2">
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? 'Salvando…' : 'Salvar e-mail'}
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
          Trocar e-mail
        </Button>
      )}
    </Panel>
  );
}
