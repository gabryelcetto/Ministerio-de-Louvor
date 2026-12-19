# Ministério de Louvor

App web instalável (PWA) para o ministério de louvor de uma igreja: escalas, agenda, repertório
com cifras transponíveis, gravação de ensaios, comunicados e notificações — pensado para usar no
celular, inclusive tocando. Em uso na **ADVOP** (Louvor ADVOP) desde dezembro de 2026, em
**piloto** com um grupo pequeno.

- **Escalas e agenda:** quem toca/canta em cada culto, ensaio ou evento; montar escala com
  funções; confirmação ("Confirmo" / "Não posso") com sugestão de substituto; dias em que a pessoa
  não pode; notificação para quem entra ou sai.
- **Repertório:** busca sem acento, letra e cifra (ChordPro) com troca de tom na hora, tom oficial
  e "tom do dia" de cada culto, histórico de alterações com restauração, áudios de referência com
  troca de tom e velocidade.
- **Cadastro de música com ajuda:** busca no YouTube por nome ou link colado, sugestão de letra,
  letra e cifra em campos separados e atalho para achar a cifra.
- **Na música:** até 5 vídeos do YouTube com player no app, velocidade ajustável e rolagem
  automática.
- **Sem internet:** cifras, letras e escalas já abertas continuam disponíveis no aparelho.
- **Ensaios:** gravação direto no celular, com envio mesmo se a internet cair no meio.
- **Comunicados, integrantes e notificações**, com tutorial guiado na primeira visita a cada tela e
  o canal **Fale com a gente** para problemas e ideias.
- **Permissões por perfil** (admin e integrante) e por pessoa, garantidas no banco (RLS).
- **Custo zero:** só planos gratuitos (Supabase, Cloudflare, GitHub). O app avisa os
  administradores antes de o plano gratuito travar (ver "Aviso de uso do plano gratuito").

## Estado do projeto

| Quando           | O quê                                                                                               |
| ---------------- | --------------------------------------------------------------------------------------------------- |
| Dezembro de 2026 | **Piloto de cerca de 30 dias** com o grupo do ministério: corrigir erros e ajustar o que atrapalha  |
| Janeiro de 2027  | **Migração** para contas em nome do ministério (banco, hospedagem e repositório), sem mudar o custo |

Durante o piloto só entram correções e ajustes pequenos. Pendências e decisões:
[`docs/pendencias.md`](docs/pendencias.md) e [`docs/diario-de-bordo.md`](docs/diario-de-bordo.md).

## Stack

| Parte         | Tecnologia                                                           |
| ------------- | -------------------------------------------------------------------- |
| Interface     | React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui, React Router |
| Dados no app  | TanStack Query, `@supabase/supabase-js`                              |
| Banco e login | Supabase (Postgres com RLS, Auth, RPCs em SQL)                       |
| No servidor   | Supabase Edge Functions (Deno), em `supabase/functions`              |
| PWA           | `vite-plugin-pwa` com service worker próprio (`src/sw.ts`)           |
| Testes        | Vitest, pgTAP (`supabase/tests`), Playwright (`e2e`) e StrykerJS     |
| Hospedagem    | Cloudflare Workers (arquivos estáticos, `wrangler.jsonc`)            |

Mais detalhes de cada decisão em [`docs/diario-de-bordo.md`](docs/diario-de-bordo.md); o que
está em aberto, em [`docs/pendencias.md`](docs/pendencias.md).

| Documento                                                  | Para que serve                                 |
| ---------------------------------------------------------- | ---------------------------------------------- |
| [`docs/go-live.md`](docs/go-live.md)                       | conferências do piloto e o que fazer se falhar |
| [`docs/seguranca.md`](docs/seguranca.md)                   | teste de ataque, CSP e limite de login         |
| [`docs/roteiro-de-teste.md`](docs/roteiro-de-teste.md)     | roteiro de teste manual                        |
| [`docs/teste-em-celulares.md`](docs/teste-em-celulares.md) | conferência no iPhone e no Android             |
| [`ops/backup/README.md`](ops/backup/README.md)             | backup e restauração                           |

## Rodar localmente

Requisitos: Node.js LTS e npm. Para o banco local, também Docker.

```bash
npm ci
cp .env.example .env.local   # preencha com a URL e a chave pública do Supabase (ver abaixo)
npm run dev                  # http://localhost:5173
```

Outros comandos:

```bash
npm run lint        # ESLint
npm run typecheck   # TypeScript
npm test            # Vitest
npm run build       # build de produção em dist/
npm run test:coverage   # Vitest com cobertura e limites (ver "Qualidade")
npm run test:arch       # testes de arquitetura (dependency-cruiser)
```

### Banco local (opcional, com Docker)

```bash
npx supabase start       # sobe Postgres + Auth locais, aplica migrations e seed
npx supabase test db     # testes pgTAP de RLS e triggers
```

O `npx supabase start` mostra a URL e a chave pública locais para o `.env.local`.

**Igual à nuvem:** projetos novos do Supabase não concedem privilégios de tabela em `public` para
`anon`/`authenticated`, mas o Supabase local concede. Para o banco local se comportar como a
nuvem (e um GRANT esquecido aparecer como erro), suba-o assim — é o que o CI e o E2E fazem:

```bash
cp supabase/ci/simular-nuvem.sql supabase/migrations/00000000000000_simular_nuvem.sql  # fica fora do Git
npx supabase db reset    # recria o banco aplicando a simulação antes das migrations
npx supabase test db
```

Toda tabela nova precisa de GRANT explícito (ver `CLAUDE.md`); `npm run check:grants` confere.

