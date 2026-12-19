import { describe, expect, it } from 'vitest';
import { nameWords, suggestSong } from './batch';
import { audioFileProblem, MAX_AUDIO_BYTES } from './limits';

const SONGS = [
  { id: 'a', title: 'Canção de Teste' },
  { id: 'b', title: 'Manhã Inventada' },
  { id: 'c', title: 'Canção de Teste na Manhã' },
];

describe('sugestão pelo nome do arquivo', () => {
  it('ignora extensão, números, traços e ruído', () => {
    expect(nameWords('02 - manha_inventada (ensaio 2026).m4a')).toEqual(['manha', 'inventada']);
  });

  it('acha pelo título sem acento; o título mais específico ganha', () => {
    expect(suggestSong('01-manha-inventada.mp3', SONGS)).toBe('b');
    expect(suggestSong('playback cancao de teste.mp3', SONGS)).toBe('a');
    expect(suggestSong('cancao de teste na manha.wav', SONGS)).toBe('c');
  });

  it('nome que não diz nada não sugere', () => {
    expect(suggestSong('PTT-20260101-WA0001.opus', SONGS)).toBeNull();
    expect(suggestSong('outra coisa.mp3', [{ id: 'x', title: '123' }])).toBeNull();
  });

  it('45 MB por arquivo, com mensagem clara', () => {
    const file = { name: 'a.mp3', type: 'audio/mpeg', size: MAX_AUDIO_BYTES + 1024 * 1024 };
    expect(audioFileProblem(file)).toBe(
      'O arquivo tem 46 MB; o limite é 45 MB. Diminua a qualidade ou corte o áudio.',
    );
  });
});
