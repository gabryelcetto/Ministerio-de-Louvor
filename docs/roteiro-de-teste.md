# Roteiro de teste das telas de leitura (fase E)

> **Automatizado:** a maior parte deste roteiro roda sozinha em todo PR no workflow
> **E2E (dados reais)** (`e2e/varredura.mjs`, `e2e/fluxos.mjs` e `e2e/api-checks.mjs`; ver
> README). Este documento continua valendo para a conferência manual e para o que não é
> automatizado (rede lenta/offline, Safari do iPhone, instalação do app).

Para rodar com dados reais: `npx supabase db start`, criar no painel os 3 usuários de
`supabase/demo-users.sql` (admin, líder e integrante), rodar o script e abrir o app com
`npm run dev`. Faça cada roteiro **no celular (ou com a janela estreita) e no computador**.

- **Integrante:** `integrante@demo.local` (Isa — Bateria, sem permissões extras).
- **Admin:** `admin@demo.local` (Ana — dono, todas as permissões).

Marque ✅/❌ e anote o que estranhar.

---

## Início (`/`)

| #   | Passo                                      | Integrante                                                | Admin                                      |
| --- | ------------------------------------------ | --------------------------------------------------------- | ------------------------------------------ |
| 1   | Abrir o app logado                         | "Bom dia/Boa tarde/Boa noite, Isa!" conforme a hora de SP | Idem com "Ana"                             |
| 2   | Cartões "Próximo culto" e "Próximo ensaio" | Culto de celebração e Ensaio geral do seed                | Idem                                       |
| 3   | Linha "Você está escalado(a)"              | Bateria nos dois                                          | Teclado no culto; "não escalado" no ensaio |
| 4   | Repertório do próximo culto                | 4 músicas na ordem, com o tom do dia                      | Idem                                       |
| 5   | Tocar numa música do repertório            | Abre a música **já no tom do dia** (`?tom=`)              | Idem                                       |
| 6   | Contador de notificações                   | Igual ao número no sino/menu                              | Idem                                       |
| 7   | Comunicados recentes                       | Até 3, do mais recente                                    | Idem                                       |

## Minhas escalas (`/escalas`) e detalhe (`/escalas/:id`)

| #   | Passo                             | Integrante                                                                        | Admin                              |
| --- | --------------------------------- | --------------------------------------------------------------------------------- | ---------------------------------- |
| 1   | Abrir Escalas                     | 3 eventos (ensaio, culto, culto da família), mais próximo primeiro, com "Bateria" | 2 eventos (Teclado, Backing vocal) |
| 2   | Abrir um evento                   | Equipe agrupada por função; "você" destacado                                      | Idem                               |
| 3   | Repertório do evento              | Ordem 1, 2, 3…; selo "tom do dia/oficial/original"                                | Idem                               |
| 4   | Abrir `/escalas/<id-inexistente>` | "Evento não encontrado"                                                           | Idem                               |

## Agenda (`/agenda`)

| #   | Passo                          | Integrante                                                                              | Admin               |
| --- | ------------------------------ | --------------------------------------------------------------------------------------- | ------------------- |
| 1   | Abrir Agenda                   | 5 eventos agrupados por dia; culto azul, ensaio roxo, evento dourado, cada um com ícone | Idem                |
| 2   | Filtros Cultos/Ensaios/Eventos | Lista filtra; "Todos" volta                                                             | Idem                |
| 3   | Selo "Você está escalado(a)"   | Nos eventos com Isa                                                                     | Nos eventos com Ana |

## Repertório (`/repertorio`)

| #   | Passo                              | Integrante                                               | Admin |
| --- | ---------------------------------- | -------------------------------------------------------- | ----- |
| 1   | Abrir Repertório                   | 12 músicas em ordem alfabética, com tom oficial/original | Idem  |
| 2   | Buscar sem acento (ex.: `cantico`) | Encontra "Cântico…"                                      | Idem  |
| 3   | Buscar pelo autor                  | Encontra as músicas do autor                             | Idem  |
| 4   | Tocar numa categoria               | Só músicas dela; "Todas" volta                           | Idem  |
| 5   | Buscar algo que não existe         | "Nenhuma música encontrada com esses filtros."           | Idem  |
| 6   | Abrir uma música e voltar          | A busca e o filtro continuam como estavam                | Idem  |

## Música (`/repertorio/:id`)

