import { describe, expect, it } from 'vitest';
import { centerSquare } from './avatar';
import { deviceLabel, newDevices, type AccessEvent } from './devices';

const NOW = Date.parse('2026-12-18T12:00:00Z');
const login = (id: string, browser: string, os: string, daysAgo: number): AccessEvent => ({
  id,
  kind: 'login',
  browser,
  os,
  created_at: new Date(NOW - daysAgo * 86_400_000).toISOString(),
});

describe('aviso de aparelho novo', () => {
  const here = { browser: 'Chrome', os: 'Windows' };
  const events = [
    login('1', 'Chrome', 'Windows', 30),
    login('2', 'Safari', 'iOS', 2),
    login('3', 'Safari', 'iOS', 1),
  ];

  it('avisa uma vez do tipo de aparelho que nunca tinha entrado', () => {
    expect(newDevices(events, here, [], NOW).map((e) => e.id)).toEqual(['2']);
  });

  it('não avisa do primeiro acesso, deste aparelho, do que já vi nem do antigo', () => {
    expect(newDevices([events[0]!], { browser: 'Firefox', os: 'Linux' }, [], NOW)).toEqual([]);
    expect(newDevices(events, { browser: 'Safari', os: 'iOS' }, [], NOW)).toEqual([]);
    expect(newDevices(events, here, ['2'], NOW)).toEqual([]);
    expect(newDevices([events[0]!, login('9', 'Edge', 'Windows', 20)], here, [], NOW)).toEqual([]);
  });

  it('nome do aparelho em português quando não dá para saber', () => {
    expect(deviceLabel({ browser: 'outro', os: 'outro' })).toBe(
      'Navegador não identificado · sistema não identificado',
    );
  });
});

describe('foto', () => {
  it('corta o quadrado do meio', () => {
    expect(centerSquare(400, 300)).toEqual({ x: 50, y: 0, side: 300 });
    expect(centerSquare(100, 301)).toEqual({ x: 0, y: 100, side: 100 });
  });
});
