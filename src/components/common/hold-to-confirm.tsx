import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';

/** Quanto tempo segurar (ms) e quanto tempo o "toque de novo" fica valendo. */
export const HOLD_MS = 900;
export const ARM_MS = 5000;

/**
 * Botão de ação IRREVERSÍVEL (apagar música ou áudio): segure para confirmar. A barra de
 * progresso é só `transform`. Alternativa por toque (e por teclado, que gera clique): tocar uma vez
 * "arma" o botão ("Toque de novo para confirmar") e o segundo toque, em até 5 s, confirma.
 */
export function HoldToConfirm({
  children,
  onConfirm,
  disabled = false,
  destructive = true,
}: {
  children: ReactNode;
  onConfirm: () => void;
  disabled?: boolean;
  destructive?: boolean;
}) {
  const [holding, setHolding] = useState(false);
  const [armed, setArmed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const armTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Depois de confirmar segurando, o clique que o navegador gera ao soltar não vale como toque.
  const swallowClick = useRef(false);

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
  };
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (armTimer.current) clearTimeout(armTimer.current);
    },
    [],
  );

  const start = () => {
    if (disabled || timer.current) return;
    setHolding(true);
    timer.current = setTimeout(() => {
      timer.current = null;
      setHolding(false);
      swallowClick.current = true;
      onConfirm();
    }, HOLD_MS);
  };

  const onClick = () => {
    if (swallowClick.current) {
      swallowClick.current = false;
      return;
    }
    if (disabled) return;
    if (armed) {
      if (armTimer.current) clearTimeout(armTimer.current);
      setArmed(false);
      onConfirm();
      return;
    }
    setArmed(true);
    armTimer.current = setTimeout(() => setArmed(false), ARM_MS);
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        type="button"
        variant={destructive ? 'destructive' : 'default'}
        disabled={disabled}
        onPointerDown={start}
        onPointerUp={clear}
        onPointerLeave={clear}
        onPointerCancel={clear}
        onClick={onClick}
        className="relative overflow-hidden"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 origin-left bg-black/25 ease-linear"
          style={{
            transform: holding ? 'scaleX(1)' : 'scaleX(0)',
            transition: holding ? `transform ${HOLD_MS}ms linear` : 'transform 150ms ease-out',
          }}
        />
        <span className="relative">{children}</span>
      </Button>
      <p role="status" className="text-caption text-muted-foreground">
        {armed ? 'Toque de novo para confirmar.' : 'Segure o botão (ou toque duas vezes).'}
      </p>
    </div>
  );
}
