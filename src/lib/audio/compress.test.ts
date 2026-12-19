// Compressão antes do envio. Bytes inventados; o codificador do navegador é trocado por um de teste.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compressAudio, savedNote, sourceProblem, worthCompressing } from './compress';
import { MAX_AUDIO_BYTES } from './limits';
import { m4aBytes, SAMPLES_PER_FRAME } from './m4a';

const MB = 1024 * 1024;
const meta = (name: string, size: number, type = '') => ({ name, size, type });
const audioFile = (name: string, size: number, type: string) =>
  new File([new Uint8Array(size)], name, { type });
const supported = () => {
  vi.stubGlobal('AudioEncoder', class {});
  vi.stubGlobal('OfflineAudioContext', class {});
};

afterEach(() => vi.unstubAllGlobals());

describe('vale a pena diminuir?', () => {
  it('sem perdas, sim; com perdas, só quando a taxa é alta', () => {
    expect(worthCompressing(meta('a.wav', 40 * MB, 'audio/wav'), 240)).toBe(true);
    expect(worthCompressing(meta('a.flac', 20 * MB), 240)).toBe(true);
    expect(worthCompressing(meta('curto.wav', 500_000, 'audio/wav'), 3)).toBe(false);
    // 320 kbps durante 240 s ≈ 9,6 MB; 128 kbps ≈ 3,8 MB.
    expect(worthCompressing(meta('a.mp3', 9_600_000, 'audio/mpeg'), 240)).toBe(true);
    expect(worthCompressing(meta('a.mp3', 3_840_000, 'audio/mpeg'), 240)).toBe(false);
  });

  it('sem saber a duração, só o que passa do limite; grande demais para o celular, não', () => {
    expect(worthCompressing(meta('a.mp3', 5 * MB, 'audio/mpeg'), null)).toBe(false);
    expect(worthCompressing(meta('a.mp3', MAX_AUDIO_BYTES + 1, 'audio/mpeg'), null)).toBe(true);
    expect(worthCompressing(meta('a.wav', 301 * MB, 'audio/wav'), 600)).toBe(false);
  });
});

describe('o que impede o envio', () => {
  const big = meta('ensaio.wav', MAX_AUDIO_BYTES + MB, 'audio/wav');

  it('arquivo acima do limite passa se o aparelho consegue diminuir', () => {
    expect(sourceProblem(big)).not.toBeNull();
    supported();
    expect(sourceProblem(big)).toBeNull();
    expect(sourceProblem(meta('a.wav', 301 * MB, 'audio/wav'))).not.toBeNull();
    expect(sourceProblem(meta('foto.png', 1000, 'image/png'))).not.toBeNull();
    expect(sourceProblem(meta('vazio.wav', 0, 'audio/wav'))).not.toBeNull();
  });
});

describe('compressAudio', () => {
  const wav = () => audioFile('Voz guia.wav', 2 * MB, 'audio/wav');

  beforeEach(supported);

  it('troca pelo .m4a quando fica bem menor', async () => {
    const out = await compressAudio(wav(), 12, async () => new Uint8Array(200_000));
    expect(out.name).toBe('Voz guia.m4a');
    expect(out.type).toBe('audio/mp4');
    expect(out.size).toBe(200_000);
    expect(savedNote(2 * MB, out.size)).toContain('Arquivo diminuído');
    expect(savedNote(100, 100)).toBe('');
  });

  it('fica o original se o ganho é pequeno, se falha ou se o aparelho não consegue', async () => {
    const file = wav();
    expect(await compressAudio(file, 12, async () => new Uint8Array(1.9 * MB))).toBe(file);
    expect(await compressAudio(file, 12, async () => null)).toBe(file);
    expect(
      await compressAudio(file, 12, async () => {
        throw new Error('sem codec');
      }),
    ).toBe(file);
    vi.unstubAllGlobals();
    const encode = vi.fn(async () => new Uint8Array(10));
    expect(await compressAudio(file, 12, encode)).toBe(file);
    expect(encode).not.toHaveBeenCalled();
  });
});

describe('m4aBytes', () => {
  const text = (data: Uint8Array, at: number) => String.fromCharCode(...data.subarray(at, at + 4));
  const u32 = (data: Uint8Array, at: number) =>
    new DataView(data.buffer, data.byteOffset).getUint32(at);
  const find = (data: Uint8Array, name: string) => {
    for (let at = 0; at + 4 <= data.length; at += 1) if (text(data, at) === name) return at;
    throw new Error(`sem ${name}`);
  };

  it('índice antes do som, com o endereço e os tamanhos dos quadros', () => {
    const frames = [new Uint8Array([1, 2, 3]), new Uint8Array([4, 5])];
    const file = m4aBytes({
      frames,
      config: new Uint8Array([0x12, 0x10]),
      sampleRate: 44_100,
      channels: 2,
      bitrate: 160_000,
    });
    const boxes: string[] = [];
    for (let at = 0; at < file.length; at += u32(file, at)) boxes.push(text(file, at + 4));
    expect(boxes).toEqual(['ftyp', 'moov', 'mdat']);
    // stco: versão, quantidade e o endereço do primeiro byte de som.
    const offset = u32(file, find(file, 'stco') + 12);
    expect([...file.subarray(offset)]).toEqual([1, 2, 3, 4, 5]);
    const stsz = find(file, 'stsz');
    expect([u32(file, stsz + 12), u32(file, stsz + 16), u32(file, stsz + 20)]).toEqual([2, 3, 2]);
    // Duração no cabeçalho: quadros × 1024 amostras.
    expect(u32(file, find(file, 'mvhd') + 20)).toBe(2 * SAMPLES_PER_FRAME);
  });
});
