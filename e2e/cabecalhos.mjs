// Cabeçalhos de segurança e CSP no build de PRODUÇÃO, servido pelo `wrangler dev` (o mesmo
// servidor de arquivos do Cloudflare, que aplica o _headers). Sai com erro em qualquer violação.
// A CSP está em Report-Only: nada é bloqueado, então cada violação precisa virar falha aqui.
// Uso: BASE=http://127.0.0.1:8788 DEMO_PASSWORD=... API_URL=... SERVICE_ROLE_KEY=... \
//      node e2e/cabecalhos.mjs
import { chromium } from 'playwright';
import { markToursSeen } from './tours.mjs';
import { makeWav } from './wav.mjs';

const BASE = process.env.BASE ?? 'http://127.0.0.1:8788';
const API_URL = process.env.API_URL ?? 'http://127.0.0.1:54321';
const PASSWORD = process.env.DEMO_PASSWORD;
// Música sem áudio nos outros roteiros (o limite é de 3 áudios de referência por música).
const SONG = '00000000-0000-4000-8000-000000000003';
const REHEARSAL = '10000000-0000-4000-8000-000000000001';
const CACHE = 'public, max-age=0, must-revalidate';

let failures = 0;
const violations = [];

async function check(label, fn) {
  const before = violations.length;
  let detail = '';
  let ok = true;
  try {
    detail = (await fn()) ?? '';
  } catch (e) {
    ok = false;
    detail = e.message.split('\n')[0];
  }
  const found = violations.slice(before);
  if (found.length > 0) {
    ok = false;
    detail += ` | CSP: ${[...new Set(found)].join(' || ')}`;
  }
  if (!ok) failures++;
  console.log(`${ok ? '✅' : '❌'} ${label}${detail ? ` — ${detail}` : ''}`);
}

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

// --- 1. Cabeçalhos, cache e fallback da SPA -------------------------------------------------
for (const path of ['/', '/escalas', '/sw.js', '/manifest.webmanifest']) {
  await check(`Cabeçalhos em ${path}`, async () => {
    const res = await fetch(`${BASE}${path}`);
    assert(res.status === 200, `status ${res.status}`);
    const header = (name) => res.headers.get(name) ?? '';
    assert(header('x-content-type-options') === 'nosniff', 'sem nosniff');
    assert(header('x-frame-options') === 'DENY', 'sem X-Frame-Options');
    assert(header('referrer-policy') === 'strict-origin-when-cross-origin', 'sem Referrer-Policy');
    assert(header('strict-transport-security') === 'max-age=31536000', 'HSTS diferente');
    assert(header('permissions-policy').includes('microphone=(self)'), 'sem Permissions-Policy');
    const csp = header('content-security-policy-report-only');
    assert(csp.includes(`connect-src 'self' ${API_URL}`), `CSP sem a origem do Supabase: ${csp}`);
    assert(header('cache-control') === CACHE, `Cache-Control: ${header('cache-control')}`);
    if (path === '/escalas') {
      assert(header('content-type').startsWith('text/html'), 'fallback da SPA não devolveu HTML');
    }
  });
}

// --- 2. O app usando a política -------------------------------------------------------------
await markToursSeen();

const browser = await chromium.launch({
  args: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    '--autoplay-policy=no-user-gesture-required',
  ],
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  locale: 'pt-BR',
  timezoneId: 'America/Sao_Paulo',
  permissions: ['microphone'],
});
await context.exposeBinding('__violacao', (_source, text) => violations.push(text));
await context.addInitScript(() => {
  document.addEventListener('securitypolicyviolation', (e) => {
    window.__violacao(
      `${e.violatedDirective} recusaria ${e.blockedURI || '(no próprio documento)'}`,
    );
  });
  try {
    if (!localStorage.getItem('louvor.theme')) localStorage.setItem('louvor.theme', 'system');
  } catch {
    // armazenamento indisponível
  }
});
const page = await context.newPage();
page.on('console', (message) => {
  const text = message.text();
  // Em Report-Only o navegador avisa que ignora frame-ancestors: não é violação (o
  // X-Frame-Options já impede o enquadramento).
  if (/frame-ancestors.*ignored/i.test(text)) return;
  if (/Content[ -]Security[ -]Policy|Permissions-Policy|Unrecognized feature/i.test(text)) {
    violations.push(`console: ${text.slice(0, 300)}`);
  }
});
page.on('pageerror', (e) => violations.push(`pageerror: ${e.message}`));