| #   | Passo                                             | Integrante                                                               | Admin |
| --- | ------------------------------------------------- | ------------------------------------------------------------------------ | ----- |
| 1   | Abrir uma música com cifra                        | Abre na aba **Cifra**, no **tom oficial**; acordes em negrito dourado    | Idem  |
| 2   | Botões − e +                                      | Sobe/desce meio tom; seletor mostra o tom novo; acordes mudam            | Idem  |
| 3   | Escolher um tom no seletor                        | Cifra inteira vai para o tom                                             | Idem  |
| 4   | "Tom oficial"                                     | Volta ao tom oficial; botão fica desativado                              | Idem  |
| 5   | Música sem tom oficial                            | "Tom oficial" desativado; abre no tom da cifra                           | Idem  |
| 6   | A− / A+                                           | Letra e acordes mudam juntos; o tamanho fica salvo ao reabrir            | Idem  |
| 7   | Aba **Letra**                                     | Letra grande, sem acordes; barra de tom some                             | Idem  |
| 8   | Cifra `pending` (música `…-000000000005` do seed) | Aviso "aguardando revisão"                                               | Idem  |
| 9   | Link de mídia (se houver)                         | Abre em nova aba                                                         | Idem  |
| 10  | No celular, tocando                               | Barra de tom fixa acima da navegação, botões ≥ 48px, sem rolagem lateral | Idem  |
| 11  | Recarregar a página com outro tom                 | Continua no tom escolhido (`?tom=`)                                      | Idem  |

## Notificações (`/notificacoes`, sino no topo do celular)

| #   | Passo                     | Integrante                                                                | Admin |
| --- | ------------------------- | ------------------------------------------------------------------------- | ----- |
| 1   | Abrir                     | Notificações das escalas do `demo-users.sql`; não lidas com fundo dourado | Idem  |
| 2   | ✓ numa não lida           | Fica lida; contadores do sino, do menu e do Início diminuem               | Idem  |
| 3   | Tocar numa notificação    | Abre o evento e marca como lida                                           | Idem  |
| 4   | "Marcar todas como lidas" | Todas lidas; botão desativa; contador zera                                | Idem  |
| 5   | Filtro "Não lidas"        | Só as não lidas; vazio mostra "Tudo em dia…"                              | Idem  |
| 6   | Outro usuário             | Nunca aparecem notificações de outra pessoa (RLS)                         | Idem  |

## Comunicados (`/comunicados`, menu "Mais" no celular)

| #   | Passo                                                         | Integrante                                   | Admin                         |
| --- | ------------------------------------------------------------- | -------------------------------------------- | ----------------------------- |
| 1   | Abrir                                                         | 3 comunicados do seed, mais recente primeiro | Idem                          |
| 2   | Comunicado com `published_at` no futuro (criar no SQL Editor) | **Não aparece**                              | Aparece com o selo "Agendado" |

## Integrantes (`/integrantes`, menu "Mais" no celular)

| #   | Passo                        | Integrante                                    | Admin                               |
| --- | ---------------------------- | --------------------------------------------- | ----------------------------------- |
| 1   | Abrir                        | Ana, Isa, Lucas com funções; **sem telefone** | Idem **com telefone** (link `tel:`) |
| 2   | DevTools → Rede              | **Nenhuma** chamada a `get_member_contacts`   | Chamada a `get_member_contacts`     |
| 3   | Inativar alguém (SQL Editor) | Some da lista                                 | Aparece em "Inativos"               |
| 4   | Buscar "ISA" / "isa"         | Encontra Isa                                  | Idem                                |

## Menu "Mais" (celular)

| #   | Passo                | Integrante                                                                                                          | Admin |
| --- | -------------------- | ------------------------------------------------------------------------------------------------------------------- | ----- |
| 1   | Tocar em "Mais"      | Abre painel com Notificações, Comunicados, Integrantes e Configurações (tela pessoal: perfil, tema, instalar, sair) | Idem  |
| 2   | Esc / tocar fora / ✕ | Fecha e o foco volta ao botão "Mais"                                                                                | Idem  |
| 3   | Estar em Comunicados | "Mais" aparece como ativo na barra                                                                                  | Idem  |

## Estados comuns (todas as telas)

- **Carregando:** com a rede em "Slow 3G" (DevTools), aparece "Carregando…".
- **Erro:** com a rede "Offline", aparece a mensagem e o botão **"Tentar de novo"**; voltar a rede
  e tocar no botão carrega a tela.
- **Vazio:** com o banco sem dados (antes do `demo-users.sql`), cada lista mostra a sua mensagem.

---

# Fase F — edição, histórico e escalas

