import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Item do rodapé da música: símbolo em cima, rótulo de 13 px embaixo, alvo de 52 px. No HTML o
 * rótulo vem ANTES do símbolo (e o CSS inverte a ordem na tela): o texto visível "Tom A" é o
 * nome acessível (que vem do próprio conteúdo, sem aria-label) (regra "rótulo no nome", WCAG 2.5.3).
 */
export function DockTool({
  label,
  symbol,
  active = false,
  className,
  ...props
}: {
  label: string;
  symbol: ReactNode;
  active?: boolean;
} & Omit<ComponentProps<'button'>, 'children'>) {
  return (
    <button
      data-active={active || undefined}
      type="button"
      {...props}
      className={cn(
        'flex min-h-[3.25rem] min-w-14 flex-1 flex-col-reverse items-center justify-center gap-0.5 rounded-lg text-[0.8125rem] leading-tight font-medium transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50',
        active ? 'bg-raised text-foreground' : 'text-muted-foreground hover:text-foreground',
        className,
      )}
    >
      {label} <span className="flex h-6 items-center justify-center">{symbol}</span>
    </button>
  );
}
