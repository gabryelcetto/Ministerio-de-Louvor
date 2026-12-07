// @vitest-environment happy-dom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { draftKey } from '@/lib/feedback';
import { MESSAGES } from '@/lib/messages';
import { fake, type FakeState } from '@/test/fake-supabase';
import { MEMBER_ID, OTHER_ID } from '@/test/fixtures';
import { findHeading, renderApp } from '@/test/render-app';

vi.mock('@/services/supabase', async () => ({
  supabase: (await import('@/test/fake-supabase')).fake.client,
}));

afterEach(() => {
  vi.restoreAllMocks();
  // O TanStack Query guarda o último evento: sem isto, o próximo teste começa offline.
  window.dispatchEvent(new Event('online'));
});

const feedback = (id: string, user_id: string, extra: Record<string, unknown> = {}) => ({
  id,
  user_id,
  kind: 'idea',
  body: `Mensagem ${id}`,
  status: 'new',
  context: null,
  admin_reply: null,
  replied_at: null,
  created_at: '2026-12-01T12:00:00Z',
  author: { full_name: 'Isa Integrante', display_name: 'Isa' },
  ...extra,
});

const withMessages = (s: Partial<FakeState>) => {
  s.tables!.feedback = [
    feedback('1', MEMBER_ID, {
      context: { page: '/agenda', browser: 'Chrome 140 no Android', online: true },
    }),
    feedback('2', OTHER_ID, {
      kind: 'bug',
      body: 'Problema do Lucas',
      author: { full_name: 'Lucas Teclado', display_name: null },
      created_at: '2026-12-02T12:00:00Z',
    }),
    feedback('3', MEMBER_ID, {
      kind: 'question',
      status: 'done',
      admin_reply: 'É no menu Mais.',
      replied_at: '2026-12-03T12:00:00Z',
      created_at: '2026-11-30T12:00:00Z',
    }),
  ];
};

const rpcArgs = (name: string) => fake.calls.find((c) => c.name === name)?.ops[0]?.args[0];

function goOffline() {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  fireEvent(window, new Event('offline'));
}

describe('menu Mais', () => {
  it('integrante: Fale com a gente e Ajuda, sem a caixa de entrada', async () => {
    renderApp('/mais', { as: 'member', setup: withMessages });
    expect(await screen.findByRole('link', { name: /Fale com a gente/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Ajuda/ }).getAttribute('href')).toBe('/ajuda');
    await screen.findByText('Isa');
    expect(screen.queryByRole('link', { name: /Caixa de entrada/ })).toBeNull();
    expect(fake.calls.some((c) => c.name === 'feedback')).toBe(false);
  });

  it('admin: caixa de entrada com o número de mensagens novas', async () => {
    renderApp('/mais', { setup: withMessages });
    const inbox = await screen.findByRole('link', { name: /Caixa de entrada/ });
    await waitFor(() => expect(inbox.textContent).toContain('2 mensagens novas'));
  });

  it('uma só: singular', async () => {
    renderApp('/mais', {
      setup: (s) => {
        s.tables!.feedback = [feedback('1', MEMBER_ID)];
      },
    });
    const inbox = await screen.findByRole('link', { name: /Caixa de entrada/ });
    await waitFor(() => expect(inbox.textContent).toContain('1 mensagem nova'));
  });
});

