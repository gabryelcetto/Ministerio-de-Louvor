import { CheckCircle2, Send } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { FormError } from '@/components/common/form-error';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { APP_VERSION } from '@/config/version';
import { useOnline } from '@/hooks/use-online';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { useTheme } from '@/hooks/use-theme';
import {
  BODY_MAX,
  buildContext,
  clearDraft,
  EMPTY_DRAFT,
  FEEDBACK_KINDS,
  KIND_LABEL,
  lastPage,
  readDraft,
  saveDraft,
  validateFeedback,
  type FeedbackDraft,
} from '@/lib/feedback';
import { MESSAGES } from '@/lib/messages';
import { useSubmitFeedback } from '../api';
import { ContextList } from './feedback-parts';

/**
 * Escrever e enviar. O que é digitado fica salvo no aparelho até o envio dar certo (sem internet
 * ou com o app fechado no meio, nada se perde).
 */
export function FeedbackForm({ userId }: { userId: string }) {
  const id = useId();
  const online = useOnline();
  const { pref, resolved } = useTheme();
  const submit = useSubmitFeedback();
  const once = useSingleFlight();
  const [draft, setDraft] = useState(() => readDraft(userId));
  const [tried, setTried] = useState(false);
  const [sent, setSent] = useState(false);
  useEffect(() => saveDraft(userId, draft), [userId, draft]);

  const problem = validateFeedback(draft.kind, draft.body);
  // O mesmo objeto é mostrado na tela e enviado.
  const context = buildContext({
    page: lastPage() ?? '/fale-com-a-gente',
    version: APP_VERSION,
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
    themePref: pref,
    theme: resolved,
    online,
  });

  const change = (patch: Partial<FeedbackDraft>) => {
    setSent(false);
    setDraft((current) => ({ ...current, ...patch }));
  };

  return (
    <form
      noValidate
      aria-label="Nova mensagem"
      className="flex flex-col gap-4 rounded-2xl border bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        const { kind } = draft;
        if (problem || !kind || !online) return;
        void once(async () => {
          await submit.mutateAsync({
            kind,
            body: draft.body.trim(),
            context: draft.includeContext ? context : null,
          });
          clearDraft(userId); // mesmo que a tela já tenha sido fechada
          setDraft(EMPTY_DRAFT);
          setTried(false);
          setSent(true);
        }).catch(() => undefined);
      }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold">Sobre o que é?</legend>
        <div className="grid grid-cols-3 gap-2">
          {FEEDBACK_KINDS.map((kind) => (
            <label
              key={kind}
              className="flex min-h-11 items-center justify-center gap-2 rounded-xl border px-2 text-sm font-semibold has-checked:border-brand has-checked:bg-brand-soft has-checked:text-brand-text"
            >
              <input
                type="radio"
                name={`${id}-tipo`}
                checked={draft.kind === kind}
                onChange={() => change({ kind })}
                className="size-4 shrink-0 accent-[var(--primary)]"
              />
              {KIND_LABEL[kind]}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-texto`}>Sua mensagem</Label>
        <Textarea
          id={`${id}-texto`}
          value={draft.body}
          maxLength={BODY_MAX}
          aria-describedby={`${id}-contador`}
          onChange={(e) => change({ body: e.target.value })}
        />
        <p id={`${id}-contador`} className="self-end text-caption text-muted-foreground">
          {draft.body.length} de {BODY_MAX} caracteres
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            checked={draft.includeContext}
            onChange={(e) => change({ includeContext: e.target.checked })}
            className="size-4 shrink-0 accent-[var(--primary)]"
          />
          Incluir informações do aparelho (página, versão do app, navegador, tema)
        </label>
        {draft.includeContext && (
          <section aria-label="O que vai junto" className="rounded-xl bg-chip p-3">
            <p className="mb-2 text-caption font-semibold">Isto vai junto:</p>
            <ContextList context={context} />
          </section>
        )}
        <p className="text-caption text-muted-foreground">
          A administração do ministério vê a mensagem e quem enviou.
        </p>
      </div>

      {tried && problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      {!online && <p className="text-sm font-semibold">{MESSAGES.feedbackOffline}</p>}
      <FormError error={submit.error} fallback={MESSAGES.feedbackSendFailed} />
      <Button type="submit" disabled={submit.isPending} className="self-end">
        <Send aria-hidden="true" />
        {submit.isPending ? 'Enviando…' : 'Enviar'}
      </Button>

      <div role="status" aria-live="polite">
        {sent && (
          <p className="flex items-start gap-2 rounded-xl bg-brand-soft p-3 text-sm font-semibold text-brand-text">
            <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            Mensagem enviada. Obrigado! A resposta aparece aqui e você recebe um aviso.
          </p>
        )}
      </div>
    </form>
  );
}