Use também o **líder** (`lider@demo.local`, Lucas): tem `chords.edit_official`,
`songs.set_official_key`, `history.restore`, `schedules.manage` e `events.manage`, mas não
`members.manage`.

## Música — editar (`/repertorio/:id`)

| #   | Passo                                                                                           | Integrante (Isa)                                                                                         | Admin (Ana)                                                                             |
| --- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 1   | Botões abaixo do título                                                                         | Só **Editar letra** e **Histórico**                                                                      | Editar letra, **Editar cifra**, **Definir tom oficial**, Histórico                      |
| 2   | Editar letra → mudar → **Salvar letra**                                                         | "Letra salva."; a aba Letra mostra o texto novo sem recarregar                                           | Idem                                                                                    |
| 3   | Editar letra → mudar → **Cancelar**                                                             | Pergunta "Descartar alterações?"                                                                         | Idem                                                                                    |
| 4   | Editar letra → mudar → clicar em "Agenda" no menu                                               | Pergunta "Sair sem salvar?"; "Continuar editando" mantém o texto                                         | Idem                                                                                    |
| 5   | **Integrante tenta editar cifra**: no console do navegador, `upsert` em `song_chords` da música | Banco recusa (42501). Se a tela for forçada, aparece "Você não tem permissão para fazer essa alteração." | —                                                                                       |
| 6   | Editar cifra → digitar `[Xyz]`                                                                  | —                                                                                                        | Aviso "Não reconhecido como acorde…"; pré-visualização atualiza ao digitar              |
| 7   | Editar cifra → **Salvar cifra**                                                                 | —                                                                                                        | "Cifra salva."; a cifra exibida muda; aviso de "aguardando revisão" some (vira oficial) |
| 8   | Cifra `pending` (`…-000000000005`) → Editar → Salvar                                            | —                                                                                                        | Passa a oficial                                                                         |
| 9   | "Converter acordes sobre a letra" com texto de site                                             | —                                                                                                        | Vira ChordPro com os acordes no lugar                                                   |
| 10  | **Definir tom oficial** → escolher → Salvar                                                     | —                                                                                                        | "Tom oficial salvo."; lista do repertório, Início e detalhe do culto mostram o tom novo |
| 11  | Tom oficial → "Sem tom oficial" → Salvar                                                        | —                                                                                                        | Botão "Tom oficial" da barra fica desativado                                            |

## Histórico (`/repertorio/:id/historico`)

| #   | Passo                                                                         | Integrante (Isa)                                                    | Admin (Ana)                                                                                                                 |
| --- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 1   | Abrir depois dos passos acima                                                 | Vê as versões: campo, quem, quando, resumo; **sem botão Restaurar** | Idem, com **Restaurar** nas versões que não são a atual                                                                     |
| 2   | Abrir "Valor anterior" / "Conteúdo desta versão"                              | Mostra os textos                                                    | Idem                                                                                                                        |
| 3   | Filtros Cifra / Letra / Tom oficial                                           | Lista filtra                                                        | Idem                                                                                                                        |
| 4   | **Admin restaura** uma cifra antiga                                           | —                                                                   | Confirmação → "Versão restaurada…"; nova linha "Restauração" no topo marcada "versão atual"; a música mostra a cifra antiga |
| 5   | Restaurar o tom oficial antigo                                                | —                                                                   | Tom oficial volta; repertório e Início atualizam                                                                            |
| 6   | **Integrante tenta restaurar** pelo console: `rpc('restore_song_version', …)` | Banco recusa: "Sem permissão para restaurar versões."               | —                                                                                                                           |

## Montar escala (`/escalas/montar`)

| #   | Passo                                                  | Integrante (Isa)                              | Líder / Admin                                                                                      |
| --- | ------------------------------------------------------ | --------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 1   | Abrir Escalas                                          | **Sem** botão "Montar escala"                 | Botão "Montar escala"                                                                              |
| 2   | Abrir `/escalas/montar` pelo endereço                  | "Você não tem permissão para montar escalas." | Formulário                                                                                         |
| 3   | Salvar sem preencher                                   | —                                             | "Informe o título." / "Informe data e hora de início."                                             |
| 4   | Novo evento + 2 pessoas → Salvar                       | —                                             | Abre o detalhe do evento novo com a equipe; Agenda mostra o evento; cada pessoa recebe notificação |
| 5   | Mesma pessoa e função duas vezes                       | —                                             | "Essa pessoa já está nessa função." antes de enviar                                                |
| 6   | Detalhe do evento → **Editar escala** → Remover alguém | —                                             | Confirmação → sai da lista; a pessoa recebe "Você saiu da escala"                                  |
| 7   | Horário: criar evento às 19:30                         | —                                             | Aparece 19:30 na Agenda mesmo com o aparelho em outro fuso                                         |