describe('Fale com a gente', () => {
  const open = (setup?: (s: Partial<FakeState>) => void) =>
    renderApp('/fale-com-a-gente', {
      as: 'member',
      setup: (s) => {
        s.rpc!.submit_feedback = 'novo-id';
        setup?.(s);
      },
    });

  it('pede o tipo e o texto antes de enviar', async () => {
    const { user } = open();
    await findHeading('Fale com a gente');
    const send = screen.getByRole('button', { name: 'Enviar' });
    await user.click(send);
    expect(screen.getByRole('alert').textContent).toBe(MESSAGES.feedbackChooseKind);
    await user.click(screen.getByRole('radio', { name: 'Ideia' }));
    await user.type(screen.getByLabelText('Sua mensagem'), 'ab');
    await user.click(send);
    expect(screen.getByRole('alert').textContent).toBe(MESSAGES.feedbackTooShort);
    expect(screen.getByText('2 de 2000 caracteres')).toBeTruthy();
    expect(rpcArgs('submit_feedback')).toBeUndefined();
  });

  it('mostra o que vai junto, envia, confirma e limpa o rascunho', async () => {
    const { user } = open();
    await findHeading('Fale com a gente');
    const included = screen.getByRole('region', { name: 'O que vai junto' });
    for (const label of ['Página', 'Versão do app', 'Navegador', 'Tema', 'Internet'])
      expect(within(included).getByText(label)).toBeTruthy();
    expect(within(included).getByText('conectado')).toBeTruthy();

    await user.click(screen.getByRole('radio', { name: 'Ideia' }));
    await user.type(screen.getByLabelText('Sua mensagem'), '  Cantar mais hinos  ');
    await user.click(screen.getByRole('button', { name: 'Enviar' }));

    expect(await screen.findByText(/Mensagem enviada. Obrigado!/)).toBeTruthy();
    const args = rpcArgs('submit_feedback') as Record<string, unknown>;
    expect(args.p_kind).toBe('idea');
    expect(args.p_body).toBe('Cantar mais hinos');
    expect(args.p_context).toMatchObject({ page: '/fale-com-a-gente', online: true });
    expect((screen.getByLabelText('Sua mensagem') as HTMLTextAreaElement).value).toBe('');
    expect(localStorage.getItem(draftKey(MEMBER_ID))).toBeNull();
  });

  it('desmarcando, nada do aparelho é enviado', async () => {
    const { user } = open();
    await findHeading('Fale com a gente');
    await user.click(screen.getByRole('checkbox', { name: /Incluir informações do aparelho/ }));
    expect(screen.queryByRole('region', { name: 'O que vai junto' })).toBeNull();
    await user.click(screen.getByRole('radio', { name: 'Problema' }));
    await user.type(screen.getByLabelText('Sua mensagem'), 'Não abre');
    await user.click(screen.getByRole('button', { name: 'Enviar' }));
    await screen.findByText(/Mensagem enviada/);
    expect(rpcArgs('submit_feedback')).toEqual({ p_kind: 'bug', p_body: 'Não abre' });
  });

  it('limite diário: mensagem clara e o texto continua', async () => {
    const { user } = open();
    fake.fail('rpc', 'submit_feedback', {
      code: 'P0001',
      message: 'x',
      details: 'feedback_daily_limit',
    });
    await findHeading('Fale com a gente');
    await user.click(screen.getByRole('radio', { name: 'Dúvida' }));
    await user.type(screen.getByLabelText('Sua mensagem'), 'Que dia é o ensaio?');
    await user.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(await screen.findByText(MESSAGES.feedbackDailyLimit)).toBeTruthy();
    expect(localStorage.getItem(draftKey(MEMBER_ID))).toContain('Que dia é o ensaio?');
  });

  it('volta com o rascunho salvo; sem internet, Enviar fica desativado e explicado', async () => {
    const { user } = open(() =>
      localStorage.setItem(
        draftKey(MEMBER_ID),
        JSON.stringify({ kind: 'bug', body: 'Escrito antes', includeContext: false }),
      ),
    );
    await findHeading('Fale com a gente');
    const box = screen.getByLabelText('Sua mensagem') as HTMLTextAreaElement;
    expect(box.value).toBe('Escrito antes');
    expect((screen.getByRole('radio', { name: 'Problema' }) as HTMLInputElement).checked).toBe(
      true,
    );
    goOffline();
    expect(await screen.findByText(MESSAGES.feedbackOffline)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Enviar' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    await user.type(box, ' e depois');
    expect(localStorage.getItem(draftKey(MEMBER_ID))).toContain('Escrito antes e depois');
  });

  it('Minhas mensagens: só as próprias, com situação em texto e a resposta', async () => {
    open(withMessages);
    const list = await screen.findByRole('list', { name: 'Minhas mensagens' });
    expect(within(list).getAllByRole('article')).toHaveLength(2);
    expect(within(list).getByText('Nova')).toBeTruthy();
    expect(within(list).getByText('Concluída')).toBeTruthy();
    expect(within(list).getByText('É no menu Mais.')).toBeTruthy();
    expect(within(list).queryByText('Problema do Lucas')).toBeNull();
  });

  it('sem mensagens e sem número: avisa e não mostra o WhatsApp', async () => {
    open();
    expect(await screen.findByText('Você ainda não enviou mensagens.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Falar pelo WhatsApp' })).toBeNull();
  });

  it('com número cadastrado: botão do WhatsApp com nome e app', async () => {
    open((s) => {
      s.tables!.app_settings = [{ key: 'support_whatsapp', value: '00900000000' }];
    });
    const link = await screen.findByRole('link', { name: 'Falar pelo WhatsApp' });
    await waitFor(() => expect(link.getAttribute('href')).toContain('Isa'));
    const href = link.getAttribute('href')!;
    expect(href.startsWith('https://wa.me/5500900000000?text=')).toBe(true);
    expect(decodeURIComponent(href)).toContain(
      'Olá! Aqui é Isa. Estou falando pelo app Louvor ADVOP.',
    );
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.getAttribute('target')).toBe('_blank');
  });

  it('a página enviada é onde a pessoa estava antes', async () => {
    const { router } = open();
    await findHeading('Fale com a gente');
    await router.navigate('/agenda');
    await findHeading('Agenda');
    await router.navigate('/mais');
    await router.navigate('/fale-com-a-gente');
    const included = await screen.findByRole('region', { name: 'O que vai junto' });
    expect(within(included).getByText('/agenda')).toBeTruthy();
  });
});

