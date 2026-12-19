// @vitest-environment happy-dom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fake } from '@/test/fake-supabase';
import { SERVICE_ID, SONG2_ID, SONG_ID } from '@/test/fixtures';
import { findHeading, renderApp } from '@/test/render-app';

vi.mock('@/services/supabase', async () => ({
  supabase: (await import('@/test/fake-supabase')).fake.client,
}));
vi.mock('@/lib/audio/soundtouch', () => ({
  audioContextInfo: () => null,
  onAudioContextState: () => () => undefined,
  preloadSoundTouch: () => () => undefined,
  unlockAudioContext: () => undefined,
  isSoundTouchSupported: () => false,
  attachSoundTouch: vi.fn(),
}));

const wakeLock = { request: vi.fn() };
beforeEach(() => {
  wakeLock.request.mockReset().mockResolvedValue({ release: vi.fn(async () => undefined) });
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: wakeLock });
  HTMLMediaElement.prototype.play = vi.fn(async () => undefined);
  HTMLMediaElement.prototype.pause = vi.fn();
});

const open = (as: 'admin' | 'member' = 'admin', path = `/repertorio/${SONG_ID}`) =>
  renderApp(path, { as });

async function menuItem(user: ReturnType<typeof open>['user'], name: string | RegExp) {
  await user.click(await screen.findByRole('button', { name: 'Mais opções' }));
  return screen.findByRole('menuitem', { name });
}

