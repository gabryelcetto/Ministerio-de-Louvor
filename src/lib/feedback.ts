/**
 * Fale com a gente (Fase I): regras sem React nem Supabase — validação, link do WhatsApp,
 * informações do aparelho e rascunho salvo neste aparelho. O banco confere tudo de novo.
 */
import { MESSAGES } from './messages';
import type { ResolvedTheme, ThemePref } from './theme';

export const FEEDBACK_KINDS = ['bug', 'idea', 'question'] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];
export const KIND_LABEL: Record<FeedbackKind, string> = {
  bug: 'Problema',
  idea: 'Ideia',
  question: 'Dúvida',
};

export const FEEDBACK_STATUSES = ['new', 'in_review', 'planned', 'done', 'declined'] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];
/** Os mesmos textos dos avisos criados pelo banco (answer_feedback). */
export const STATUS_LABEL: Record<FeedbackStatus, string> = {
  new: 'Nova',
  in_review: 'Em análise',
  planned: 'Planejada',
  done: 'Concluída',
  declined: 'Não será feita',
};

export const BODY_MIN = 3;
export const BODY_MAX = 2000;

function isKind(value: unknown): value is FeedbackKind {
  return (FEEDBACK_KINDS as readonly unknown[]).includes(value);
}

/** O que falta para enviar (ou `null` se pode). */
export function validateFeedback(kind: FeedbackKind | null, body: string): string | null {
  if (!isKind(kind)) return MESSAGES.feedbackChooseKind;
  const length = body.trim().length;
  if (length < BODY_MIN) return MESSAGES.feedbackTooShort;
  if (length > BODY_MAX) return MESSAGES.feedbackTooLong;
  return null;
}

// ------------------------------------------------------------------------------------ WhatsApp

/** Só os dígitos (aceita espaços, parênteses, ponto, hífen e "+"). `null` se não for telefone. */
export function normalizePhone(input: string): string | null {
  const digits = input.replace(/[\s().+-]/g, '');
  return /^\d{10,13}$/.test(digits) ? digits : null;
}

/**
 * https://wa.me/<número>?text=<mensagem pronta>. Com 10 ou 11 dígitos (DDD + número) entra o
 * código do Brasil (55) na frente.
 */
