import { useId, useState } from 'react';
import { FormError } from '@/components/common/form-error';
import { ErrorState, LoadingState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { usePermission } from '@/features/auth';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { normalizePhone } from '@/lib/feedback';
import { MESSAGES } from '@/lib/messages';
import { useSaveSupportWhatsapp, useSupportWhatsapp } from '../api';

/** Configurações → número do WhatsApp de suporte (só permissions.manage). */
export function WhatsappSettingCard() {
  const canManage = usePermission('permissions.manage');
  if (!canManage) return null;
  return (
    <Card id="suporte" className="scroll-mt-20">
      <CardHeader>
        <CardTitle>Atendimento</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <WhatsappLoader />
      </CardContent>
    </Card>
  );
}

function WhatsappLoader() {
  const query = useSupportWhatsapp();
  if (query.isPending) return <LoadingState label="Carregando…" />;
  if (query.isError) return <ErrorState onRetry={() => void query.refetch()} />;
  return <WhatsappForm saved={query.data} />;
}

function WhatsappForm({ saved }: { saved: string | null }) {
  const id = useId();
  const save = useSaveSupportWhatsapp();
  const once = useSingleFlight();
  const [value, setValue] = useState(saved ?? '');
  const [tried, setTried] = useState(false);
  const [done, setDone] = useState('');
  const digits = value.trim() === '' ? '' : normalizePhone(value);
  const problem = digits === null ? MESSAGES.whatsappInvalid : null;

  return (
    <form
      noValidate
      aria-label="WhatsApp de suporte"
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (digits === null) return;
        void once(async () => {
          await save.mutateAsync(digits);
          setValue(digits);
          setDone(
            digits ? 'Número salvo.' : 'Número removido. O botão do WhatsApp não aparece mais.',
          );
        }).catch(() => undefined);
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={id}>WhatsApp de suporte (com DDD)</Label>
        <Input
          id={id}
          type="tel"
          inputMode="tel"
          value={value}
          aria-invalid={tried && problem !== null}
          aria-describedby={`${id}-ajuda`}
          onChange={(e) => {
            setDone('');
            setValue(e.target.value);
          }}
        />
        <p id={`${id}-ajuda`} className="text-caption text-muted-foreground">
          Aparece para todos os integrantes, no botão “Falar pelo WhatsApp” do Fale com a gente.
          Deixe em branco para esconder o botão.
        </p>
        {tried && problem && (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
      </div>
      <FormError error={save.error} fallback={MESSAGES.whatsappSaveFailed} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="outline" disabled={save.isPending}>
          {save.isPending ? 'Salvando…' : 'Salvar número'}
        </Button>
        <p role="status" aria-live="polite" className="text-sm font-medium text-brand-text">
          {done}
        </p>
      </div>
    </form>
  );
}