## Mensagens de erro (todas as telas de edição)

- Rede "Offline" ao salvar → "Sem conexão com o servidor. Verifique a internet e tente de novo."
- Sessão expirada → "Sua sessão expirou. Entre de novo."
- Nenhuma mensagem em inglês ou com código técnico deve aparecer.

---

# Cadastro de integrantes e primeiro acesso

Automatizado em `e2e/fluxos.mjs` (seção CADASTRO) e `e2e/api-checks.mjs` (Edge Function).

## Cadastrar integrante (`/integrantes/cadastrar`)

| #   | Passo                                                             | Integrante (Isa)                                         | Admin (Ana)                                                                                      |
| --- | ----------------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 1   | Abrir Integrantes                                                 | **Sem** botão "Cadastrar integrante"                     | Botão "Cadastrar integrante"                                                                     |
| 2   | Abrir `/integrantes/cadastrar` pelo endereço                      | "Você não tem permissão para cadastrar integrantes."     | Formulário                                                                                       |
| 3   | Cadastrar sem preencher                                           | —                                                        | "Informe o nome completo." / "Informe o e-mail."                                                 |
| 4   | Perfil de acesso                                                  | —                                                        | Integrante, Liderança e Administração (quem só tem `members.manage` vê os dois últimos travados) |
| 5   | Nome, e-mail novo, funções → **Cadastrar**                        | —                                                        | Senha provisória (4 grupos de 4), aviso "não será mostrada de novo", mensagem pronta             |
| 6   | **Copiar senha** / **Copiar mensagem** / **Enviar pelo WhatsApp** | —                                                        | Copia / abre o WhatsApp com endereço do app + e-mail + senha                                     |
| 7   | Cadastrar outra pessoa com o **mesmo e-mail**                     | —                                                        | "Já existe uma conta com este e-mail."                                                           |
| 8   | Console: `supabase.functions.invoke('invite-member', …)`          | 403 "Você não tem permissão para cadastrar integrantes." | 201                                                                                              |

## Primeiro acesso da pessoa cadastrada

| #   | Passo                                                      | Esperado                                                                |
| --- | ---------------------------------------------------------- | ----------------------------------------------------------------------- |
| 1   | Entrar com o e-mail e a senha provisória                   | Tela **"Defina sua senha"**; sem menu; qualquer endereço volta para ela |
| 2   | Senha `curta1`                                             | "Use pelo menos 10 caracteres." (e as outras regras que faltarem)       |
| 3   | Senhas diferentes nos dois campos                          | "As senhas não são iguais."                                             |
| 4   | Senha válida (10+, letras e números) → **Salvar e entrar** | Abre o Início com o nome da pessoa                                      |
| 5   | Sair e entrar com a senha nova                             | Vai direto para o Início                                                |
| 6   | Console antes de trocar: `from('songs').select()`          | Lista vazia (o banco também bloqueia a conta com senha provisória)      |

## Trocar senha (Configurações, todos os perfis)

| #   | Passo                         | Esperado                                       |
| --- | ----------------------------- | ---------------------------------------------- |
| 1   | Senha atual errada            | "A senha atual está incorreta."                |
| 2   | Nova senha igual à atual      | "A nova senha precisa ser diferente da atual." |
| 3   | Tudo certo → **Trocar senha** | "Senha alterada."; entrar de novo com a nova   |

---

# Redefinir senha e funções do ministério

Automatizado em `e2e/fluxos.mjs` (seção REDEFINIR SENHA) e `e2e/api-checks.mjs`
(Edge Function `reset-member-password`).

## Redefinir senha (Integrantes)

| #   | Passo                                                                   | Integrante (Isa)                                    | Admin dono (Ana)                                                                |
| --- | ----------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------- |
| 1   | Abrir Integrantes                                                       | **Sem** botão "Redefinir senha"                     | Botão "Redefinir senha" nos cartões dos outros; **não** no próprio cartão       |
| 2   | **Redefinir senha** → **Cancelar**                                      | —                                                   | Nada muda                                                                       |
| 3   | **Redefinir senha** → confirmar                                         | —                                                   | Senha provisória, aviso "não será mostrada de novo", copiar, WhatsApp, mensagem |
| 4   | A pessoa entra com a senha **antiga**                                   | —                                                   | "E-mail ou senha incorretos."                                                   |
| 5   | A pessoa entra com a senha provisória                                   | —                                                   | Tela **"Defina sua senha"**; depois de salvar, entra normalmente                |
| 6   | Admin que **não** é o dono tenta redefinir a senha de outro admin       | —                                                   | Sem botão; pela API: 403 "Só o dono do ministério pode redefinir a senha de …"  |
| 7   | Console: `supabase.functions.invoke('reset-member-password', { body })` | 403 "Você não tem permissão para redefinir senhas." | 200 (para integrante); 400 para a própria senha                                 |

