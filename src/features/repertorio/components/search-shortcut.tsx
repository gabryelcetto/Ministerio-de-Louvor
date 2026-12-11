import { ExternalLink } from 'lucide-react';

/** Link para procurar fora do app (outra aba), com o que fazer na volta. */
export function SearchShortcut({
  href,
  label,
  help,
}: {
  href: string;
  label: string;
  help: string;
}) {
  return (
    <div className="flex flex-col">
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg text-sm font-semibold text-brand-text underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ExternalLink aria-hidden="true" className="size-4" />
        {label}
        <span className="sr-only">(abre em nova aba)</span>
      </a>
      <p className="text-caption text-muted-foreground">{help}</p>
    </div>
  );
}
