/** Versão do app neste build (vite.config.ts); nos testes, "desenvolvimento". */
export const APP_VERSION: string =
  typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'desenvolvimento';