## Funções do ministério (`/integrantes/funcoes`)

| #   | Passo                                      | Integrante                                                        | Admin                                            |
| --- | ------------------------------------------ | ----------------------------------------------------------------- | ------------------------------------------------ |
| 1   | Abrir Integrantes                          | **Sem** botão "Funções do ministério"                             | Botão "Funções do ministério"                    |
| 2   | Abrir `/integrantes/funcoes` pelo endereço | "Você não tem permissão para gerenciar as funções do ministério." | Lista e formulário                               |
| 3   | **Adicionar função** sem preencher         | —                                                                 | "Informe o nome da função." / "Escolha o grupo." |
| 4   | "Ministro(a)" + **Cantores** → Adicionar   | —                                                                 | Aparece na lista com grupo Cantores              |
| 5   | Mesmo nome de novo                         | —                                                                 | "Já existe uma função com esse nome."            |
| 6   | Trocar o grupo de uma função na lista      | —                                                                 | Fica salvo ao recarregar; selos mudam            |

---

# Base ADVOP: perfis, nova música e atividade recente

Automatizado em `e2e/fluxos.mjs` (seções NOVA MÚSICA, LUCAS e ADMIN desktop),
`e2e/api-checks.mjs` e `supabase/tests/advop.test.sql`.

## Perfis e identidade

| #   | Passo                                       | Esperado                                                           |
| --- | ------------------------------------------- | ------------------------------------------------------------------ |
| 1   | Título da aba e tela de login               | "Ministério de Louvor · ADVOP"                                     |
| 2   | Início no celular                           | "ADVOP" acima da saudação                                          |
| 3   | Instalar o app                              | Ícone com o nome "Louvor ADVOP"                                    |
| 4   | Integrantes                                 | Selos "Cantor(a)" e/ou "Instrumentista"; ninguém com "Liderança"   |
| 5   | Cadastrar integrante (admin)                | Perfis: Integrante e Administração                                 |
| 6   | Lucas (`lider@demo.local`) em Montar escala | "Você não tem permissão para montar escalas." (agora é integrante) |
| 7   | Montar escala (admin) → Cantores            | Só quem tem função vocal; Instrumentistas: só instrumental         |

## Nova música (`/repertorio/nova`, integrante)

| #   | Passo                                                               | Esperado                                                                      |
| --- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| 1   | Repertório → **Nova música**                                        | Formulário (integrante e admin)                                               |
| 2   | Colar cifra com acordes em cima da letra, `[Refrão]`, `[Intro] G D` | "Formato detectado: acordes em cima da letra"; pré-visualização com as partes |
| 3   | Acorde que não existe (ex.: `Xyz` na linha de acordes)              | Não vira acorde (fica como texto); `[Xyz]` em ChordPro gera aviso             |
| 4   | "Tom detectado na cifra" → **usar**                                 | Preenche o tom original                                                       |
| 5   | Salvar sem letra                                                    | Abre a música; a aba Letra tem a letra gerada da cifra                        |
| 6   | Transpor, Editar cifra, Definir tom oficial, **Editar dados**       | Tudo salva para o integrante; **sem** botão Arquivar                          |
| 7   | Colar só letra (sem acordes)                                        | "sem acordes — será salvo como letra"                                         |

## Atividade recente (Mais → Atividade recente, só admin)

| #   | Passo                                 | Integrante                                                          | Admin                                               |
| --- | ------------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------- |
| 1   | Menu Mais                             | **Sem** "Atividade recente"                                         | Com "Atividade recente"                             |
| 2   | Abrir `/atividade`                    | "Você não tem permissão para ver a atividade de todo o repertório." | Lista: música, o que mudou, quem e quando           |
| 3   | Filtro Pessoa / Música                | —                                                                   | Lista filtra                                        |
| 4   | Tocar num item                        | —                                                                   | Abre o histórico da música (onde restaura)          |
| 5   | Console: `rpc('get_recent_activity')` | 42501                                                               | Lista                                               |
| 6   | Histórico de uma música               | Visível (sem Restaurar)                                             | Visível com Restaurar                               |
| 7   | **Arquivar** (admin)                  | —                                                                   | Some do repertório; aparece "Arquivou" na atividade |

