/**
 * IP da pessoa que chamou a Edge Function, para repassar ao Supabase Auth (cabeçalho
 * `Sb-Forwarded-For`). TypeScript puro, sem Deno nem `node:`: roda nas funções e nos testes.
 *
 * Só o cabeçalho `cf-connecting-ip` é usado: a Cloudflare, que fica na frente das funções, o
 * preenche com o IP da conexão e descarta o que o cliente mandou. O primeiro valor de
 * `x-forwarded-for` NÃO serve: quem chama pode escrever o que quiser nele.
 *
 * O IP é dado pessoal: não grave, não registre em log e não devolva na resposta.
 */
export const CLIENT_IP_HEADER = 'cf-connecting-ip';
/** Tamanho máximo de um IPv6 em texto (inclui o formato com IPv4 no fim). */
export const CLIENT_IP_MAX_LENGTH = 45;

const IPV4_OCTET = /^(0|[1-9][0-9]{0,2})$/;
const IPV6_GROUP = /^[0-9a-fA-F]{1,4}$/;

function isIPv4(value: string): boolean {
  const parts = value.split('.');
  return parts.length === 4 && parts.every((p) => IPV4_OCTET.test(p) && Number(p) <= 255);
}

function isIPv6(value: string): boolean {
  if (!/^[0-9a-fA-F:.]+$/.test(value)) return false;
  const halves = value.split('::');
  if (halves.length > 2) return false;
  const compressed = halves.length === 2;
  const head = halves[0] ?? '';
  const tail = compressed ? (halves[1] ?? '') : '';
  const groups = [...(head === '' ? [] : head.split(':')), ...(tail === '' ? [] : tail.split(':'))];
  if (groups.length === 0) return compressed; // "::"

  // IPv4 só no último grupo, e só se o endereço não terminar em "::" (aí não há grupo depois).
  let size = groups.length;
  const last = groups[groups.length - 1] ?? '';
  if (last.includes('.')) {
    if (compressed && tail === '') return false;
    if (!isIPv4(last)) return false;
    groups.pop();
    size += 1;
  }
  if (!groups.every((g) => IPV6_GROUP.test(g))) return false;
  // "::" vale por pelo menos um grupo de zeros.
  return compressed ? size <= 7 : size === 8;
}

/**
 * Devolve o IP se for um IPv4 ou IPv6 válido e único; senão `null`. Sem espaço, vírgula, lista,
 * zona (`%eth0`) nem porta.
 */
export function parseClientIp(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string' || raw === '' || raw.length > CLIENT_IP_MAX_LENGTH) return null;
  return isIPv4(raw) || isIPv6(raw) ? raw : null;
}

/** IP validado do cabeçalho `cf-connecting-ip`, ou `null` (ausente ou inválido). */
export function clientIpFromHeaders(headers: Pick<Headers, 'get'>): string | null {
  return parseClientIp(headers.get(CLIENT_IP_HEADER));
}
