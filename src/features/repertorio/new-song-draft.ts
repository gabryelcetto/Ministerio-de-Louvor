import { useEffect } from 'react';
import { z } from 'zod';

/**
 * Rascunho da "Nova música" no sessionStorage: o iOS recarrega o app ao voltar de outro site
 * (Cifra Club, YouTube) e o formulário não pode se perder. Só dados da música.
 */
const KEY = 'louvor:rascunho-nova-musica';
const DEBOUNCE_MS = 400;

const draftSchema = z.object({
  values: z.object({
    title: z.string(),
    artist: z.string(),
    category: z.string(),
    originalKey: z.string(),
    notes: z.string(),
  }),
  chords: z.string(),
  lyrics: z.string(),
  sheetTab: z.enum(['letra', 'cifra']),
  officialKey: z.string(),
  keyTouched: z.boolean(),
  links: z.array(z.string()),
  linkDraft: z.string(),
});

export type NewSongDraft = z.infer<typeof draftSchema>;

// Navegação privada ou armazenamento cheio: o formulário segue funcionando sem rascunho.
function store(text: string | null) {
  try {
    if (text === null) sessionStorage.removeItem(KEY);
    else sessionStorage.setItem(KEY, text);
  } catch {
    /* sem armazenamento */
  }
}

export function readDraft(): NewSongDraft | null {
  try {
    return draftSchema.parse(JSON.parse(sessionStorage.getItem(KEY) ?? 'null'));
  } catch {
    return null;
  }
}

/** Grava com espera a cada mudança (e na hora ao sair do app); `null` apaga na hora. */
export function useDraftSaver(draft: NewSongDraft | null) {
  const text = draft ? JSON.stringify(draft) : null;

  useEffect(() => {
    // Salvou ou limpou o formulário: não pode sobrar rascunho nem por um instante.
    if (text === null) {
      store(null);
      return;
    }
    const write = () => store(text);
    const timer = setTimeout(write, DEBOUNCE_MS);
    window.addEventListener('pagehide', write);
    document.addEventListener('visibilitychange', write);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pagehide', write);
      document.removeEventListener('visibilitychange', write);
    };
  }, [text]);

  // Saiu da tela (salvou ou cancelou): apaga. Recarregar o app não desmonta nada.
  useEffect(() => () => store(null), []);
}