---

# Áudios

Automatizado em `e2e/fluxos.mjs` (seção ÁUDIO, com microfone falso do Chromium e um tom
sintético gerado no teste), `e2e/api-checks.mjs` (Storage e limpeza) e
`supabase/tests/media.test.sql`. Nenhum áudio real no repositório.

## Gravar ensaio (`/escalas/<ensaio>`)

| #   | Passo                                      | Esperado                                                                        |
| --- | ------------------------------------------ | ------------------------------------------------------------------------------- |
| 1   | Abrir um evento do tipo **ensaio**         | Seção "Gravações do ensaio" (em culto/evento não aparece)                       |
| 2   | **Gravar ensaio** (autorizar o microfone)  | Cronômetro andando; tamanho de X de 45 MB; "tela acesa" quando o Wake Lock vale |
| 3   | **Pausar** / **Retomar**                   | Cronômetro congela e volta                                                      |
| 4   | **Parar**                                  | "Gravação não enviada" com **Enviar** / **Descartar**                           |
| 5   | **Enviar**                                 | Barra de progresso; aparece em "Gravação N · autor · data · duração"            |
| 6   | Modo avião durante o envio                 | Mensagem de conexão + **Tentar de novo**; a gravação continua no aparelho       |
| 7   | Fechar o app no meio da gravação e reabrir | A gravação aparece como "não enviada"                                           |
| 8   | Gravar ~3 h (ou simular 40 MB)             | Aviso de limite; para sozinha antes de 45 MB                                    |
| 9   | Outro integrante abre o ensaio             | Ouve; **sem** botão Apagar na gravação dos outros                               |
| 10  | Admin                                      | Botão Apagar em todas                                                           |

## Áudio de referência e player (tela da música)

| #   | Passo                                | Esperado                                                          |
| --- | ------------------------------------ | ----------------------------------------------------------------- |
| 1   | **Enviar áudio** com arquivo > 45 MB | "O arquivo tem X MB; o limite é 45 MB…" (não envia)               |
| 2   | Arquivo que não é áudio              | "Escolha um arquivo de áudio…"                                    |
| 3   | Arquivo de áudio válido              | Barra de progresso; aparece com player                            |
| 4   | Tocar; **75%** / **50%**             | Mais devagar, mesmo tom                                           |
| 5   | Subir meio tom na **cifra**          | Tom do áudio sobe junto (+1); "Acompanhar o tom da cifra" marcado |
| 6   | − / + do **tom do áudio**            | Ajuste manual; "Acompanhar" desmarca                              |
| 7   | Navegador sem AudioWorklet           | Aviso; velocidade continua funcionando (sem mudar o tom)          |

## Gravar na tela da música e nome do áudio

| #   | Passo                                              | Esperado                                                                              |
| --- | -------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 1   | Música → **Gravar** (ao lado de **Enviar áudio**)  | Cronômetro, tamanho de X de 45 MB, "tela acesa"; **Pausar** / **Retomar** / **Parar** |
| 2   | **Parar** → **Enviar**                             | Barra de progresso; depois, "Dê um nome a este áudio"                                 |
| 3   | Tocar em **Voz guia** (sugestão) → **Salvar nome** | Aparece na lista como "Voz guia"                                                      |
| 4   | **Agora não**                                      | Aparece como "Áudio N"                                                                |
| 5   | Tocar a gravação; subir meio tom na cifra; 75%     | Tom acompanha a cifra; velocidade muda sem mudar o tom                                |
| 6   | **Renomear** (autor ou admin)                      | Troca o nome; outra pessoa não vê o botão                                             |
| 7   | Música com 3 áudios                                | "Esta música já tem 3 áudios de referência…"; **Gravar** e **Enviar áudio** travados  |
| 8   | Console: 4º envio pela API                         | Recusado pelo bucket e pelo banco (mensagem em português)                             |
| 9   | Espaço acima de 90% de 1 GB (admin, Configurações) | Aviso "novos áudios estão bloqueados"; envio recusado com mensagem                    |
| 10  | Fechar o app gravando na música e reabrir a música | A gravação aparece como "não enviada"                                                 |

## Espaço e limpeza

