// Cabeçalhos de segurança: preenche o modelo public/_headers no build e confere o resultado.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Limite do Cloudflare para uma linha do _headers. */
const MAX_LINE = 2000;

/**
 * Hash CSP de cada script escrito dentro do HTML (os com `src` já são cobertos por 'self').
 * O navegador troca CRLF por LF antes de calcular, então o hash é feito sobre LF.
 *
 * @param {string} html
 * @returns {string[]}
 */
export function inlineScriptHashes(html) {
  const clean = html.replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?-->/g, '');
  const hashes = [];
  for (const [, attributes, body] of clean.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/\ssrc\s*=/i.test(attributes ?? '')) continue;
    const digest = createHash('sha256')
      .update(body ?? '', 'utf8')
      .digest('base64');
    hashes.push(`'sha256-${digest}'`);
  }
  return hashes;
}

/**
 * @param {string | undefined} supabaseUrl VITE_SUPABASE_URL
 * @returns {{ origin: string, ws: string }}
 */
export function supabaseSources(supabaseUrl) {
  if (!supabaseUrl) return { origin: '', ws: '' };
  const url = new URL(supabaseUrl);
  const scheme = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return { origin: url.origin, ws: `${scheme}//${url.host}` };
}

/**
 * Modelo → arquivo publicado (sem os comentários).
 *
 * @param {string} template
 * @param {{ supabaseUrl: string | undefined, html: string }} values
 * @returns {string}
 */
export function renderHeaders(template, { supabaseUrl, html }) {
  const { origin, ws } = supabaseSources(supabaseUrl);
  const hashes = inlineScriptHashes(html).join(' ');
  const lines = template
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '' && !line.trimStart().startsWith('#'))
    .map((line) => {
      const indent = /^\s*/.exec(line)?.[0] ?? '';
      const text = line
        .trim()
        .replaceAll('__SUPABASE_ORIGIN__', origin)
        .replaceAll('__SUPABASE_WS__', ws)
        .replaceAll('__SCRIPT_HASHES__', hashes)
        .replace(/ {2,}/g, ' ')
        .replace(/ ;/g, ';');
      return indent + text;
    });
  return `${lines.join('\n')}\n`;
}

/**
 * Cabeçalhos do bloco `/*`, com o nome em minúsculas.
 *
 * @param {string} text conteúdo de um _headers
 * @returns {Map<string, string>}
 */
export function headersForAllPaths(text) {
  const headers = new Map();
  let inside = false;
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      inside = line.trim() === '/*';
      continue;
    }
    const colon = line.indexOf(':');
    if (inside && colon > 0) {
      headers.set(line.slice(0, colon).trim().toLowerCase(), line.slice(colon + 1).trim());
    }
  }
  return headers;
}

/** @param {string} policy */
function directives(policy) {
  return new Map(
    policy
      .split(';')
      .map((part) => part.trim().split(/\s+/))
      .filter(([name]) => name)
      .map(([name, ...values]) => [name ?? '', values.join(' ')]),
  );
}

/**
 * O que falta ou está errado num _headers pronto para publicar. Vazio = tudo certo.
 *
 * @param {string} text conteúdo do dist/_headers
 * @param {string} html conteúdo do dist/index.html
 * @returns {string[]}
 */
export function headersProblems(text, html) {
  /** @type {string[]} */
  const problems = [];
  const headers = headersForAllPaths(text);
  const expect = (/** @type {string} */ name, /** @type {string} */ value) => {
    const found = headers.get(name.toLowerCase());
    if (found !== value) problems.push(`${name}: esperado "${value}", veio "${found ?? 'nada'}"`);
  };
  expect('X-Content-Type-Options', 'nosniff');
  expect('X-Frame-Options', 'DENY');
  expect('Referrer-Policy', 'strict-origin-when-cross-origin');
  expect('Strict-Transport-Security', 'max-age=31536000');

  const permissions = headers.get('permissions-policy') ?? '';
  for (const feature of ['microphone=(self)', 'camera=()', 'geolocation=()', 'payment=()']) {
    if (!permissions.includes(feature)) problems.push(`Permissions-Policy sem ${feature}`);
  }

  const policy =
    headers.get('content-security-policy') ?? headers.get('content-security-policy-report-only');
  if (!policy) {
    problems.push('Sem Content-Security-Policy (nem Report-Only)');
  } else {
    const found = directives(policy);
    for (const [name, value] of [
      ['default-src', "'self'"],
      ['frame-ancestors', "'none'"],
      ['base-uri', "'self'"],
      ['form-action', "'self'"],
      ['object-src', "'none'"],
    ]) {
      if (found.get(name ?? '') !== value) problems.push(`CSP: ${name} deveria ser ${value}`);
    }
    const script = found.get('script-src') ?? '';
    if (/'unsafe-(inline|eval)'|\*/.test(script)) problems.push('CSP: script-src liberado demais');
    for (const hash of inlineScriptHashes(html)) {
      if (!script.includes(hash)) problems.push(`CSP: falta o hash ${hash} do index.html`);
    }
  }

  if (headers.has('cache-control')) problems.push('Cache-Control não deve ser trocado em /*');
  if (/__[A-Z_]+__/.test(text)) problems.push('Sobrou um marcador __…__ sem preencher');
  if (text.split(/\r?\n/).some((line) => line.length > MAX_LINE)) {
    problems.push(`Linha com mais de ${MAX_LINE} caracteres`);
  }
  return problems;
}

/**
 * Plugin do Vite: preenche dist/_headers depois que o build escreve os arquivos.
 *
 * @returns {import('vite').Plugin}
 */
export function securityHeaders() {
  let outDir = '';
  /** @type {string | undefined} */
  let supabaseUrl;
  return {
    name: 'security-headers',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
      supabaseUrl = config.env.VITE_SUPABASE_URL || undefined;
    },
    writeBundle: {
      order: 'post',
      handler() {
        const file = resolve(outDir, '_headers');
        if (!existsSync(file)) this.error('public/_headers não foi encontrado.');
        if (!supabaseUrl) {
          this.warn('Sem VITE_SUPABASE_URL: a CSP saiu sem a origem do Supabase.');
        }
        const html = readFileSync(resolve(outDir, 'index.html'), 'utf8');
        writeFileSync(file, renderHeaders(readFileSync(file, 'utf8'), { supabaseUrl, html }));
      },
    },
  };
}
