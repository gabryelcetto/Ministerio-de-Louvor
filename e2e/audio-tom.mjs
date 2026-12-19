// Prova de que o tom do áudio muda DE VERDADE no navegador, pelo mesmo caminho do app:
// SongAudioBar → useAudioEngine.toggle → audio.play() + ensureEngine → SoundTouch no AudioWorklet.
// Toca um seno de 440 Hz gerado na hora (nenhuma música) e mede a frequência que SAI do Web Audio.
// Não usa banco nem rede.
// Uso: node e2e/audio-tom.mjs            (precisa do pacote `playwright` e do Chromium)
//      PLAYWRIGHT=<caminho>/playwright/index.mjs CANAL=msedge node e2e/audio-tom.mjs
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright');

const TOM = 440;
const TOLERANCIA = 0.03;
const esperado = (semitons) => TOM * 2 ** (semitons / 12);

/** A tela do teste: só a barra de áudio do app, com o contexto que a tela da música daria. */
const HARNESS = `
import { createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { SongAudioBar } from '/src/features/audio/components/song-audio-bar.tsx';
import { SongAudioContext } from '/src/features/audio/song-audio.ts';

function seno(hz, seconds, rate = 44100) {
  const samples = seconds * rate;
  const view = new DataView(new ArrayBuffer(44 + samples * 2));
  const text = (at, s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + samples * 2, true); text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data');
  view.setUint32(40, samples * 2, true);
  for (let i = 0; i < samples; i++)
    view.setInt16(44 + i * 2, Math.sin((2 * Math.PI * hz * i) / rate) * 9000, true);
  return URL.createObjectURL(new Blob([view.buffer], { type: 'audio/wav' }));
}

const url = seno(${TOM}, 5);

function App() {
  const [pitch, setPitch] = useState(0);
  window.setPitch = setPitch;
  const selected = { id: 'seno', url, label: 'Seno', durationSeconds: 5 };
  return h(SongAudioContext.Provider,
    { value: { references: [selected], selected, speed: 1, pitch, reportEngine: () => {} } },
    h(SongAudioBar));
}
createRoot(document.getElementById('root')).render(h(App));
`;

/** Ouve o que chega na saída: toda ligação ao destino passa também por um AnalyserNode. */
function espiarSaida() {
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (destino, ...resto) {
    if (destino instanceof AudioDestinationNode) {
      const analyser = this.context.createAnalyser();
      analyser.fftSize = 32768;
      analyser.smoothingTimeConstant = 0;
      connect.call(this, analyser);
      window.__saida = analyser;
    }
    return connect.call(this, destino, ...resto);
  };
}

/** Pico do espectro, com interpolação parabólica entre as raias. */
function frequencia() {
  const analyser = window.__saida;
  if (!analyser) return null;
  const db = new Float32Array(analyser.frequencyBinCount);
  analyser.getFloatFrequencyData(db);
  let pico = 1;
  for (let i = 2; i < db.length - 1; i++) if (db[i] > db[pico]) pico = i;
  if (!Number.isFinite(db[pico]) || db[pico] < -70) return 0;
  const [a, b, c] = [db[pico - 1], db[pico], db[pico + 1]];
  const ajuste = (0.5 * (a - c)) / (a - 2 * b + c || 1);
  return ((pico + ajuste) * analyser.context.sampleRate) / analyser.fftSize;
}

const server = await createServer({
  configFile: 'vite.config.ts',
  logLevel: 'error',
  // Cache próprio: no CI o `npm run dev` do app está rodando ao mesmo tempo.
  cacheDir: 'node_modules/.vite-audio-tom',
  server: { port: 5197, strictPort: true },
  plugins: [
    {
      name: 'audio-tom-harness',
      resolveId: (id) => (id === '/@audio-tom.js' ? '\0audio-tom.js' : null),
      load: (id) => (id === '\0audio-tom.js' ? HARNESS : null),
      configureServer(dev) {
        dev.middlewares.use('/__audio-tom', async (_req, res) => {
          res.setHeader('Content-Type', 'text/html');
          // transformIndexHtml põe o preâmbulo do plugin do React.
          res.end(
            await dev.transformIndexHtml(
              '/__audio-tom',
              '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div>' +
                '<script type="module" src="/@audio-tom.js"></script></body></html>',
            ),
          );
        });
      },
    },
  ],
  define: {
    'import.meta.env.VITE_SUPABASE_URL': '"https://exemplo.supabase.co"',
    'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': '"sb_publishable_teste"',
  },
});
await server.listen();

const browser = await chromium.launch(process.env.CANAL ? { channel: process.env.CANAL } : {});
let falhas = 0;
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  const erros = [];
  page.on('pageerror', (e) => erros.push(e.message));
  await page.addInitScript(espiarSaida);
  await page.goto('http://localhost:5197/__audio-tom');
  await page.getByRole('button', { name: 'Tocar Seno' }).click();
  await page.locator('[data-engine="soundtouch"]').waitFor({ timeout: 10000 });
  await page.locator('audio').evaluate((audio) => (audio.loop = true));

  const medir = async (nome, semitons) => {
    await page.evaluate((p) => window.setPitch(p), semitons);
    // A janela do analisador tem ~0,7 s: espera o tom novo ocupar a janela inteira.
    await page.waitForTimeout(1300);
    const hz = await page.evaluate(frequencia);
    const certo =
      hz !== null && Math.abs(hz - esperado(semitons)) <= esperado(semitons) * TOLERANCIA;
    if (!certo) falhas++;
    console.log(
      `${certo ? 'ok ' : 'FALHOU'} ${nome}: ${hz?.toFixed(1)} Hz (esperado ${esperado(semitons).toFixed(1)})`,
    );
  };

  await medir('tom original', 0);
  await medir('+2 durante a reprodução', 2);
  await medir('-2 durante a reprodução', -2);
  await medir('volta ao 0', 0);
  // Tom escolhido ANTES do primeiro play, e play/pausa/play rápidos (o motor liga uma vez só).
  await page.reload();
  await page.evaluate(() => window.setPitch(2));
  const botao = page.locator('button[class*="rounded-full"]').nth(1);
  await botao.dblclick();
  await botao.click();
  await page.locator('[data-engine="soundtouch"]').waitFor({ timeout: 10000 });
  await page.locator('audio').evaluate((audio) => {
    audio.loop = true;
    if (audio.paused) void audio.play();
  });
  await medir('+2 escolhido antes do play, com toque duplo', 2);
  assert.deepEqual(erros, []);
} finally {
  await browser.close();
  await server.close();
}
if (falhas) {
  console.error(`${falhas} medição(ões) fora do esperado.`);
  process.exit(1);
}
console.log('O tom do áudio muda como pedido.');
