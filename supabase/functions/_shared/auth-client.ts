/**
 * Cliente do Auth que confere senhas (`login` e `change-password`), com o IP real da pessoa.
 *
 * O Auth limita sign-ins por IP. Como a chamada sai da função, ele enxerga sempre o IP da função
 * e o limite viraria o da igreja inteira. Com "IP address forwarding" ligado no painel, o Auth usa
 * o IP do cabeçalho `Sb-Forwarded-For`, que exige uma CHAVE SECRETA (`sb_secret_...`, segredo
 * `AUTH_SECRET_KEY`).
 *
 * Fallback: sem o segredo, ou sem um IP válido, o cliente é o de sempre (chave anon, sem o
 * cabeçalho). O login nunca falha por causa disso.
 *
 * O cliente é criado POR REQUISIÇÃO (o cabeçalho muda a cada chamada). Nunca registre o IP nem a
 * chave: os avisos abaixo não os incluem. TypeScript puro; o `createClient` entra por parâmetro.
 */
import { clientIpFromHeaders } from './client-ip.ts';

export const FORWARDED_FOR_HEADER = 'Sb-Forwarded-For';
/** Nome do segredo da função (não pode começar com SUPABASE_). */
export const AUTH_SECRET_KEY_NAME = 'AUTH_SECRET_KEY';

export interface AuthClientOptions {
  auth: { persistSession: false; autoRefreshToken: false };
  global?: { headers: Record<string, string> };
}

export interface AuthClientConfig {
  key: string;
  options: AuthClientOptions;
  /** `true` quando o IP vai ser repassado ao Auth. */
  forwarded: boolean;
}

export interface AuthClientInput {
  anonKey: string;
  /** Valor de `AUTH_SECRET_KEY`; vazio ou ausente = fallback. */
  secretKey?: string | null | undefined;
  /** IP já validado por `parseClientIp`, ou `null`. */
  clientIp: string | null;
}

/** Chave e opções do cliente: com segredo e IP válido envia o cabeçalho; senão, o cliente anon. */
export function authClientConfig({
  anonKey,
  secretKey,
  clientIp,
}: AuthClientInput): AuthClientConfig {
  const auth = { persistSession: false, autoRefreshToken: false } as const;
  if (secretKey && clientIp) {
    return {
      key: secretKey,
      options: { auth, global: { headers: { [FORWARDED_FOR_HEADER]: clientIp } } },
      forwarded: true,
    };
  }
  return { key: anonKey, options: { auth }, forwarded: false };
}

export interface AuthClientFactoryDeps<Client> {
  createClient: (url: string, key: string, options: AuthClientOptions) => Client;
  /** Lê uma variável de ambiente (`Deno.env.get`). */
  getEnv: (name: string) => string | undefined;
  warn: (message: string) => void;
}

/**
 * Cria a função que monta o cliente do Auth de cada requisição. Crie UMA vez na inicialização da
 * função: o aviso de segredo ausente sai uma vez por inicialização.
 */
export function createAuthClientFactory<Client>(deps: AuthClientFactoryDeps<Client>) {
  let warnedNoSecret = false;
  return function authClientFor(url: string, anonKey: string, request: Request): Client {
    const secretKey = deps.getEnv(AUTH_SECRET_KEY_NAME);
    const clientIp = clientIpFromHeaders(request.headers);
    if (!secretKey) {
      if (!warnedNoSecret) {
        warnedNoSecret = true;
        deps.warn(
          `${AUTH_SECRET_KEY_NAME} ausente: o Auth vê o IP da função, não o da pessoa (limite por IP compartilhado).`,
        );
      }
    } else if (!clientIp) {
      deps.warn('cf-connecting-ip ausente ou inválido: IP não repassado ao Auth nesta chamada.');
    }
    const config = authClientConfig({ anonKey, secretKey, clientIp });
    return deps.createClient(url, config.key, config.options);
  };
}
