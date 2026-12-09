import { describe, expect, it, vi } from 'vitest';
import {
  authClientConfig,
  AUTH_SECRET_KEY_NAME,
  createAuthClientFactory,
  FORWARDED_FOR_HEADER,
  type AuthClientOptions,
} from '../../supabase/functions/_shared/auth-client.ts';
import {
  clientIpFromHeaders,
  CLIENT_IP_MAX_LENGTH,
  parseClientIp,
} from '../../supabase/functions/_shared/client-ip.ts';

describe('IP do cliente (cf-connecting-ip)', () => {
  it.each(['1.2.3.4', '0.0.0.0', '255.255.255.255', '203.0.113.7'])('aceita o IPv4 %s', (ip) => {
    expect(parseClientIp(ip)).toBe(ip);
  });

  it.each([
    '2001:db8::1',
    '::1',
    '::',
    '2001:0db8:85a3:0000:0000:8a2e:0370:7334',
    'fe80::',
    '1:2:3:4:5:6:7::',
    '::2:3:4:5:6:7:8',
    '::ffff:192.0.2.1',
    '64:ff9b::192.0.2.33',
    '2001:DB8::A',
    '2001:db8::',
  ])('aceita o IPv6 %s', (ip) => {
    expect(parseClientIp(ip)).toBe(ip);
  });

  it.each([
    '1.2.3.4, 5.6.7.8',
    '1.2.3.4,5.6.7.8',
    ' 1.2.3.4',
    '1.2.3.4 ',
    '1.2. 3.4',
    '1.2.3',
    '1.2.3.4.5',
    '256.1.1.1',
    '01.2.3.4',
    '1.2.3.4:8080',
    '-1.2.3.4',
    '1.2.3.4/24',
    '2001:db8::1, ::1',
    ' ::1',
    '[::1]',
    'fe80::1%eth0',
    '1:2:3:4:5:6:7',
    '1:2:3:4:5:6:7:8:9',
    '1:2:3:4:5:6:7:8::',
    '1::2::3',
    ':::',
    ':1::2',
    '1::2:',
    '12345::1',
    'g::1',
    '1:2:3:4:5:6:1.2.3.4:7',
    '::1.2.3.4.5',
    '1::1.2.3.4:5',
    '1:2:3:4:5:6:7::1.2.3.4',
    'unknown',
    '<script>alert(1)</script>',
    "1.2.3.4'; drop table x;--",
  ])('recusa %j', (raw) => {
    expect(parseClientIp(raw)).toBeNull();
  });

  it('recusa vazio, nulo e indefinido', () => {
    expect(parseClientIp('')).toBeNull();
    expect(parseClientIp(null)).toBeNull();
    expect(parseClientIp(undefined)).toBeNull();
  });

  it('recusa texto longo, mesmo que comece como IP', () => {
    expect(parseClientIp('1.2.3.4' + 'a'.repeat(100))).toBeNull();
    expect(parseClientIp('1'.repeat(CLIENT_IP_MAX_LENGTH + 1))).toBeNull();
    expect(parseClientIp('a'.repeat(5000))).toBeNull();
    // O maior IPv6 válido em texto cabe exatamente no limite.
    const longest = '0000:0000:0000:0000:0000:ffff:255.255.255.255';
    expect(longest).toHaveLength(CLIENT_IP_MAX_LENGTH);
    expect(parseClientIp(longest)).toBe(longest);
  });

  it('lê só o cf-connecting-ip, nunca o x-forwarded-for', () => {
    expect(clientIpFromHeaders(new Headers({ 'CF-Connecting-IP': '203.0.113.7' }))).toBe(
      '203.0.113.7',
    );
    expect(clientIpFromHeaders(new Headers({ 'x-forwarded-for': '203.0.113.7' }))).toBeNull();
    expect(clientIpFromHeaders(new Headers({ 'x-real-ip': '203.0.113.7' }))).toBeNull();
    expect(clientIpFromHeaders(new Headers())).toBeNull();
    expect(
      clientIpFromHeaders(
        new Headers({ 'cf-connecting-ip': 'lixo', 'x-forwarded-for': '203.0.113.7' }),
      ),
    ).toBeNull();
  });
});