export function whatsappLink(phone: string, personName: string, appName: string): string | null {
  const digits = normalizePhone(phone);
  if (!digits) return null;
  const number = digits.length <= 11 ? `55${digits}` : digits;
  const name = personName.trim();
  const greeting = name ? `Olá! Aqui é ${name}.` : 'Olá!';
  const text = `${greeting} Estou falando pelo app ${appName}.`;
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

// ------------------------------------------------------------------------- informações do aparelho

export interface FeedbackContext {
  page: string;
  app_version: string;
  browser: string;
  theme: string;
  online: boolean;
}

const BROWSERS: [name: string, pattern: RegExp][] = [
  ['Edge', /(?:Edg|EdgA|EdgiOS)\/(\d+)/],
  ['Samsung Internet', /SamsungBrowser\/(\d+)/],
  ['Opera', /OPR\/(\d+)/],
  ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/],
  ['Chrome', /(?:Chrome|CriOS)\/(\d+)/],
  ['Safari', /Version\/(\d+)[.\d]* .*Safari\//],
];

function system(userAgent: string, maxTouchPoints: number): string | null {
  if (/iPhone|iPod/.test(userAgent)) return 'iPhone';
  // O iPad se apresenta como Mac; a tela de toque denuncia.
  if (/iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return 'iPad';
  if (/Android/.test(userAgent)) return 'Android';
  if (/Windows/.test(userAgent)) return 'Windows';
  if (/Macintosh/.test(userAgent)) return 'Mac';
  if (/Linux/.test(userAgent)) return 'Linux';
  return null;
}

/** "Chrome 140 no Android": o suficiente para ajudar, sem mandar o texto inteiro do navegador. */
export function describeBrowser(userAgent: string, maxTouchPoints = 0): string {
  let browser = 'Outro navegador';
  for (const [name, pattern] of BROWSERS) {
    const match = pattern.exec(userAgent);
    if (match) {
      browser = `${name} ${match[1]}`;
      break;
    }
  }
  const os = system(userAgent, maxTouchPoints);
  return os ? `${browser} no ${os}` : browser;
}

export function buildContext(input: {
  page: string;
  version: string;
  userAgent: string;
  maxTouchPoints?: number;
  themePref: ThemePref;
  theme: ResolvedTheme;
  online: boolean;
}): FeedbackContext {
  const theme = input.theme === 'dark' ? 'escuro' : 'claro';
  return {
    page: input.page,
    app_version: input.version,
    browser: describeBrowser(input.userAgent, input.maxTouchPoints),
    theme: input.themePref === 'system' ? `${theme} (automático)` : theme,
    online: input.online,
  };
}

const CONTEXT_LABELS: [key: keyof FeedbackContext, label: string][] = [
  ['page', 'Página'],
  ['app_version', 'Versão do app'],
  ['browser', 'Navegador'],
  ['theme', 'Tema'],
  ['online', 'Internet'],
];

/** Linhas "rótulo: valor" do contexto (antes de enviar e na caixa de entrada). */
export function contextRows(context: unknown): { label: string; value: string }[] {
  if (!context || typeof context !== 'object') return [];
  const values = context as Record<string, unknown>;
  return CONTEXT_LABELS.flatMap(([key, label]) => {
    const value = values[key];
    if (typeof value === 'boolean') return [{ label, value: value ? 'conectado' : 'sem conexão' }];
    return typeof value === 'string' && value ? [{ label, value }] : [];
  });
}

// ------------------------------------------------------------------------- guardado no aparelho

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function storageOf(name: 'localStorage' | 'sessionStorage'): StorageLike | null {
  try {
    return globalThis[name] ?? null;
  } catch {
    return null;
  }
}

export interface FeedbackDraft {
  kind: FeedbackKind | null;
  body: string;
  includeContext: boolean;
}

export const EMPTY_DRAFT: FeedbackDraft = { kind: null, body: '', includeContext: true };

/** Um rascunho por pessoa: outra conta no mesmo aparelho não vê o texto. */
export function draftKey(userId: string): string {
  return `louvor.fale-rascunho.${userId}`;
}

export function readDraft(
  userId: string,
  storage: StorageLike | null = storageOf('localStorage'),
): FeedbackDraft {
  try {
    const saved = JSON.parse(storage?.getItem(draftKey(userId)) ?? 'null') as Record<
      string,
      unknown
    > | null;
    if (!saved) return EMPTY_DRAFT;
    return {
      kind: isKind(saved.kind) ? saved.kind : null,
      body: typeof saved.body === 'string' ? saved.body.slice(0, BODY_MAX) : '',
      includeContext: saved.includeContext !== false,
    };
  } catch {
    return EMPTY_DRAFT;
  }
}

/** Salva o que foi digitado; rascunho igual ao formulário em branco é apagado. */
export function saveDraft(
  userId: string,
  draft: FeedbackDraft,
  storage: StorageLike | null = storageOf('localStorage'),
): void {
  try {
    if (!draft.kind && !draft.body && draft.includeContext) storage?.removeItem(draftKey(userId));
    else storage?.setItem(draftKey(userId), JSON.stringify(draft));
  } catch {
    // Sem armazenamento (aba anônima, espaço cheio): o texto vale enquanto a tela estiver aberta.
  }
}

export function clearDraft(
  userId: string,
  storage: StorageLike | null = storageOf('localStorage'),
): void {
  saveDraft(userId, EMPTY_DRAFT, storage);
}

const PAGE_KEY = 'louvor.ultima-pagina';
/** Telas do próprio atendimento: não contam como "a página em que a pessoa estava". */
const SUPPORT_PATHS = ['/mais', '/ajuda', '/fale-com-a-gente'];

export function rememberPage(
  path: string,
  storage: StorageLike | null = storageOf('sessionStorage'),
): void {
  if (SUPPORT_PATHS.some((p) => path === p || path.startsWith(`${p}/`))) return;
  try {
    storage?.setItem(PAGE_KEY, path);
  } catch {
    // sem armazenamento
  }
}

export function lastPage(storage: StorageLike | null = storageOf('sessionStorage')): string | null {
  try {
    return storage?.getItem(PAGE_KEY) ?? null;
  } catch {
    return null;
  }
}
