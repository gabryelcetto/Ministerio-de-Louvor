/** Versão da política de privacidade. Mudou o texto? Suba a versão: todos aceitam de novo. */
export const PRIVACY_VERSION = '2026-12.3';

/** Controlador dos dados (LGPD): a igreja, responsável pelo que o app guarda. */
export const PRIVACY_CONTROLLER = 'Assembleia de Deus Voz Profética (ADVOP)';

export function needsPrivacyConsent(acceptedVersion: string | null | undefined): boolean {
  return acceptedVersion !== PRIVACY_VERSION;
}
