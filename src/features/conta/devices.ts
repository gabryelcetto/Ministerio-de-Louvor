/** Acessos recentes: quais vieram de um tipo de aparelho que ainda não tinha entrado. */
export interface AccessEvent {
  id: string;
  kind: string;
  browser: string;
  os: string;
  created_at: string;
}

/** Janela do aviso "um aparelho novo entrou". */
export const NEW_DEVICE_DAYS = 7;

export const deviceLabel = (event: { browser: string; os: string }): string =>
  `${event.browser === 'outro' ? 'Navegador não identificado' : event.browser} · ${
    event.os === 'outro' ? 'sistema não identificado' : event.os
  }`;

export const KIND_LABEL: Record<string, string> = {
  login: 'Entrou na conta',
  senha: 'Trocou a senha',
  email: 'E-mail alterado',
  mfa: 'Mudança no 2FA',
  sessoes: 'Saiu de outros aparelhos',
};

/**
 * Entradas recentes de um navegador/sistema nunca visto antes (no histórico que ainda existe),
 * que não é o deste aparelho e que a pessoa não marcou como "fui eu". O primeiro acesso de todos
 * não conta: não há com o que comparar.
 */
export function newDevices(
  events: readonly AccessEvent[],
  current: { browser: string; os: string },
  seen: readonly string[],
  now = Date.now(),
): AccessEvent[] {
  const logins = events
    .filter((e) => e.kind === 'login')
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const known = new Set<string>();
  const found: AccessEvent[] = [];
  logins.forEach((event, index) => {
    const key = `${event.browser}|${event.os}`;
    const isNew = !known.has(key);
    known.add(key);
    if (index === 0 || !isNew) return;
    if (key === `${current.browser}|${current.os}` || seen.includes(event.id)) return;
    if (now - Date.parse(event.created_at) <= NEW_DEVICE_DAYS * 86_400_000) found.push(event);
  });
  return found.reverse();
}
