import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { signOut } from '@/features/auth';
import { shake } from '@/lib/motion';
import { recoverSecondFactor, verifyTotp } from '../api';
import { Field, hint, Problem } from './parts';

/** Depois da senha, quem tem 2FA confirma o código (ou usa um código de recuperação). */
export function MfaChallenge({ factorId }: { factorId: string }) {
  const [recovery, setRecovery] = useState(false);
  const [code, setCode] = useState('');
  const check = useMutation({
    mutationFn: (value: string) =>
      recovery ? recoverSecondFactor(value) : verifyTotp(factorId, value),
  });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    check.mutate(code, { onError: () => shake(form) });
  };
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 p-4">
      <h1 className="text-xl font-semibold">Confirme que é você</h1>
      <p className={hint}>
        {recovery
          ? 'Digite um dos códigos de recuperação. Ele desliga o 2FA para você cadastrar de novo.'
          : 'Digite o código de 6 dígitos do seu app autenticador.'}
      </p>
      <form onSubmit={submit} aria-label="Confirmar 2FA" className="flex flex-col gap-3">
        <Field
          key={recovery ? 'recovery' : 'totp'}
          label={recovery ? 'Código de recuperação' : 'Código do app autenticador'}
          required
          autoFocus
          autoComplete="one-time-code"
          inputMode={recovery ? 'text' : 'numeric'}
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <Problem error={check.error} />
        <Button type="submit" disabled={check.isPending}>
          {check.isPending ? 'Conferindo…' : 'Confirmar'}
        </Button>
      </form>
      <Button
        type="button"
        variant="ghost"
        onClick={() => {
          setRecovery(!recovery);
          setCode('');
          check.reset();
        }}
      >
        {recovery ? 'Usar o app autenticador' : 'Usar um código de recuperação'}
      </Button>
      <Button type="button" variant="outline" onClick={() => void signOut()}>
        Sair
      </Button>
    </main>
  );
}
