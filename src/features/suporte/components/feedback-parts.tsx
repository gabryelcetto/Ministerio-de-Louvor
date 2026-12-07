import { CalendarCheck, CheckCircle2, CircleDot, Search, XCircle } from 'lucide-react';
import { contextRows, STATUS_LABEL, type FeedbackStatus } from '@/lib/feedback';
import { cn } from '@/lib/utils';

const STATUS_ICON: Record<FeedbackStatus, typeof CircleDot> = {
  new: CircleDot,
  in_review: Search,
  planned: CalendarCheck,
  done: CheckCircle2,
  declined: XCircle,
};

/** Ícone + texto da situação (não depende só de cor). */
export function StatusBadge({ status }: { status: FeedbackStatus }) {
  const Icon = STATUS_ICON[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-caption font-semibold',
        status === 'new'
          ? 'bg-brand-soft text-brand-text'
          : 'bg-secondary text-secondary-foreground',
      )}
    >
      <Icon aria-hidden="true" className="size-3.5" />
      {STATUS_LABEL[status]}
    </span>
  );
}

export function ContextList({ context }: { context: unknown }) {
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-caption">
      {contextRows(context).map((row) => (
        <div key={row.label} className="contents">
          <dt className="text-muted-foreground">{row.label}</dt>
          <dd className="font-medium [overflow-wrap:anywhere]">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}
