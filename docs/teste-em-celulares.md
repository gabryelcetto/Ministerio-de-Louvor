# Teste em celulares: iPhone e Android

O que os testes automáticos não alcançam: aparelho de verdade. Faça num **iPhone (Safari, iOS 16.4
ou mais novo)** e num **Android (Chrome)**, com o endereço publicado. Use uma conta de teste e
eventos de teste.

Anote em cada item: ✅, ❌ ou "não se aplica", com o modelo do aparelho e um print quando falhar.

## 1. Instalar o app

- [ ] **iPhone:** abrir no Safari → _Compartilhar_ → _Adicionar à Tela de Início_. O passo a passo
      mostrado pelo app bate com a tela.
- [ ] **Android:** tocar em _Instalar_ no aviso do Início; depois de instalado, o aviso some.
- [ ] Ícone e tela de abertura corretos; o app abre em tela cheia.
- [ ] Depois de uma publicação nova, aparece a faixa "Nova versão disponível" e o botão "Atualizar" funciona.

## 2. Área segura e telas

- [ ] iPhone com recorte: nada fica atrás da câmera nem da barra de baixo (menu inferior, player,
      modo culto).
- [ ] Cartão do **tutorial** (_Mais → Ajuda → Tutoriais_) não é coberto pela área segura nem
      cobre o que está explicando.
- [ ] Tema claro e escuro: a barra do sistema acompanha, inclusive no app instalado.
- [ ] Modo culto: a tela não apaga e o gesto de deslizar troca de música.

## 3. Sem internet

- [ ] Abrir o app, ver o Início, uma escala e uma música; ligar o modo avião; **fechar e abrir** o
      app: ele abre e mostra o que já tinha sido visto.
- [ ] Os botões de salvar e enviar ficam desativados, com aviso.
- [ ] Favoritar sem internet e, ao voltar a conexão, o favorito continua.
- [ ] O tutorial já visto não reaparece sem internet.

## 4. Avisos (notificações)

Só se as chaves de Web Push estiverem configuradas (hoje não estão: a opção fica escondida).

- [ ] _Configurações → Receber avisos no celular_ (no iPhone, só com o app instalado).
- [ ] Escalar a conta de teste: o aviso chega com o app fechado.
- [ ] Tocar no aviso abre a escala certa.

## 5. Gravação de áudio

- [ ] _Escala de ensaio → Gravar ensaio_: o celular pede o microfone; gravar 2 minutos, enviar e
      ouvir.
- [ ] Negar o microfone mostra uma mensagem que explica como liberar.
- [ ] Bloquear a tela durante a gravação: o que foi gravado aparece como "não enviada".
- [ ] Uma gravação longa (30 min ou mais): consumo de bateria aceitável.
- [ ] Na música: tocar um áudio, mudar tom e velocidade.
- [ ] _Compartilhar_ um áudio abre o menu do celular; _Baixar_ salva o arquivo.
- [ ] _Adicionar à agenda_ (arquivo .ics) abre a agenda do aparelho.

## 5b. Telas de música organizadas (Fase Q1, pendência 104)

- [ ] Música: as abas **Cifra | Letra | Ouvir | Detalhes** cabem sem cortar o texto; o dock de baixo
      tem só **2 linhas** (reprodução + "Rolar"; tom −/+, "Oficial", "Aa") e não cobre o fim da cifra.
- [ ] Ouvir: abrir o vídeo, voltar para **Cifra**: o vídeo continua tocando, visível e fixo no topo.
- [ ] Detalhes: "Editar dados", "Definir tom oficial", "Histórico" e a velocidade da rolagem.
- [ ] Nova música: os 3 blocos; a barra "Salvar música | Salvar e adicionar outra" fica acima do
      menu inferior (iPhone: sem ficar atrás da barra do Safari).
- [ ] "Salvar e adicionar outra": aparece "Música salva: …", o formulário limpa (a categoria
      fica) e o teclado/foco volta para a busca.

## 6. Leitor de tela

Ligue o **VoiceOver** (iPhone: _Ajustes → Acessibilidade_) ou o **TalkBack** (Android).

- [ ] O menu inferior e o menu ⋯ são lidos com nomes que fazem sentido.
- [ ] No tutorial, o foco vai para o cartão, os botões são lidos e dá para sair.
- [ ] Diálogos (excluir, dar nome ao áudio) prendem o foco e devolvem ao fechar.
- [ ] Mensagens de sucesso e erro são anunciadas.

## 7. Segurança (CSP)

Com o celular ligado ao computador (Safari → _Desenvolver_; Chrome → `chrome://inspect`), faça os
itens 3 e 5 com o console aberto.

- [ ] Nenhuma mensagem citando "Content Security Policy". Se aparecer, copie a mensagem inteira
      antes de a CSP passar a bloquear (pendência 69). O aviso de que `frame-ancestors` é ignorado
      em modo Report-Only é esperado.

Sem o computador, os itens anteriores já valem: hoje a CSP não bloqueia nada.