Tipos do banco (sempre que criar uma migration):

```bash
npx supabase gen types typescript --local > src/types/database.types.ts
```

`database.types.ts` é gerado (não edite). Os tipos de domínio e o estreitamento das colunas com
CHECK ficam em `src/types/app.types.ts`.

### Teste de ponta a ponta com dados reais (CI)

O workflow **E2E (dados reais)** (`.github/workflows/e2e.yml`) roda em todo PR: sobe o Supabase
local no runner, roda o pgTAP, gera os tipos, cria os usuários demo (senha aleatória),
executa `supabase/demo-users.sql`, confere as permissões chamando a API direto
(`e2e/api-checks.mjs`) e percorre o app com Playwright com os usuários demo, no celular e no
computador (`e2e/varredura.mjs` e `e2e/fluxos.mjs`). O artefato pequeno **tipos** (o `database.types.ts` gerado) sai sempre; as capturas de tela e o
relatório ficam no artefato **e2e-output**, enviado só se o E2E falhar (guardado por 3 dias).

Para rodar na sua máquina (com o Supabase local no ar e `npm run dev`):

```bash
npm i --no-save playwright && npx playwright install chromium
eval "$(npx supabase status -o env)"
export DEMO_PASSWORD='uma-senha-só-de-teste'
node e2e/create-demo-users.mjs
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f supabase/demo-users.sql
node e2e/api-checks.mjs && node e2e/varredura.mjs && node e2e/fluxos.mjs
```

## Qualidade

Quatro camadas automáticas, todas no CI. As três primeiras rodam na sua máquina sem banco nem
Docker.

| O quê                                      | Comando                 | O que mede                                                                                                                                                                                                                     | Onde reprova                                                                                                                   |
| ------------------------------------------ | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| Cobertura (teste estrutural, caixa-branca) | `npm run test:coverage` | Quanto do código os testes executam: statements, branches (cada lado de um `if`/`?:`), functions e lines                                                                                                                       | Projeto < 70% de linhas; `src/lib` < 90% de linhas ou < 85% de branches                                                        |
| Arquitetura                                | `npm run test:arch`     | As regras de dependência entre pastas (dependency-cruiser, `.dependency-cruiser.cjs`)                                                                                                                                          | `src/lib` importando React, Supabase ou camadas de cima; uma feature importando arquivo interno de outra; dependência circular |
| Mutação                                    | `npm run test:mutation` | Se os testes **percebem** quando o código muda: o Stryker altera o código ("mutantes") e confere se algum teste falha                                                                                                          | Score < 65% (limites: alto 85, baixo 70, quebra 65)                                                                            |
| QA automatizado                            | `npm run qa`            | Todas as telas em Chromium, WebKit (Safari/iPhone) e Firefox, em 375x667, 390x844, 768x1024 e 1440x900, com admin e integrante: acessibilidade (axe), console, respostas da API, largura da tela, tema escuro e casos de borda | Problema crítico ou alto                                                                                                       |

**Cobertura.** Relatório em `coverage/index.html` (no CI: artefato **cobertura** e resumo no
job). Os testes de tela usam happy-dom e Testing Library com um Supabase de mentira
(`src/test/fake-supabase.ts`, dados em `src/test/fixtures.ts`), sem rede nem banco. Para um
arquivo de teste usar o DOM, comece com `// @vitest-environment happy-dom`.

**Arquitetura.** Camadas: `src/lib` (TypeScript puro), `src/services` (cliente Supabase),
`src/hooks` (hooks React genéricos), `src/components`, `src/features/<x>` e `src/app`. Uma
feature usa outra só por `@/features/<outra>` (o `index.ts` dela).

**Mutação.** Mira `src/lib/**` e os módulos puros das features (lista em `stryker.config.mjs`).
A execução completa leva de 30 a 50 min num notebook; o relatório fica em
`reports/mutation/index.html`. Depois de uma completa, `npm run test:mutation:incremental` testa
só o que mudou. No CI, o job **Mutação** roda incremental nos PRs que mexem nesses arquivos e
completo toda segunda às 03:00 (artefato **mutacao** e score no resumo). No Windows, rode no
PowerShell aberto em `C:\` (com `C` maiúsculo), como o Vitest (pendência 2).

**QA.** Precisa do Supabase local com os usuários demo e do app rodando, como no E2E acima:

```bash
npm i --no-save playwright && npx playwright install chromium webkit firefox
BASE=http://127.0.0.1:5173 node e2e/qa.mjs
# Mais rápido: QA_BROWSERS=chromium QA_SIZES=390x844 QA_SKIP_EDGE=1 node e2e/qa.mjs
```

O resultado fica em `qa-output/` (`qa-results.json`, `resumo.md` e prints). O relatório de cada
rodada comentada fica em `docs/qa/`.

## Configurar o Supabase (projeto na nuvem)

1. Crie um projeto em [supabase.com](https://supabase.com) (o plano gratuito basta).
2. Ligue o repositório ao projeto e envie o banco (migrations + dados de demonstração):

   ```bash
   npx supabase login
   npx supabase link --project-ref SEU_PROJECT_REF
   npx supabase db push --include-seed
   ```

   O `PROJECT_REF` está na URL do painel: `supabase.com/dashboard/project/SEU_PROJECT_REF`.

3. Em **Authentication → Sign In / Providers**, deixe **desligado** "Allow new users to sign up":
   os usuários são criados pela liderança, não por cadastro aberto.
4. Crie os usuários de demonstração em **Authentication → Users → Add user** (marque "Auto
   Confirm User"): `admin@demo.local`, `lider@demo.local` e `integrante@demo.local` — ou outros
   e-mails, trocando-os no topo do script.
5. No **SQL Editor**, rode o conteúdo de
   [`supabase/demo-users.sql`](supabase/demo-users.sql). Ele cria o perfil de quem ainda não
   tem, define papéis (um admin dono e dois integrantes; o e-mail `lider@demo.local` é antigo),
   funções no ministério e escalas nos eventos do seed. Pode rodar de novo sem duplicar nada.
6. Em **Project Settings → API**, copie a **URL** e a **chave pública** (publishable) para o
   `.env.local`:

   ```
   VITE_SUPABASE_URL=https://SEU_PROJECT_REF.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```

   Só valores públicos vão para o frontend. **Nunca** coloque a chave secreta / `service_role`
   no `.env.local` nem no código.