describe('cliente do Auth', () => {
  const noSession = { persistSession: false, autoRefreshToken: false };

  it('com segredo e IP válido envia o cabeçalho com a chave secreta', () => {
    const config = authClientConfig({
      anonKey: 'anon-key',
      secretKey: 'secret-key',
      clientIp: '203.0.113.7',
    });
    expect(config).toEqual({
      key: 'secret-key',
      forwarded: true,
      options: { auth: noSession, global: { headers: { [FORWARDED_FOR_HEADER]: '203.0.113.7' } } },
    });
  });

  it.each([
    ['sem segredo', undefined, '203.0.113.7'],
    ['com segredo vazio', '', '203.0.113.7'],
    ['com segredo nulo', null, '203.0.113.7'],
    ['sem IP', 'secret-key', null],
    ['sem segredo e sem IP', undefined, null],
  ])('%s: usa a chave anon e não envia o cabeçalho', (_nome, secretKey, clientIp) => {
    const config = authClientConfig({ anonKey: 'anon-key', secretKey, clientIp });
    expect(config).toEqual({ key: 'anon-key', forwarded: false, options: { auth: noSession } });
    expect(config.options.global).toBeUndefined();
  });

  function setup(secret: string | undefined) {
    const created: { url: string; key: string; options: AuthClientOptions }[] = [];
    const warn = vi.fn();
    const authClientFor = createAuthClientFactory({
      createClient: (url, key, options) => {
        const client = { url, key, options };
        created.push(client);
        return client;
      },
      getEnv: (name) => (name === AUTH_SECRET_KEY_NAME ? secret : undefined),
      warn,
    });
    return { created, warn, authClientFor };
  }
  const requestFrom = (ip?: string) =>
    new Request('https://x.test/login', {
      method: 'POST',
      headers: ip === undefined ? {} : { 'cf-connecting-ip': ip },
    });

  it('a fábrica cria um cliente novo por requisição, com o IP de cada uma', () => {
    const { created, warn, authClientFor } = setup('secret-key');
    const a = authClientFor('https://p.supabase.co', 'anon-key', requestFrom('203.0.113.7'));
    const b = authClientFor('https://p.supabase.co', 'anon-key', requestFrom('2001:db8::1'));
    expect(a).not.toBe(b);
    expect(created.map((c) => c.key)).toEqual(['secret-key', 'secret-key']);
    expect(created.map((c) => c.options.global?.headers[FORWARDED_FOR_HEADER])).toEqual([
      '203.0.113.7',
      '2001:db8::1',
    ]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('sem o segredo: cliente anon, sem cabeçalho, e um aviso só por inicialização', () => {
    const { created, warn, authClientFor } = setup(undefined);
    authClientFor('https://p.supabase.co', 'anon-key', requestFrom('203.0.113.7'));
    authClientFor('https://p.supabase.co', 'anon-key', requestFrom('203.0.113.8'));
    expect(created.every((c) => c.key === 'anon-key' && c.options.global === undefined)).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toContain(AUTH_SECRET_KEY_NAME);
  });

  it.each([undefined, 'lixo', '1.2.3.4, 5.6.7.8'])(
    'com segredo e IP %j: cai no cliente anon e avisa sem citar o IP',
    (ip) => {
      const { created, warn, authClientFor } = setup('secret-key');
      authClientFor('https://p.supabase.co', 'anon-key', requestFrom(ip));
      expect(created[0]?.key).toBe('anon-key');
      expect(created[0]?.options.global).toBeUndefined();
      expect(warn).toHaveBeenCalledTimes(1);
      const message = String(warn.mock.calls[0]?.[0]);
      expect(message).toContain('cf-connecting-ip');
      if (ip) expect(message).not.toContain(ip);
      expect(message).not.toContain('secret-key');
    },
  );

  it('nunca registra o IP nem a chave nos avisos', () => {
    const { warn, authClientFor } = setup(undefined);
    authClientFor('https://p.supabase.co', 'anon-key', requestFrom('203.0.113.7'));
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/203\.0\.113\.7|anon-key/);
  });
});