| #   | Passo                                            | Esperado                                              |
| --- | ------------------------------------------------ | ----------------------------------------------------- |
| 1   | Configurações (admin)                            | "Espaço dos áudios": X de 1 GB, ensaios e referências |
| 2   | Configurações (integrante)                       | Sem o card                                            |
| 3   | Actions → Limpeza de gravações antigas → dry run | Lista do que seria apagado, sem apagar                |
| 4   | Chamar a função sem o segredo                    | 401                                                   |

# Fase I — Fale com a gente e Ajuda

Automatizado no E2E (`e2e/fluxos.mjs`, bloco "FASE I"). Para conferir à mão, use a integrante
(Isa), o admin (Ana) e uma segunda integrante (Lucas). Para o WhatsApp, use um número fictício em
ambiente de teste.

## Enviar (Mais → Fale com a gente)

| #   | Passo                                              | Esperado                                                                     |
| --- | -------------------------------------------------- | ---------------------------------------------------------------------------- |
| 1   | **Enviar** sem escolher o tipo ou com 2 letras     | Mensagem explicando o que falta; nada é enviado                              |
| 2   | Escolher **Ideia** e escrever                      | Contador "N de 2000 caracteres"; "Isto vai junto" mostra página, versão etc. |
| 3   | Desmarcar "Incluir informações do aparelho"        | O quadro some; a mensagem chega "Sem informações do aparelho"                |
| 4   | **Enviar**                                         | Confirmação; aparece em "Minhas mensagens" como **Nova**                     |
| 5   | Modo avião, escrever, fechar o app e abrir de novo | **Enviar** desativado com a explicação; o texto continua lá                  |
| 6   | Enviar a 11ª mensagem no mesmo dia                 | "Você já enviou 10 mensagens hoje. Tente de novo amanhã."                    |

## Caixa de entrada (Mais → Caixa de entrada, admin)

| #   | Passo                               | Esperado                                                              |
| --- | ----------------------------------- | --------------------------------------------------------------------- |
| 1   | Abrir "Mais" com mensagem nova      | Número ao lado de **Caixa de entrada**; aviso no sino                 |
| 2   | Filtrar por **Tipo** e **Situação** | Lista da mais recente para a mais antiga, filtrada                    |
| 3   | **Ver e responder**                 | Texto inteiro e as informações do aparelho                            |
| 4   | Mudar a situação, responder, Salvar | "Salvo. Quem enviou recebe um aviso."                                 |
| 5   | Entrar como a autora                | Aviso "Sua mensagem foi respondida"; resposta e situação em texto     |
| 6   | Entrar como outra integrante        | Não vê a mensagem, nem a caixa (nem pelo endereço direto), nem avisos |

## WhatsApp de suporte (Configurações, admin)

| #   | Passo                                          | Esperado                                                 |
| --- | ---------------------------------------------- | -------------------------------------------------------- |
| 1   | Digitar menos de 10 números e salvar           | "Informe o número com DDD (de 10 a 13 números)."         |
| 2   | Salvar com DDD (com ou sem parênteses e traço) | "Número salvo."; integrante vê **Falar pelo WhatsApp**   |
| 3   | Tocar no botão no celular                      | WhatsApp abre no número, com o nome da pessoa e o do app |
| 4   | Salvar o campo em branco                       | O botão some para todos                                  |

## Ajuda (Mais → Ajuda)

| #   | Passo                           | Esperado                       |
| --- | ------------------------------- | ------------------------------ |
| 1   | Abrir cada pergunta             | Resposta curta; fecha ao tocar |
| 2   | **Não achou? Fale com a gente** | Abre o formulário              |

## Excluir música definitivamente (admin)

| #   | Passo                                                  | Esperado                                                        |
| --- | ------------------------------------------------------ | --------------------------------------------------------------- |
| 1   | Numa música ativa, abrir o menu ⋯                      | Há **Excluir** (arquiva), mas não **Excluir definitivamente**   |
| 2   | Arquivar e abrir **Repertório → Arquivadas**           | **Desarquivar** e **Excluir definitivamente** na linha          |
| 3   | Tocar em **Excluir definitivamente**                   | Mostra o que será perdido; botão desligado até digitar o título |
| 4   | Digitar o título em minúsculas, com espaços nas pontas | O botão liga                                                    |
| 5   | Confirmar                                              | Aviso de música excluída; ela não aparece mais em lugar nenhum  |
| 6   | Conferir **Mais → Atividade recente**                  | "Excluiu a música definitivamente"                              |
| 7   | Entrar como integrante                                 | Não há "Arquivadas" nem opção de excluir de vez                 |

## Excluir música: bloqueio por escala futura

