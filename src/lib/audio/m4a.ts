/**
 * Junta quadros AAC (os que o `AudioEncoder` do navegador entrega) num arquivo .m4a: só o mínimo
 * do formato MP4 para uma faixa de áudio. Com o índice no começo, o player sabe a duração e anda
 * pela música sem baixar tudo. TypeScript puro.
 */

/** Cada quadro AAC-LC tem 1024 amostras. */
export const SAMPLES_PER_FRAME = 1024;

export interface AacTrack {
  frames: Uint8Array[];
  /** AudioSpecificConfig (vem em `metadata.decoderConfig.description`). */
  config: Uint8Array;
  sampleRate: number;
  channels: number;
  bitrate: number;
}

const bytes = (...values: number[]) => new Uint8Array(values);
const u16 = (v: number) => bytes((v >>> 8) & 255, v & 255);
const u32 = (v: number) => bytes((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
const ascii = (text: string) => new TextEncoder().encode(text);
const zeros = (n: number) => new Uint8Array(n);

function concat(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const box = (type: string, ...body: Uint8Array[]) => {
  const content = concat(body);
  return concat([u32(content.length + 8), ascii(type), content]);
};
/** Caixa com versão e marcas (o "full box" do formato). */
const full = (type: string, flags: number, ...body: Uint8Array[]) => box(type, u32(flags), ...body);
/** Descritor do MPEG-4 (tamanhos aqui cabem em um byte). */
const descriptor = (tag: number, ...body: Uint8Array[]) => {
  const content = concat(body);
  return concat([bytes(tag, content.length), content]);
};

const MATRIX = concat([u32(0x10000), zeros(12), u32(0x10000), zeros(12), u32(0x40000000)]);

function movie(track: AacTrack, offset: number): Uint8Array {
  const { frames, config, sampleRate, channels, bitrate } = track;
  const duration = frames.length * SAMPLES_PER_FRAME;
  const esds = full(
    'esds',
    0,
    descriptor(
      0x03,
      u16(0),
      bytes(0),
      descriptor(
        0x04,
        // MPEG-4 áudio, fluxo de áudio, tamanho do buffer (3 bytes), taxa máxima e média.
        bytes(0x40, 0x15, 0, 0, 0),
        u32(bitrate),
        u32(bitrate),
        descriptor(0x05, config),
      ),
      descriptor(0x06, bytes(0x02)),
    ),
  );
  const mp4a = box(
    'mp4a',
    zeros(6),
    u16(1),
    zeros(8),
    u16(channels),
    u16(16),
    zeros(4),
    u16(sampleRate & 0xffff),
    u16(0),
    esds,
  );
  const table = box(
    'stbl',
    full('stsd', 0, u32(1), mp4a),
    full('stts', 0, u32(1), u32(frames.length), u32(SAMPLES_PER_FRAME)),
    full('stsc', 0, u32(1), u32(1), u32(frames.length), u32(1)),
    full('stsz', 0, u32(0), u32(frames.length), ...frames.map((f) => u32(f.length))),
    full('stco', 0, u32(1), u32(offset)),
  );
  return box(
    'moov',
    full(
      'mvhd',
      0,
      u32(0),
      u32(0),
      u32(sampleRate),
      u32(duration),
      u32(0x10000),
      u16(0x100),
      zeros(10),
      MATRIX,
      zeros(24),
      u32(2),
    ),
    box(
      'trak',
      full(
        'tkhd',
        7,
        u32(0),
        u32(0),
        u32(1),
        u32(0),
        u32(duration),
        zeros(8),
        u16(0),
        u16(0),
        u16(0x100),
        u16(0),
        MATRIX,
        u32(0),
        u32(0),
      ),
      box(
        'mdia',
        // 0x55C4 = idioma "und".
        full('mdhd', 0, u32(0), u32(0), u32(sampleRate), u32(duration), u16(0x55c4), u16(0)),
        full('hdlr', 0, u32(0), ascii('soun'), zeros(12), ascii('audio\0')),
        box(
          'minf',
          full('smhd', 0, zeros(4)),
          box('dinf', full('dref', 0, u32(1), full('url ', 1))),
          table,
        ),
      ),
    ),
  );
}

/** O arquivo .m4a completo. */
export function m4aBytes(track: AacTrack): Uint8Array<ArrayBuffer> {
  const type = box('ftyp', ascii('M4A '), u32(0), ascii('M4A '), ascii('mp42'), ascii('isom'));
  // O índice tem o mesmo tamanho seja qual for o endereço: mede primeiro, depois grava.
  const offset = type.length + movie(track, 0).length + 8;
  return concat([type, movie(track, offset), box('mdat', ...track.frames)]);
}