7. Em **Authentication → URL Configuration**, ponha o endereço onde o app vai rodar em "Site URL"
   (ex.: `http://localhost:5173` no desenvolvimento, o domínio da Cloudflare em produção).
8. **Regra de senha** (a mesma do app e do `supabase/config.toml`): em **Authentication →
   Providers → Email** (ou **Authentication → Policies**, conforme a versão do painel), defina
   "Minimum password length" = **10** e "Password requirements" = **Letters and digits**.

## Edge Functions

| Função                                                      | O que faz                            | Configuração extra                   |
| ----------------------------------------------------------- | ------------------------------------ | ------------------------------------ |
| `login`                                                     | login com espera após senhas erradas | `AUTH_SECRET_KEY` (opcional)         |
| `change-password`                                           | troca da própria senha               | `AUTH_SECRET_KEY` (opcional)         |
| `invite-member`                                             | cadastra integrante                  | —                                    |
| `change-email`, `admin-change-email`, `confirm-password`    | e-mail e confirmação de senha        | —                                    |
| `revoke-sessions`, `mfa-recovery`                           | sessões e códigos do 2FA             | —                                    |
| `export-my-data`, `delete-my-account`, `transfer-ownership` | dados da pessoa e posse              | —                                    |
| `reset-member-password`                                     | admin redefine a senha de alguém     | —                                    |
| `song-lookup`                                               | busca de músicas, letra e sugestões  | `YOUTUBE_API_KEY` (opcional)         |
| `purge-old-recordings`                                      | apaga gravações de ensaio antigas    | `CRON_SECRET`                        |
| `send-push`                                                 | avisos no celular (Web Push)         | chaves VAPID e `PUSH_WEBHOOK_SECRET` |

```bash
npx supabase functions deploy NOME --use-api
```

O `verify_jwt` de cada uma está em `supabase/config.toml`. O merge na `main` **não** publica
funções nem migrations: publique-as **antes** do merge que depende delas.

## Perfis e permissões (ADVOP)

O ministério tem **cantores**, **instrumentistas** e o **administrador**. Na prática há dois
perfis de acesso: **Integrante** (`member`) e **Administração** (`admin`). Os grupos
(cantor(a)/instrumentista) vêm das funções de cada pessoa (`ministry_functions.section`) e servem
só para selos e para filtrar a montagem de escala — **não** dão permissão.

| Permissão                | O que libera                                       | Integrante | Admin |
| ------------------------ | -------------------------------------------------- | :--------: | :---: |
| (todo integrante ativo)  | ver escalas, agenda, repertório; editar letra      |     ✅     |  ✅   |
| `chords.edit_official`   | editar a cifra (cifra nova já entra como oficial)  |     ✅     |  ✅   |
| `songs.set_official_key` | definir o tom oficial                              |     ✅     |  ✅   |
| `songs.manage`           | cadastrar música ("Nova música") e editar os dados |     ✅     |  ✅   |
| `songs.delete`           | arquivar e excluir música                          |     —      |  ✅   |
| `history.restore`        | restaurar versões no histórico                     |     —      |  ✅   |
| `history.view_all`       | ver a **Atividade recente** de todo o repertório   |     —      |  ✅   |
| `schedules.manage`       | montar escala e o repertório do evento             |     —      |  ✅   |
| `events.manage`          | criar/editar/cancelar/excluir eventos              |     —      |  ✅   |
| `announcements.manage`   | publicar comunicados                               |     —      |  ✅   |
| `members.manage`         | cadastrar integrantes, perfis e funções            |     —      |  ✅   |
| `members.view_contacts`  | ver o telefone dos integrantes                     |     —      |  ✅   |
| `permissions.manage`     | mudar permissões; cadastrar administradores        |     —      |  ✅   |
| `feedback.manage`        | ler e responder o Fale com a gente                 |     —      |  ✅   |

- O **histórico de cada música** é visível para todos; a visão geral (Atividade recente) é só do
  admin.
- Exceções por pessoa: `user_permissions` (`grant`/`deny`), que valem mais que o padrão do
  perfil.
- Quem decide é o banco (`has_permission`, RLS e triggers); esconder botão é só conforto.
- O valor `leader` continua no enum do banco, mas ninguém usa (uma CHECK impede).

## Presença, uso sem internet e avisos no celular

- **Presença:** quem está na escala responde "Confirmo" ou "Não posso" (pode sugerir quem vai no
  lugar); quem monta a escala é avisado da recusa.
- **Indisponibilidade:** cada pessoa marca os dias em que não pode; só ela e quem monta escala veem.
- **Sem internet:** o que foi aberto fica salvo no aparelho por 7 dias, e as músicas das próximas
  escalas são baixadas ao abrir o app. Áudios e players não funcionam, e o que grava fica
  desativado. Sair da conta apaga o que foi salvo.
