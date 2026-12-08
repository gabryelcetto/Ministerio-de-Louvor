import { describe, expect, it } from 'vitest';
import { formatBytes } from '@/lib/audio/limits';
import { barPercent, formatPercent, parsePlanUsage } from './usage';

const resource = {
  used_bytes: 14 * 1024 * 1024,
  limit_bytes: 524288000,
  percent: 2.8,
  alert_percent: 85,
  alerting: false,
};

describe('parsePlanUsage', () => {
  it('lê os dois recursos da resposta do banco', () => {
    const usage = parsePlanUsage({
      database: resource,
      storage: { ...resource, used_bytes: 0, percent: 0, limit_bytes: 1073741824 },
    });
    expect(usage.database).toEqual({
      usedBytes: 14 * 1024 * 1024,
      limitBytes: 524288000,
      percent: 2.8,
      alertPercent: 85,
      alerting: false,
    });
    expect(usage.storage.usedBytes).toBe(0);
    expect(usage.storage.limitBytes).toBe(1073741824);
  });

  it('só marca alerta quando o banco diz que sim', () => {
    const usage = parsePlanUsage({
      database: { ...resource, percent: 90, alerting: true },
      storage: { ...resource, alerting: 'true' },
    });
    expect(usage.database.alerting).toBe(true);
    expect(usage.storage.alerting).toBe(false);
  });

  it.each([
    ['resposta vazia', null],
    ['lista no lugar do objeto', []],
    ['sem os áudios', { database: resource }],
    ['recurso que não é objeto', { database: resource, storage: 'x' }],
    ['limite zerado', { database: { ...resource, limit_bytes: 0 }, storage: resource }],
    ['limite ausente', { database: { ...resource, limit_bytes: undefined }, storage: resource }],
    ['uso nulo', { database: { ...resource, used_bytes: null }, storage: resource }],
    ['uso negativo', { database: { ...resource, used_bytes: -1 }, storage: resource }],
    [
      'porcentagem que não é número',
      { database: { ...resource, percent: 'abc' }, storage: resource },
    ],
    ['sem limiar', { database: resource, storage: { ...resource, alert_percent: undefined } }],
  ])('recusa %s', (_label, data) => {
    expect(() => parsePlanUsage(data)).toThrow(/usage_snapshot/);
  });
});

describe('formatPercent', () => {
  it.each([
    [0, '0%'],
    [2.8, '2,8%'],
    [85, '85%'],
    [84.96, '85%'],
    [101.3, '101,3%'],
    [1500, '1.500%'],
  ])('%s vira %s', (value, text) => {
    expect(formatPercent(value)).toBe(text);
  });
});

describe('barPercent', () => {
  it.each([
    [0, 1],
    [0.4, 1],
    [2.8, 2.8],
    [85, 85],
    [100, 100],
    [130, 100],
  ])('%s vira %s', (value, width) => {
    expect(barPercent(value)).toBe(width);
  });
});

describe('formatBytes nos tamanhos do plano', () => {
  it.each([
    [0, '0 B'],
    [14 * 1024 * 1024, '14 MB'],
    [9.5 * 1024 * 1024, '9,5 MB'],
    [524288000, '500 MB'],
    [800 * 1024 * 1024, '800 MB'],
    [1073741824, '1 GB'],
  ])('%s bytes vira %s', (bytes, text) => {
    expect(formatBytes(bytes)).toBe(text);
  });
});