describe('caixa de entrada', () => {
  const open = (as: 'admin' | 'member' = 'admin') =>
    renderApp('/fale-com-a-gente/caixa', {
      as,
      setup: (s) => {
        withMessages(s);
        s.rpc!.answer_feedback = null;
      },
    });

  it('integrante não vê as mensagens', async () => {
    open('member');
    expect(await screen.findByText(/não tem permissão para ver as mensagens/)).toBeTruthy();
    expect(screen.queryByText('Problema do Lucas')).toBeNull();
  });

  it('lista da mais recente para a mais antiga, com filtros por tipo e situação', async () => {
    const { user } = open();
    const list = await screen.findByRole('list', { name: 'Mensagens recebidas' });
    expect(
      within(list)
        .getAllByRole('article')
        .map((a) => a.querySelector('p')!.textContent),
    ).toEqual(['Problema do Lucas', 'Mensagem 1', 'Mensagem 3']);

    await user.selectOptions(screen.getByLabelText('Tipo'), 'bug');
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(1));
    await user.selectOptions(screen.getByLabelText('Situação'), 'done');
    expect(await screen.findByText('Nenhuma mensagem com esses filtros.')).toBeTruthy();
  });

  it('abre com o contexto, muda a situação e responde', async () => {
    const { user } = open();
    await user.click(
      await screen.findByRole('button', { name: /Ver e responder ?: Ideia de Isa/ }),
    );
    const context = screen.getByRole('region', { name: 'Informações do aparelho' });
    expect(within(context).getByText('Chrome 140 no Android')).toBeTruthy();
    const save = screen.getByRole('button', { name: 'Salvar' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    await user.selectOptions(screen.getByLabelText('Mudar situação'), 'planned');
    await user.type(screen.getByLabelText('Resposta (quem enviou vê)'), ' Boa ideia! ');
    await user.click(save);
    expect(await screen.findByText('Salvo. Quem enviou recebe um aviso.')).toBeTruthy();
    expect(rpcArgs('answer_feedback')).toEqual({
      p_id: '1',
      p_status: 'planned',
      p_reply: 'Boa ideia!',
    });
  });

  it('sem contexto; erro ao salvar aparece em linguagem simples', async () => {
    const { user } = open();
    fake.fail('rpc', 'answer_feedback', { code: 'XX000', message: 'internal' });
    await user.click(
      await screen.findByRole('button', { name: /Ver e responder ?: Problema de Lucas Teclado/ }),
    );
    expect(screen.getByText('Sem informações do aparelho.')).toBeTruthy();
    await user.selectOptions(screen.getByLabelText('Mudar situação'), 'in_review');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText(MESSAGES.feedbackAnswerFailed)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /^Fechar/ }));
    expect(screen.queryByRole('form', { name: 'Responder' })).toBeNull();
  });

  it('caixa vazia', async () => {
    renderApp('/fale-com-a-gente/caixa', { as: 'admin' });
    expect(await screen.findByText('Nenhuma mensagem por enquanto.')).toBeTruthy();
  });
});