- **Avisos no celular (opcional):** só aparecem com `VITE_VAPID_PUBLIC_KEY` no build, a função
  `send-push` publicada com as chaves e os segredos `send_push_url` e `send_push_secret` no Vault.

## Busca de músicas, letra e player

Em **Nova música**, a primeira caixa aceita o nome da música ou um link do YouTube (inclusive
YouTube Music). Mostra o que já está no repertório; **Buscar** procura no YouTube (precisa da chave,
veja abaixo). Escolher um vídeo o guarda na música, preenche título e artista que estiverem vazios e
procura a letra no LRCLIB. A letra só entra no formulário se a pessoa confirmar. Sem a chave, o
atalho **Procurar no YouTube** e colar o link continuam funcionando.

```bash
npx supabase functions deploy song-lookup --use-api
```

Publique **antes** de colocar o app novo no ar. Sem a função, a tela avisa "Busca indisponível
agora" e o cadastro manual continua funcionando.

Para desligar só a busca de letra, mude `LYRICS_LOOKUP_ENABLED` para `false` em
`supabase/functions/_shared/song-lookup.ts` e publique a função de novo (o app sai no merge).

Os atalhos "Procurar no YouTube" e "Procurar a cifra na internet" só abrem uma pesquisa em outra
aba. **Letra** e **Cifra (acordes)** são campos separados: colar a cifra preenche a letra vazia, e a
letra preenchida nunca é trocada sozinha.

### Busca e sugestões no YouTube (chave gratuita)

A busca por nome da **Nova música** (ação `videos`, até 8 vídeos) e o botão **Sugerir vídeo do
YouTube** (seção "Vídeo do YouTube" da música, para quem tem `songs.manage`; ação `links`, até 5)
usam a API oficial do YouTube. Cada resultado traz capa, título, canal, duração e o atalho para
assistir antes de escolher; nada é adicionado sozinho. O app **não** usa Odesli/song.link.

**Como funciona (ação `links` da `song-lookup`).** A chave fica só no segredo `YOUTUBE_API_KEY` da
função: nunca no app, no repositório ou em log. Sem a chave, o bloco avisa que as sugestões não
estão ativadas e os botões de busca continuam. A função pede ao YouTube `search.list` e
`videos.list`, pontua cada vídeo (duração ±8%, penaliza cover, karaokê, playback, instrumental e ao
vivo, prefere canal oficial ou "- Topic") e devolve os 5 melhores. Na busca por nome, a ordem do
próprio YouTube vale, e só cover, karaokê e parecidos vão para o fim.

**Cota.** `search.list` custa **100 unidades** e `videos.list` 1; a cota gratuita padrão é de 10.000
unidades por dia para o projeto do Google (≈ 99 buscas novas por dia, somando todo mundo). Para não
estourar:

- **Cache de 7 dias** no banco (`lookup_cache`). A política de dados do YouTube permite guardar as
  respostas por até 30 dias; usamos o menor prazo. Acerto de cache não gasta cota nem conta no limite
  da pessoa. A chave do cache é um hash da busca: nada do que foi digitado fica guardado.
- **40 buscas novas por pessoa por dia** (`lookup_usage`, dia de São Paulo). O servidor decide: o
  `user_id` vem do JWT, nunca do pedido. Passou disso, ou o YouTube respondeu 403 `quotaExceeded`,
  o bloco avisa "o limite de hoje acabou" e os botões de busca continuam.
- A busca só roda quando a pessoa toca no botão (nunca ao digitar nem ao abrir a tela).

As duas tabelas têm RLS ligado, **nenhuma policy** e nenhum privilégio para `anon`/`authenticated`:
só a `service_role` (a função) chega nelas, por RPCs (`lookup_cache_get`, `lookup_cache_put`,
`lookup_usage_take`). A limpeza roda de hora em hora pelo pg_cron.

**Passo a passo do dono** (sem isto, a busca por nome e as sugestões ficam desligadas):

