/** O campo de cifra não é texto corrido: o iPhone não pode "corrigir" acorde. */
export const CHORD_FIELD_PROPS = {
  autoCapitalize: 'off',
  autoCorrect: 'off',
  autoComplete: 'off',
  spellCheck: false,
} as const;

export const PASTE_BY_HAND = 'Toque e segure no campo e escolha Colar';
export const NO_CHORDS = 'Não encontrei acordes no que foi copiado';
