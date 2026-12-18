import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { shake } from '@/lib/motion';
import {
  disableTotp,
  enrollTotp,
  generateRecoveryCodes,
  useRecoveryCodesLeft,
  verifyTotp,
} from '../api';
import { useFactors, useSecondFactor } from '../hooks';
import { Field, hint, Panel, Problem } from './parts';

/** 2FA por app autenticador (TOTP) e códigos de recuperação. */
export function TwoFactorCard() {
  const queryClient = useQueryClient();
  const factors = useFactors();
  const active = factors.data?.[0];
  const session = useSecondFactor();
  const left = useRecoveryCodesLeft(Boolean(active));
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const refresh = () => queryClient.invalidateQueries();

  const enroll = useMutation({ mutationFn: enrollTotp });
  const confirm = useMutation({
    mutationFn: (factorId: string) => verifyTotp(factorId, code),
    onSuccess: () => {
      enroll.reset();
      setCode('');
      void refresh();
    },
  });
  const disable = useMutation({ mutationFn: disableTotp, onSuccess: refresh });
  const generate = useMutation({
    mutationFn: () => generateRecoveryCodes(password),
    onSuccess: (list) => {
      setCodes(list);
      setPassword('');
      void refresh();
    },
  });

  const submitCode = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (enroll.data) confirm.mutate(enroll.data.factorId, { onError: () => shake(form) });
  };
  const submitGenerate = (event: FormEvent) => {
    event.preventDefault();
    generate.mutate();
  };

  return (
    <Panel title="Verificação em duas etapas (2FA)" id="2fa">
      {active ? (
        <>
          <p role="status" className="text-sm font-semibold">
            2FA ativo: ao entrar, o app pede o código do autenticador.
          </p>
          {codes ? (
            <div className="flex flex-col gap-2 rounded-lg border border-input bg-muted p-3">
              <p className="text-sm font-semibold">
                Guarde estes códigos agora. Eles não aparecem de novo.
              </p>
              <ul aria-label="Códigos de recuperação" className="font-mono text-sm">
                {codes.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <Button type="button" variant="outline" onClick={() => setCodes(null)}>
                Já guardei
              </Button>
            </div>
          ) : (
            <form
              onSubmit={submitGenerate}
              aria-label="Gerar códigos de recuperação"
              className="flex flex-col gap-3"
            >
              <p className={hint}>
                {left.data === undefined
                  ? 'Códigos de recuperação servem para quando o celular se perde.'
                  : left.data === 0
                    ? 'Você ainda não tem códigos de recuperação. Gere agora.'
                    : `Restam ${left.data} códigos. Gerar novos apaga os antigos.`}
              </p>
              <Field
                label="Senha para gerar códigos"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <Problem error={generate.error} />
              <Button type="submit" variant="outline" disabled={generate.isPending}>
                Gerar códigos de recuperação
              </Button>
            </form>
          )}
          <Button
            type="button"
            variant="ghost"
            needsNetwork
            disabled={!session.verified || disable.isPending}
            onClick={() => disable.mutate(active.id)}
          >
            Desativar 2FA
          </Button>
          {!session.verified && (
            <p className={hint}>Para desativar, saia e entre de novo confirmando o código.</p>
          )}
        </>
      ) : enroll.data ? (
        <form onSubmit={submitCode} aria-label="Ativar 2FA" className="flex flex-col gap-3">
          <p className={hint}>
            Leia o desenho com um app autenticador (Google Authenticator, Aegis e outros) e digite o
            código de 6 dígitos.
          </p>
          <img
            src={enroll.data.qrCode}
            alt="QR Code para o app autenticador"
            className="size-48 self-center rounded-lg bg-white p-2"
          />
          <p className="text-sm break-all">
            Sem câmera? Digite a chave: <code>{enroll.data.secret}</code>
          </p>
          <Field
            label="Código do app autenticador"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <Problem error={confirm.error} />
          <div className="flex gap-2">
            <Button type="submit" disabled={confirm.isPending}>
              Ativar 2FA
            </Button>
            <Button type="button" variant="ghost" onClick={() => enroll.reset()}>
              Cancelar
            </Button>
          </div>
        </form>
      ) : (
        <>
          <p className={hint}>
            Além da senha, um código que só o seu celular gera. Recomendado para a administração.
          </p>
          <Button
            type="button"
            variant="outline"
            className="self-start"
            needsNetwork
            disabled={enroll.isPending}
            onClick={() => enroll.mutate()}
          >
            Ativar 2FA
          </Button>
        </>
      )}
      <Problem error={enroll.error ?? disable.error} />
    </Panel>
  );
}