1. No [Google Cloud Console](https://console.cloud.google.com/), crie um projeto (grátis) e ative a
   **YouTube Data API v3**.
2. _APIs e serviços → Credenciais → Criar credenciais → Chave de API_. Em "Restrições de API",
   escolha **só** a YouTube Data API v3. (Restrição por site não serve: a chamada sai do servidor.)
3. Guarde a chave **no Supabase, nunca no repositório**:
   `npx supabase secrets set YOUTUBE_API_KEY=cole-a-chave-aqui` (com `--project-ref` se precisar).
4. Aplique a migration e publique a função (nessa ordem, **antes** do merge que depende delas):
   `npx supabase db push --remote` e `npx supabase functions deploy song-lookup --use-api`.

Para desligar de novo, apague o segredo (`npx supabase secrets unset YOUTUBE_API_KEY`).

### Vídeo da música

Cada música tem até **5 vídeos** (tabela `song_links`): quem tem `songs.manage` adiciona e remove,
todo integrante ativo ouve. Links antigos do Spotify ou do Deezer continuam guardados (quem edita
pode removê-los), mas não tocam mais no app. A coluna `songs.media_url` ficou só por
compatibilidade.

O player é carregado depois do toque em "Ouvir", um de cada vez, e fica preso no topo enquanto está
aberto. O app não baixa nem guarda o áudio do YouTube.

**Rolar** (no rodapé da música) desce a letra/cifra em três velocidades e para ao tocar na tela.

## Modo Acompanhar (letra que segue o vídeo ou o áudio)

Na aba **Ouvir** da música, **Acompanhar com a letra** abre uma tela cheia: o vídeo do YouTube (ou o
áudio de referência) toca em cima e a letra/cifra embaixo acende a linha que está sendo cantada,
rolando sozinha (a linha atual fica um pouco acima do meio). Rolar com o dedo pausa o acompanhamento
por 4 segundos; tocar numa linha pula para ela. Cifra e Letra se alternam; o tom da tela vale para os
acordes. A tela fica ligada enquanto o modo está aberto. O endereço `?acompanhar=1` abre o modo direto; o botão Voltar do celular fecha.

**Tempos:** cada fonte (vídeo ou áudio) tem os seus, na tabela `song_timings` — só números e uma
impressão digital curta de cada linha, **nunca a letra**. Quem pode editar músicas (`songs.manage`)
toca em **Marcar tempos**, ouve (a 0,75×) e toca em **Próxima linha** (ou Espaço) quando cada linha
começa; no fim, revisa linha a linha (±0,1 / ±0,5 s), ajusta tudo de uma vez e salva. Sem tempos, o
modo avisa "ainda sem tempos; marque para acompanhar" e oferece a rolagem automática. Se a letra
mudar depois, as marcas são reencontradas pela impressão digital; as que não acharem linha ficam
sinalizadas (nunca somem sozinhas).

**Passo a passo do dono** (não há função nem segredo novos):

1. Antes do merge, confira o PR: o CI (pgTAP e E2E) precisa estar verde.
2. `npx supabase db push --remote --dry-run` (deve listar só `20261215090000_song_timings.sql`) e
   depois `npx supabase db push --remote`.
3. Depois do deploy do app, abra uma música com link do YouTube → Ouvir → Acompanhar com a letra →
   Marcar tempos.

A política de segurança (CSP) passou a liberar `script-src https://www.youtube.com`, só para a API
do player (`docs/seguranca.md`).

## Fale com a gente e Ajuda

- **Mais → Fale com a gente:** problema, ideia ou dúvida (até 10 por pessoa por dia), com as
  informações do aparelho se a pessoa deixar. Quem tem `feedback.manage` responde em
  **Mais → Caixa de entrada**.
- **WhatsApp de suporte:** cadastrado em Configurações → Atendimento (`permissions.manage`). Fica
  só no banco (`app_settings`); **nunca coloque o número no código ou nos seeds**.
- **Mais → Ajuda:** perguntas frequentes em `src/features/suporte/components/help-page.tsx`.

## Tutorial guiado

Na primeira visita a cada tela principal, o app explica o que há nela. O **?** no topo repete o
tutorial da tela, e **Mais → Ajuda → Tutoriais** repete qualquer um (ou todos). Os textos ficam em
`src/features/tour/tours.ts`; para mostrar uma novidade a quem já viu, suba a `version` da tela e
acrescente o passo com `since` igual a ela.

## Excluir música

"Excluir" arquiva a música (some da lista; dá para desarquivar). Em **Repertório → Arquivadas**,
quem tem `songs.delete` pode **excluir definitivamente**, desde que a música não esteja no
repertório de um evento que ainda vai acontecer.

## Excluir evento

Quem tem `events.manage` pode **excluir** um evento **cancelado ou já terminado** (menu ⋯ do
evento): saem junto a equipe, o repertório do evento e as gravações. Não dá para desfazer.

## Aviso de uso do plano gratuito

O plano gratuito do Supabase tem limites: com mais de **500 MB** no banco, o projeto passa a só
ler (não grava mais) e o Storage tem **1 GB**. Para ninguém ser pego de surpresa, uma tarefa diária
no próprio banco (`pg_cron`, tarefa `aviso-uso-do-plano`) mede os dois. Ao passar de **85%**, cria
**uma** notificação para cada pessoa com `permissions.manage` e grava em `audit_logs`; só avisa de
novo depois de voltar abaixo de **80%** e subir outra vez.

- **Onde ver:** Configurações mostra o uso do banco e dos áudios, com as porcentagens.
- **Onde ficam os limites:** tabela `usage_limits` (migration `20261208110000_usage_alerts.sql`);
  a leitura do uso exige `permissions.manage`.
- **O que fazer ao receber o aviso:** apagar gravações de ensaio antigas e conferir o que mais
  ocupa espaço. Se não bastar, falar com o responsável técnico.
- Nada disso gera cobrança: sem upgrade e sem cartão, o plano gratuito trava em vez de cobrar.

## Áudios: gravação de ensaio e áudio de referência

- **Gravar ensaio** (detalhe de um evento do tipo _ensaio_): grava no próprio celular com áudio
  comprimido (Opus ~32 kbps; no iPhone, AAC ~48 kbps), com cronômetro, pausar/retomar e tela acesa
  (Wake Lock). Os pedaços vão para o **IndexedDB durante a gravação**: se o app fechar ou a
  internet cair, a gravação aparece como "não enviada". Envio com barra de progresso e "Tentar de
  novo"; aviso antes de chegar em 45 MB.
- **Áudio de referência** (tela da música): **Gravar** na hora (o mesmo gravador do ensaio:
  compressão, tela acesa, pausar/retomar, pedaços no aparelho, envio com progresso e "Tentar de
  novo", aviso de 45 MB) ou **Enviar áudio** (arquivo até 45 MB). No máximo **3 por música**.
- **Nome do áudio:** depois de gravar ou enviar, o app pede um nome (sugestões "Voz guia",
  "Arranjo", "Ensaio"; até 60 caracteres, opcional). O autor ou o admin podem **Renomear** depois.
- **Player com tom e velocidade, sem servidor:** velocidade de 50% a 150% sem mudar o tom (o vídeo do
  YouTube, em passos de 25%) e tom em
  semitons sem mudar o andamento, com [SoundTouch](https://github.com/cutterbl/SoundTouchJS)
  (`@soundtouchjs/audio-worklet`, MPL-2.0) num AudioWorklet. Na música, o tom do áudio
  **acompanha o tom escolhido na cifra** (diferença para o tom original), com opção de desligar.
- **Arquivo menor, sozinho:** antes de enviar, WAV, FLAC e MP3/M4A de taxa alta viram AAC a
  160 kbps (`.m4a`) no próprio aparelho (WebCodecs, sem dependência nem servidor). No ouvido é
  igual e ocupa de 3 a 9 vezes menos. Arquivo já pequeno não é mexido; se o navegador não
  conseguir (iPhone antes do iOS 26), vai o original.
- **Storage:** bucket privado `audios` (45 MB por arquivo, só `audio/*`), metadados em
  `media_files`. Lê e envia: integrante ativo. Apaga: o próprio autor ou o admin
  (`media.manage`).
- **Plano grátis:** 1 GB no total. O admin vê o espaço usado em **Configurações**. A partir de
  **90%**, o banco recusa áudios novos (ensaio e referência) com mensagem em português, e
  Configurações mostra o aviso; apague áudios antigos para liberar.
- **Regras no banco** (migration `20261125090000_audio_labels_limits.sql`): só a coluna `label`
  pode ser alterada (GRANT de coluna) e só pelo autor ou admin (RLS); limite de 3 referências por
  música e bloqueio de 90% garantidos por trigger em `media_files` e pela policy do bucket. O app
  consulta `check_audio_upload()` antes de enviar, para não gastar a internet à toa.
- **Retenção:** gravações de ensaio com mais de **90 dias** são apagadas todo dia pela Edge
  Function `purge-old-recordings` (pela API do Storage), chamada pelo workflow agendado
  **"Limpeza de gravações antigas"**. Áudios de referência não expiram.

### Publicar a limpeza automática

```bash
# 1. Segredo próprio da função (64 caracteres aleatórios). Guarde o valor para o passo 3.
openssl rand -hex 32
npx supabase secrets set CRON_SECRET=COLE_O_VALOR --project-ref SEU_PROJECT_REF

# 2. Publicar a função (sem verificação de JWT: quem chama é o GitHub, com o segredo)
npx supabase functions deploy purge-old-recordings --no-verify-jwt --project-ref SEU_PROJECT_REF

# 3. No GitHub (environment "staging", o mesmo do Deploy banco)
gh secret set CRON_SECRET --env staging --body "COLE_O_VALOR"
gh variable set SUPABASE_URL --env staging --body "https://SEU_PROJECT_REF.supabase.co"

# 4. Testar sem apagar nada
gh workflow run "Limpeza de gravações antigas" -f dry_run=true
```

## Visual (Louvor ADVOP)

- **Cores só por tokens** em [`src/index.css`](src/index.css): `:root` (claro) e `.dark`
  (escuro) definem `bg`, `surface`, `ink`, `muted`, `line`, `chip`, `accent`, `accent-soft`,
  `accent-text`, `chord`, `rec` e `rec-ring`. Os componentes usam as classes do Tailwind
  (`bg-surface`, `text-chord`, `bg-brand-soft`…); nenhuma cor fixa nos componentes. Um teste
  (`src/lib/theme-install.test.ts`) confere o contraste AA dos pares de texto nos dois temas.
- **Fonte Inter auto-hospedada** (`@fontsource/inter`, pesos 400–800): nada de Google Fonts.
- **Tipo:** título de tela 22/800 (`text-screen-title`), card 17/700 (`text-card-title`),
  rótulo de seção 12–13/700 em maiúsculas (`section-label`), legenda 12/500 (`text-caption`).
- **Tema claro, escuro ou automático** (segue o celular): `ThemeProvider` em
  [`src/hooks/theme-provider.tsx`](src/hooks/theme-provider.tsx), regras puras em
  [`src/lib/theme.ts`](src/lib/theme.ts), escolha guardada em `localStorage` (`louvor.theme`).
  No primeiro acesso o app pergunta "Como você prefere ver o app?"; depois, **Mais →
  Configurações → Aparência**. Um script no `index.html` aplica o tema antes de o React carregar
  (sem piscar branco à noite). O login sempre segue o tema do celular.
- **Navegação:** barra inferior no celular (Início, Escalas, Repertório, Agenda, Mais) e lateral
  no computador. **Sair** fica só no fim da tela **Mais**; notificações, só pelo sino do topo.
- **Mensagens para a pessoa** num lugar só: [`src/lib/messages.ts`](src/lib/messages.ts).
- **Capturas do visual:** o workflow **E2E (dados reais)** gera prints 390×844 nos dois temas
  (artefato `capturas-design`, `tests/e2e/capturas.spec.ts`).

## Identidade (nome da igreja)

Nome da igreja e do app ficam em [`src/config/brand.ts`](src/config/brand.ts): título da aba,
login, topo, manifest do PWA ("Louvor ADVOP") e mensagem de convite. Para outra igreja, troque só
esse arquivo.

## Cadastrar integrantes (Edge Function `invite-member`)

O cadastro público fica desligado. Quem tem a permissão `members.manage` cadastra pela tela
**Integrantes → Cadastrar integrante**, que chama a Edge Function
[`supabase/functions/invite-member`](supabase/functions/invite-member/index.ts):

1. a função confere o login e a permissão **no banco, como o próprio usuário**;
2. só então usa a service role (variável `SUPABASE_SERVICE_ROLE_KEY`, que o Supabase injeta
   sozinho nas Edge Functions — **não** existe no frontend nem no repositório) para criar a conta
   com e-mail confirmado e uma senha provisória gerada no servidor;
3. grava nome, funções e perfil pela RPC `setup_new_member` (de novo como o usuário: líder e
   admin só com `permissions.manage`) e devolve a senha **uma única vez**;
4. no primeiro acesso, o app (e o banco) bloqueiam tudo até a pessoa definir a própria senha.

### Publicar a função na nuvem

```bash
npx supabase login
npx supabase link --project-ref SEU_PROJECT_REF   # se ainda não ligou
npx supabase functions deploy invite-member
```

Não há segredo para configurar: `SUPABASE_URL`, `SUPABASE_ANON_KEY` e
`SUPABASE_SERVICE_ROLE_KEY` já existem em toda Edge Function. A verificação de JWT fica ligada
(`[functions.invite-member] verify_jwt = true` no `config.toml`). Para ver os logs:
**Edge Functions → invite-member → Logs** no painel.

### Rodar a função localmente

`npx supabase start` sobe o edge-runtime e serve as funções de `supabase/functions` em
`http://127.0.0.1:54321/functions/v1/<nome>` (se não servir, rode `npx supabase functions serve`).
O código compartilhado com o app (regra de senha, validação) fica em `supabase/functions/_shared`.

## Redefinir a senha de um integrante (Edge Function `reset-member-password`)

Não há "esqueci minha senha" por e-mail (sem SMTP). Quem esqueceu pede a um admin, que usa
**Integrantes → Redefinir senha** no cartão da pessoa. A Edge Function
[`supabase/functions/reset-member-password`](supabase/functions/reset-member-password/index.ts):

1. confere o login e chama `prepare_password_reset` **como o próprio usuário**: o banco exige
   `members.manage` e aplica as regras abaixo;
2. só então troca a senha no Auth com a service role, por uma senha provisória forte gerada no
   servidor;
3. chama `mark_password_reset` (de novo como o usuário): marca `must_change_password = true` e
   registra em `audit_logs` (`reset_password`);
4. devolve a senha **uma única vez** (`Cache-Control: no-store`). A tela mostra a senha, os botões
   de copiar e a mensagem pronta para o WhatsApp, como no cadastro.

Regras (no banco, migration `20261124090000_member_password_reset.sql`):

- ninguém redefine a senha do **dono** por aqui;
- a senha de outro **admin** só o dono redefine;
- a **própria** senha se troca em Configurações;
- a pessoa entra com a senha provisória e é **obrigada a trocar** (o banco bloqueia tudo até lá,
  inclusive sessões que já estavam abertas).

Publicar: `npx supabase functions deploy reset-member-password --use-api`. Não há segredo para
configurar.

### Funções do ministério

**Integrantes → Funções do ministério** (`members.manage`) lista as funções e o grupo de cada uma
(**Cantores** ou **Instrumentistas**) e cadastra funções novas. O grupo é obrigatório: o app
pergunta e o banco recusa função sem grupo. O grupo só define selos e filtros; não dá permissão.

## Deploy do banco pelo GitHub Actions

O workflow [`.github/workflows/deploy-db.yml`](.github/workflows/deploy-db.yml) ("Deploy banco")
envia as migrations para o projeto Supabase de **staging**, sem precisar da CLI no seu computador.
Só roda quando alguém dispara à mão.

### Configurar uma vez

No GitHub: **Settings → Environments → New environment**, nome **`staging`**. Dentro dele:

| Tipo                                   | Nome                    | Valor / onde pegar                                                                                                                     |
| -------------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **Environment secret**                 | `SUPABASE_ACCESS_TOKEN` | Token pessoal do Supabase: [supabase.com/dashboard/account/tokens](https://supabase.com/dashboard/account/tokens) → Generate new token |
| **Environment secret**                 | `SUPABASE_DB_PASSWORD`  | Senha do banco do projeto (definida ao criar o projeto; para trocar: Project Settings → Database → Reset database password)            |
| **Environment variable** (não secreta) | `SUPABASE_PROJECT_REF`  | O código do projeto na URL do painel: `supabase.com/dashboard/project/SEU_PROJECT_REF`                                                 |

Os segredos nunca aparecem no log: a CLI os lê do ambiente e o GitHub mascara os valores.

**Aprovação manual (opcional):** em Settings → Environments → `staging`, marque **Required
reviewers** e escolha quem aprova. Daí em diante, cada execução espera essa aprovação antes de
tocar no banco.

### Rodar

1. Aba **Actions** → **Deploy banco** (na lista da esquerda) → **Run workflow**.
2. Escolha a branch (normalmente `main`).
3. **include_seed**: deixe **desmarcado** para enviar só as migrations. Marque apenas para
   (re)carregar os dados de demonstração — o seed não duplica o que já existe (`on conflict do
nothing`), mas é pensado para ambiente de teste, não para dados reais.
4. **Run workflow**. O passo "Prévia (dry run)" lista no log o que vai ser aplicado antes do passo
   "Enviar migrations".

Os usuários de demonstração continuam sendo criados no painel + `supabase/demo-users.sql` (passos
4 e 5 da seção anterior); o workflow não mexe no Auth.

## Backup diário do banco

O banco da nuvem tem backup diário **criptografado** (madrugada, 03:17 de Brasília), publicado como
**Release** do repositório privado; ficam os **30 mais recentes**. Ele também serve de keep-alive
contra a pausa do plano grátis. Para baixar um deles:

```bash
gh release download backup-AAAA-MM-DDTHHMMZ --repo gabryelcetto/ministerio-louvor-ops --pattern '*.age'
```

- Roda no repositório **privado** [`gabryelcetto/ministerio-louvor-ops`](https://github.com/gabryelcetto/ministerio-louvor-ops)
  (este repositório é público).
- Cópia versionada, scripts e passo a passo (chaves `age`, secrets, restauração):
  [`ops/backup/`](ops/backup/README.md).
- O workflow **Backup (autoteste)** prova a cada mudança que o backup restaura: faz o backup de um
  Supabase local, restaura num segundo Supabase local vazio e compara as tabelas.
- **Os arquivos do Storage (áudios) não entram no dump.**

## Segurança

- **No banco:** toda tabela tem RLS; as regras de permissão vivem em `has_permission`, nos triggers
  e nas RPCs, não na tela. Funções de gatilho não são executáveis pela API; escritas diretas têm
  limite de tamanho; a auditoria (`audit_logs`) não aceita linha forjada pelo cliente.
- **No site:** cabeçalhos de segurança em `public/_headers` (HSTS, `X-Frame-Options: DENY`,
  `nosniff`, `Referrer-Policy`, `Permissions-Policy`) e uma CSP em modo só de aviso. O build falha
  se faltar algum cabeçalho.
- **Contas:** cadastro público desligado (só convite), senha provisória que expira em 7 dias e
  troca obrigatória no primeiro acesso.
- **Login:** a cada 3 senhas erradas o e-mail espera (de 15 s até 15 min), decidido no servidor.
  O IP real da pessoa é repassado ao Supabase Auth (com `AUTH_SECRET_KEY` e _IP address
  forwarding_ ligado), para o limite por IP do painel valer por pessoa e não pela igreja toda:
  [`docs/seguranca.md`](docs/seguranca.md#limite-de-tentativas-e-ip-real).
- **Testes:** pgTAP no banco, tentativas de ataque pela API no CI (`e2e/api-checks.mjs`) e o
  teste manual com a chave pública descrito em [`docs/seguranca.md`](docs/seguranca.md).
- **Ainda em aberto:** passar a CSP para o modo que bloqueia; teste de invasão feito por outra
  pessoa ou ferramenta; teste de restauração do backup. Ver [`docs/pendencias.md`](docs/pendencias.md).
- **Achou uma falha?** Não abra uma issue pública: avise o responsável pelo ministério.

## Privacidade (LGPD)

A página **Privacidade** do app (aberta para todos, até sem login) diz em linguagem simples quais
dados são guardados (nome, apelido, e-mail, telefone, funções, escalas, presença, dias em que não
pode, gravações, tutoriais vistos e o código do aparelho para os avisos), para quê, quem vê, por quanto tempo e como corrigir ou excluir. Cada
pessoa aceita a versão vigente no primeiro acesso. O texto está em `src/app/privacy-page.tsx` e a
versão em `src/lib/privacy.ts` (`PRIVACY_VERSION`): ao mudar o texto, suba a versão para todos
aceitarem de novo.

Na busca de "Nova música", o nome digitado vai para o YouTube e o LRCLIB, e um link colado para o
YouTube, sem identificar a pessoa; as capas são carregadas direto do YouTube.
O player da música só é carregado depois do toque em "Ouvir"; aí o serviço recebe dados do aparelho.

Os dados ficam em servidores do Supabase (hoje nos Estados Unidos) e da Cloudflare. Na migração
de janeiro, o projeto novo pode ser criado na região de São Paulo.

## Publicar (Cloudflare Workers)

A Cloudflare publica o site sozinha a cada merge na `main` (Workers Builds). Para publicar à mão:

```bash
npm run build
npx wrangler deploy
```

Na Cloudflare, defina `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` como variáveis do
**build** (são lidas pelo Vite na hora de gerar o `dist/`).

Os cabeçalhos de segurança saem de `public/_headers`, preenchido no build com a origem do Supabase
(a CSP está em modo só de aviso). O build falha se faltar algum. Detalhes e teste:
[`docs/seguranca.md`](docs/seguranca.md). Antes do piloto: [`docs/go-live.md`](docs/go-live.md).

O app não deve aparecer em buscadores: `public/robots.txt` bloqueia robôs e o `index.html` tem
`noindex, nofollow`. Isso não é segurança — os dados são protegidos pelo login e pelo RLS.

## Ícones

A chama do Louvor ADVOP (favicon, 192, 512, maskable 512 e apple-touch 180) é gerada por script
a partir do SVG aprovado. Os PNGs ficam no Git; só rode quando o ícone mudar. O `sharp` é
instalado sem salvar no `package.json`:

```bash
npm i --no-save sharp && node scripts/generate-icons.mjs
```

No app, o mesmo desenho é o componente `<FlameLogo>` (`src/components/brand/flame-logo.tsx`).

## Licença

**Proprietária — todos os direitos reservados.** O código está visível no GitHub, mas não há
licença de uso: não é permitido copiar, modificar, distribuir ou usar este código, no todo ou em
parte, sem autorização por escrito do titular. O `package.json` declara `"license":
"UNLICENSED"`.

Os hinos do seed são de domínio público (autor do texto em português falecido há mais de 70
anos) ou textos fictícios marcados "(exemplo)".