const settle = () => page.waitForLoadState('networkidle');
const open = async (path) => {
  await page.goto(`${BASE}${path}`);
  await settle();
};
const nameDialog = () => page.getByRole('dialog', { name: 'Dê um nome a este áudio' });
const skipNaming = async () => {
  await nameDialog().waitFor({ timeout: 30000 });
  await nameDialog().getByRole('button', { name: 'Agora não' }).click();
  await nameDialog().waitFor({ state: 'hidden' });
};

await check('Login', async () => {
  await open('/login');
  await page.getByLabel('E-mail').fill('admin@demo.local');
  await page.getByLabel('Senha').fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 });
  await settle();
});

// Controle: sem isto, "nenhuma violação" poderia ser só o detector sem funcionar.
await check('O detector enxerga uma violação provocada', async () => {
  const before = violations.length;
  await page.evaluate(() => {
    const image = document.createElement('img');
    image.src = 'https://exemplo.invalid/pixel.png';
    document.body.appendChild(image);
  });
  await page.waitForTimeout(1000);
  const seen = violations.splice(before);
  assert(
    seen.some((v) => v.startsWith('img-src')),
    `nada detectado (${seen.join(' | ')})`,
  );
});

await check('Telas principais', async () => {
  const paths = [
    '/',
    '/escalas',
    `/escalas/${REHEARSAL}`,
    '/agenda',
    '/repertorio',
    '/comunicados',
    '/notificacoes',
    '/integrantes',
    '/mais',
    '/configuracoes',
    '/privacidade',
  ];
  for (const path of paths) {
    await open(path);
    // A política de privacidade (tela pública) não tem <main>: vale o título.
    await page
      .locator('main, h1')
      .first()
      .waitFor()
      .catch(() => {
        throw new Error(`${path} não carregou`);
      });
  }
  return `${paths.length} telas`;
});

await check('Áudio de referência: enviar, tocar com SoundTouch e compartilhar', async () => {
  await open(`/repertorio/${SONG}?aba=ouvir`);
  await page.getByLabel('Arquivo de áudio de referência').setInputFiles({
    name: 'referencia-ficticia.wav',
    mimeType: 'audio/wav',
    buffer: makeWav({ seconds: 6 }),
  });
  await skipNaming();
  const player = page.getByTestId('audio-player').first();
  await player.getByRole('button', { name: /^Tocar/ }).click();
  await page.waitForFunction(
    () => (document.querySelector('[data-testid="audio-player"] audio')?.currentTime ?? 0) > 0.3,
    undefined,
    { timeout: 15000 },
  );
  const engine = await player.getAttribute('data-engine');
  assert(engine === 'soundtouch', `motor: ${engine}`);
  await player.getByRole('button', { name: /^Pausar/ }).click();
  await page
    .getByRole('button', { name: /Compartilhar/ })
    .first()
    .click();
  await page.waitForTimeout(1500);
});

await check('Gravação de ensaio: gravar e enviar', async () => {
  await open(`/escalas/${REHEARSAL}`);
  await page.getByRole('button', { name: 'Gravar ensaio' }).click();
  await page.getByTestId('cronometro').waitFor();
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: 'Parar' }).click();
  const pending = page.getByRole('list', { name: 'Gravações não enviadas' });
  await pending.getByRole('button', { name: 'Enviar' }).click();
  await skipNaming();
  await page.waitForTimeout(1000);
});

await check('Service worker: controla a página, com os mesmos cabeçalhos', async () => {
  await open('/');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  const response = await page.reload();
  await settle();
  assert(response.fromServiceWorker(), 'a navegação não veio do service worker');
  const headers = await response.allHeaders();
  assert(headers['content-security-policy-report-only'], 'resposta guardada sem a CSP');
});

await check('Service worker: o app abre sem internet', async () => {
  await context.setOffline(true);
  try {
    await page.reload();
    await page.locator('main').first().waitFor({ timeout: 15000 });
  } finally {
    await context.setOffline(false);
  }
});

await check('Manifest do app instalável', async () => {
  const cdp = await context.newCDPSession(page);
  const manifest = await cdp.send('Page.getAppManifest');
  assert(manifest.errors.length === 0, JSON.stringify(manifest.errors));
  assert(JSON.parse(manifest.data).start_url === '/', 'manifest não carregou');
});

await browser.close();
console.log(failures === 0 ? 'Cabeçalhos e CSP: tudo certo.' : `${failures} falha(s).`);
process.exit(failures === 0 ? 0 : 1);
