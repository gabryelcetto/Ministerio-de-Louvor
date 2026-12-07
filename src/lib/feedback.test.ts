import { describe, expect, it } from 'vitest';
import {
  BODY_MAX,
  buildContext,
  clearDraft,
  contextRows,
  describeBrowser,
  draftKey,
  EMPTY_DRAFT,
  FEEDBACK_KINDS,
  FEEDBACK_STATUSES,
  KIND_LABEL,
  lastPage,
  normalizePhone,
  readDraft,
  rememberPage,
  saveDraft,
  STATUS_LABEL,
  validateFeedback,
  whatsappLink,
} from './feedback';
import { friendlyError } from './errors';
import { MESSAGES } from './messages';

function memory() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

const broken = {
  getItem: () => {
    throw new Error('bloqueado');
  },
  setItem: () => {
    throw new Error('cheio');
  },
  removeItem: () => {
    throw new Error('bloqueado');
  },
};

describe('rótulos', () => {
  it('tipos e situações em português', () => {
    expect(FEEDBACK_KINDS.map((k) => KIND_LABEL[k])).toEqual(['Problema', 'Ideia', 'Dúvida']);
    expect(FEEDBACK_STATUSES.map((s) => STATUS_LABEL[s])).toEqual([
      'Nova',
      'Em análise',
      'Planejada',
      'Concluída',
      'Não será feita',
    ]);
  });
});

describe('validação da mensagem', () => {
  it('exige o tipo', () => {
    expect(validateFeedback(null, 'texto bom')).toBe(MESSAGES.feedbackChooseKind);
    expect(validateFeedback('elogio' as never, 'texto bom')).toBe(MESSAGES.feedbackChooseKind);
  });

  it('de 3 a 2000 caracteres, sem contar os espaços das pontas', () => {
    expect(validateFeedback('bug', '  ab  ')).toBe(MESSAGES.feedbackTooShort);
    expect(validateFeedback('bug', 'abc')).toBeNull();
    expect(validateFeedback('idea', 'a'.repeat(BODY_MAX))).toBeNull();
    expect(validateFeedback('idea', ` ${'a'.repeat(BODY_MAX)} `)).toBeNull();
    expect(validateFeedback('question', 'a'.repeat(BODY_MAX + 1))).toBe(MESSAGES.feedbackTooLong);
    expect(BODY_MAX).toBe(2000);
  });

  it('o limite diário do banco vira a mensagem do app', () => {
    const error = { code: 'P0001', message: 'x', details: 'feedback_daily_limit' };
    expect(friendlyError(error)).toBe(MESSAGES.feedbackDailyLimit);
  });
});

describe('WhatsApp', () => {
  it('guarda só os dígitos e aceita de 10 a 13', () => {
    expect(normalizePhone('(00) 90000-0000')).toBe('00900000000');
    expect(normalizePhone('+55 00 9.0000-0000')).toBe('5500900000000');
    expect(normalizePhone('0090000000')).toBe('0090000000');
    expect(normalizePhone('009000000')).toBeNull();
    expect(normalizePhone('00900000000000')).toBeNull();
    expect(normalizePhone('00 9000a-0000')).toBeNull();
    expect(normalizePhone('x0090000000')).toBeNull();
    expect(normalizePhone('')).toBeNull();
  });

  it('coloca o 55 quando falta e codifica a mensagem', () => {
    const link = whatsappLink('(00) 90000-0000', ' Isa & Ana ', 'Louvor ADVOP')!;
    expect(link).toBe(
      `https://wa.me/5500900000000?text=${encodeURIComponent(
        'Olá! Aqui é Isa & Ana. Estou falando pelo app Louvor ADVOP.',
      )}`,
    );
    expect(link).not.toContain(' ');
    expect(whatsappLink('0090000000', 'Isa', 'App')).toContain('wa.me/550090000000?');
    // Já com o código do país (12 ou 13 dígitos): não repete.
    expect(whatsappLink('550090000000', 'Isa', 'App')).toContain('wa.me/550090000000?');
    expect(whatsappLink('5500900000000', 'Isa', 'App')).toContain('wa.me/5500900000000?');
  });

  it('sem nome, cumprimenta sem o nome; número inválido não vira link', () => {
    expect(decodeURIComponent(whatsappLink('00900000000', '  ', 'App')!)).toContain(
      '?text=Olá! Estou falando pelo app App.',
    );
    expect(whatsappLink('123', 'Isa', 'App')).toBeNull();
  });
});

