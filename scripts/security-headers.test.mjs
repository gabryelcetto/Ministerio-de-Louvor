import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  headersForAllPaths,
  headersProblems,
  inlineScriptHashes,
  renderHeaders,
  supabaseSources,
} from './security-headers.mjs';

const template = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const SUPABASE = 'https://exemplo.supabase.co';
const rendered = renderHeaders(template, { supabaseUrl: SUPABASE, html });

const policyOf = (text) => headersForAllPaths(text).get('content-security-policy-report-only');
const sha256 = (text) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;

describe('public/_headers depois do build', () => {
  it('passa na conferência', () => {
    expect(headersProblems(rendered, html)).toEqual([]);
  });

  it('usa a origem do Supabase (https e wss) só onde precisa', () => {
    const policy = policyOf(rendered);
    expect(policy).toContain(`connect-src 'self' ${SUPABASE} wss://exemplo.supabase.co;`);
    expect(policy).toContain(`media-src 'self' data: blob: ${SUPABASE};`);
    expect(policy).toContain(
      `img-src 'self' data: blob: ${SUPABASE} https://i.ytimg.com https://*.dzcdn.net;`,
    );
    expect(policy).toContain("style-src 'self';");
  });

  it('só os três players podem ser embutidos', () => {
    expect(policyOf(rendered)).toContain(
      'frame-src https://www.youtube-nocookie.com https://open.spotify.com https://widget.deezer.com;',
    );
  });

  it('script de fora: só a API do YouTube (modo Acompanhar), sem unsafe-inline/eval nem curinga', () => {
    const script = policyOf(rendered)
      .split(';')
      .map((d) => d.trim())
      .find((d) => d.startsWith('script-src'));
    expect(script).toMatch(/^script-src 'self' https:\/\/www\.youtube\.com( 'sha256-[^']+')*$/);
    // O endereço do script só vale para script: nenhum outro diretório o libera.
    const others = policyOf(rendered)
      .split(';')
      .filter((d) => !d.trim().startsWith('script-src'));
    expect(others.join(';')).not.toContain('https://www.youtube.com');
  });

  it('imagens de fora: só as capas do YouTube e do Deezer', () => {
    const policy = policyOf(rendered);
    expect(policy).toContain('https://i.ytimg.com');
    expect(policy).toContain('https://*.dzcdn.net');
    // Nenhum outro diretório libera esses endereços (nem script, nem conexão).
    const others = policy.split(';').filter((d) => !d.trim().startsWith('img-src'));
    expect(others.join(';')).not.toMatch(/ytimg|dzcdn/);
  });

  it('a CSP está em Report-Only', () => {
    expect(headersForAllPaths(rendered).has('content-security-policy')).toBe(false);
  });

  it('o modelo não traz endereço de projeto nenhum', () => {
    // Os três players embutidos são endereços fixos de fora, iguais em qualquer projeto.
    const headers = [...headersForAllPaths(template).values()]
      .join('\n')
      .replace(
        /https:\/\/(www\.youtube-nocookie\.com|www\.youtube\.com|open\.spotify\.com|widget\.deezer\.com|i\.ytimg\.com|\*\.dzcdn\.net)/g,
        '',
      );
    expect(headers).not.toMatch(/supabase\.co|https?:\/\//);
  });

  it('sem VITE_SUPABASE_URL sai sem a origem e sem marcador sobrando', () => {
    const text = renderHeaders(template, { supabaseUrl: undefined, html });
    expect(policyOf(text)).toContain("connect-src 'self';");
    expect(headersProblems(text, html)).toEqual([]);
  });
});

describe('conferência', () => {
  const without = (name) =>
    rendered
      .split('\n')
      .filter((line) => !line.trim().startsWith(`${name}:`))
      .join('\n');

  it.each([
    'X-Content-Type-Options',
    'X-Frame-Options',
    'Referrer-Policy',
    'Strict-Transport-Security',
    'Permissions-Policy',
    'Content-Security-Policy-Report-Only',
  ])('reprova sem %s', (name) => {
    expect(headersProblems(without(name), html)).not.toEqual([]);
  });

  it('aceita a CSP quando passar a bloquear', () => {
    const enforcing = rendered.replace('-Report-Only', '');
    expect(headersProblems(enforcing, html)).toEqual([]);
  });

  it('reprova script liberado demais, hash antigo e marcador sem preencher', () => {
    const loose = rendered.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'");
    expect(headersProblems(loose, html)).toContain('CSP: script-src liberado demais');
    expect(headersProblems(rendered, '<script>outro()</script>').join()).toContain('falta o hash');
    expect(headersProblems(template, html).join()).toContain('marcador');
  });

  it('reprova Cache-Control para todos os caminhos', () => {
    const text = `${rendered}  Cache-Control: max-age=600\n`;
    expect(headersProblems(text, html)).toContain('Cache-Control não deve ser trocado em /*');
  });
});

describe('hash dos scripts do HTML', () => {
  it('ignora scripts com src e comentários', () => {
    const page = '<!-- <script>x()</script> --><script src="/a.js"></script><script>y()</script>';
    expect(inlineScriptHashes(page)).toEqual([sha256('y()')]);
  });

  it('dá o mesmo hash com fim de linha do Windows', () => {
    expect(inlineScriptHashes('<script>\r\na()\r\n</script>')).toEqual([sha256('\na()\n')]);
  });
});

describe('origem do Supabase', () => {
  it('local usa ws, nuvem usa wss', () => {
    expect(supabaseSources('http://127.0.0.1:54321')).toEqual({
      origin: 'http://127.0.0.1:54321',
      ws: 'ws://127.0.0.1:54321',
    });
    expect(supabaseSources('https://exemplo.supabase.co/rest/v1/')).toEqual({
      origin: 'https://exemplo.supabase.co',
      ws: 'wss://exemplo.supabase.co',
    });
  });
});
