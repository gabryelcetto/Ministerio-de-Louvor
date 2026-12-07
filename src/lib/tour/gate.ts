/**
 * Quando o tutorial pode começar: um por vez, nunca por cima de outro diálogo ou menu, e só
 * depois do que vem antes (aceite de privacidade, escolha de tema, dados da tela).
 */

/** Diálogos e menus abertos. O aceite de privacidade é uma tela inteira e nem monta o app. */
export const MODAL_SELECTOR =
  'dialog[open], [role="dialog"][aria-modal="true"], [role="alertdialog"], [role="menu"]';

export function hasOpenModal(root: { querySelector: (selector: string) => unknown }): boolean {
  return root.querySelector(MODAL_SELECTOR) !== null;
}

export interface GateState {
  running: boolean;
  themeChosen: boolean;
  /** Permissões carregadas. */
  permissionsReady: boolean;
  /** Sabemos o que a pessoa já viu (ou ela pediu para rever). */
  progressReady: boolean;
  /** Consultas da tela ainda em andamento. */
  fetching: boolean;
  modalOpen: boolean;
}

export function canStartTour(state: GateState): boolean {
  return (
    !state.running &&
    state.themeChosen &&
    state.permissionsReady &&
    state.progressReady &&
    !state.fetching &&
    !state.modalOpen
  );
}
