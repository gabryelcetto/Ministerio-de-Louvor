import { MessageCircle } from 'lucide-react';
import { LoadMore } from '@/components/common/load-more';
import { EmptyState, ErrorState, LoadingState } from '@/components/common/states';
import { ScreenHeader } from '@/components/layout/screen-header';
import { Button } from '@/components/ui/button';
import { brand } from '@/config/brand';
import { useMyProfile, useSession } from '@/features/auth';
import { useOnline } from '@/hooks/use-online';
import { formatShortDate, formatTime } from '@/lib/dates';
import { KIND_LABEL, whatsappLink } from '@/lib/feedback';
import { useMyFeedback, useSupportWhatsapp, type FeedbackItem } from '../api';
import { FeedbackForm } from './feedback-form';
import { StatusBadge } from './feedback-parts';

/** Fale com a gente: enviar problema, ideia ou dúvida e acompanhar as respostas. */
export function ContactPage() {
  const { session } = useSession();
  const userId = session?.user.id ?? '';
  return (
    <>
      <ScreenHeader title="Fale com a gente" subtitle="Problemas, ideias e dúvidas." back="/mais" />
      <section className="mx-auto flex max-w-[45rem] flex-col gap-6">
        <FeedbackForm key={userId} userId={userId} />
        <WhatsappButton />
        <MyMessages />
      </section>
    </>
  );
}

/** Só aparece quando o ministério cadastrou o número (Configurações). */
function WhatsappButton() {
  const number = useSupportWhatsapp();
  const profile = useMyProfile();
  const name = profile.data?.display_name || profile.data?.full_name || '';
  const link = number.data ? whatsappLink(number.data, name, brand.shortName) : null;
  if (!link) return null;
  return (
    <div className="flex flex-col items-start gap-1">
      <Button asChild variant="outline">
        <a href={link} target="_blank" rel="noopener noreferrer">
          <MessageCircle aria-hidden="true" />
          Falar pelo WhatsApp
        </a>
      </Button>
      <p className="text-caption text-muted-foreground">
        Abre o WhatsApp com uma mensagem pronta. A conversa acontece fora do app.
      </p>
    </div>
  );
}

function MyMessages() {
  const query = useMyFeedback();
  const online = useOnline();
  return (
    <section aria-labelledby="minhas-mensagens" className="flex flex-col gap-3">
      <h2 id="minhas-mensagens" className="section-label px-1">
        Minhas mensagens
      </h2>
      {query.isPending && !online ? (
        <EmptyState>Sem internet: suas mensagens aparecem quando a conexão voltar.</EmptyState>
      ) : query.isPending ? (
        <LoadingState label="Carregando mensagens…" />
      ) : !query.data ? (
        <ErrorState onRetry={() => void query.refetch()} />
      ) : query.data.length === 0 ? (
        <EmptyState>Você ainda não enviou mensagens.</EmptyState>
      ) : (
        <>
          <ul aria-label="Minhas mensagens" className="flex flex-col gap-3">
            {query.data.map((item) => (
              <li key={item.id}>
                <MyMessage item={item} />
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
    </section>
  );
}

function MyMessage({ item }: { item: FeedbackItem }) {
  return (
    <article className="flex flex-col gap-2 rounded-2xl border bg-card p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <strong>{KIND_LABEL[item.kind]}</strong>
        <time dateTime={item.created_at} className="text-caption text-muted-foreground">
          {formatShortDate(item.created_at)} às {formatTime(item.created_at)}
        </time>
        <StatusBadge status={item.status} />
      </div>
      <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{item.body}</p>
      {item.admin_reply && (
        <div className="flex flex-col gap-1 rounded-xl bg-chip p-3">
          <p className="text-caption font-semibold">
            Resposta da administração
            {item.replied_at && ` · ${formatShortDate(item.replied_at)}`}
          </p>
          <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{item.admin_reply}</p>
        </div>
      )}
    </article>
  );
}
