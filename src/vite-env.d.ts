/// <reference types="vite/client" />

/** Versão do app, definida no build (vite.config.ts). Ausente nos testes. */
declare const __APP_VERSION__: string | undefined;

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  /** Chave pública VAPID (Web Push). Sem ela, "Receber avisos no celular" não aparece. */
  readonly VITE_VAPID_PUBLIC_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