describe('música: modo tocar', () => {
  it('cabeçalho com título e "Tom oficial"; abas Cifra | Letra | Ouvir | Detalhes', async () => {
    open();
    await findHeading('Grande é o Senhor');
    expect(screen.getByText('Tom oficial A')).toBeTruthy();
    const tablist = screen.getByRole('tablist', { name: 'Conteúdo da música' });
    expect(
      within(tablist)
        .getAllByRole('tab')
        .map((t) => t.textContent),
    ).toEqual(['Cifra', 'Letra', 'Ouvir', 'Detalhes']);
    // Nada de botões de edição soltos na tela: ficam no ⋯.
    expect(screen.queryByRole('button', { name: 'Editar letra' })).toBeNull();
    // Acordes na cor do acorde, sobre a sílaba.
    expect(document.querySelector('span.text-chord')?.textContent).toBeTruthy();
  });

  it('vindo de uma escala com a música no repertório: posição e tom do dia no cabeçalho', async () => {
    open('member', `/repertorio/${SONG_ID}?tom=B&evento=${SERVICE_ID}`);
    expect(await screen.findByText('1 de 2 · Culto de domingo em B')).toBeTruthy();
  });

  it('evento sem a música: cabeçalho com tom oficial e o tom do evento', async () => {
    renderApp(`/repertorio/${SONG_ID}?tom=B&evento=${SERVICE_ID}`, {
      as: 'member',
      setup: (s) => {
        const service = s.tables!.events!.find((e) => e.id === SERVICE_ID)!;
        service.event_songs = [];
      },
    });
    expect(await screen.findByText('Tom oficial A · Culto de domingo em B')).toBeTruthy();
  });

  it('dock: − / + transpõem (legenda em tons), Oficial volta, troca rápida não quebra', async () => {
    const { user, router } = open();
    await findHeading('Grande é o Senhor');
    const dock = screen.getByRole('region', { name: 'Controles da música' });
    // Tocar em "Tom" troca o conteúdo do próprio rodapé pela faixa de tons (sem modal).
    expect(within(dock).queryByRole('radiogroup', { name: 'Escolher tom' })).toBeNull();
    await user.click(within(dock).getByRole('button', { name: 'Tom A' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(dock).getByText('Tom oficial · áudio acompanha')).toBeTruthy();
    await user.click(within(dock).getByRole('button', { name: 'Subir meio tom' }));
    expect(router.state.location.search).toBe('?tom=Bb');
    expect(await within(dock).findByText('Tom escolhido · áudio acompanha')).toBeTruthy();
    await user.click(within(dock).getByRole('button', { name: 'Subir meio tom' }));
    await user.click(within(dock).getByRole('button', { name: 'Descer meio tom' }));
    await user.click(within(dock).getByRole('button', { name: 'Descer meio tom' }));
    await user.click(within(dock).getByRole('button', { name: 'Descer meio tom' }));
    expect(router.state.location.search).toMatch(/tom=(G%23|Ab)/);
    await user.click(within(dock).getByRole('button', { name: /Oficial/ }));
    expect(router.state.location.search).toContain('tom=A');
    // A faixa vai de −5 a +6 do tom original (G): nas pontas, − e + ficam desligados.
    for (let i = 0; i < 15; i++) {
      const up = within(dock).getByRole('button', { name: 'Subir meio tom' }) as HTMLButtonElement;
      if (up.disabled) break;
      await user.click(up);
    }
    expect(router.state.location.search).toMatch(/tom=Db/);
    expect(
      (within(dock).getByRole('button', { name: 'Subir meio tom' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    await user.click(within(dock).getByRole('radio', { name: 'Tom C, +5' }));
    expect(router.state.location.search).toBe('?tom=C');
    // Tocar em "Tom" de novo devolve o rodapé de antes.
    await user.click(within(dock).getByRole('button', { name: 'Tom C' }));
    expect(within(dock).queryByRole('radiogroup', { name: 'Escolher tom' })).toBeNull();
  });

  it('o menu ⋯ alterna 3 tamanhos e lembra; a aba escolhida também fica guardada', async () => {
    const { user, router } = open();
    await findHeading('Grande é o Senhor');
    await user.click(await menuItem(user, 'Tamanho da letra: Média'));
    expect(localStorage.getItem('louvor.tamanho-letra')).toBe('2');
    await user.click(await menuItem(user, 'Tamanho da letra: Grande'));
    await user.click(await menuItem(user, 'Tamanho da letra: Pequena'));
    await user.click(await menuItem(user, 'Tamanho da letra: Média'));

    await user.click(screen.getByRole('tab', { name: 'Letra' }));
    expect(router.state.location.search).toContain('aba=letra');
    expect(localStorage.getItem('louvor.aba')).toBe('letra');
    screen.getByRole('tab', { name: 'Letra' }).focus();
    await user.keyboard('{ArrowLeft}');
    expect(router.state.location.search).toContain('aba=cifra');
  });

  it('abre na última aba escolhida', async () => {
    open();
    // Gravado antes de a música carregar (a tela lê a aba ao montar).
    localStorage.setItem('louvor.aba', 'letra');
    await findHeading('Grande é o Senhor');
    expect(screen.getByRole('tab', { name: 'Letra' }).getAttribute('aria-selected')).toBe('true');
  });

  it('dock com o áudio de referência: tocar e acertar a velocidade no painel', async () => {
    const { user } = open('member');
    await findHeading('Grande é o Senhor');
    const player = await screen.findByTestId('audio-player');
    expect(player.dataset.pitch).toBe('2'); // original G, na tela A
    await user.click(within(player).getByRole('button', { name: 'Tocar Voz guia' }));
    const dock = screen.getByRole('region', { name: 'Controles da música' });
    await user.click(within(dock).getByRole('button', { name: 'Velocidade 100%' }));
    const speed = within(dock).getByRole('group', { name: 'Velocidade' });
    await user.click(within(speed).getByRole('button', { name: '75%' }));
    expect(player.dataset.speed).toBe('0.75');
    await user.click(within(speed).getByRole('button', { name: 'Aumentar velocidade' }));
    expect(player.dataset.speed).toBe('0.8');
    await user.click(within(speed).getByRole('button', { name: 'Diminuir velocidade' }));
    await user.click(within(speed).getByRole('button', { name: 'Diminuir velocidade' }));
    expect(player.dataset.speed).toBe('0.7');
    fireEvent.change(within(speed).getByRole('slider', { name: 'Ajustar velocidade' }), {
      target: { value: '1.25' },
    });
    expect(player.dataset.speed).toBe('1.25');
    // Tom e velocidade não ficam abertos ao mesmo tempo.
    await user.click(within(dock).getByRole('button', { name: 'Tom A' }));
    expect(within(dock).queryByRole('group', { name: 'Velocidade' })).toBeNull();
  });

  it('abrir e fechar a faixa de tom NÃO remonta o áudio (o som não é cortado)', async () => {
    const { user } = open('member');
    await findHeading('Grande é o Senhor');
    const player = await screen.findByTestId('audio-player');
    const element = player.querySelector('audio');
    expect(element).not.toBeNull();
    const dock = screen.getByRole('region', { name: 'Controles da música' });
    await user.click(within(dock).getByRole('button', { name: 'Tom A' }));
    expect(within(dock).getByRole('radiogroup', { name: 'Escolher tom' })).toBeTruthy();
    expect(screen.getByTestId('audio-player')).toBe(player);
    expect(player.querySelector('audio')).toBe(element);
    await user.click(within(dock).getByRole('button', { name: 'Subir meio tom' }));
    await user.click(within(dock).getByRole('button', { name: /^Tom Bb/ }));
    expect(within(dock).queryByRole('radiogroup', { name: 'Escolher tom' })).toBeNull();
    expect(screen.getByTestId('audio-player')).toBe(player);
    expect(player.querySelector('audio')).toBe(element);
  });

  it('ajustes do áudio: o ajuste fino soma sem desligar o acompanhamento', async () => {
    const { user } = open('member', `/repertorio/${SONG_ID}?aba=ouvir`);
    await findHeading('Grande é o Senhor');
    const player = await screen.findByTestId('audio-player');
    expect(screen.getByText('Tom do áudio: G (o da cifra)')).toBeTruthy();
    // Não há outro controle de tom aqui.
    expect(screen.queryByRole('button', { name: /meio tom do áudio/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Ajuste fino' }));
    await user.click(screen.getByRole('button', { name: 'Subir meio tom no ajuste fino' }));
    expect(player.dataset.pitch).toBe('3');
    const dock = screen.getByRole('region', { name: 'Controles da música' });
    await user.click(within(dock).getByRole('button', { name: 'Tom A' }));
    await user.click(within(dock).getByRole('button', { name: 'Subir meio tom' }));
    expect(player.dataset.pitch).toBe('4');
    expect(within(dock).queryByText(/artificial/)).toBeNull();
    await user.click(within(dock).getByRole('button', { name: 'Subir meio tom' }));
    expect(player.dataset.pitch).toBe('5');
    expect(within(dock).getByText(/som pode ficar artificial/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '75%' }));
    await user.click(screen.getByRole('button', { name: 'Aumentar velocidade' }));
    await user.click(screen.getByRole('button', { name: 'Diminuir velocidade' }));
    expect(screen.getByTestId('audio-player').dataset.speed).toBe('0.75');
    const chosen = screen.getByRole('button', { name: /No player.*Voz guia/ });
    expect(chosen.getAttribute('aria-pressed')).toBe('true');
    await user.click(chosen);
  });

  it('abas Ouvir e Detalhes: o som fica em Ouvir; sobre, editar e histórico em Detalhes', async () => {
    const { user, router } = open('admin');
    await findHeading('Grande é o Senhor');
    // Cifra: nada de som nem de dados no meio da leitura.
    expect(screen.queryByRole('region', { name: /Áudios de referência/ })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Sobre a música' })).toBeNull();

    await user.click(screen.getByRole('tab', { name: 'Ouvir' }));
    expect(router.state.location.search).toContain('aba=ouvir');
    expect(await screen.findByRole('region', { name: 'Áudios de referência' })).toBeTruthy();
    // "Ouvir" não é lembrada como última aba: só Cifra e Letra.
    expect(localStorage.getItem('louvor.aba')).not.toBe('ouvir');

    await user.click(screen.getByRole('tab', { name: 'Detalhes' }));
    const about = screen.getByRole('region', { name: 'Sobre a música' });
    expect(within(about).getByRole('button', { name: 'Editar dados' })).toBeTruthy();
    expect(within(about).getByRole('button', { name: 'Definir tom oficial' })).toBeTruthy();
    expect(within(about).getByRole('link', { name: 'Histórico' }).getAttribute('href')).toBe(
      `/repertorio/${SONG_ID}/historico`,
    );
    expect(screen.getByRole('region', { name: 'Tocada em' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: /Áudios de referência/ })).toBeNull();
  });

  it('integrante sem permissões não vê editar dados nem tom oficial em Detalhes', async () => {
    renderApp(`/repertorio/${SONG_ID}?aba=detalhes`, {
      as: 'member',
      setup: (s) => {
        s.rpc!.my_permissions = [];
      },
    });
    await findHeading('Grande é o Senhor');
    const about = await screen.findByRole('region', { name: 'Sobre a música' });
    expect(within(about).queryByRole('button', { name: 'Editar dados' })).toBeNull();
    expect(within(about).queryByRole('button', { name: 'Definir tom oficial' })).toBeNull();
    expect(within(about).getByRole('link', { name: 'Histórico' })).toBeTruthy();
  });

  it('trocar de aba mantém o tom (?tom=) e as setas/Home/End percorrem as 4 abas', async () => {
    const { user, router } = open('member', `/repertorio/${SONG_ID}?tom=B`);
    await findHeading('Grande é o Senhor');
    await user.click(screen.getByRole('tab', { name: 'Detalhes' }));
    expect(router.state.location.search).toContain('tom=B');
    expect(router.state.location.search).toContain('aba=detalhes');
    const dock = screen.getByRole('region', { name: 'Controles da música' });
    expect(within(dock).getByRole('button', { name: 'Tom B' })).toBeTruthy();

    screen.getByRole('tab', { name: 'Detalhes' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Cifra' }).getAttribute('aria-selected')).toBe('true');
    await user.keyboard('{End}');
    expect(screen.getByRole('tab', { name: 'Detalhes' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    await user.keyboard('{Home}');
    expect(router.state.location.search).toContain('aba=cifra');
    expect(router.state.location.search).toContain('tom=B');
  });

  it('rodapé: progresso, Play de 64 px e 4 itens com rótulo; "Tom" abre a faixa no próprio rodapé', async () => {
    const { user } = open('member');
    await findHeading('Grande é o Senhor');
    const dock = await screen.findByRole('region', { name: 'Controles da música' });
    await screen.findByTestId('audio-player');
    expect(within(dock).getByRole('slider', { name: 'Posição em Voz guia' })).toBeTruthy();
    const play = within(dock).getByRole('button', { name: /Tocar Voz guia/ });
    expect(play.className).toContain('size-16'); // 64 px
    for (const label of ['Velocidade', 'Rolar', 'Acompanhar']) {
      expect(within(dock).getByText(label)).toBeTruthy();
    }
    expect(within(dock).queryByText('Texto')).toBeNull();
    expect(within(dock).getByRole('button', { name: 'Tom A' })).toBeTruthy();
    expect(within(dock).queryByRole('button', { name: 'Subir meio tom' })).toBeNull();

    await user.click(within(dock).getByRole('button', { name: 'Tom A' }));
    expect(within(dock).getByRole('button', { name: 'Descer meio tom' })).toBeTruthy();
    expect(within(dock).getByRole('button', { name: 'Subir meio tom' })).toBeTruthy();
    expect(within(dock).getByRole('button', { name: 'Oficial (A)' })).toBeTruthy();
    expect(within(dock).getAllByRole('radio')).toHaveLength(12);
    // O tom escolhido (A = G +2) é o do centro; cada tom mostra a diferença para o original.
    const current = within(dock).getByRole('radio', { checked: true });
    expect(current.getAttribute('aria-label')).toBe('Tom A, +2, oficial');
    expect(within(dock).getByRole('radio', { name: 'Tom G, original' })).toBeTruthy();
    // O áudio continua à mão (Play de 44 px) enquanto a faixa está aberta.
    expect(within(dock).getByRole('button', { name: /Tocar Voz guia/ }).className).toContain(
      'size-11',
    );
  });

  it('editar dados e tom oficial abrem em Detalhes e o texto digitado sobrevive à troca de aba', async () => {
    const { user, router } = open('admin');
    await findHeading('Grande é o Senhor');
    await user.click(await menuItem(user, 'Editar dados'));
    await waitFor(() => expect(router.state.location.search).toContain('aba=detalhes'));
    const title = screen.getByLabelText('Título');
    await user.clear(title);
    await user.type(title, 'Outro nome');
    await user.click(screen.getByRole('tab', { name: 'Letra' }));
    await user.click(screen.getByRole('tab', { name: 'Detalhes' }));
    expect((screen.getByLabelText('Título') as HTMLInputElement).value).toBe('Outro nome');
  });

  it('Gravar áudio de referência: abre "Ouvir" e foca "Gravar" (também já estando lá)', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const { user } = open('member', `/repertorio/${SONG_ID}?aba=ouvir`);
    await findHeading('Grande é o Senhor');
    await user.click(await menuItem(user, 'Gravar áudio de referência'));
    await waitFor(() => expect(document.activeElement?.textContent).toContain('Gravar'));
  });

  it('mantém a tela ligada (Wake Lock) no modo tocar', async () => {
    open('member');
    await findHeading('Grande é o Senhor');
    await waitFor(() => expect(wakeLock.request).toHaveBeenCalledWith('screen'));
  });

  it('Ouvir: as ferramentas de ensaio só carregam quando a pessoa abre', async () => {
    const { user } = open('member', `/repertorio/${SONG_ID}?aba=ouvir`);
    await findHeading('Grande é o Senhor');
    const toggle = await screen.findByRole('button', { name: 'Ferramentas de ensaio' });
    expect(screen.queryByRole('heading', { name: 'Metrônomo' })).toBeNull();
    await user.click(toggle);
    expect(await screen.findByRole('heading', { name: 'Metrônomo' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Repetir trecho' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Afinador' })).toBeTruthy();
    // O microfone só abre num toque no afinador.
    expect(screen.getByRole('button', { name: 'Ligar afinador' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Fechar ferramentas de ensaio' }));
    expect(screen.queryByRole('heading', { name: 'Metrônomo' })).toBeNull();
  });
});

describe('música: menu ⋯', () => {
  it('admin vê todas as ações', async () => {
    const { user } = open('admin');
    await findHeading('Grande é o Senhor');
    await user.click(await screen.findByRole('button', { name: 'Mais opções' }));
    expect((await screen.findAllByRole('menuitem')).map((i) => i.textContent)).toEqual([
      'Editar cifra',
      'Editar letra',
      'Capo',
      'Tamanho da letra: Média',
      'Editar dados',
      'Definir tom oficial',
      'Histórico',
      'Gravar áudio de referência',
      'Excluir',
    ]);
  });

  it('sem permissões extras: letra, histórico e gravar', async () => {
    const { user } = renderApp(`/repertorio/${SONG2_ID}`, {
      as: 'member',
      setup: (s) => {
        s.rpc!.my_permissions = [];
      },
    });
    await findHeading('Música sem cifra');
    expect(screen.getByText('Esta música ainda não tem letra.')).toBeTruthy();
    await user.click(await screen.findByRole('button', { name: 'Mais opções' }));
    expect((await screen.findAllByRole('menuitem')).map((i) => i.textContent)).toEqual([
      'Editar letra',
      'Tamanho da letra: Média',
      'Histórico',
      'Gravar áudio de referência',
    ]);
  });

  it('editar e salvar a letra (o dock some enquanto edita)', async () => {
    const { user } = open();
    await findHeading('Grande é o Senhor');
    await user.click(await menuItem(user, 'Editar letra'));
    expect(screen.queryByRole('region', { name: 'Controles da música' })).toBeNull();
    const field = screen.getByRole('textbox', { name: 'Letra' });
    await user.clear(field);
    await user.type(field, 'Nova letra');
    // Duplo clique grava uma vez só (pendência 44).
    await user.dblClick(screen.getByRole('button', { name: 'Salvar letra' }));
    expect(await screen.findByText('Letra salva.')).toBeTruthy();
    expect(fake.writes('song_lyrics', 'upsert')).toEqual([
      { song_id: SONG_ID, content: 'Nova letra' },
    ]);
    expect(screen.getByRole('region', { name: 'Controles da música' })).toBeTruthy();
  });

  it('sem internet ao salvar a letra: "Sem conexão. Tente de novo." e o texto continua', async () => {
    const { user } = open();
    await findHeading('Grande é o Senhor');
    await user.click(await menuItem(user, 'Editar letra'));
    const field = screen.getByRole('textbox', { name: 'Letra' });
    await user.clear(field);
    await user.type(field, 'Texto que não pode sumir');
    // O mesmo erro que o cliente devolve quando o fetch falha (sem rede ou tempo esgotado).
    fake.fail('from', 'song_lyrics', { message: 'TypeError: Failed to fetch' }, 'upsert');
    await user.click(screen.getByRole('button', { name: 'Salvar letra' }));
    expect(await screen.findByText('Sem conexão. Tente de novo.')).toBeTruthy();
    expect((screen.getByRole('textbox', { name: 'Letra' }) as HTMLTextAreaElement).value).toBe(
      'Texto que não pode sumir',
    );
    // Dá para tentar de novo: a trava foi liberada depois do erro.
    fake.reset({ ...fake.state, tables: fake.state.tables });
    await user.click(screen.getByRole('button', { name: 'Salvar letra' }));
    expect(await screen.findByText('Letra salva.')).toBeTruthy();
  });

  it('cancelar com alteração pede confirmação', async () => {
    const { user } = open();
    await findHeading('Grande é o Senhor');
    await user.click(await menuItem(user, 'Editar letra'));
    await user.type(screen.getByRole('textbox', { name: 'Letra' }), ' mais');
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Descartar alterações?' });
    await user.click(within(dialog).getByRole('button', { name: 'Continuar editando' }));
    expect((screen.getByRole('textbox', { name: 'Letra' }) as HTMLTextAreaElement).value).toMatch(
      / mais$/,
    );
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Descartar alterações?' })).getByRole(
        'button',
        { name: 'Descartar' },
      ),
    );
    expect(screen.getByRole('region', { name: 'Controles da música' })).toBeTruthy();
  });

  it('editar a cifra com conversão e salvar', async () => {
    const { user } = open();
    await findHeading('Grande é o Senhor');
    await user.click(await menuItem(user, 'Editar cifra'));
    const field = screen.getByRole('textbox', { name: 'Cifra' });
    await user.clear(field);
    await user.type(field, 'G       D{enter}Quão grande és Tu');
    await user.click(screen.getByRole('button', { name: /Converter acordes sobre a letra/ }));
    expect((field as HTMLTextAreaElement).value).toContain('[G]');
    await user.click(screen.getByRole('button', { name: 'Pré-visualizar' }));
    await user.click(screen.getByRole('button', { name: 'Editar' }));
    await user.click(screen.getByRole('button', { name: 'Salvar cifra' }));
    expect(await screen.findByText('Cifra salva.')).toBeTruthy();
  });

  it('definir tom oficial: erro do banco em linguagem simples', async () => {
    const { user } = open();
    await findHeading('Grande é o Senhor');
    await user.click(await menuItem(user, 'Definir tom oficial'));
    await user.selectOptions(screen.getByLabelText('Tom oficial'), 'C');
    fake.fail(
      'from',
      'songs',
      { code: '42501', message: 'new row violates row-level security' },
      'update',
    );
    await user.click(screen.getByRole('button', { name: 'Salvar tom oficial' }));
    expect(await screen.findByText(/não tem permissão/)).toBeTruthy();
  });

  it('editar dados e excluir (com confirmação)', async () => {
    const { user } = open();
    await findHeading('Grande é o Senhor');
    await user.click(await menuItem(user, 'Editar dados'));
    const title = screen.getByLabelText('Título');
    await user.clear(title);
    await user.type(title, 'Grande é o Senhor (nova)');
    // happy-dom não atualiza o isDirty do react-hook-form (o E2E cobre o botão).
    fireEvent.submit(screen.getByRole('button', { name: 'Salvar dados' }).closest('form')!);
    expect(await screen.findByText('Dados da música salvos.')).toBeTruthy();

    await user.click(await menuItem(user, 'Excluir'));
    const dialog = await screen.findByRole('dialog', { name: 'Excluir esta música?' });
    await user.click(within(dialog).getByRole('button', { name: 'Excluir' }));
    await waitFor(() =>
      expect(
        fake
          .writes('songs', 'update')
          .some((p) => Boolean((p as { archived_at?: string }).archived_at)),
      ).toBe(true),
    );
  });

  it('música excluída: aviso e "Restaurar música"', async () => {
    const { user } = renderApp(`/repertorio/${SONG_ID}`, {
      as: 'admin',
      setup: (s) => {
        s.tables!.songs!.find((x) => x.id === SONG_ID)!.archived_at = '2026-01-10T00:00:00Z';
      },
    });
    expect(await screen.findByText(/excluída/)).toBeTruthy();
    await user.click(await menuItem(user, 'Restaurar música'));
    const dialog = await screen.findByRole('dialog', { name: 'Restaurar esta música?' });
    await user.click(within(dialog).getByRole('button', { name: 'Restaurar' }));
    await waitFor(() =>
      expect(fake.writes('songs', 'update')).toContainEqual({ archived_at: null }),
    );
  });

  it('histórico e gravar áudio de referência pelo menu', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const { user, router } = open('member');
    await findHeading('Grande é o Senhor');
    await user.click(await menuItem(user, 'Gravar áudio de referência'));
    // Abre a aba "Ouvir" e leva o foco ao botão "Gravar".
    await waitFor(() => expect(router.state.location.search).toContain('aba=ouvir'));
    await waitFor(() => expect(document.activeElement?.textContent).toContain('Gravar'));
    expect(scroll).toHaveBeenCalled();
    await user.click(await menuItem(user, 'Histórico'));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/repertorio/${SONG_ID}/historico`),
    );
  });

  it('música inexistente', async () => {
    open('admin', '/repertorio/00000000-0000-4000-8000-00000000dead');
    expect(await findHeading('Música não encontrada')).toBeTruthy();
  });
});

describe('histórico da música', () => {
  it('filtra por campo e restaura uma versão', async () => {
    const { user } = renderApp(`/repertorio/${SONG_ID}/historico`, { as: 'admin' });
    await findHeading(/Histórico/);
    const filters = screen.getByRole('group', { name: 'Filtrar por campo' });
    for (const button of within(filters).getAllByRole('button')) await user.click(button);
    await user.click(within(filters).getAllByRole('button')[0]!);
    await user.click(screen.getAllByRole('button', { name: /Restaurar/ })[0]!);
    const dialog = await screen.findByRole('dialog', { name: 'Restaurar esta alteração?' });
    await user.click(within(dialog).getByRole('button', { name: 'Restaurar' }));
    await waitFor(() =>
      expect(fake.calls.some((c) => c.name === 'restore_song_version')).toBe(true),
    );
  });

  it('modo culto: "1 de 2 · Culto de domingo", Próxima/Anterior no tom do dia e deslizar', async () => {
    const { user, router } = open('member', `/repertorio/${SONG_ID}?tom=B&evento=${SERVICE_ID}`);
    await findHeading('Grande é o Senhor');
    expect(await screen.findByText('1 de 2 · Culto de domingo em B')).toBeTruthy();
    const nav = screen.getByRole('navigation', { name: 'Sequência do repertório' });
    expect(
      (within(nav).getByRole('button', { name: /Anterior/ }) as HTMLButtonElement).disabled,
    ).toBe(true);
    await user.click(within(nav).getByRole('button', { name: /Próxima/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/repertorio/${SONG2_ID}`));
    expect(router.state.location.search).toBe(`?evento=${SERVICE_ID}`);
    await findHeading('Música sem cifra');
    expect(await screen.findByText('2 de 2 · Culto de domingo')).toBeTruthy();

    // Deslizar para a direita volta para a anterior, no tom do dia (B).
    const content = screen.getByRole('tablist').closest('section')!;
    fireEvent.touchStart(content, { touches: [{ clientX: 50, clientY: 100 }] });
    fireEvent.touchEnd(content, { changedTouches: [{ clientX: 250, clientY: 110 }] });
    await waitFor(() => expect(router.state.location.pathname).toBe(`/repertorio/${SONG_ID}`));
    expect(router.state.location.search).toBe(`?tom=B&evento=${SERVICE_ID}`);

    // Rolagem na vertical não troca de música.
    await findHeading('Grande é o Senhor');
    const again = screen.getByRole('tablist').closest('section')!;
    fireEvent.touchStart(again, { touches: [{ clientX: 100, clientY: 100 }] });
    fireEvent.touchEnd(again, { changedTouches: [{ clientX: 20, clientY: 400 }] });
    expect(router.state.location.pathname).toBe(`/repertorio/${SONG_ID}`);
  });

  it('fora do repertório do evento: sem sequência', async () => {
    open('member', `/repertorio/${SONG_ID}`);
    await findHeading('Grande é o Senhor');
    expect(screen.queryByRole('navigation', { name: 'Sequência do repertório' })).toBeNull();
  });
});