| #   | Passo                                                                       | Esperado                                                                     |
| --- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| 1   | Arquivar uma música que está num culto futuro e tentar excluir              | Não deixa; lista os eventos, com link                                        |
| 2   | Tirar a música desses repertórios (ou cancelar os eventos) e tentar de novo | Deixa excluir                                                                |
| 3   | Excluir uma música usada só em eventos passados                             | Avisa quantos eventos perdem o item; a numeração do repertório segue 1, 2, 3 |

## Excluir comunicado (admin)

| #   | Passo                                                 | Esperado                  |
| --- | ----------------------------------------------------- | ------------------------- |
| 1   | Abrir um comunicado, menu ⋯ → **Excluir** e confirmar | Some da lista e do Início |
| 2   | Entrar como integrante                                | O comunicado não aparece  |

## Tutorial guiado

| #   | Passo                                                             | Esperado                                                               |
| --- | ----------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 1   | Entrar com uma conta nova                                         | Privacidade → escolha do tema → só então o tutorial do Início          |
| 2   | **Próximo** e **Voltar**                                          | O destaque acompanha o que é explicado; "Passo X de Y" e a barra andam |
| 3   | **Concluir** e recarregar                                         | Pequena animação no último passo; não aparece de novo                  |
| 4   | Abrir Escalas, Repertório, uma música, Agenda, Comunicados e Mais | Cada tela mostra o seu tutorial só na primeira vez                     |
| 5   | **Pular tutorial** (ou Esc no computador)                         | Fecha e não volta                                                      |
| 6   | Mudar de tela com o botão voltar do aparelho no meio do tutorial  | Fecha; volta a aparecer na próxima visita                              |
| 7   | Entrar como integrante                                            | Não há passos de montar escala, publicar comunicado etc.               |

## Rever o tutorial

| #   | Passo                                      | Esperado                                                        |
| --- | ------------------------------------------ | --------------------------------------------------------------- |
| 1   | Tocar no **?** no alto da tela             | O tutorial daquela tela recomeça do início                      |
| 2   | **Mais → Ajuda → Tutoriais → Agenda**      | Abre a Agenda já com o tutorial                                 |
| 3   | **Rever todos**                            | Volta ao Início com o tutorial; as outras telas mostram de novo |
| 4   | Entrar com a mesma conta em outro aparelho | O que já foi visto não se repete                                |

## Tutorial sem internet, no tema escuro e no celular

| #   | Passo                                                                                     | Esperado                                                                  |
| --- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 1   | Em modo avião, abrir telas já vistas                                                      | Nenhum tutorial repetido e nada trava                                     |
| 2   | Em modo avião, concluir um tutorial ainda não visto; reconectar e abrir em outro aparelho | Continua marcado como visto                                               |
| 3   | Em modo avião, abrir **Ajuda**                                                            | **Rever todos** desligado                                                 |
| 4   | Tema escuro                                                                               | Textos e botões do cartão legíveis                                        |
| 5   | Celular (inclusive iPhone)                                                                | Cartão embaixo, acima da área do sistema; não cobre o que está explicando |
| 6   | Computador                                                                                | Balão perto do elemento, sem sair da janela                               |
| 7   | Com "reduzir movimento" ligado no aparelho                                                | Sem animações                                                             |

## Excluir evento (admin)

| #   | Passo                                                        | Esperado                                                                   |
| --- | ------------------------------------------------------------ | -------------------------------------------------------------------------- |
| 1   | Num evento futuro ativo, abrir o menu ⋯                      | Há **Cancelar evento**, mas não **Excluir evento**                         |
| 2   | Cancelar e abrir o menu ⋯ de novo                            | Aparecem **Reativar evento** e **Excluir evento**                          |
| 3   | **Excluir evento** num evento sem gravação                   | Mostra quantas pessoas e músicas há; confirma sem digitar nada             |
| 4   | Confirmar                                                    | Volta para Escalas com o aviso; o evento sai da Agenda e do Início         |
| 5   | **Excluir evento** num ensaio com gravação                   | Botão desligado até digitar o título (maiúsculas e espaços nas pontas: ok) |
| 6   | Num evento que já terminou e não foi cancelado               | **Excluir evento** aparece                                                 |
| 7   | Entrar como integrante                                       | Não há **Excluir evento**; ninguém recebeu aviso da exclusão               |
| 8   | Tocar numa notificação antiga do evento excluído             | "Evento não encontrado" com o botão **Voltar para as escalas**             |
| 9   | Excluir um evento com comunicado agendado para a equipe dele | O diálogo avisa que o comunicado ficará sem destinatários                  |
