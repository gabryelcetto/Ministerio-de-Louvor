import { useId, useState } from 'react';
import { FormError } from '@/components/common/form-error';
import { LoadMore } from '@/components/common/load-more';
import { EmptyState, ErrorState, LoadingState } from '@/components/common/states';
import { ScreenHeader } from '@/components/layout/screen-header';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useMyPermissions } from '@/features/auth';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { formatShortDate, formatTime } from '@/lib/dates';
import {
  BODY_MAX,
  contextRows,
  FEEDBACK_KINDS,
  FEEDBACK_STATUSES,
  KIND_LABEL,
  STATUS_LABEL,
  type FeedbackKind,
  type FeedbackStatus,
} from '@/lib/feedback';
import { MESSAGES } from '@/lib/messages';
import { useAnswerFeedback, useInbox, type InboxFilters, type InboxItem } from '../api';
import { ContextList, StatusBadge } from './feedback-parts';

/** Caixa de entrada da administração (só com feedback.manage; o banco confere de novo). */
export function InboxPage() {
  const permissions = useMyPermissions();
  if (permissions.isPending) return <LoadingState label="Carregando…" />;
  if (permissions.isError) return <ErrorState onRetry={() => void permissions.refetch()} />;
  return (
    <>
      <ScreenHeader title="Caixa de entrada" subtitle="Fale com a gente" back="/mais" />
      <section className="mx-auto flex max-w-[45rem] flex-col gap-4">
        {permissions.data.includes('feedback.manage') ? (
          <Inbox />
        ) : (
          <p role="alert" className="rounded-lg border p-4">
            Você não tem permissão para ver as mensagens recebidas.
          </p>
        )}
      </section>
    </>
  );
}

function Inbox() {
  const [filters, setFilters] = useState<InboxFilters>({ kind: '', status: '' });
  const [openId, setOpenId] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const query = useInbox(filters, true);
  const filtered = filters.kind !== '' || filters.status !== '';

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <SelectField
          label="Tipo"
          value={filters.kind}
          onChange={(kind) => setFilters((f) => ({ ...f, kind: kind as FeedbackKind | '' }))}
          options={[['', 'Todos'], ...FEEDBACK_KINDS.map((k) => [k, KIND_LABEL[k]] as const)]}
        />
        <SelectField
          label="Situação"
          value={filters.status}
          onChange={(status) =>
            setFilters((f) => ({ ...f, status: status as FeedbackStatus | '' }))
          }
          options={[['', 'Todas'], ...FEEDBACK_STATUSES.map((s) => [s, STATUS_LABEL[s]] as const)]}
        />
      </div>
      <p role="status" aria-live="polite" className="text-sm font-semibold text-brand-text">
        {saved ? 'Salvo. Quem enviou recebe um aviso.' : ''}
      </p>
      {query.isPending ? (
        <LoadingState label="Carregando mensagens…" />
      ) : !query.data ? (
        <ErrorState onRetry={() => void query.refetch()} />
      ) : query.data.length === 0 ? (
        <EmptyState>
          {filtered ? 'Nenhuma mensagem com esses filtros.' : 'Nenhuma mensagem por enquanto.'}
        </EmptyState>
      ) : (
        <>
          <ul aria-label="Mensagens recebidas" className="flex flex-col gap-3">
            {query.data.map((item) => (
              <li key={item.id}>
                <InboxCard
                  item={item}
                  open={openId === item.id}
                  onToggle={() => {
                    setSaved(false);
                    setOpenId((current) => (current === item.id ? null : item.id));
                  }}
                  onSaved={() => setSaved(true)}
                />
              </li>
            ))}
          </ul>
          <LoadMore
            hasMore={query.hasNextPage}
            loading={query.isFetchingNextPage}
            error={query.isFetchNextPageError}
            onLoad={() => void query.fetchNextPage()}
          />
        </>
      )}
    </>
  );
}

function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: (readonly [string, string])[];
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-11 w-full rounded-lg border border-input bg-card px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {options.map(([optionValue, text]) => (
          <option key={optionValue} value={optionValue}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}

function InboxCard({
  item,
  open,
  onToggle,
  onSaved,
}: {
  item: InboxItem;
  open: boolean;
  onToggle: () => void;
  onSaved: () => void;
}) {
  const detailId = useId();
  return (
    <article className="flex flex-col gap-2 rounded-2xl border bg-card p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <strong>{KIND_LABEL[item.kind]}</strong>
        <span className="text-sm">{item.author}</span>
        <time dateTime={item.created_at} className="text-caption text-muted-foreground">
          {formatShortDate(item.created_at)} às {formatTime(item.created_at)}
        </time>
        <StatusBadge status={item.status} />
      </div>
      <p
        className={
          open
            ? 'text-sm whitespace-pre-wrap [overflow-wrap:anywhere]'
            : 'line-clamp-2 text-sm [overflow-wrap:anywhere]'
        }
      >
        {item.body}
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        aria-expanded={open}
        aria-controls={open ? detailId : undefined}
        onClick={onToggle}
      >
        {open ? 'Fechar' : 'Ver e responder'}
        <span className="sr-only">
          : {KIND_LABEL[item.kind]} de {item.author}
        </span>
      </Button>
      {open && <InboxDetail id={detailId} item={item} onSaved={onSaved} />}
    </article>
  );
}

function InboxDetail({ id, item, onSaved }: { id: string; item: InboxItem; onSaved: () => void }) {
  const answer = useAnswerFeedback();
  const once = useSingleFlight();
  const replyId = useId();
  const [status, setStatus] = useState<FeedbackStatus>(item.status);
  const [reply, setReply] = useState(item.admin_reply ?? '');
  // Resposta apagada mantém a anterior (regra do banco): não conta como mudança.
  const replyChanged = reply.trim() !== '' && reply.trim() !== (item.admin_reply ?? '');
  const changed = status !== item.status || replyChanged;

  return (
    <div id={id} className="flex flex-col gap-3 border-t border-line pt-3">
      {contextRows(item.context).length > 0 ? (
        <section aria-label="Informações do aparelho" className="rounded-xl bg-chip p-3">
          <ContextList context={item.context} />
        </section>
      ) : (
        <p className="text-caption text-muted-foreground">Sem informações do aparelho.</p>
      )}
      <form
        noValidate
        aria-label="Responder"
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!changed) return;
          void once(async () => {
            await answer.mutateAsync({ id: item.id, status, reply: reply.trim() });
            onSaved();
          }).catch(() => undefined);
        }}
      >
        <SelectField
          label="Mudar situação"
          value={status}
          onChange={(value) => setStatus(value as FeedbackStatus)}
          options={FEEDBACK_STATUSES.map((s) => [s, STATUS_LABEL[s]] as const)}
        />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={replyId}>Resposta (quem enviou vê)</Label>
          <Textarea
            id={replyId}
            value={reply}
            maxLength={BODY_MAX}
            onChange={(e) => setReply(e.target.value)}
          />
        </div>
        <FormError error={answer.error} fallback={MESSAGES.feedbackAnswerFailed} />
        <Button type="submit" disabled={!changed || answer.isPending} className="self-end">
          {answer.isPending ? 'Salvando…' : 'Salvar'}
        </Button>
      </form>
    </div>
  );
}
