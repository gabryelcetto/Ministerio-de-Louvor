import { usePushPrefs, useSavePushPrefs } from '../api';
import { hint, Panel, Problem } from './parts';

const OPTIONS = [
  ['escala', 'Escalas', 'Convites, mudanças e músicas do evento.'],
  ['comunicados', 'Comunicados', 'Avisos publicados pela liderança.'],
  ['lembretes', 'Lembretes', 'Lembretes de comunicados.'],
] as const;

/** O que chega no celular. A caixa de notificações do app continua recebendo tudo. */
export function NotificationPrefsCard({ userId }: { userId: string }) {
  const prefs = usePushPrefs(userId);
  const save = useSavePushPrefs(userId);
  const value = (save.isPending ? save.variables : prefs.data) ?? null;
  return (
    <Panel title="O que chega no celular">
      {OPTIONS.map(([key, label, description]) => (
        <label key={key} className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            aria-label={label}
            aria-describedby={`aviso-${key}`}
            checked={value?.[key] ?? true}
            disabled={!value}
            onChange={() => value && save.mutate({ ...value, [key]: !value[key] })}
            className="size-5 accent-[var(--primary)]"
          />
          <span>
            <span className="block font-medium">{label}</span>
            <span id={`aviso-${key}`} className="block text-muted-foreground">
              {description}
            </span>
          </span>
        </label>
      ))}
      <p className={hint}>Vale para todos os seus aparelhos. No app, tudo continua aparecendo.</p>
      <Problem error={prefs.error ?? save.error} />
    </Panel>
  );
}