describe('Configurações: WhatsApp de suporte', () => {
  const open = (value?: string) =>
    renderApp('/configuracoes', {
      setup: (s) => {
        s.rpc!.set_app_setting = null;
        if (value) s.tables!.app_settings = [{ key: 'support_whatsapp', value }];
      },
    });

  it('valida, salva só os números e explica quem vê', async () => {
    const { user } = open();
    const field = await screen.findByLabelText('WhatsApp de suporte (com DDD)');
    expect(screen.getByText(/Aparece para todos os integrantes/)).toBeTruthy();
    await user.type(field, '123');
    await user.click(screen.getByRole('button', { name: 'Salvar número' }));
    expect(screen.getByText(MESSAGES.whatsappInvalid)).toBeTruthy();
    expect(rpcArgs('set_app_setting')).toBeUndefined();
    await user.clear(field);
    await user.type(field, '(00) 90000-0000');
    await user.click(screen.getByRole('button', { name: 'Salvar número' }));
    expect(await screen.findByText('Número salvo.')).toBeTruthy();
    expect(rpcArgs('set_app_setting')).toEqual({
      p_key: 'support_whatsapp',
      p_value: '00900000000',
    });
  });

  it('em branco remove', async () => {
    const { user } = open('00900000000');
    const field = (await screen.findByLabelText(
      'WhatsApp de suporte (com DDD)',
    )) as HTMLInputElement;
    expect(field.value).toBe('00900000000');
    await user.clear(field);
    await user.click(screen.getByRole('button', { name: 'Salvar número' }));
    expect(await screen.findByText(/Número removido/)).toBeTruthy();
    expect(rpcArgs('set_app_setting')).toEqual({ p_key: 'support_whatsapp', p_value: '' });
  });

  it('integrante não vê o campo', async () => {
    renderApp('/configuracoes', { as: 'member' });
    await findHeading('Configurações');
    await screen.findByText('Isa Integrante');
    expect(screen.queryByLabelText('WhatsApp de suporte (com DDD)')).toBeNull();
  });
});

describe('Ajuda', () => {
  it('perguntas frequentes e o caminho para o Fale com a gente', async () => {
    renderApp('/ajuda', { as: 'member' });
    await findHeading('Ajuda');
    for (const question of [
      /instalar o app no Android e no iPhone/,
      /Esqueci minha senha/,
      /confirmar ou recusar presença/,
      /mudar o tom/,
      /gravação parou no iPhone/,
      /ouvir o áudio/,
      /Não recebo avisos/,
      /pedir uma música nova/,
    ])
      expect(screen.getByText(question, { selector: 'summary' })).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Não achou? Fale com a gente' }).getAttribute('href'),
    ).toBe('/fale-com-a-gente');
  });
});