describe('informações do aparelho', () => {
  it.each([
    [
      'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
      0,
      'Chrome 140 no Android',
    ],
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      5,
      'Safari 18 no iPhone',
    ],
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/139.0 Mobile/15E148 Safari/604.1',
      5,
      'Chrome 139 no iPhone',
    ],
    [
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
      5,
      'Safari 17 no iPad',
    ],
    [
      'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/130.0 Mobile Safari/605.1.15',
      0,
      'Firefox 130 no iPad',
    ],
    [
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
      0,
      'Chrome 140 no Mac',
    ],
    [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0',
      0,
      'Edge 140 no Windows',
    ],
    [
      'Mozilla/5.0 (Linux; Android 13; SM-A135M) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36',
      0,
      'Samsung Internet 27 no Android',
    ],
    [
      'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36 OPR/112.0',
      0,
      'Opera 112 no Windows',
    ],
    [
      'Mozilla/5.0 (X11; Linux x86_64; rv:141.0) Gecko/20100101 Firefox/141.0',
      0,
      'Firefox 141 no Linux',
    ],
    ['curl/8.0', 0, 'Outro navegador'],
  ])('resume %s', (userAgent, touch, expected) => {
    expect(describeBrowser(userAgent, touch)).toBe(expected);
  });

  it('sem informar o toque, um Mac é um Mac', () => {
    expect(describeBrowser('(Macintosh)')).toBe('Outro navegador no Mac');
    expect(describeBrowser('(Macintosh)', 1)).toBe('Outro navegador no Mac');
  });

  const input = {
    page: '/repertorio',
    version: '0.1.0',
    userAgent: 'curl',
    themePref: 'system' as const,
    theme: 'dark' as const,
    online: true,
  };

  it('monta o que será enviado', () => {
    expect(buildContext(input)).toEqual({
      page: '/repertorio',
      app_version: '0.1.0',
      browser: 'Outro navegador',
      theme: 'escuro (automático)',
      online: true,
    });
    expect(buildContext({ ...input, themePref: 'light', theme: 'light' }).theme).toBe('claro');
    expect(buildContext({ ...input, themePref: 'dark' }).theme).toBe('escuro');
  });

  it('linhas legíveis, na ordem; ignora o que não conhece', () => {
    expect(contextRows(buildContext(input))).toEqual([
      { label: 'Página', value: '/repertorio' },
      { label: 'Versão do app', value: '0.1.0' },
      { label: 'Navegador', value: 'Outro navegador' },
      { label: 'Tema', value: 'escuro (automático)' },
      { label: 'Internet', value: 'conectado' },
    ]);
    expect(contextRows({ online: false, page: '', browser: 3, outro: 'x' })).toEqual([
      { label: 'Internet', value: 'sem conexão' },
    ]);
    expect(contextRows(null)).toEqual([]);
    expect(contextRows('texto')).toEqual([]);
  });
});

describe('rascunho no aparelho', () => {
  const draft = { kind: 'idea' as const, body: 'Uma ideia', includeContext: false };

  it('salva por pessoa, lê de volta e apaga', () => {
    const storage = memory();
    saveDraft('ana', draft, storage);
    expect([...storage.data.keys()]).toEqual([draftKey('ana')]);
    expect(draftKey('ana')).toBe('louvor.fale-rascunho.ana');
    expect(readDraft('ana', storage)).toEqual(draft);
    expect(readDraft('bia', storage)).toEqual(EMPTY_DRAFT);
    clearDraft('ana', storage);
    expect(storage.data.size).toBe(0);
  });

  it('formulário em branco não fica guardado; qualquer mudança fica', () => {
    const storage = memory();
    saveDraft('ana', EMPTY_DRAFT, storage);
    expect(storage.data.size).toBe(0);
    for (const change of [{ kind: 'bug' as const }, { body: 'a' }, { includeContext: false }]) {
      storage.data.clear();
      saveDraft('ana', { ...EMPTY_DRAFT, ...change }, storage);
      expect(storage.data.size).toBe(1);
    }
    expect(EMPTY_DRAFT).toEqual({ kind: null, body: '', includeContext: true });
  });

  it('conserta rascunho estragado e corta texto grande demais', () => {
    const storage = memory();
    storage.setItem(draftKey('ana'), '{não é json');
    expect(readDraft('ana', storage)).toEqual(EMPTY_DRAFT);
    storage.setItem(draftKey('ana'), '{"kind":"x","body":7}');
    expect(readDraft('ana', storage)).toEqual(EMPTY_DRAFT);
    storage.setItem(draftKey('ana'), JSON.stringify({ body: 'a'.repeat(BODY_MAX + 5) }));
    expect(readDraft('ana', storage).body).toHaveLength(BODY_MAX);
  });

  it('sem armazenamento, não quebra', () => {
    expect(readDraft('ana', null)).toEqual(EMPTY_DRAFT);
    expect(readDraft('ana', broken)).toEqual(EMPTY_DRAFT);
    expect(() => saveDraft('ana', draft, broken)).not.toThrow();
    expect(() => saveDraft('ana', draft, null)).not.toThrow();
    expect(() => rememberPage('/agenda', broken)).not.toThrow();
    expect(() => rememberPage('/agenda', null)).not.toThrow();
    expect(lastPage(broken)).toBeNull();
    expect(lastPage(null)).toBeNull();
  });

  it('lembra a última página fora do atendimento', () => {
    const storage = memory();
    expect(lastPage(storage)).toBeNull();
    rememberPage('/repertorio/1', storage);
    for (const path of ['/mais', '/ajuda', '/fale-com-a-gente', '/fale-com-a-gente/caixa'])
      rememberPage(path, storage);
    expect(lastPage(storage)).toBe('/repertorio/1');
    rememberPage('/mais-usadas', storage);
    expect(lastPage(storage)).toBe('/mais-usadas');
  });

  it('usa o armazenamento do navegador quando não recebe outro', () => {
    const local = memory();
    const tab = memory();
    const globals = globalThis as unknown as Record<string, unknown>;
    const before = [globals.localStorage, globals.sessionStorage];
    Object.defineProperty(globalThis, 'localStorage', { value: local, configurable: true });
    Object.defineProperty(globalThis, 'sessionStorage', { value: tab, configurable: true });
    try {
      saveDraft('ana', draft);
      expect(readDraft('ana')).toEqual(draft);
      clearDraft('ana');
      expect(local.data.size).toBe(0);
      rememberPage('/agenda');
      expect(lastPage()).toBe('/agenda');
      expect(tab.data.size).toBe(1);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', { value: before[0], configurable: true });
      Object.defineProperty(globalThis, 'sessionStorage', { value: before[1], configurable: true });
    }
  });
});
