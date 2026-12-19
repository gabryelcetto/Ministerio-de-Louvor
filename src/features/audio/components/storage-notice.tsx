import { CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react';
import { formatBytes, STORAGE_LIMIT_BYTES } from '@/lib/audio/limits';
import { cn } from '@/lib/utils';
import { storageLevel, useStorageUsage } from '../api';

const LEVELS = {
  ok: { icon: CircleCheck, color: 'text-ok', bar: 'bg-ok', text: 'Há espaço de sobra.' },
  warn: {
    icon: TriangleAlert,
    color: 'text-warn',
    bar: 'bg-warn',
    text: 'O espaço está acabando.',
  },
  blocked: {
    icon: CircleAlert,
    color: 'text-destructive',
    bar: 'bg-destructive',
    text: 'Sem espaço para áudios novos: peça para apagarem os antigos.',
  },
} as const;

/** Espaço dos áudios do ministério (1 GB do plano gratuito), para quem vai enviar. */
export function StorageNotice() {
  const usage = useStorageUsage(true);
  // Sem a resposta (sem internet, banco desatualizado), o envio segue: o banco é quem barra.
  if (!usage.data) return null;
  const { totalBytes, blockBytes } = usage.data;
  const limitBytes = STORAGE_LIMIT_BYTES;
  const level = storageLevel({ totalBytes, blockBytes, limitBytes });
  const { icon: Icon, color, bar, text } = LEVELS[level];
  const percent = Math.min(100, Math.round((totalBytes / limitBytes) * 100));
  return (
    <div className="flex flex-col gap-1" data-testid="espaco-dos-audios" data-level={level}>
      <p className="flex items-start gap-1.5 text-[0.8125rem]">
        <Icon aria-hidden="true" className={cn('mt-0.5 size-4 shrink-0', color)} />
        <span>
          {text} {formatBytes(totalBytes)} de {formatBytes(limitBytes)} usados ({percent}%).
        </span>
      </p>
      <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className={cn('h-full', bar)} style={{ width: `${Math.max(percent, 1)}%` }} />
      </div>
    </div>
  );
}
