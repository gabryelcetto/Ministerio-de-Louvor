/**
 * Confirmação digitada de uma exclusão definitiva (música, evento): vale sem diferenciar
 * maiúsculas nem espaços nas pontas.
 */
export function titleMatches(typed: string, title: string): boolean {
  const normalize = (v: string) => v.normalize('NFC').trim().toLocaleLowerCase('pt-BR');
  return normalize(typed) !== '' && normalize(typed) === normalize(title);
}
