# Diário de bordo

Registro do que foi feito em cada fase, onde fica cada arquivo e por que as decisões foram tomadas.

---

## Operações: backup diário do banco (21/11/2026)

> Entrada no topo porque veio de um PR independente (ops/backup), que pode ser mergeado antes ou
> depois dos PRs de funcionalidade.

### O que foi feito

- **Repositório privado `gabryelcetto/ministerio-louvor-ops`** (criado com o `gh`): tem o
  workflow agendado `Backup do banco`, os scripts `backup.sh`/`restore.sh` e o README. Fica
  separado porque este repositório é público.
- `ops/backup/backup.sh` — `supabase db dump` de roles, schema e dados → `tar.gz` →
  criptografado com `age` usando a chave **pública** (secret). Falha se algum dump vier vazio.
- `ops/backup/restore.sh` — descriptografa com a chave **privada** e restaura com `psql`, na
  ordem e com as opções do guia oficial do Supabase.
- `ops/backup/backup.yml` — cópia versionada do workflow do repositório privado (aqui não roda).
- `ops/backup/README.md` — gerar as chaves, secrets, testar, restaurar num Supabase local.
- `.github/workflows/backup-selftest.yml` — **autoteste**: sobe o Supabase local com o seed,
  faz o backup com uma chave descartável, sobe um **segundo** Supabase local vazio (portas
  55xxx), restaura e compara a contagem de 10 tabelas e as policies.

### Decisões

- **Criptografia assimétrica (age):** o GitHub só tem a chave pública, que serve para trancar,
  não para abrir. Se o repositório (ou um artefato) vazar, o backup continua ilegível. A chave
  privada fica só com o dono.
- **Repositório privado:** artefatos de repositório público podem ser baixados por qualquer um;
  mesmo criptografado, um backup não deve ficar exposto.
- **Session pooler (IPv4) na conexão:** a conexão direta do plano grátis é só IPv6, e os runners
  do GitHub não alcançam IPv6.
- **CLI 3 do Supabase:** `db dump` usa `--remote=<url>` (a antiga `--db-url` não existe
  mais; conferido no `--help` da 3.2.0, a mesma versão fixada nos workflows).
- **Testar a restauração, não só o backup:** o autoteste roda em todo PR que mexe em
  `ops/backup/` e toda segunda-feira (pega mudança de comportamento da CLI).
- **Storage fora do dump:** `pg_dump` só leva o banco; os áudios precisam de cópia à parte.

---

## Fase A — Fundação (19/11/2026)

### Arquivos criados

**Configuração do projeto (raiz)**

- `package.json` — dependências e scripts: `dev`, `build`, `lint`, `typecheck`, `test`, `format`. O
  `package-lock.json` trava as versões exatas para o `npm ci` do CI instalar sempre o mesmo.
- `tsconfig.json` — "solução" que só referencia os dois projetos abaixo (padrão do Vite).
- `tsconfig.app.json` — regras do TypeScript para o código do navegador (`src/`): `strict`,
  `noUncheckedIndexedAccess` (acesso a array pode ser `undefined`) e alias `@/` → `src/`.
- `tsconfig.node.json` — regras para os arquivos de configuração que rodam no Node (`vite.config.ts`…).
- `vite.config.ts` — plugins: React, Tailwind e PWA. Define o alias `@/` e o manifest do PWA.
- `vitest.config.ts` — testes unitários com Vitest (procura `src/**/*.test.ts(x)`).
- `eslint.config.js` — ESLint "flat config": regras recomendadas de JS/TS, regras de hooks do React e
  `eslint-config-prettier` (desliga regras de estilo que brigariam com o Prettier).
- `.prettierrc.json` / `.prettierignore` — formatação automática (aspas simples, 100 colunas).
- `.gitignore` — tira do Git `node_modules`, `dist` e **todo `.env*` local** (o repo é público).
- `.env.example` — modelo das únicas duas variáveis do frontend, ambas públicas.
- `components.json` — configuração do shadcn/ui (permite rodar `npx shadcn add <componente>` depois).
- `wrangler.jsonc` — deploy na Cloudflare Workers servindo `dist/` como arquivos estáticos;
  `not_found_handling: "single-page-application"` faz `/repertorio/123` devolver o `index.html`.
- `index.html` — página única da SPA (idioma `pt-BR`, `theme-color`, ícones).

**Código (`src/`)**

- `src/main.tsx` — ponto de entrada: monta providers e o roteador no `#root`.
- `src/app/providers.tsx` — `QueryClientProvider` do TanStack Query (cache das consultas ao banco).
- `src/app/router.tsx` — rotas (React Router). Por enquanto `/` e a página 404.
- `src/app/home-page.tsx` / `src/app/not-found-page.tsx` — telas provisórias.
- `src/index.css` — Tailwind v4 + **tema provisório em variáveis CSS** (azul-marinho, roxo, branco,
  dourado, com modo escuro). Para trocar a identidade visual, mexa só no bloco `:root`.
- `src/components/ui/button.tsx`, `card.tsx` — componentes no padrão shadcn/ui (o código fica no
  projeto, não numa biblioteca fechada, então dá para editar à vontade).
- `src/lib/utils.ts` — função `cn()` que junta classes Tailwind sem conflito.
- `src/lib/env.ts` (+ `env.test.ts`) — lê e valida `VITE_SUPABASE_URL` e
  `VITE_SUPABASE_PUBLISHABLE_KEY`; se faltar, o erro diz exatamente o que fazer.
- `src/lib/supabase.ts` — **cliente Supabase único** do app (só chave pública).
- `src/vite-env.d.ts` — tipos das variáveis `import.meta.env`.
- `src/sw.ts` — service worker próprio: pré-cache do build e fallback de navegação para o `index.html`.
- `src/features/*`, `src/types/` — pastas dos módulos (preenchidas nas próximas fases).

**Outros**

- `scripts/generate-icons.mjs` — gera os ícones placeholder do PWA (PNG) só com Node, sem dependência.
- `public/` — `pwa-192x192.png`, `pwa-512x512.png`, `maskable-512x512.png`, `apple-touch-icon.png`,
  `favicon.svg` (gerados pelo script acima).
- `.github/workflows/ci.yml` — CI no GitHub Actions: Node LTS, `npm ci`, lint, typecheck, testes, build.
- `docs/pendencias.md` — o que depende do dono ou ficou em aberto.

### Decisões

- **Tailwind v4 com `@tailwindcss/vite`**: não precisa de `tailwind.config.js` nem PostCSS; o tema fica
  no CSS (`@theme inline`) apontando para as variáveis do `:root`. Trocar cor = trocar uma variável.
- **shadcn/ui escrito à mão** (sem rodar o CLI interativo): mesmo código que o CLI geraria; o
  `components.json` deixa o CLI pronto para adicionar mais componentes.
- **PWA com `injectManifest`**: nós escrevemos o service worker (`src/sw.ts`) e o plugin só injeta a
  lista de arquivos. Isso deixa espaço para Web Push no futuro. `registerType: 'prompt'` evita trocar a
  versão do app no meio de um culto sem o usuário pedir. O registro do SW entra na fase D.
- **Validação de env separada do cliente** (`env.ts`): dá para testar sem rede e a mensagem de erro é
  em português, explicando onde pegar os valores.
- **CI com valores fictícios** de env no build: o build não depende de segredo nenhum.
- **`noUncheckedIndexedAccess`**: mais rígido que o `strict`; evita o clássico "undefined is not a
  function" ao acessar `lista[0]`.
- **Commit inicial vazio na `main` local**: a base das branches empilhadas. Ver pendência 1.

---

## Fase B — Banco (19/11/2026)

### Arquivos criados

- `supabase/config.toml` — configuração do Supabase **local** (CLI): portas, seed e Auth com
  **cadastro público desligado** (`enable_signup = false`), usuários só por convite/painel.
- `supabase/migrations/20261119070000_access.sql` — extensões (`unaccent`, `pg_trgm`), enum
  `access_role`, `profiles` (+ trigger que cria o perfil quando nasce um usuário no Auth),
  `permissions`, `role_permissions`, `user_permissions`, `ministry_functions`, `member_functions`,
  `audit_logs`, e as funções `is_active_member()`, `has_permission(p)`, `my_permissions()` e
  `get_member_contacts()`.
- `supabase/migrations/20261119070100_agenda.sql` — `events` e `event_assignments` (a escala).
- `supabase/migrations/20261119070200_repertoire.sql` — `songs`, `song_lyrics`, `song_chords`,
  `song_versions` (histórico), `song_favorites`, `event_songs`, busca sem acento (`search_songs`) e
  os triggers de versão, de tom oficial e de cifra pendente; RPC `restore_song_version`.
- `supabase/migrations/20261119070300_communication.sql` — `announcements`, `notifications`
  (geradas por trigger quando alguém entra/sai da escala ou o evento muda/é cancelado) e a RPC
  `get_dashboard()`.
- `supabase/seed.sql` — permissões e padrões por perfil, funções do ministério, 12 músicas (10 hinos
  em domínio público, só a 1ª estrofe, + 2 textos fictícios que exercitam a notação brasileira de
  acordes), 5 eventos nas próximas 2 semanas, repertório dos cultos e 3 comunicados.
- `supabase/demo-users.sql` — script para rodar no SQL Editor **depois** de criar os 3 usuários no
  painel: define perfis (admin dono, líder, integrante), funções e escalas.
- `supabase/tests/rls.test.sql` — 31 testes pgTAP (admin, líder, integrante, inativo e anônimo).
- `src/types/database.types.ts` — tipos TypeScript do banco (escritos à mão; ver pendências).
- `src/lib/supabase.ts` — agora tipado com `createClient<Database>`.
- `.github/workflows/ci.yml` — novo job `db`: instala o Supabase CLI, `supabase db start`,
  `supabase test db`.

### Decisões

- **Toda a autorização mora no Postgres.** As políticas chamam `has_permission()`, que é
  `security definer` (lê as tabelas de permissão sem esbarrar no próprio RLS) e tem
  `search_path = ''` (evita sequestro de função por outro schema). A regra é: inativo → nada;
  dono → tudo; exceção individual (`grant`/`deny`) decide; senão vale o padrão do perfil.
- **Telefone protegido por GRANT de coluna**, não só por RLS: RLS filtra _linhas_, não _colunas_.
  A coluna `phone` não é legível pela API; quem tem `members.view_contacts` usa
  `get_member_contacts()`. Consequência para o frontend: em `profiles`, liste as colunas no
  `select(...)` (não use `select('*')`).
- **Ninguém se promove**: trigger `guard_profile_update` barra mudar `access_role`/`status` sem
  `members.manage` e bloqueia mexer em `is_owner` pela API.
- **Histórico só por trigger**: `song_versions` não tem policy de insert/update/delete. Os triggers
  (security definer) gravam valor antigo, novo, autor e tipo (`create`/`update`/`restore`).
- **Restaurar = nova alteração**: `restore_song_version` aplica o valor daquela versão e o trigger
  registra uma versão `restore`; nada do histórico é apagado. Também grava em `audit_logs`.
- **Cifra de quem não tem permissão nasce `pending`** (trigger `BEFORE INSERT`), mesmo que o
  cliente mande `official`. UPDATE de cifra só com `chords.edit_official` (policy).
- **`auth.uid()` nulo = contexto administrativo** (seed, migrations, SQL Editor). Os triggers de
  guarda liberam esse caso; pela API isso nunca acontece, porque anônimo não tem policy nenhuma.
- **Busca sem acento indexada**: `unaccent()` não é `IMMUTABLE`, então criamos o wrapper
  `immutable_unaccent()` para poder usar em índice GIN trigram.
- **Seed em inglês nos hinos**: as traduções em português de hinos antigos podem ter tradutor com
  direitos ainda vigentes; os originais em inglês anteriores a 1929 são domínio público com certeza.
- **Datas do seed relativas a `current_date`**: a agenda sempre parece "viva" na demonstração.

---

## Fase C — Cifras (19/11/2026)

### Arquivos criados

- `src/lib/chords/notes.ts` — notas e tons: nota ↔ número (0–11), transposição de nota, grafia
  padrão dos tons (`A#` → `Bb`), distância entre tons, e `keyPrefersFlats()` (o tom usa bemol?).
- `src/lib/chords/chord.ts` — reconhece um acorde (`parseChord`/`isChord`) separando tônica, sufixo
  e baixo, e transpõe (`transposeChord`). Aceita notação brasileira (`7M`, `7(9)`, `m7(b5)`, `°`) e
  americana (`maj7`, `m7b5`, `dim`, `sus4`, `add9`), e baixo invertido (`D/F#`).
- `src/lib/chords/chordpro.ts` — parser de ChordPro (linhas de letra com `[G]`, diretivas `{key: G}`,
  comentários `{c: Refrão}`), extração de acordes e transposição da cifra inteira por semitons ou
  para um tom alvo, atualizando o `{key}`.
- `src/lib/chords/convert.ts` — conversor de "acordes sobre a letra" (o formato comum em sites e
  cadernos) para ChordPro, usando a coluna de cada acorde. Linhas como `Intro: G D Em C` também.
- `src/lib/chords/layout.ts` — `toSheetUnits()`: quebra cada linha em unidades "acorde + sílaba" e
  palavras soltas, para o navegador quebrar a linha sem separar o acorde da sílaba.
- `src/lib/chords/index.ts` — ponto único de importação (`import { ... } from '@/lib/chords'`).
- `src/lib/chords/chords.test.ts` — 57 testes Vitest com trechos reais dos hinos do seed.
- `src/features/repertorio/components/chord-sheet.tsx` — componente `<ChordSheet>`: recebe a cifra
  ChordPro, os semitons e se mostra acordes; renderiza acorde sobre a sílaba com `flex-wrap`.

### Decisões

- **Biblioteca pura, sem React e sem dependências**: fácil de testar e reaproveitar (ex.: numa
  Edge Function ou num futuro app).
- **O sufixo nunca é reescrito**: só tônica e baixo mudam. Assim `7M` continua `7M` e `m7(b5)`
  continua `m7(b5)` — o músico lê do jeito que está acostumado.
- **Sustenido x bemol pelo tom de destino**: transpor `G` para `F` gera `Bb` (não `A#`); para `A`
  gera `F#m`. Na transposição por semitons, o tom de destino sai do `{key}` da cifra.
- **Reconhecimento de acorde por "tokens" de sufixo** em vez de uma lista fixa de acordes: cobre
  combinações como `G7(#11)`, `C6(9)`, `E7(b9)` sem precisar listar uma a uma, e ainda rejeita
  palavras como "Amazing" ou "Do".
- **Celular**: em vez de `<pre>` com rolagem horizontal (comum em sites de cifra), cada palavra é
  um bloco que pode descer de linha; o acorde vai junto da sua sílaba.

---

## Fase D — Login e layout (19/11/2026)

### Arquivos criados/alterados

- `src/features/auth/session-context.ts` — contexto React da sessão + hook `useSession()`.
- `src/features/auth/session-provider.tsx` — lê a sessão salva, escuta login/logout/refresh do
  Supabase Auth e **limpa o cache** do TanStack Query ao trocar de usuário (evita mostrar dados do
  usuário anterior).
- `src/features/auth/api.ts` — `fetchMyProfile` (lista as colunas: `phone` não é legível),
  `fetchMyPermissions` (RPC `my_permissions`), `signIn`, `signOut`.
- `src/features/auth/hooks/use-me.ts` — `useMyProfile()` e `useMyPermissions()` (TanStack Query).
- `src/features/auth/components/login-page.tsx` — tela de login com React Hook Form + Zod, labels
  associados, mensagens de erro com `aria-describedby` e erros do Supabase traduzidos.
- `src/lib/permissions.ts` — `usePermission('chave')`: **só para a interface**.
- `src/app/protected-route.tsx` — guarda de rota: sem sessão → `/login` (lembra a página de
  origem); perfil inativo → tela "Acesso desativado".
- `src/app/app-shell.tsx` — layout: barra lateral no computador, barra inferior (5 itens) no
  celular, link "Pular para o conteúdo", `Configurações` só para quem tem `members.manage` ou
  `permissions.manage`.
- `src/app/router.tsx` — rotas `/login` (pública) e as rotas protegidas dentro do `AppShell`.
- `src/app/placeholder-page.tsx`, `src/app/home-page.tsx` — telas provisórias até a fase E.
- `src/components/ui/input.tsx`, `label.tsx` — componentes shadcn/ui.
- `src/main.tsx` — registra o service worker com aviso "nova versão disponível".

### Decisões

- **Permissões vêm do banco** (`my_permissions()` roda `has_permission` para cada chave), então a
  UI e o RLS usam exatamente a mesma regra — não há uma cópia da lógica no frontend.
- **Esconder item de menu não é segurança**: as rotas administrativas continuam protegidas pelo RLS.
- **Navegação mobile-first**: alvos de toque de 56px, `safe-area-inset-bottom` para iPhone.

---

## Fase E — Telas de leitura, parte 1 (19/11/2026)

### Arquivos criados/alterados

- `CLAUDE.md` — criado: fluxo de branches a partir da `main` (PR direto para a `main`, sem empilhar),
  coautoria em todo commit (inclusive merge), fim da regra 5.1 (limite das 05:00) e convenções.
- `src/types/database.types.ts` — **corrigido**:
  - as linhas (`ProfileRow`, `EventRow`, `SongRow`, `AnnouncementRow`, `Database`) eram
    `interface`; o supabase-js exige `Record<string, unknown>` e interface não tem assinatura de
    índice, então **todo select tipado virava `never`**. Agora são `type`;
  - `Relationships` preenchido para `event_assignments`, `event_songs` e `member_functions`
    (habilita selects aninhados tipados);
  - novos tipos `MinistryFunctionRow` e `Dashboard` (formato do JSON de `get_dashboard()`).
- `src/index.css` — tokens de cor por tipo de evento (`--event-culto`, `--event-ensaio`,
  `--event-evento` e versões `-soft`), claro e escuro.
- `src/lib/dates.ts` (+ teste) — datas no fuso `America/Sao_Paulo`: hora, dia, "Hoje"/"Amanhã",
  saudação e agrupamento por dia.
- `src/components/common/states.tsx` — estados de carregando, erro (com "Tentar de novo") e vazio.
- `src/features/agenda/event-type.ts` / `event-type-badge.tsx` — cor, ícone e rótulo de cada tipo
  (culto: igreja/azul; ensaio: nota musical/roxo; evento: calendário/dourado) e selo "Cancelado".
- `src/features/agenda/components/event-card.tsx` — cartão de evento com faixa lateral na cor do
  tipo; leva ao detalhe.
- `src/features/agenda/api.ts` + `components/agenda-page.tsx` — Agenda: eventos de hoje até 90
  dias, agrupados por dia, filtro por tipo e aviso "Você está escalado(a)".
- `src/features/escalas/schedule-utils.ts` (+ teste) — funções puras: agrupar atribuições por
  evento, separar próximas/anteriores, agrupar equipe por função e resolver o tom do dia.
- `src/features/escalas/api.ts`, `hooks.ts` — consultas de Minhas escalas e do detalhe do evento.
- `src/features/escalas/components/my-schedules-page.tsx` — Minhas escalas (próximas primeiro;
  anteriores dos últimos 60 dias recolhidas).
- `src/features/escalas/components/event-detail-page.tsx` — detalhe: dados do evento, equipe
  agrupada por função (você destacado) e repertório na ordem.
- `src/features/escalas/components/song-row.tsx` — linha do repertório com o tom em destaque e a
  origem do tom (tom do dia / oficial / original).
- `src/features/dashboard/api.ts` (+ teste) + `components/dashboard-page.tsx` — painel inicial.
- `src/app/router.tsx` — rotas `/`, `/escalas`, `/escalas/:eventId` e `/agenda`;
  `src/app/home-page.tsx` removido.

### Decisões

- **Dashboard em uma chamada só** (`get_dashboard()`), com `parseDashboard()` garantindo listas
  nunca nulas: a tela não precisa se defender de `null`.
- **Tom do dia com a mesma regra do banco**: tom do evento > tom oficial > tom original
  (`resolveEventKey`, igual ao `coalesce` do `get_dashboard`). No detalhe mostramos também de
  onde o tom veio, para o músico saber se é o tom combinado para aquele culto.
- **Detalhe do evento em `/escalas/:id`**: é o endereço que os triggers de notificação já gravam
  em `notifications.link`; Agenda e Dashboard apontam para o mesmo lugar.
- **Fuso fixo da igreja** em vez do fuso do aparelho: quem viaja continua vendo o horário do culto.
- **Tipo nunca só pela cor**: sempre ícone + texto junto (acessibilidade para daltonismo).
- **Evento em andamento continua em "Próximas"** (vale o término, não o início).

---

## Fase E — Telas de leitura, parte 2 (19/11/2026)

### Arquivos criados/alterados

- `src/features/repertorio/song-key.ts` (+ teste) — lógica pura da tela da música: tom-base da
  cifra (`{key}` ou tom original), semitons pelo caminho mais curto (−5…+6), tom atual, opções do
  seletor no mesmo modo (maior/menor), link de mídia seguro (só `http(s)`) e categorias distintas.
- `src/features/repertorio/api.ts` — `search_songs` (busca sem acento no banco) com
  `.eq('category', …)` sobre o resultado, categorias para os filtros e a música com letra e cifra.
- `src/features/repertorio/components/songs-page.tsx` — lista com busca (espera 250 ms após a
  digitação), filtro por categoria e estado na URL (`?busca=&categoria=`).
- `src/features/repertorio/components/song-page.tsx` — música: abas **Cifra** e **Letra**
  (acessíveis por teclado), seletor de tom com − / + e "Tom oficial", tamanho da letra (A− / A+,
  salvo no navegador), aviso de cifra `pending`, link de mídia.
- `src/features/repertorio/components/chord-sheet.tsx` — acordes na cor `--chord` (dourado com
  contraste) e em `em`, para acompanharem o tamanho da letra.
- `src/features/escalas/components/song-row.tsx` — o link da música no repertório de um evento leva
  `?tom=<tom do dia>`.
- `src/features/notificacoes/api.ts` (+ teste) + `components/notifications-page.tsx` — lista
  (lidas e não lidas), filtro "Não lidas", marcar uma / marcar todas, contador de não lidas.
- `src/features/comunicados/api.ts` + `components/announcements-page.tsx` — do mais recente, com
  autor e selo "Agendado" (só quem gerencia comunicados enxerga os futuros, pelo RLS).
- `src/features/integrantes/api.ts` (+ teste) + `components/members-page.tsx` — nome, papel e
  funções; telefone só com `members.view_contacts`; inativos só para `members.manage`.
- `src/app/app-shell.tsx`, `src/app/nav.ts` (+ teste) — barra inferior com 4 itens + **Mais**;
  sino com contador no topo do celular; contador também na barra lateral.
- `src/app/router.tsx` — rotas `/repertorio`, `/repertorio/:songId`, `/notificacoes`,
  `/comunicados`, `/integrantes`.
- `src/types/database.types.ts` — FKs 1-para-1 (`song_lyrics`, `song_chords` → `songs`),
  `song_favorites → songs` e `announcements.created_by → profiles`.
- `src/index.css` — tokens `--chord` e `--overlay`.
- `docs/roteiro-de-teste.md` — roteiro por tela para integrante e admin.

### Decisões

- **Tom guardado na URL** (`?tom=A`): recarregar, voltar e compartilhar mantêm o tom, e o
  repertório de um culto abre a música direto no tom do dia. Sem `?tom`, abre no **tom oficial**
  (o que a banda toca); sem tom oficial, no tom em que a cifra foi escrita.
- **Estado = semitons em relação à cifra escrita**, sempre normalizado para −5…+6: os acordes
  ficam com a grafia do tom de destino e o botão "+" nunca acumula voltas.
- **Barra de tom fixa embaixo** (acima da navegação) no celular, botões de 48 px: dá para trocar
  de tom com o polegar segurando o celular. O tamanho da letra fica junto das abas, porque se
  ajusta uma vez e não durante a música.
- **Barra inferior com 4 itens + "Mais"**: com 6 itens o rótulo "Notificações" não cabe em
  telas de 360–390 px. Notificações ganhou um sino com contador no topo da tela e também aparece no
  "Mais"; Comunicados, Integrantes e Configurações (esta só para admin) ficam no "Mais".
- **Menu "Mais" com `<dialog>` nativo**: prende o foco, fecha com Esc e devolve o foco ao botão
  sem biblioteca extra.
- **Telefone nunca é pedido sem permissão**: sem `members.view_contacts` o app nem chama
  `get_member_contacts` (o banco devolveria só o próprio telefone, mas assim nada trafega à toa).
- **Links vindos do banco são filtrados**: notificações só seguem caminhos internos (`/…`) e o
  link de mídia só aceita `http(s)`.

---

## Dados de demonstração e privacidade (19/11/2026)

### Arquivos alterados

- `supabase/seed.sql` — os 10 hinos em inglês saíram. Mesmos 12 ids, tons e categorias (o
  repertório dos cultos e as escalas continuam apontando para as mesmas músicas):
  - 4 hinos em português de domínio público (só a 1ª estrofe): "Santo! Santo! Santo!" e "Mais
    Perto Quero Estar" (trad. João Gomes da Rocha, 1861–1947), "Sou Feliz com Jesus" (trad. W. E.
    Entzminger, 1859–1930) e "Doxologia" (trad. Sarah P. Kalley, 1825–1907);
  - 6 textos fictícios novos marcados "(exemplo)", além dos 2 que já existiam.
  - "Mais Perto Quero Estar" ficou com a cifra `pending` e sem tom oficial (o papel que era do
    "Rock of Ages"), para demonstrar a revisão de cifra.
- `src/lib/chords/seed.test.ts` — lê o `seed.sql` (import `?raw`) e confere, sem banco: 10 a 12
  músicas, toda música com letra e cifra, cifras ChordPro com acordes reconhecidos, `{key}` igual
  ao tom original e letra igual à cifra sem acordes.
- `supabase/demo-users.sql` — antes dos `update`, cria o perfil de quem ainda não tem (mesma regra
  do trigger `handle_new_user`, `on conflict do nothing`). Antes, um usuário criado sem o trigger
  ficava sem perfil e o script "passava" sem atualizar nada.
- `index.html` — `<meta name="robots" content="noindex, nofollow">`.
- `public/robots.txt` — `Disallow: /` para todos os robôs.
- `package.json` / `package-lock.json` — `"license": "UNLICENSED"` (código sem licença de uso
  para terceiros, mesmo com o repositório público).

### Decisões

- **Domínio público pelo autor do texto em português**, não pelo autor original: a tradução é uma
  obra própria. Regra usada: tradutor falecido há mais de 70 anos (antes de 1956), conferido no
  hymnary.org. Na dúvida (ex.: "Castelo Forte", data de morte do tradutor não encontrada),
  texto fictício.
- **Mesmos ids e tons**: nada que referencia as músicas (event_songs, testes, roteiro) precisa
  mudar.
- **`noindex` em dois lugares**: o `robots.txt` pede para não rastrear; a meta tag cobre quem
  chega à página por link direto. Nenhum dos dois é segurança — os dados continuam protegidos
  pelo login e pelo RLS.
- **Lockfile editado à mão**: `npm install --package-lock-only` com outra versão do npm reescrevia
  81 linhas sem relação com a mudança.

---

## Fase F — Edição, histórico e escalas (19/11/2026)

### Arquivos criados/alterados

- `src/lib/errors.ts` (+ teste) — **utilitário único de erros**: `friendlyError(error, fallback)`
  traduz RLS/GRANT (42501), mensagens dos triggers (já em português, passam como estão),
  constraints conhecidas (escala duplicada, término antes do início, música em uso), rede, sessão
  expirada e login. `requireAffected()` + `NoRowsAffectedError` tratam o caso em que o RLS barra um
  UPDATE/DELETE sem erro (0 linhas). O login passou a usar o mesmo utilitário.
- `src/components/common/confirm-dialog.tsx`, `form-error.tsx`, `use-unsaved-guard.tsx` —
  confirmação com `<dialog>` nativo, erro de ação já traduzido e aviso ao sair com alterações
  (`useBlocker` do React Router + `beforeunload`).
- `src/components/ui/textarea.tsx` — componente shadcn/ui.
- `src/features/repertorio/editing.ts` (+ teste) — salvar letra (`upsert`), cifra (`upsert`, volta
  a `official`), tom oficial (`update`), histórico (`song_versions` + autor) e restaurar
  (`restore_song_version`); invalidação por tipo de alteração.
- `src/features/repertorio/editor-checks.ts` — avisos da cifra (acorde não reconhecido, colchete
  sem par, sem `{key}`) e letra extraída da cifra.
- `src/features/repertorio/history-format.ts` (+ teste) — rótulos, resumo de cada alteração e
  diferença dos "dados da música" (JSON).
- `src/features/repertorio/components/song-editors.tsx` — editores de letra, cifra (com
  pré-visualização em `<ChordSheet>` lado a lado; no celular, alterna Editar/Pré-visualizar) e tom
  oficial.
- `src/features/repertorio/components/song-page.tsx` — botões por permissão e editores nas abas.
- `src/features/repertorio/components/song-history-page.tsx` — `/repertorio/:id/historico`.
- `src/lib/chords/notes.ts`, `chord.ts`, `chordpro.ts` (+ testes) — `spellPitchInKey`: cada nota
  (tônica e baixo) é escrita pelo **grau** no tom de destino (pendência 12).
- `src/lib/dates.ts` (+ teste) — `zonedLocalToIso` / `isoToZonedLocal` para `datetime-local` no
  horário de São Paulo.
- `src/features/escalas/manage.ts` (+ teste) + `components/schedule-builder-page.tsx` — montar
  escala em `/escalas/montar` (`?evento=` para um evento existente); botões em Minhas escalas e no
  detalhe do evento.
- `src/types/database.types.ts` — FK `song_versions.changed_by → profiles`.

### Decisões

- **A interface esconde, o banco decide.** Botões aparecem por `usePermission`, mas toda escrita
  vai direto ao banco e o erro é traduzido; nada de "checar permissão" de novo no cliente.
- **Toda escrita pede `.select()`**: sem isso, um UPDATE barrado pelo RLS parece sucesso.
- **Mensagens dos triggers passam direto**: já são escritas em português para o usuário. Mensagens
  nativas (inglês) nunca chegam à tela — viram texto genérico. O critério é simples: a mensagem
  tem acento.
- **Restaurar = voltar ao conteúdo daquela versão** (é o que `restore_song_version` faz com o
  `new_value`). Por isso o histórico mostra o valor anterior **e** o conteúdo da versão, e a versão
  mais recente de cada campo fica marcada "versão atual", sem botão.
- **Quem salva a cifra oficial também aprova**: o `upsert` manda `review_status = 'official'`.
  Quem não tem a permissão nem vê o editor; se forçar, o banco recusa.
- **Grafia pelo grau** (1, b2, 2, b3, 3, 4, #4, 5, b6, 6, b7, 7): é a convenção de partitura. Vale
  igual para tom menor (em Am: C, C#, F, G#), cobre a 3ª/7ª maiores dos acordes de dominante e,
  se a nota exigir dobrado sustenido/bemol, cai na grafia simples do tom.
- **Invalidação por alcance**: letra/cifra recarregam a música e o histórico; tom oficial e
  restauração também a lista, o Início e o detalhe dos eventos (que mostram o tom resolvido);
  escala recarrega agenda, eventos, Minhas escalas, Início e notificações.
- **Montar escala respeita as duas permissões do banco**: criar evento é `events.manage`, incluir
  pessoas é `schedules.manage`. Sem a primeira, a tela só oferece eventos já existentes.
- **Horário digitado é de Brasília**, não do aparelho (mesmo critério de exibição desde a fase E).

---

## Configurações, instalação do app, ícone e README (19/11/2026)

### Arquivos criados/alterados

- `src/features/configuracoes/components/settings-page.tsx` — `/configuracoes` para **todos**
  (antes era item só de admin e tela provisória): meu perfil (nome, como aparece, e-mail, papel,
  funções — só leitura), aparência (claro / escuro / sistema), aplicativo (instalar) e sair.
- `src/lib/theme.ts` (+ teste) — preferência de tema no `localStorage` (`tema`) e
  `<html data-theme>`; o `index.html` aplica antes da primeira pintura.
- `src/index.css` — o bloco de cores escuras vale para "sistema escuro, a menos que a pessoa
  escolheu claro" (`:root:not([data-theme='light'])` dentro do `@media`) e para "escolheu escuro"
  (`:root[data-theme='dark']`); `color-scheme` acompanha (campos nativos no tema certo). Um teste
  garante que os dois blocos têm as mesmas cores.
- `src/lib/install.ts` (+ teste) — captura `beforeinstallprompt`/`appinstalled` desde o
  `main.tsx`, detecta iPhone/iPad (inclusive iPad que se apresenta como Mac) e app já instalado
  (`display-mode: standalone`).
- `src/features/instalar/components/` — botão "Instalar app", página `/instalar` (passo a passo do
  iPhone: Compartilhar → Adicionar à Tela de Início; instruções genéricas para outros navegadores)
  e o aviso dispensável no Início.
- `scripts/generate-icons.mjs` — ícone novo: colcheia azul-marinho com bandeirola dourada sobre
  fundo creme, desenhada por formas geométricas com antialiasing (supersampling 4×4), em PNG RGBA
  e o mesmo desenho em SVG (favicon). `public/*.png` e `public/favicon.svg` regerados.
- `vite.config.ts` — `background_color` do manifesto no creme do ícone (tela de abertura).
- `README.md` — o que é, stack, como rodar, Supabase (`link`, `db push --include-seed`,
  `demo-users.sql`), publicar e licença proprietária.
- `src/app/placeholder-page.tsx` — removido (não há mais tela provisória).

### Decisões

- **Tema só no navegador**: é preferência de tela, não dado do ministério; não precisa de banco
  nem de migration. "Sistema" é o padrão e não grava nada.
- **Script de tema inline no `index.html`**: sem ele, quem escolheu "escuro" veria a tela clara
  piscar até o React carregar.
- **`beforeinstallprompt` capturado no `main.tsx`**, antes do React: o Chrome dispara cedo, e uma
  tela que montasse depois perderia o evento. O app chama `preventDefault()` para não mostrar a
  faixa automática e oferece no Início/Configurações.
- **Aviso no Início só quando dá para instalar** (Chrome oferecendo, ou iPhone) e ainda não
  instalado; dispensado, não volta (`localStorage`). No Firefox do computador não aparece, porque
  não há como instalar.
- **Ícone "any" com cantos arredondados e transparência; maskable e apple-touch de borda a
  borda**, com o desenho reduzido para a zona segura (o sistema recorta em círculo/squircle).
- **README sem segredos**: só a chave pública vai para o `.env.local`; o passo a passo reforça que
  a `service_role` nunca entra no frontend.

---

## Deploy do banco pelo GitHub Actions (19/11/2026)

### Arquivos criados/alterados

- `.github/workflows/deploy-db.yml` — workflow **"Deploy banco"**, só por disparo manual
  (`workflow_dispatch`) com o input booleano `include_seed` (padrão `false`). Passos: checkout →
  `supabase/setup-cli` → confere se secrets/variable existem (sem imprimir valores) →
  `supabase link --project-ref $SUPABASE_PROJECT_REF` → prévia (`db push --dry-run`) →
  `supabase db push` (com `--include-seed` só se o input for `true`).
- `README.md` — seção "Deploy do banco pelo GitHub Actions": o que criar, onde e como rodar.

### O que configurar (GitHub → Settings → Environments → `staging`)

- **Secrets:** `SUPABASE_ACCESS_TOKEN` (token pessoal em supabase.com/dashboard/account/tokens) e
  `SUPABASE_DB_PASSWORD` (senha do banco do projeto).
- **Variable:** `SUPABASE_PROJECT_REF` (código do projeto na URL do painel).
- **Opcional:** "Required reviewers" no `staging` para exigir aprovação antes de cada deploy.
- **Rodar:** Actions → **Deploy banco** → **Run workflow** → escolher a branch e se inclui o seed.

### Decisões

- **Environment `staging` no job:** os segredos ficam presos a esse ambiente (outros workflows não
  os enxergam) e dá para ligar aprovação manual depois, sem mudar o workflow.
- **Segredos só por variável de ambiente:** a CLI lê `SUPABASE_ACCESS_TOKEN` e
  `SUPABASE_DB_PASSWORD` do ambiente, então nada sensível vai para a linha de comando; nenhum
  `echo` de segredo e nenhum `set -x`. O passo de conferência só testa se a variável está vazia.
- **Inputs e variables via `env`, não interpolados no script** (`${{ }}` dentro de `run:` abre
  espaço para injeção de comando).
- **`concurrency` sem cancelar:** dois deploys no mesmo banco nunca rodam juntos; o segundo
  espera o primeiro.
- **`permissions: contents: read`:** o workflow só lê o repositório.
- **Prévia antes de aplicar:** o `--dry-run` deixa no log a lista de migrations, útil para quem
  aprova ou para entender um erro.
- **`--linked --yes` + `SUPABASE_YES`:** explícitos para funcionar na CLI v2 e na v3 (que passou a
  tratar os comandos de banco como locais por padrão e pede confirmação para o projeto hospedado).
  Ver pendência 21.

---

## Validação com dados reais (20/11/2026)

Objetivo: rodar o app inteiro contra um Supabase de verdade (migrations + seed + usuários demo) e
corrigir o que quebrasse.

### Como foi feito

- O plano era usar o Supabase local nesta máquina, mas o disco C: lotou durante o download da
  imagem do Postgres e o Docker Desktop ficou danificado (pendência 22). A validação foi movida
  para o **GitHub Actions**, que roda o mesmo Supabase local em Docker num runner limpo.
- Novo workflow `.github/workflows/e2e.yml` (**E2E (dados reais)**), em todo PR: sobe Postgres,
  Auth, PostgREST e o gateway (`supabase start -x …` exclui o que o app não usa) → `supabase test
db` → `supabase gen types` → cria os 3 usuários demo pela Auth admin API com **senha aleatória
  da execução** (mascarada no log) → roda `supabase/demo-users.sql` → testes de API → sobe o
  `npm run dev` apontando para o banco local → Playwright → envia capturas e relatórios como
  artefato.

### Arquivos criados/alterados

- `.github/workflows/e2e.yml` — o workflow acima. Cada etapa de teste roda mesmo se a anterior
  falhar (`if: !cancelled() && …`), para o relatório mostrar todos os problemas de uma vez.
- `e2e/create-demo-users.mjs` — cria `admin@`, `lider@` e `integrante@demo.local` pela Auth
  admin API (só em banco local; a chave `service_role` vem do `supabase status`).
- `e2e/api-checks.mjs` — 12 verificações chamando o Supabase **direto**, sem a interface (como
  alguém mexendo no console do navegador): integrante não edita cifra (upsert → 42501; update →
  0 linhas), não restaura versão, não muda tom oficial, não lê `phone`, só vê as próprias
  notificações, não cria evento; líder vê telefones e não se promove a admin.
- `e2e/varredura.mjs` — entra com cada perfil, no celular (390×844) e no computador, abre 14
  telas e procura erro de API (HTTP ≥ 400), erro de console, mensagem de erro na tela e **rolagem
  lateral**. Salva captura de cada tela.
- `e2e/fluxos.mjs` — o roteiro de `docs/roteiro-de-teste.md` em 29 passos: busca sem acento,
  abrir no tom do dia, transpor, seletor de tom, editar letra, editar cifra, tom oficial,
  histórico e restaurar, montar escala (validação + evento com 2 pessoas às 19:30), notificação
  chegando, marcar como lidas, telefones só para quem pode, menu "Mais" (foco volta ao botão).
- `src/types/database.types.ts` — agora é o arquivo **gerado** pelo Supabase.
- `src/types/app.types.ts` — novo: tipos de domínio, `AppDatabase` (o gerado com as colunas de
  CHECK estreitadas) e o formato do `get_dashboard`.
- `src/lib/supabase.ts` e 16 arquivos de `src/features` — importam de `@/types/app.types`.
- 8 telas (`dashboard`, `event-detail`, `members`, `settings`, `schedule-builder`, `song-editors`,
  `song-history`, `app-shell`) — correção de layout (abaixo).
- `.github/workflows/ci.yml` e `e2e.yml` — CLI do Supabase com versão fixa (`3.2.0`).
- `docs/capturas/` — capturas das telas principais no celular, usadas no PR.
- `README.md`, `CLAUDE.md`, `docs/roteiro-de-teste.md`, `docs/pendencias.md` — atualizados.

### Erros encontrados e corrigidos

1. **Início mais largo que o celular (617 px numa tela de 390 px).** Grades `grid` sem coluna
   definida no celular criam uma coluna `auto`, que cresce até caber o maior texto, mesmo com
   `truncate`. Os autores longos do seed ("Reginald Heber (1826), trad. João Gomes da Rocha…")
   empurravam a página, e o botão "Mais" ficava fora da tela. Correção: `grid-cols-1`
   (`minmax(0, 1fr)`) em todas as grades responsivas e `minmax(0,1fr)` na coluna de conteúdo do
   layout do computador. **Lição:** em CSS Grid, item com texto que não quebra precisa de trilha
   `minmax(0, …)` (ou `min-w-0`) para encolher.
2. **A varredura não via a rolagem lateral.** Em modo celular o navegador alarga a janela junto
   com a página (como o zoom automático do celular), então `scrollWidth > innerWidth` dava
   falso. Agora compara com a largura configurada (390).
3. **CI instável:** `setup-cli` com `version: latest` falhou por limite de requisições da API do
   GitHub. Versão fixada.
4. **Tipos à mão x gerados:** os nomes das FKs deduzidos estavam certos; a diferença era que o
   gerador devolve `string` para colunas com CHECK. `app.types.ts` estreita essas colunas, e uma
   checagem temporária com `@ts-expect-error` confirmou que os selects não viraram `any`.

### O que funcionou de primeira com dados reais

pgTAP (todos), RLS de `profiles`, selects aninhados com as FKs, `get_dashboard`, busca sem acento
com filtro de categoria, contagem de não lidas, `read_at` com GRANT de coluna,
`get_member_contacts`, recusas 42501 com mensagem em português e as notificações geradas por
trigger.

### Decisões

- **E2E no CI em vez de só na máquina do dono:** o teste com dados reais passa a rodar em todo
  PR, num ambiente limpo e igual para todos. É o mesmo princípio de DevOps de "a pipeline é a
  fonte da verdade".
- **Playwright fora do `package.json`** (`npm i --no-save` no CI): ninguém precisa baixar
  navegador só para rodar `npm ci`.
- **Senha dos usuários demo gerada a cada execução** e mascarada no log: nada de senha no
  repositório, nem de teste.

---

## GRANT explícito — o 403 do banco da nuvem (20/11/2026)

### O problema

No projeto da nuvem quase toda chamada à API respondia **403**. Projetos **novos** do Supabase
deixaram de conceder `SELECT/INSERT/UPDATE/DELETE` nas tabelas de `public` para `anon` e
`authenticated`; o Supabase **local** (usado no CI e no E2E) ainda concede tudo. Como o Postgres
confere o privilégio de tabela (GRANT) **antes** do RLS, sem GRANT a requisição morre com
`permission denied for table …` (42501 → HTTP 403), mesmo com as policies certas. Os testes não
pegaram porque o ambiente de teste era mais permissivo que a produção.

**Lição de DevOps:** o ambiente de teste precisa ser igual à produção no que importa. Aqui a
diferença era invisível (privilégios padrão do banco) e só apareceu em produção.

### Arquivos criados/alterados

- `supabase/migrations/20261120200000_explicit_grants.sql` — nova migration: `usage` no schema
  `public`; zera os privilégios de `anon`/`authenticated`; concede `select/insert/update/delete`
  em todas as tabelas e `usage/select` nas sequences para `authenticated`; define os mesmos
  **privilégios padrão** para objetos futuros criados pelo `postgres`; e reaplica as restrições
  de coluna de `profiles` (select sem `phone`, update só em `full_name`, `display_name`, `phone`,
  `access_role`, `status`) e `notifications` (só update de `read_at`). Nada para `anon`.
- `supabase/ci/simular-nuvem.sql` — script que faz o Supabase local se comportar como um projeto
  novo da nuvem (revoga os privilégios padrão de `anon`/`authenticated`). O CI e o E2E copiam o
  arquivo para `supabase/migrations/00000000000000_simular_nuvem.sql` antes de subir o banco: o
  nome com zeros faz rodar antes de todas as migrations. Essa cópia está no `.gitignore`.
- `supabase/tests/privileges.test.sql` — testes pgTAP lendo o catálogo: cada tabela de `public`
  tem exatamente `DELETE/INSERT/SELECT/UPDATE` para `authenticated` (exceto `profiles`, só por
  coluna, e `notifications`, só `SELECT` + update de `read_at`) e **nada** para `anon`;
  sequences; colunas de `profiles`/`notifications`; RLS ligado em toda tabela; `usage` no schema;
  privilégios padrão. Tabela nova entra no teste sozinha.
- `supabase/tests/rls.test.sql` — o anônimo agora recebe **erro de permissão** (42501) em vez de
  lista vazia, que é o comportamento real da nuvem.
- `scripts/check-grants.mjs` + `npm run check:grants` — falha se uma migration nova criar tabela
  sem `grant … to authenticated` (exceção só com `-- sem-grant: public.<tabela> — motivo`).
- `.github/workflows/ci.yml` — job `app` roda `check:grants`; job `db` simula a nuvem antes das
  migrations e, depois dos testes, prova a **idempotência**: aplica um `grant all` (inclusive para
  `anon`, simulando uma correção manual mais larga), reaplica a migration duas vezes e roda o
  pgTAP de novo.
- `.github/workflows/e2e.yml` — também simula a nuvem antes de subir o Supabase.
- `CLAUDE.md` — regra: toda tabela nova com GRANT explícito; nada para `anon`.

### Como provamos que o CI pega o problema

1. Primeiro commit do PR: só a simulação da nuvem + os testes novos, **sem** a migration. O CI
   falhou do jeito esperado: 23 testes de privilégio, `rls.test.sql` abortando com
   `permission denied for table songs`, e o E2E com o mesmo erro da nuvem,
   `403 POST /rest/v1/rpc/get_dashboard — permission denied for table events`.
2. Segundo commit: a migration. Tudo verde.

Achado extra no passo 1: `notifications` também quebrava na nuvem. A migration antiga tirava
INSERT/UPDATE/DELETE e contava com o SELECT padrão do Supabase.

### Decisões

- **Revogar tudo e conceder de novo** (em vez de só conceder): o resultado final não depende do
  que havia antes — nem da correção manual feita na nuvem, nem do `TRUNCATE`/`REFERENCES`/
  `TRIGGER` que o Supabase local dá. Isso é o que torna a migration idempotente. Atenção: em
  PostgreSQL, revogar um privilégio de tabela também revoga os de coluna; por isso as regras de
  `profiles`/`notifications` vêm **depois**.
- **Privilégios padrão para `authenticated`:** rede de segurança para não repetir o 403. Como eles
  escondem um GRANT esquecido, a regra explícita é garantida pelo `check:grants`.
- **Nada para `anon`:** o app só fala com o banco depois do login (o login é o Auth, não o
  PostgREST). Menos superfície de ataque.
- **Mantido o pedido "select/insert/update/delete em todas as tabelas"**, inclusive em
  `song_versions` e `audit_logs` (só inserção). Quem barra as escritas indevidas nelas é o RLS
  (sem policy de update/delete). Ver pendência 27.

---

## Cadastro de integrantes e primeiro acesso (20–21/11/2026)

### Parte 1 (GRANTs) — já estava na `main`

O pedido repetia a correção do 403 da nuvem, que entrou na `main` pelo PR #11:

- migration `20261120200000_explicit_grants.sql` (idempotente; nada para `anon`);
- CI e E2E simulando a nuvem (`supabase/ci/simular-nuvem.sql`);
- `supabase/tests/privileges.test.sql`;
- regra no `CLAUDE.md`, reforçada por `npm run check:grants`.

Nesta entrega a regra foi seguida: a coluna nova ganhou GRANT só de leitura, o
`privileges.test.sql` passou a cobri-la, e a prova de idempotência do CI agora reaplica **todas**
as migrations a partir da de GRANT.

### Como funciona

1. Quem tem `members.manage` abre **Integrantes → Cadastrar integrante** e informa nome, e-mail,
   funções e perfil.
2. O app chama a **Edge Function `invite-member`** (Deno, roda no Supabase, não no navegador):
   - valida o JWT;
   - confere `has_permission('members.manage')` **chamando o banco como o próprio usuário**;
   - só então usa a service role para `auth.admin.createUser` (e-mail confirmado, senha provisória
     gerada no servidor);
   - grava perfil e funções pela RPC `setup_new_member`, de novo como o usuário;
   - devolve a senha uma única vez.
3. A tela mostra a senha com "Copiar senha", "Copiar mensagem" e "Enviar pelo WhatsApp", e avisa
   que ela não aparece de novo.
4. A pessoa entra com a provisória e cai em **"Defina sua senha"**. Ao salvar, o app troca a senha
   no Auth e chama `complete_password_change()`, e a flag `must_change_password` vira `false`.

### Arquivos criados/alterados

- `supabase/migrations/20261121090000_member_onboarding.sql`:
  - coluna `profiles.must_change_password` (GRANT de **select** na coluna; nenhum update pela API);
  - `is_active_member`/`has_permission` tratam a conta com senha provisória como **sem acesso**;
  - RPC `setup_new_member` (`members.manage`; líder/admin só com `permissions.manage`; só contas
    recém-criadas e que nunca entraram; registra em `audit_logs`);
  - RPC `complete_password_change` (só o próprio usuário).
- `supabase/functions/invite-member/index.ts` (+ `deno.json`) — a Edge Function.
- `supabase/functions/_shared/password.ts` e `invite.ts` — regra de senha, gerador da senha
  provisória e validação dos dados. TypeScript puro, **o mesmo código** roda no Deno (função) e
  no navegador (app).
- `supabase/config.toml` — senha com mínimo de 10 e "letters_digits"; `verify_jwt` da função.
- `src/lib/password.ts` (+ teste) — reexporta a regra e monta o schema de "nova senha".
- `src/features/integrantes/invite.ts` (+ teste) — chamada da função, mensagem de WhatsApp,
  schema do formulário.
- `src/features/integrantes/components/invite-member-page.tsx` — tela "Cadastrar integrante".
- `src/features/integrantes/components/members-page.tsx` — botão (só com `members.manage`).
- `src/features/auth/components/password-form.tsx` — formulário de senha (primeiro acesso e
  Configurações; em Configurações confere a senha atual antes).
- `src/features/auth/components/first-access-page.tsx` — "Defina sua senha".
- `src/app/protected-route.tsx` — bloqueia o app inteiro enquanto `must_change_password`.
- `src/features/configuracoes/components/settings-page.tsx` — card "Trocar senha".
- `src/features/auth/api.ts` — lê a flag; `changePassword()`.
- `src/features/auth/session-cache.ts` (+ teste) e `session-provider.tsx` — correção de bug
  (abaixo).
- `src/lib/errors.ts` (+ teste) — `UserFacingError` e mensagens do Auth (`same_password`,
  `weak_password`).
- `src/types/database.types.ts` — regenerado (cópia exata do gerado no CI).
- `supabase/tests/members.test.sql` (24 testes) e `privileges.test.sql` (coluna nova).
- `e2e/api-checks.mjs` (+11 verificações da função) e `e2e/fluxos.mjs` (+12 passos).
- `.github/workflows/ci.yml`:
  - `deno check` da função;
  - prova de idempotência reaplicando as migrations a partir da de GRANT.
- `.github/workflows/e2e.yml`:
  - sobe o edge-runtime e confere que a função responde;
  - senha demo com letras e números garantidos.
- `README.md`, `docs/roteiro-de-teste.md`, `docs/pendencias.md`.

### Decisões

- **A service role só faz o que exige o Auth admin** (criar e, se algo falhar, apagar a conta).
  Perfil, funções e a regra "líder/admin só com `permissions.manage`" ficam no banco, numa RPC
  chamada **como o usuário logado**. Assim:
  - a autorização continua no Postgres e testável no pgTAP;
  - a função não depende de a service role ter GRANT nas tabelas (o mesmo tipo de surpresa do 403).
- **Checagem dupla de permissão** (na função e na RPC): a da função evita criar uma conta à toa;
  a da RPC é a que vale.
- **Desfazer em caso de erro:** se `setup_new_member` falhar, a função apaga a conta recém-criada.
- **Bloqueio também no banco:** com `must_change_password = true`, `is_active_member()` e
  `has_permission()` devolvem `false`. Quem souber a senha provisória (inclusive quem cadastrou)
  não lê nada pela API até a pessoa criar a própria senha.
- **`setup_new_member` só em conta recém-criada** (até 10 min e sem login): a RPC não vira um
  jeito de mudar perfil de quem já existe.
- **Senha provisória:** 16 caracteres (≈ 92 bits) em 4 grupos (`Kp7m-Xq2r-8ZtA-w3Nd`), sem
  caracteres que se confundem (0/O, 1/l/I). Resposta com `Cache-Control: no-store`.
- **Regra de senha numa fonte só** (`_shared/password.ts`), igual à do Auth. O Auth só conta
  A–Z como letra, por isso "ç" não vale como letra.
- **Trocar senha confere a senha atual:** quem pegar o celular desbloqueado não troca a senha.

### Bugs encontrados pelo E2E (e corrigidos)

1. **"Trocar senha" desmontava a tela.** O `SessionProvider` limpava todo o cache em qualquer
   `SIGNED_IN`. O Supabase emite esse evento também para o **mesmo usuário**: ao recarregar a
   página e quando "Trocar senha" confere a senha atual com `signInWithPassword`. A tela voltava
   para "Carregando…" e a mensagem "Senha alterada." nunca aparecia. Agora a função
   `shouldClearCache` (com teste) só limpa ao sair ou quando entra **outra** pessoa.
2. **Aviso "não será mostrada de novo" em colunas.** Texto e `<strong>` soltos dentro de um
   contêiner flex viravam três colunas; agora ficam num único `<span>`.

---

## Base ADVOP: perfis, nova música com cifra colada e atividade recente (21/11/2026)

### Arquivos criados/alterados

- `supabase/migrations/20261122090000_advop_roles_songs.sql`:
  - quem era `leader` vira `member`, e uma CHECK impede voltar (o valor continua no enum:
    remover valor de enum exige recriar o tipo);
  - `ministry_functions.section` (`vocal`/`instrumental`): só selos e filtros;
  - permissões `songs.manage` e `history.view_all`; o padrão do integrante passa a ser cifra,
    tom oficial e cadastro de música; o resto é só do admin (o catálogo completo de permissões
    também fica na migration, porque num banco novo ela roda antes do seed);
  - fim do fluxo de cifra "pendente" (trigger removido; pendentes viram oficiais);
  - policies novas de `songs` + trigger `guard_song_changes` (dados → `songs.manage`;
    `archived_at` → `songs.delete`; ninguém troca `created_by`);
  - `log_song_archive` (arquivar/desarquivar vai para `audit_logs`);
  - RPC `create_song` (música + letra + cifra numa transação; entra no histórico);
  - RPC `get_recent_activity` (só `history.view_all`);
  - `setup_new_member` sem `leader`.
- `src/lib/chords/paste.ts` (+ testes): cifra colada → ChordPro. Detecta o formato, entende
  `[Refrão]`, `[Intro] G D`, "Parte 1 de 2" e espaço não separável de páginas web; sugere o tom
  (`guessKey`) e gera a letra (`lyricsFromChordPro`).
- `src/features/repertorio/song-data.ts` (+ teste): validação e chamadas de cadastrar, editar
  dados e arquivar.
- `src/features/repertorio/components/new-song-page.tsx`: tela "Nova música".
- `song-data-fields.tsx`: campos de dados, usados em cadastrar e editar.
- `song-data-editor.tsx`: "Editar dados" e "Arquivar".
- `song-page.tsx`, `songs-page.tsx`, `song-editors.tsx`: botões novos e o conversor novo no
  editor de cifra.
- `src/features/atividade/`: API (+ teste) e tela "Atividade recente".
- `src/features/integrantes/sections.ts` (+ teste): selos Cantor(a)/Instrumentista e filtro.
- `members-page.tsx`, `api.ts`, `escalas/manage.ts`, `schedule-builder-page.tsx`: selos e
  filtro Cantores/Instrumentistas.
- `src/config/brand.ts`: identidade ADVOP, usada em `vite.config.ts` (manifest e título via
  `%BRAND_TITLE%` no `index.html`), login, topo, Início e mensagem de convite.
- `src/app/app-shell.tsx`: itens do menu por permissão (`permission`), incluindo "Atividade
  recente".
- `supabase/seed.sql` e `supabase/demo-users.sql`: mesmo estado final da migration.
- Cadastro de integrante sem "Liderança": `_shared/invite.ts`, `invite.ts`, tela e Edge Function.
- Testes:
  - `supabase/tests/advop.test.sql` (30, novo);
  - `rls.test.sql` reescrito para o modelo novo (o "sem permissão" agora usa exceções `deny`);
  - `members.test.sql` sem líder;
  - E2E com nova música, atividade, arquivar, filtro de escala e ex-líder;
  - verificações de API do modelo ADVOP.

### Decisões

- **Grupo não é permissão:** "cantor/instrumentista" sai das funções da pessoa e só muda selos e
  filtros. Assim uma pessoa que canta e toca não precisa de dois perfis, e permissão continua num
  lugar só (`has_permission`).
- **Uma policy de UPDATE larga + trigger por coluna** em `songs`: RLS decide por linha, não por
  coluna. Quem pode mexer em alguma parte passa na policy, e o trigger confere cada parte (dados,
  tom oficial, arquivamento). Quem não pode mexer em nada nem enxerga a linha no UPDATE (0 linhas).
- **`create_song` como RPC "invoker":** as regras de RLS e os triggers de histórico valem, e
  música, letra e cifra entram juntas ou nada entra.
- **Atividade recente:** o histórico de cada música continua aberto a todos (`song_versions`); o
  que é restrito é a visão geral, que junta com `audit_logs` (só admin lê). A RPC confere
  `history.view_all` e devolve o nome de quem alterou.
- **Cifra colada, não importada:** nada busca conteúdo em sites; a pessoa cola o que tem direito
  de usar. Os testes usam só textos fictícios.
- **Identidade num arquivo:** `brand.ts` é lido também pelo `vite.config.ts`, por isso não
  importa nada do app.

### Erros encontrados pelo CI (e corrigidos)

1. Migration falhava num banco novo (FK de `role_permissions`): o catálogo de permissões só
   existia no seed. A migration ainda não tinha sido aplicada em lugar nenhum, então foi corrigida
   no próprio arquivo.
2. Testes antigos de API ("integrante não edita cifra/tom") passaram a editar de verdade e sujaram
   a música 1 do seed, derrubando outros testes. Foram trocados por verificações na música criada
   pela própria API.
3. Testes de tela contavam o link "Nova música" como música, e achavam nomes dentro de
   `<option>` de filtro. Ajustados os seletores.
4. Título "Ministério de Louvor · ADVOP" cortado no topo do celular: fonte menor no celular.

---

## Áudios: gravação de ensaio, referência e player com tom e velocidade (21/11/2026)

### Arquivos criados/alterados

- `supabase/migrations/20261123090000_audio.sql` (idempotente):
  - bucket privado `audios` (45 MB, só `audio/*`);
  - permissão `media.manage` (admin);
  - tabela `media_files` com GRANT, RLS e CHECKs (tipo/alvo, caminho, tamanho, `audio/*`);
  - policies de `storage.objects`;
  - `get_storage_usage()` (admin);
  - `audio_files_to_purge()` (só service_role).
- `supabase/functions/purge-old-recordings/`: limpeza diária pela API do Storage, protegida por
  `CRON_SECRET` (comparação em tempo constante); `?dry_run=1` só lista.
- `.github/workflows/purge-recordings.yml`: chamada diária (e manual, com dry run).
- `supabase/config.toml`: `verify_jwt = false` para a limpeza; `CRON_SECRET` do ambiente.
- `src/lib/audio/` (+ testes):
  - `format.ts`: formato por navegador;
  - `limits.ts`: 45 MB, avisos e formatação;
  - `semitones.ts`: diferença de tom pelo caminho mais curto;
  - `recording-store.ts`: IndexedDB;
  - `upload.ts`: envio com progresso;
  - `soundtouch.ts`: SoundTouch no AudioWorklet.
- `src/features/audio/`:
  - `api.ts`: listar com link assinado, enviar, apagar, espaço usado;
  - `use-recorder.ts`: gravador;
  - `audio-player.tsx`, `media-list.tsx`, `rehearsal-recordings.tsx`, `reference-audios.tsx`,
    `storage-usage-card.tsx`.
- Integração: detalhe do evento (ensaio), tela da música, Configurações.
- Testes:
  - `supabase/tests/media.test.sql` (22);
  - `e2e/wav.mjs` (áudio fictício gerado no teste);
  - verificações de API (Storage, limites, quem apaga, limpeza com e sem segredo);
  - fluxos de tela (enviar, tocar, velocidade, tom acompanhando a cifra, gravar, pausar,
    recarregar no meio, permissões, espaço).

### Decisões

- **Velocidade pelo `playbackRate` do `<audio>`, tom pelo SoundTouch** (recomendação da
  própria biblioteca): o arquivo toca em fluxo, sem decodificar tudo na memória — uma gravação de
  ensaio de 1 h viraria centenas de MB de PCM.
- **Licenças:** SoundTouchJS em AudioWorklet é MPL-2.0 (pode ser usada sem "contaminar" o resto
  do código). Rubber Band (GPL) foi descartado. O processador sai como arquivo separado no build.
- **Pedaços de 5 s no IndexedDB:** é o máximo que se perde se o app for morto. Gravar tudo só na
  memória perderia o ensaio inteiro.
- **Envio por XHR à API REST do Storage** (e não pelo supabase-js): é o jeito de ter barra de
  progresso. A permissão continua sendo a policy do bucket (token do usuário).
- **Apagar sempre pela API do Storage**, nunca `delete from storage.objects`: o Storage precisa
  saber, para liberar o espaço do arquivo de verdade.
- **Limpeza por Edge Function + GitHub Actions** (não pg_cron): quem apaga é a API do Storage, e o
  agendamento fica visível no GitHub. Segredo próprio, separado da service role.
- **"Arquivos órfãos"** (upload terminou, registro não) também são limpos depois de 1 dia.
- **service_role com GRANT explícito** em `media_files`: em projeto novo nem ela tem privilégio
  garantido em `public` (mesma lição do 403).

## Admin redefine senha de integrante + funções do ministério (21/11/2026, noite)

### Arquivos criados/alterados

- `supabase/migrations/20261124090000_member_password_reset.sql` (idempotente):
  - `assert_can_reset_password()` (interna, sem EXECUTE para ninguém da API): `members.manage`,
    dono intocável, outro admin só pelo dono, a própria senha não;
  - `prepare_password_reset()` (nome e e-mail do alvo) e `mark_password_reset()`
    (`must_change_password = true` + `audit_logs`), as duas para `authenticated`;
  - `ministry_functions.section` sem valor padrão (pendência 34).
- `supabase/functions/reset-member-password/` + `_shared/reset.ts` (entrada/saída e validação,
  usados também pelo app).
- `supabase/config.toml` (`verify_jwt = true`) e `ci.yml` (`deno check` da função nova).
- App (`src/features/integrantes/`):
  - `edge.ts`: chamada de Edge Function com erro em português (reaproveitada pelo cadastro);
  - `reset.ts`: regra do botão (espelho do banco), mensagem do WhatsApp e chamada;
  - `functions.ts` + `components/functions-page.tsx`: tela **Funções do ministério**;
  - `components/temporary-password.tsx`: cartão da senha provisória, agora comum ao cadastro e à
    redefinição;
  - `components/reset-password-button.tsx`: botão, confirmação e resultado;
  - `api.ts`: `is_owner` na lista de integrantes.
- Testes:
  - `supabase/tests/password-reset.test.sql` (17);
  - `rls.test.sql` e `members.test.sql` passam o grupo ao criar função;
  - Vitest: `reset.test.ts`, `functions.test.ts` e `api.test.ts`;
  - E2E: API (sem login 401, integrante 403, a própria senha 400, admin 200 com `no-store`,
    senha antiga deixa de valer, provisória entra e fica bloqueada) e fluxos de tela (integrante
    sem botão, cancelar, redefinir, entrar com a provisória e trocar; funções com grupo
    obrigatório, nome repetido e troca de grupo).

### Decisões

- **Regras no banco, duas RPCs chamadas como o usuário** (antes e depois da troca no Auth): a
  service role só troca a senha. Se `mark_password_reset` falhar depois da troca, a função avisa
  que a senha mudou mas a troca obrigatória não foi marcada (o admin tenta de novo).
- **O dono nunca tem a senha redefinida por aqui**, nem por ele mesmo: a própria senha se troca
  em Configurações, que confere a senha atual.
- **Sessões abertas não são derrubadas** (pendência 41): o banco já bloqueia tudo enquanto
  `must_change_password` estiver ligado.
- **Grupo obrigatório sem migração de dados:** as funções existentes já têm grupo; só saiu o
  valor padrão, e a tela pergunta. Assim, esquecer o grupo vira erro em vez de "instrumental"
  silencioso.

## Gravar na tela da música, nome do áudio e limites (21/11/2026)

### Arquivos criados/alterados

- `supabase/migrations/20261125090000_audio_labels_limits.sql` (idempotente):
  - `media_files.label` (até 60 caracteres, opcional);
  - GRANT de UPDATE só na coluna `label` + policy "autor ou admin renomeia";
  - `check_audio_upload()` (consulta do app antes de enviar);
  - triggers `media_files_enforce_limits` (BEFORE: trava por música e bloqueio de 90%) e
    `media_files_reference_limit` (AFTER: no máximo 3 referências por música);
  - policy de envio do bucket passa por `audio_upload_allowed()` (pasta, limite de 3 e 90%);
  - `get_storage_usage()` devolve também `block_bytes`.
- `src/features/audio/components/audio-recorder.tsx`: componente comum de gravação
  (`RecorderControls` + `AudioRecorder` com "não enviadas", envio e descarte), usado pelo ensaio e
  pela música. `rehearsal-recordings.tsx` e `reference-audios.tsx` ficaram só com o que é de cada
  tela.
- `audio-label-dialog.tsx` + `use-audio-naming.tsx`: nome depois de enviar e "Renomear".
- `media-list.tsx` (nome e Renomear), `storage-usage-card.tsx` (aviso de 90%), `api.ts`
  (`label`, `checkAudioUpload`, `renameAudio`, `storageLevel`), `use-recorder.ts` e
  `recording-store.ts` (alvo = ensaio ou música; gravações antigas, só com `eventId`, continuam
  aparecendo no ensaio).
- Testes:
  - `supabase/tests/audio-limits.test.sql` (24) e `privileges.test.sql` (coluna `label`);
  - Vitest: `audio-recorder.test.tsx` (controles renderizados em HTML, sem DOM) e `api.test.ts`;
  - E2E de API (limite de 3 no RPC, no bucket e no banco; quem renomeia; só a coluna `label`);
  - E2E de tela (gravar na música com o microfone falso, dar nome, ouvir com o tom acompanhando a
    cifra, renomear, terceiro áudio por arquivo, quarto recusado); o ensaio pula o nome.

### Decisões

- **Três camadas para os limites:** a consulta antes de enviar dá a mensagem em português e
  poupa a internet; a policy do bucket impede o arquivo de entrar; o trigger em `media_files` é a
  garantia final (inclusive para quem chamar a API direto).
- **Contagem de referências num trigger AFTER**, com funções voláteis e trava por música: um
  INSERT com várias linhas ou dois envios ao mesmo tempo não passam de 3. Uma função STABLE
  enxergaria a "foto" do início do comando e deixaria passar.
- **Bloqueio de 90% pelo bucket inteiro** (o mesmo número de Configurações); detalhe na
  pendência 43.
- **Nome pedido depois do envio**, não antes: a gravação já está segura no servidor e o nome é
  só um `UPDATE` da coluna `label` (o mesmo de "Renomear").
- **Teste do componente sem DOM:** `renderToStaticMarkup` do React, sem instalar jsdom (o disco
  desta máquina está quase cheio).
- **Sem `db push`:** a senha do banco mudou; o comando ficou para o dono (pendência 42).

## Teste estrutural, mutação e QA automatizado (21/11/2026)

### Arquivos criados/alterados

- **Cobertura:** `vitest.config.ts` (provider v8, limites, `happy-dom` por arquivo),
  `scripts/coverage-summary.mjs` (resumo no job), `src/test/` (Supabase de mentira, dados de
  exemplo, montagem do app, gravador/microfone/envio de mentira) e testes de tela de todas as
  rotas e fluxos principais. Projeto de 29% para 95% de linhas; `src/lib` de 73% para 98,6%
  de linhas e 90% de branches.
- **Arquitetura:** `.dependency-cruiser.cjs` e `npm run test:arch`. Para cumprir as regras:
  `src/lib/supabase.ts` → `src/services/supabase.ts`; hooks de tema e instalação →
  `src/hooks/`; `usePermission` → feature `auth`; um `index.ts` por feature usada por outra.
- **Mutação:** `stryker.config.mjs`, `.github/workflows/mutation.yml`,
  `scripts/mutation-summary.mjs`. Score inicial: 78,95% (2262 mutantes).
- **QA:** `e2e/qa.mjs` (Chromium, WebKit e Firefox × 375x667, 390x844, 768x1024, 1440x900 ×
  admin e integrante; tema escuro no Chromium; axe; console; API; largura; 16 casos de borda)
  e o passo no workflow E2E. Relatório: `docs/qa/relatorio-qa-2026-11-21.md`.
- **Correções (um commit cada):** SoundTouch só carrega ao tocar (o app quebrava sem
  AudioWorklet); Nova música pede confirmação antes de perder o que foi digitado; nome
  acessível dos botões A−/A+ e ±10 s; palavra longa na cifra quebra dentro da tela.

### Decisões

- **Testes de tela sem banco:** um Supabase de mentira em memória (filtros, escritas, RPCs,
  Auth, Storage, Edge Functions) cobre a interface sem Docker; o comportamento do banco
  continua no pgTAP e no E2E.
- **happy-dom só onde precisa** (comentário no topo do arquivo): os testes puros seguem no
  ambiente Node, mais rápido, e o IndexedDB falso guarda `Blob` de verdade.
- **API pública por `index.ts`** em vez de mover código entre features: muda só os imports e
  deixa a regra fácil de seguir.
- **Mutação mirando só código puro:** nos componentes, a mutação mediria mais o Supabase de
  mentira do que a regra de negócio.
- **QA reprova só com crítico ou alto;** médios e baixos ficam nas pendências.
- **Sem instalar navegadores nesta máquina** (disco com 0,5 a 2 GB livres): QA e mutação
  completa rodam no CI; a mutação de referência rodou localmente pelo PowerShell em `C:\`.

## Novo visual "Louvor ADVOP" (21/11/2026)

PR "feat(design): novo visual Louvor ADVOP" (branch `feat/design-advop`, a partir da `main`). Sem
migration: tudo é interface, textos e testes.

### Arquivos criados/alterados

- **Tokens:** `src/index.css` — paleta aprovada em `:root, .light` (claro) e `.dark` (escuro),
  mapeada para as classes do Tailwind v4 (`@theme inline`) e para as variáveis do shadcn
  (`--primary` = accent, `--accent` = accent-soft, `--muted` = chip…), utilitários de tipo
  (`text-screen-title`, `text-card-title`, `section-label`, `text-caption`). Fonte Inter
  (`@fontsource/inter`, 400–800) importada no `src/main.tsx`. `src/lib/contrast.ts` + teste:
  contraste AA dos pares de texto nos dois temas.
- **Tema:** `src/lib/theme.ts` (puro: ler/salvar a escolha, resolver "automático", aplicar a
  classe e a cor da barra do navegador), `src/hooks/use-theme.ts` e
  `src/hooks/theme-provider.tsx` (estende o hook de tema que já existia em `src/hooks`),
  `src/app/theme-choice-dialog.tsx` (modal de primeiro acesso),
  `src/components/theme/theme-options.tsx` (Claro / Escuro / Automático com miniaturas) e o
  script anti-flash no `index.html`.
- **Ícone:** `scripts/generate-icons.mjs` (sharp `--no-save`), PNGs em `public/`, manifest
  "Louvor ADVOP"/"Louvor" com fundo `#121214`, `<FlameLogo>`.
- **Casca:** `src/app/app-shell.tsx` (barra inferior, lateral, topo com sino),
  `src/app/more-page.tsx` (tela Mais), `src/components/layout/screen-header.tsx` (voltar + título
  - ⋯) e `overflow-menu.tsx` (menu ⋯ com teclado).
- **Telas:** Início (`dashboard-page.tsx`, `my-role.ts`), Repertório (`songs-page.tsx`), Música
  (`song-page.tsx`, dock de tom/áudio, `reading-prefs.ts`, `song-key.ts`, `use-wake-lock.ts`,
  `features/audio/song-audio*.ts(x)`), Escala (`event-detail-page.tsx`, `groupTeamBySection`,
  cancelar/reativar evento), Nova música (`new-song-page.tsx`, `firstChordKey`,
  `newSongSchema`).
- **Textos e rede:** `src/lib/messages.ts`, `src/lib/network.ts` (tempo limite e "sem
  internet" no cliente Supabase), `src/lib/audio/upload.ts` (falha na hora offline, desiste
  após 30 s sem progresso, `UploadError` é `UserFacingError`), `src/hooks/use-single-flight.ts`.
- **E2E:** `e2e/fluxos.mjs`, `e2e/qa.mjs`, `e2e/varredura.mjs` no novo visual;
  `tests/e2e/capturas.spec.ts` + `playwright.config.ts` e o passo/artefato `capturas-design` no
  workflow E2E.

### Decisões

- **Tokens como variáveis CSS, não como tema do Tailwind fixo:** trocar de tema é só trocar a
  classe `.dark` no `<html>`; as mesmas classes servem aos dois temas e as variáveis do shadcn
  apontam para a paleta, então os componentes antigos herdaram o visual sem reescrever.
  O bloco `.light` existe para as miniaturas da escolha de tema, que mostram o tema claro dentro
  do app escuro (e vice-versa) usando os mesmos tokens.
- **ThemeProvider em `src/hooks`** (regra de arquitetura: `src/lib` sem React). A lógica pura
  (ler, migrar a chave antiga `tema`, resolver "automático") fica em `src/lib/theme.ts` e é
  testada sem navegador. O provider só guarda o estado, ouve o `prefers-color-scheme` e aplica.
  `preview()` deixa o modal mostrar o tema antes de "Continuar" e o login seguir o celular.
- **Script anti-flash no `index.html`:** o React só aplica o tema depois de carregar; sem o
  script, quem usa o escuro via um clarão branco ao abrir o app à noite (no palco). O script é
  pequeno, repete a regra de `src/lib/theme.ts` (mesma chave, mesmas cores) e no `/login` usa
  sempre o tema do celular.
- **Modal de primeiro acesso:** fechar sem escolher salva "Automático" — a pergunta não volta.
- **"Excluir" no menu ⋯** é o arquivamento que já existia (some da lista, mantém histórico e
  escalas antigas); a atividade diz "Excluiu/Restaurou a música".
- **Cancelar evento sem migration:** o RLS de `events` já deixa quem tem `schedules.manage`
  mudar o `status`.
- **Nova música tolerante:** só o título é obrigatório; link sem `https://` é avisado e
  ignorado, campos longos são cortados — nada opcional impede salvar.
- **Áudio no dock:** a lista de áudios escolhe qual toca no player fixo ("Ouvir no player"); o
  tom do áudio acompanha a transposição da cifra (ou é ajustado à mão em "Ajustes do áudio").
- **Salvar uma vez só:** a trava fica num `ref` (`useSingleFlight`) porque o estado do React
  ("Salvando…") só muda depois do segundo clique de um duplo clique. Na Nova música a trava
  continua depois de salvar, até a tela navegar.
- **Tempo limite no `fetch` do cliente Supabase (15 s) e falha imediata com
  `navigator.onLine === false`:** o erro é o mesmo do navegador sem rede (`TypeError: Failed to
fetch`), então supabase-js, Auth e `friendlyError` já o tratam como "Sem conexão. Tente de
  novo.". O texto digitado e a gravação ficam onde estavam.
- **Capturas só com o seed:** o passo roda antes dos roteiros que criam dados.

## Fase G: gestão, telas completas e segurança (22/11/2026)

PR "feat(gestao): comunicados com público, eventos, repertório do culto, integrantes e
segurança" (branch `feat/fase-g-gestao`). Migrations `20261126090000` a `20261126180000`; Edge
Function nova `change-password`.

### Decisões

- **Destinatários e leituras dos comunicados:** `audience_filter` (jsonb) guarda a escolha do
  formulário para reabrir na edição; `announcement_recipients` guarda quem recebeu de fato
  (só integrantes ativos no momento da publicação). A leitura (RLS) vale para `audience = 'all'`,
  para o destinatário e para quem gerencia. `announcement_reads` registra quem abriu; "Visto por
  N de M" e "Lembrar quem não viu" (1 por dia, regra no banco) saem daí. Escrita só pelas RPCs
  `save_announcement`/`delete_announcement`: a tabela ficou só com SELECT para a API.
- **Proteções contra autopromoção:** tudo no trigger `guard_profile_update` (vale para a tela e
  para a API direta): ninguém mexe no dono, ninguém se desativa nem tira o próprio admin, perfil
  de acesso só com `permissions.manage`, e o último administrador ativo continua admin e ativo.
- **Transações por RPC:** evento + equipe (+ repetição semanal) em `create_event_with_team`,
  repertório em `set_event_songs` (apaga e regrava 1..N), funções em `move_ministry_function`,
  edição do integrante em `update_member` (security invoker: RLS e trigger continuam valendo).
  Um aviso por pessoa em vez de N (o trigger de escala é silenciado durante a repetição).
- **Senhas:** a troca passa pela Edge Function `change-password` (troca no Auth e libera a conta
  numa operação; `finish_password_change` só a service role executa). Senha provisória vale 7
  dias; a redefinição encerra as sessões (`revoke_user_sessions`).
- **Contagens no servidor:** "Tocada em", "Mais tocadas" e "Há mais tempo sem tocar" vêm de
  `get_song_stats`/`get_song_plays` (o celular não baixa todos os eventos).
- **Ambiente local de banco sem Docker:** para economizar rodadas de CI, as migrations e os
  testes pgTAP rodaram também num Postgres em WASM (PGlite) fora do repositório, com o schema
  `auth`/`storage` simulado e um "pgTAP mínimo". O CI continua sendo a referência.

## Fase H: presença, indisponibilidade, agendamento, offline e avisos no celular (22/11/2026)

PR "feat(presenca): confirmação, indisponibilidade, agendamento, offline e notificações no
celular" (branch `feat/fase-h-presenca-offline-push`, aberto para a branch da Fase G).
Migrations `20261127090000` a `20261127110000`; Edge Function nova `send-push`.

### Decisões

- **Presença na própria linha da escala:** `event_assignments` ganhou `response`
  (pending/confirmed/declined), `response_note`, `responded_at` e `suggested_user_id`. Uma
  política deixa a pessoa atualizar só a própria linha; o trigger `guard_assignment_update`
  limita aos campos de resposta, recusa depois que o evento começou e zera a resposta quando a
  pessoa ou a função mudam. `suggested_user_id` não tem FK de propósito: uma segunda FK para
  `profiles` deixaria ambíguos os embeds `profiles(...)` da API; a sugestão é validada no
  trigger por `assignment_substitutes` (mesma função, ativo, fora da escala e disponível no dia).
- **Recusa e troca:** "Não posso" gera um aviso para cada pessoa com `schedules.manage`
  (`member_has_permission`, a mesma regra de `has_permission` para outra pessoa).
  `swap_assignment` (security invoker: RLS vale) apaga e recria a linha, e os triggers de
  sempre avisam quem saiu e quem entrou.
- **Indisponibilidade:** `member_unavailability` com RLS: a pessoa grava as próprias; ela e
  quem monta escala leem. O "Montar escala" alerta e pede confirmação; o banco não proíbe
  (pode haver exceção combinada).
- **Agendamento com pg_cron:** `save_announcement` ganhou `p_publish_at`; agendado fica com
  `published_at` no futuro (o RLS já escondia) e `notified_at` nulo. O job
  `publicar-comunicados` (a cada 5 minutos) chama `publish_due_announcements`, que recalcula
  o público no momento da publicação, avisa e marca `notified_at` (rodar de novo não repete).
- **Offline:** o cache do TanStack Query é salvo no IndexedDB (`persistQueryClient` +
  `idb-keyval`, 7 dias, sem as consultas de áudio). Ao abrir o app, as músicas das 2 próximas
  escalas são baixadas. Sem internet aparece a faixa "Sem internet: mostrando o que foi salvo
  neste aparelho" e todo botão que grava (os `type="submit"` e os marcados `needsNetwork`) fica
  desativado com a explicação. Sair da conta apaga o cache salvo.
- **Web Push:** o aparelho se inscreve (VAPID) e a inscrição vai para `push_subscriptions` pela
  RPC `save_push_subscription` (o mesmo aparelho pode trocar de conta). Cada linha nova em
  `notifications` dispara, pelo trigger `dispatch_push`, um `net.http_post` para a função
  `send-push` com o segredo guardado no Vault (`send_push_url`, `send_push_secret`). A função
  confere o segredo, lê a notificação e os aparelhos com a service role (do corpo só vem o id),
  envia e apaga as inscrições que voltam 404/410. Sem chave VAPID no build, a opção não aparece;
  sem os segredos no Vault, nada é enviado.

## Ajustes finais antes da entrega (07/12/2026)

PR "chore: ajustes finais antes da entrega" (branch `chore/ajustes-entrega`).

- **LICENSE:** corrigida a grafia do nome do titular na primeira linha.
- **Responsável pelos dados (LGPD):** a página /privacidade mostrava um texto provisório. Agora o
  controlador é a Assembleia de Deus Voz Profética (ADVOP), também citada na tela de aceite do
  primeiro acesso, para a pessoa saber com quem está concordando.
- **`PRIVACY_VERSION` 2026-12:** o texto da política mudou, então todos aceitam de novo no próximo
  acesso (o aceite anterior não identificava o responsável).
- **Pendências:** baixadas a 6, 40, 42 e 52, e registrada a situação da nuvem em 03/12/2026, para
  a entrega partir de uma lista que reflete o que está publicado.

## Fase I: Fale com a gente e Ajuda (07/12/2026)

PR "feat(suporte): Fale com a gente, caixa de entrada da administração e página de Ajuda"
(branch `feat/fase-i-fale-com-a-gente`). Migration `20261128090000_feedback.sql`; sem Edge
Function nova.

### Onde fica

- **Banco:** tabelas `feedback` e `app_settings`, RPCs `submit_feedback`, `answer_feedback` e
  `set_app_setting`, permissão `feedback.manage` (admin). pgTAP em `supabase/tests/feedback.test.sql`.
- **App:** `src/features/suporte` (telas e consultas) e `src/lib/feedback.ts` (validação, link
  do WhatsApp, informações do aparelho, rascunho).

### Decisões

- **Regras em trigger, não só na RPC:** a pessoa pode inserir a própria mensagem, mas só nas
  colunas `kind`, `body` e `context`. O limite de 10 por dia, a filtragem do contexto e o aviso à
  administração são triggers, então um `insert` direto pela API não escapa de nenhum.
- **Aviso sem o texto:** a notificação da administração diz o tipo e quem enviou. O texto pode
  ser delicado e apareceria na tela bloqueada do celular quando os avisos forem ligados.
- **Resposta vazia não apaga:** salvar só a situação mantém a resposta anterior. A autora só é
  avisada quando algo muda.
- **Informações do aparelho:** o navegador vai resumido ("Chrome 140 no Android"), e não o texto
  completo. "Página" é onde a pessoa estava antes de abrir o atendimento. A tela mostra o mesmo
  objeto que será enviado.
- **Versão do app:** definida no build (`vite.config.ts`): versão, data e, no build da
  Cloudflare, o commit.
- **Rascunho por pessoa** no `localStorage`: outra conta no mesmo aparelho não vê o texto.
- **WhatsApp:** o número fica só no banco (`app_settings`), nunca no código. Com 10 ou 11
  dígitos, o link ganha o 55.
- **Privacidade:** `PRIVACY_VERSION` 2026-12.2 (todos aceitam de novo). A lista de dados também
  passou a citar o e-mail de acesso, que faltava.
- **`check-grants`:** agora reprova qualquer `grant ... to anon` nas migrations novas.

### Validação

CI verde no PR (pgTAP, testes, mutação e E2E com 107/107 passos; QA com axe em 746 telas, sem
problema alto ou crítico). Capturas em `docs/capturas/21` a `23`.

## Fase J: excluir música definitivamente e tutorial guiado (07/12/2026)

PR "feat: excluir música definitivamente e tutorial guiado" (branch
`feat/fase-j-excluir-e-tutorial`). Migrations `20261129090000_delete_song.sql` e
`20261129100000_tour_progress.sql`; sem Edge Function nova e sem dependência nova.

### Arquivos: excluir música

| Arquivo                                                      | Para que serve                                                                                                                   |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `supabase/migrations/20261129090000_delete_song.sql`         | RPCs `delete_song_impact` e `delete_song_permanently`, fim do DELETE direto em `songs` e policy de Storage para limpar os áudios |
| `supabase/tests/delete-song.test.sql`                        | quem pode, recusas, auditoria e a cascata completa                                                                               |
| `src/features/repertorio/delete-song.ts`                     | consultas, ordem banco → Storage e comparação do título digitado                                                                 |
| `src/features/repertorio/components/delete-song-dialog.tsx`  | diálogo com o impacto, o bloqueio por evento futuro e a confirmação digitada                                                     |
| `src/features/repertorio/components/deleted-song-notice.tsx` | aviso de sucesso e dos arquivos que sobraram                                                                                     |
| `song-page.tsx`, `songs-page.tsx` (mesma pasta)              | item no menu ⋯ e botão na visão "Arquivadas"                                                                                     |
| `src/features/audio/api.ts`                                  | `removeAudioFiles`: apaga no Storage e devolve o que não saiu                                                                    |
| `src/components/common/confirm-dialog.tsx`                   | novo `confirmDisabled`                                                                                                           |
| `src/features/atividade/api.ts`                              | texto da ação em "Atividade recente"                                                                                             |

### Arquivos: tutorial

| Arquivo                                                            | Para que serve                                                                                                                            |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `supabase/migrations/20261129100000_tour_progress.sql`             | tabela `tour_progress` (GRANT por coluna, sem DELETE) e `reset_my_tours`                                                                  |
| `supabase/tests/tour-progress.test.sql`                            | cada um só o seu, valores inválidos, anônimo, inativo, exclusão de conta                                                                  |
| `src/lib/tour/`                                                    | lógica sem React: versões (`since`), permissão e alvo, navegação, cópia no aparelho, quando começar e onde desenhar                       |
| `src/features/tour/tours.ts`                                       | os textos e alvos das 7 telas                                                                                                             |
| `src/features/tour/api.ts`                                         | progresso no banco e no `localStorage`; "Rever todos"                                                                                     |
| `src/features/tour/components/`                                    | `tour-host` (decide quando começar), `tour-overlay` (carregado só quando precisa), `tour-help-button` ("?") e `tutorials-section` (Ajuda) |
| `src/app/`                                                         | provider, "?" no topo, `data-tour` no sino, no menu e na tela Mais                                                                        |
| telas de Início, Escalas, Repertório, Música, Agenda e Comunicados | atributos `data-tour="…"`                                                                                                                 |
| `src/components/common/states.tsx`                                 | `data-loading`, para o tutorial esperar a tela carregar                                                                                   |
| `e2e/tours.mjs`                                                    | no Supabase local do CI, marca os tutoriais como vistos para os roteiros                                                                  |
| `e2e/fluxos.mjs`, `tests/e2e/capturas.spec.ts`                     | cenário da conta nova e 2 capturas (claro e escuro)                                                                                       |

### Decisões: excluir música

- **Só arquivada, em dois passos:** "Excluir" continua arquivando; apagar de vez é outra ação.
- **O DELETE direto em `songs` deixou de existir** (revogado de `authenticated`). Antes, quem
  tinha `songs.delete` podia apagar pela API, sem conferir eventos nem auditar.
- **"Evento futuro" inclui o que está acontecendo:** sem horário de término, o evento é
  considerado em andamento por 3 horas. Cancelado não impede.
- **Repertórios antigos são renumerados** (1..N) depois de perder a música.
- **Ordem banco → Storage:** primeiro a RPC, depois os arquivos. A RPC decide se pode excluir;
  se os arquivos saíssem antes e ela recusasse, a música ficaria sem os áudios. Ao contrário, o
  pior caso é um arquivo sem registro, que a limpeza diária (`audio_files_to_purge`) apaga. O
  app avisa quais sobraram e grava `storage_cleanup_pending` em `audit_logs`.
- **Policy nova no Storage:** quem tem `songs.delete` pode apagar arquivos de
  `reference/<música>/` só quando a música já não existe (antes, só o autor ou `media.manage`).
- **Cascata conferida:** letra, cifra, versões, favoritos e áudios têm `on delete cascade`;
  `event_songs` não, e a RPC remove antes. Nenhuma dessas tabelas tem trigger de DELETE.

### Decisões: tutorial

- **Sem biblioteca:** o app só precisa destacar um elemento e mostrar um cartão. Um `<dialog>`
  nativo já bloqueia o resto da tela, e o visual segue os tokens do tema.
- **Regra `since`:** cada tela tem `version` e cada passo diz em que versão entrou. Quem nunca
  viu recebe tudo; quem viu até a N, só o que tem `since > N`. Para anunciar novidade, suba a
  versão e acrescente o passo.
- **Banco + espelho no aparelho:** o banco vale em todos os aparelhos; o `localStorage` evita
  repetir sem internet ou antes de a gravação chegar. O que ficou pendente é reenviado. Sem
  banco e sem espelho, o tutorial não aparece. O progresso não entra no cache offline.
- **Quando começa:** tema escolhido, telas carregadas e nenhum diálogo ou menu aberto, conferido
  duas vezes seguidas. Mudar de tela cancela sem marcar como visto.
- **Alvo em listas:** o destaque é o primeiro item (ou o aviso de lista vazia), não a lista toda.
- **Celular:** o cartão fica embaixo; sobe para o topo quando cobriria o que está explicando.
- **Privacidade:** a tabela guarda só quais tutoriais a pessoa viu. `PRIVACY_VERSION` não mudou
  (pendência 63).

### Tamanho do app

JavaScript inicial: de 1.105,84 kB (316,69 kB com gzip) para 1.126,37 kB (323,14 kB), somando as
duas partes. CSS: de 40,80 para 43,39 kB. A interface do tutorial fica num arquivo à parte de
5,56 kB (2,30 kB com gzip), guardado pelo service worker para funcionar sem internet.

## Fase K: excluir evento definitivamente (07/12/2026)

PR "feat: excluir evento definitivamente" (branch `feat/fase-k-excluir-evento`). Migration
`20261207090000_delete_event.sql`; sem Edge Function nova e sem dependência nova.

### Arquivos

| Arquivo                                                    | Para que serve                                                                                                                      |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `supabase/migrations/20261207090000_delete_event.sql`      | RPCs `delete_event_impact` e `delete_event_permanently`, fim do DELETE direto em `events` e policy de Storage para limpar gravações |
| `supabase/tests/delete-event.test.sql`                     | quem pode, recusas, auditoria, cascata completa sem aviso nenhum e Storage                                                          |
| `src/features/escalas/delete-event.ts`                     | quando mostrar o item, consultas e ordem banco → Storage                                                                            |
| `src/features/escalas/components/delete-event-dialog.tsx`  | diálogo com o impacto e a confirmação digitada quando há gravações                                                                  |
| `src/features/escalas/components/deleted-event-notice.tsx` | aviso na tela de escalas                                                                                                            |
| `src/features/escalas/components/event-not-found.tsx`      | "Evento não encontrado" com botão de voltar (detalhe, editar e repertório)                                                          |
| `src/components/common/deleted-notice.tsx`                 | aviso comum às exclusões de música e de evento                                                                                      |
| `src/lib/title-match.ts`                                   | comparação do título digitado (antes em `delete-song.ts`)                                                                           |
| `e2e/fluxos.mjs`, `e2e/api-checks.mjs`                     | cancelar e excluir pela interface; gravação real no Storage pela API                                                                |

### Decisões

- **Só cancelado ou terminado:** o cancelamento é o que avisa a equipe; excluir não avisa ninguém.
  Sem horário de término, o evento dura 3 horas (mesma regra da exclusão de música).
- **O DELETE direto em `events` deixou de existir**, senão a regra e a auditoria seriam
  contornadas. O app não usava.
- **Cascata conferida:** `event_assignments`, `event_songs` e `media_files` são as únicas chaves
  para `events`, todas com `on delete cascade`. O único trigger de DELETE no caminho
  (`event_assignments_notify`) não acha o evento e não cria aviso; o pgTAP prova.
- **Ordem banco → Storage**, como na música: o pior caso é um arquivo sem registro, que a limpeza
  diária apaga. O app avisa e grava `storage_cleanup_pending`.
- **Policy nova no Storage:** quem tem `events.manage` apaga arquivos de `rehearsal/<evento>/` só
  quando o evento já não existe.
- **Título digitado só quando há gravação**, que é o que não dá para refazer.
- **Notificações antigas ficam:** levam à tela de "Evento não encontrado".
- **Comunicado agendado para a equipe do evento:** o id fica dentro do público do comunicado, sem
  chave estrangeira. O impacto conta esses comunicados e o diálogo avisa (pendência 67).

## Segurança do piloto: cabeçalhos, funções de gatilho e documentação (07/12/2026)

PR "fix: segurança do piloto" (branch `fix/seguranca-piloto`). Origem: teste do dono em produção
como visitante. Migration `20261207100000_revoke_trigger_functions.sql`; sem dependência nova no
`package.json`.

### Arquivos

| Arquivo                                                      | Para que serve                                                                 |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| `public/_headers`                                            | modelo dos cabeçalhos de segurança                                             |
| `scripts/security-headers.mjs` (+ teste)                     | preenche o modelo no build e confere o resultado                               |
| `scripts/check-headers.mjs`                                  | último passo do `npm run build`: falha se o `dist/_headers` estiver incompleto |
| `src/lib/zod-setup.ts` (+ teste)                             | Zod sem `Function()`, que a CSP não libera                                     |
| `e2e/cabecalhos.mjs`, `.github/workflows/e2e.yml`            | build de produção no `wrangler dev`, percorrido sem nenhuma violação           |
| `supabase/migrations/20261207100000_...`                     | tira o EXECUTE das 9 funções de gatilho                                        |
| `supabase/tests/trigger-functions.test.sql`                  | privilégios e os 9 gatilhos disparando                                         |
| `.github/workflows/deploy-db.yml`, `ci.yml`                  | `--remote` no deploy e conferência dos flags                                   |
| `ops/backup/backup.yml`, `ops/backup/README.md`, `README.md` | cópia de referência do backup por Release                                      |
| `docs/seguranca.md`, `go-live.md`, `teste-em-celulares.md`   | teste repetível, checklist do piloto e roteiro nos aparelhos                   |

### Decisões

- **`_headers` como modelo:** o endereço do Supabase muda por projeto e não entra no Git. O build
  troca os marcadores usando `VITE_SUPABASE_URL`. Sem a variável, sai sem a origem e avisa (o app
  também não funcionaria).
- **Script do `index.html` por hash**, calculado no build, em vez de `'unsafe-inline'`.
- **`style-src` sem `'unsafe-inline'`:** os estilos do React são aplicados pelo CSSOM, que a CSP
  não barra.
- **Permissions-Policy:** liberados só microfone (gravação), tela acesa e copiar. `web-share` fica
  de fora: o Chromium do CI (Linux) não conhece o nome e o padrão já é liberar só para o site.
- **CSP em Report-Only** neste PR. O navegador ignora `frame-ancestors` nesse modo; o
  `X-Frame-Options: DENY` já impede o enquadramento.
- **Sem `Cache-Control` no `_headers`:** o padrão do Cloudflare já é o que se quer.
- **E2E com `wrangler dev` (versão fixa, via `npx`):** o servidor de desenvolvimento do Vite não
  aplica o `_headers` e injeta scripts que a CSP recusaria.
- **Trava no pgTAP:** função `SECURITY DEFINER` nova em `public` executável por `anon` reprova o CI.
- **`--linked`:** conferido no CI (3.2.0) e numa pasta vazia (3.5.0): ainda aceito, com aviso de que
  sai na v4. A ajuda já não o lista.
- **Backup:** `backup.sh` e `restore.sh` já eram iguais aos do repositório privado; mudaram o
  workflow e o texto.

## Auditoria de segurança do código (08/12/2026)

PR "fix: auditoria de segurança" (branch `fix/auditoria-seguranca`). Revisão de 26 pontos; o
relatório completo está na descrição do PR. Migration `20261208090000_security_hardening.sql`.

### Arquivos

| Arquivo                                                     | Para que serve                                                       |
| ----------------------------------------------------------- | -------------------------------------------------------------------- |
| `supabase/migrations/20261208090000_security_hardening.sql` | `audit_logs` restrito, limites de texto e endpoint de push conhecido |
| `supabase/tests/security-hardening.test.sql`                | limites e auditoria conferidos como integrante e como admin          |
| `supabase/functions/_shared/push.ts`, `send-push`           | a função não chama endereço fora dos serviços de push                |
| `supabase/tests/push.test.sql`, `privileges.test.sql`       | ajustados às regras novas                                            |
| `package-lock.json`                                         | `npm audit fix` (só ferramentas de desenvolvimento)                  |

### Decisões

- **CHECKs como `NOT VALID`:** não dá para ver os dados da nuvem daqui. Assim a migration não falha
  por causa de uma linha antiga, e toda gravação nova já é conferida. Os limites são iguais ou
  maiores que os da tela e das RPCs.
- **`audit_logs` por coluna:** o app só grava direto a sobra de arquivos de uma exclusão; o resto
  vem de RPCs. Autor e data deixaram de ser escolhidos por quem grava.
- **Lista de serviços de push em dois lugares** (banco e função), com um teste que compara as duas.
  A função trata endereço fora da lista como inscrição vencida e apaga.
- **Sem mudança:** CORS `*` das Edge Functions, actions por tag e a senha provisória pelo WhatsApp
  (pendência 78). Os 6 avisos moderados de build ficam (pendência 77).

## Auditoria de custos e teste de ataque (08/12/2026)

PR "fix: auditoria de custos" (branch `fix/auditoria-custos`). Sete pontos a mais na auditoria
(27 a 33): limite de gasto, uso por pessoa, função paga sem login e teste independente.

### Arquivos

| Arquivo                                                  | Para que serve                                              |
| -------------------------------------------------------- | ----------------------------------------------------------- |
| `supabase/migrations/20261208100000_push_device_cap.sql` | no máximo 10 aparelhos de aviso por conta                   |
| `supabase/functions/_shared/push.ts`, `send-push`        | a função lê no máximo 10 aparelhos e espera 10 s por envio  |
| `supabase/tests/push.test.sql`, `src/lib/push.test.ts`   | teto conferido no banco; número igual no banco e na função  |
| `e2e/api-checks.mjs`                                     | bloco "ataques pela API" (integrante e visitante sem login) |
| `docs/seguranca.md`                                      | seção "Custos e limites de uso" e como desligar cada parte  |

### Decisões

- **O app não tem IA nem serviço pago por uso.** Os pontos sobre chave de IA não se aplicam; a
  auditoria olhou o que consome cota dos planos gratuitos.
- **Teto de aparelhos apagando os mais antigos**, em vez de recusar: quem troca de celular não
  precisa limpar nada. O aparelho que acabou de ativar nunca sai.
- **Sem limite de requisições próprio** nas escritas comuns: ficaria no banco, a cada gravação, e
  hoje todo texto e todo arquivo já tem teto. Fica como está.
- **`timeout-minutes` em todo workflow:** `ci.yml` (30 min por job) e `deploy-db.yml` (15 min) não
  tinham; um job travado rodaria até o limite de 6 horas do GitHub.
- **Ataques no E2E, não na nuvem:** as regras do projeto não deixam tocar na produção daqui. O
  teste independente fica como pendência 81.

## Aviso de uso do plano gratuito (08/12/2026)

PR "feat: aviso de uso do plano gratuito (85%)" (branch `feat/aviso-uso-85`). Migration
`20261208110000_usage_alerts.sql`.

### Arquivos

| Arquivo                                                       | Para que serve                                                        |
| ------------------------------------------------------------- | --------------------------------------------------------------------- |
| `supabase/migrations/20261208110000_usage_alerts.sql`         | `usage_limits`, `usage_snapshot`, `check_usage_alerts` e o job diário |
| `supabase/tests/usage-alerts.test.sql`                        | quem vê, quem dispara, aviso único e rearme                           |
| `supabase/tests/privileges.test.sql`                          | `usage_limits`: só SELECT para `authenticated`                        |
| `src/types/database.types.ts`                                 | tabela e funções novas (conferido com o gerado pelo E2E)              |
| `src/features/configuracoes/usage.ts`, `usage-api.ts`         | leitura e formatação da resposta do banco                             |
| `src/features/configuracoes/components/plan-usage-card.tsx`   | cartão "Uso do plano gratuito" em Configurações                       |
| `src/features/notificacoes/components/notifications-page.tsx` | ícone da notificação `usage_alert`                                    |
| `e2e/api-checks.mjs`, `src/test/fixtures.ts`                  | conferência pela API e dados do app de teste                          |

### Decisões

- **Tabela própria (`usage_limits`), não `app_settings`:** `app_settings` guarda texto, é lida por
  todo integrante ativo e só aceita a chave do WhatsApp. Os limites são números e o estado do
  aviso é da administração. Uma linha por recurso com limite, limiar (85), rearme (80) e
  `alerted_at`. Os números aparecem uma vez só, na migration; funções, tela e teste leem da tabela.
- **Permissão `permissions.manage`:** é a que já protege as configurações do app (WhatsApp de
  suporte) e todo admin tem por padrão. `media.manage` (do cartão "Espaço dos áudios") pode ser
  dada a quem só cuida dos áudios, e o uso do banco não é assunto dessa pessoa. O aviso vai para os
  ativos com essa permissão, pelo mesmo caminho do Fale com a gente (`member_has_permission`).
- **Uma notificação por pessoa** mesmo quando banco e áudios cruzam juntos; o texto cita os dois.
- **Rearme em 80%:** o estado fica em `alerted_at`. Entre 80% e 85% nada muda, para o aviso não
  piscar com o uso oscilando no limiar.
- **Horário 05:07 (Brasília):** o backup roda às 03:17 e a limpeza de gravações às 04:23; medir
  depois pega o espaço já liberado.
- **Sem `unschedule`:** segui a migration dos comunicados agendados, que não usa: `cron.schedule`
  com o mesmo nome substitui o job.
- **Medição interna (`usage_measure`)** chama `audio_used_bytes`, a mesma conta do bloqueio de
  envios; nada duplicado. O 1 GB das funções antigas de áudio ficou como estava (pendência 84).
- **Tela sem número fixo:** resposta incompleta do banco vira estado de erro, não uma barra com
  limite inventado.
- **Tipos:** sem Docker local, acrescentei as entradas à mão no formato do gerador e comparei com
  o `database.types.generated.ts` do artefato `e2e-output` deste PR.

## Ajustes do piloto: faixa de atualização e privacidade (08/12/2026)

PR "fix: ajustes do piloto" (branch `fix/ajustes-piloto`). Sem migration.

### Arquivos

| Arquivo                                                | Para que serve                                                  |
| ------------------------------------------------------ | --------------------------------------------------------------- |
| `src/lib/app-update.ts`                                | guarda o aviso de versão nova até a tela mostrar                |
| `src/components/common/update-banner.tsx`              | faixa "Nova versão disponível" com "Atualizar" e fechar         |
| `src/main.tsx`                                         | o service worker anuncia; não há mais `window.confirm`          |
| `eslint.config.js`                                     | `no-alert` em `src/`: sem `alert`, `confirm` ou `prompt`        |
| `src/app/privacy-page.tsx`, `src/lib/privacy.ts`       | tutoriais, local dos servidores, finalidade; versão `2026-12.3` |
| `src/features/escalas/components/presence-actions.tsx` | "Não precisa explicar detalhes pessoais." no motivo             |

### Decisões

- **Faixa no topo, abaixo do cabeçalho:** embaixo ficam a barra de navegação e o botão flutuante;
  no topo ela não cobre nenhum dos dois.
- **Não puxa o foco:** usa a região `status`, sempre montada, para o leitor de tela anunciar sem
  interromper. Ao fechar pelo teclado, o foco volta para onde estava.
- **Fechar só nesta abertura:** nada é gravado no aparelho; o service worker que ficou esperando
  avisa de novo na próxima.
- **Regra de lint em vez de teste:** `no-alert` já entende `window.x` e `globalThis.x` e roda no CI.
- **Todos aceitam a privacidade de novo** (comportamento atual ao subir a versão).

## Fase M: limite de tentativas de login (08/12/2026)

PR "feat: limite de tentativas de login" (branch `feat/limite-login`). **Publicar banco e funções
antes do merge** (pendência 90).

### Arquivos

| Arquivo                                        | Para que serve                                            |
| ---------------------------------------------- | --------------------------------------------------------- |
| `20261208120000_login_throttle.sql`            | tabela, regra de escalonamento e limpeza de hora em hora  |
| `supabase/functions/login`                     | o login do app: confere o limite antes de chamar o Auth   |
| `supabase/functions/_shared/login-throttle.ts` | validação, chave, mensagens e o fluxo (testável sem Deno) |
| `supabase/functions/change-password`           | a senha atual passa pelo mesmo limite                     |
| `src/features/auth` (`api.ts`, tela, hook)     | entra pela função; contagem regressiva no botão           |
| `src/services/edge-function.ts`                | `retryAfterSeconds`; falha de rede vira "Sem conexão"     |
| `supabase/tests/login-throttle.test.sql`       | escalonamento, bloqueio, reinício, permissões             |

### Decisões

- **Reserva de chamada em andamento** (`pending`, `login_release`), além do pedido: sem ela, várias
  tentativas simultâneas passariam todas pelo `login_gate` antes de o primeiro erro ser contado.
- **Falha do banco no limite bloqueia o login** (503): sem o limite não há como decidir. Por isso a
  ordem de publicação.
- **Mensagens com singular e plural** ("1 tentativa", "2 tentativas"). Na troca de senha, o começo
  é "A senha atual está incorreta."; o resto é igual ao do login.
- **Rede caída em qualquer Edge Function** agora mostra "Sem conexão. Tente de novo.".

### Limites

Quem chama o Auth direto não passa pela função, e o limite por IP do Auth passa a ser dividido
entre todos os logins (pendências 76 e 87).

## Fase N: IP real da pessoa repassado ao Auth (09/12/2026)

PR "feat(auth): repassa o IP real ao Supabase Auth" (branch `feat/auth-ip-real`). Sem migration e
sem `db push`; o dono publica pelos passos da pendência 91.

### Arquivos

| Arquivo                                       | Para que serve                                                 |
| --------------------------------------------- | -------------------------------------------------------------- |
| `supabase/functions/_shared/client-ip.ts`     | valida o IP (IPv4/IPv6 único, até 45 caracteres); função pura  |
| `supabase/functions/_shared/auth-client.ts`   | monta o cliente do Auth por requisição, com ou sem o cabeçalho |
| `supabase/functions/login`, `change-password` | usam a fábrica (login e conferência da senha atual)            |
| `src/lib/client-ip.test.ts`                   | IPs válidos e inválidos, fallback, avisos sem IP nem chave     |

### Decisões

- **Origem do IP: só `cf-connecting-ip`.** O `x-forwarded-for` é forjável pelo cliente.
- **Sem `AUTH_SECRET_KEY` ou sem IP válido: comportamento de antes** (chave anon, sem cabeçalho).
  Aviso (`console.warn`) uma vez por inicialização no primeiro caso, por chamada no segundo, nunca
  com o IP. O CI/E2E não recebem o segredo e seguem pelo fallback.
- **Validador próprio, sem `node:net`:** o `tsconfig` do app não carrega os tipos do Node e o
  código compartilhado não depende de runtime. Conferido contra `isIP` do Node com 200 mil
  entradas aleatórias, sem diferença (conferência pontual, não ficou no repositório).
- **Cliente por requisição:** o cabeçalho é por chamada; as RPCs com a service role não mudaram.
- **`change-password` também usa a fábrica** (era simples): a senha atual conta no limite do Auth
  por pessoa, como o login.

### Limites

Não testado com a nuvem: a doc oficial não descreve cabeçalho inválido nem vários IPs, e a chave
`sb_secret_` como `apikey` no `createClient` só foi exercida nos testes com cliente de mentira.
Conferir nos logs depois de publicar (pendência 91).

## Fase O: busca de músicas por nome e letra sugerida (11/12/2026)

PR "feat: busca de músicas por nome e letra sugerida" (branch `feat/busca-de-musicas`). Sem
migration, sem segredo e sem custo. **Publicar a função antes do merge** (pendência 92).

### Arquivos

| Arquivo                                                  | Para que serve                                              |
| -------------------------------------------------------- | ----------------------------------------------------------- |
| `supabase/functions/song-lookup`                         | JWT, `songs.manage` no banco e chamada dos serviços         |
| `supabase/functions/_shared/song-lookup.ts`              | validação, hosts, limpeza de títulos e respostas (sem Deno) |
| `src/features/repertorio/song-lookup.ts`                 | consultas (TanStack Query), link colado e mensagens         |
| `src/features/repertorio/components/song-lookup-box.tsx` | caixa de busca, resultados e painel da letra                |
| `new-song-page.tsx`                                      | usa a caixa; o formulário continua igual                    |
| `src/lib/song-lookup.test.ts`, `song-lookup.test.tsx`    | testes da lógica e da tela (só texto inventado)             |

Também: `config.toml`, CI (`deno check`), `e2e/api-checks.mjs`, política de privacidade (versão
`2026-12.4`, todos aceitam de novo) e `offline-cache.ts` (a busca não é salva no aparelho).

### Decisões

- **Busca por nome é o caminho principal;** o link é um atalho para descobrir o nome.
- **Deezer (nomes e capas) e LRCLIB (letras):** gratuitos e sem chave. oEmbed do YouTube e do
  Spotify para ler o título de um link.
- **Por que uma Edge Function:** o Deezer bloqueia o navegador (CORS), e assim os endereços ficam
  fixos no servidor (a URL colada nunca é buscada, sem seguir redirecionamento).
- **Letra só com confirmação,** e nada é salvo antes de "Salvar música". Só a letra simples, nunca
  a sincronizada.
- **Isto não é raspar o Cifra Club** nem outro site: são APIs públicas. A letra de terceiros pode
  ter direitos autorais; a constante `LYRICS_LOOKUP_ENABLED` desliga a busca de letra.
- **Link colado fica em "Link de áudio ou vídeo"** enquanto a caixa não for esvaziada, mesmo que a
  pessoa corrija o nome na caixa. Um link escrito à mão no campo nunca é trocado.
- **"Já está no repertório" também depois de escolher** uma sugestão (pelo título), para não
  duplicar quando o texto digitado tinha música e artista juntos.
- **Além do pedido:** se título + artista de um link não acham nada, busca só o título.

## Fase P: player na música e atalhos de busca (11/12/2026)

PR "feat: player na música e atalhos de busca" (branch `feat/player-e-atalhos`). Sem migration,
sem segredo e sem custo. **Publicar a função `song-lookup` antes do merge** (pendência 96).

### Arquivos

| Arquivo                                                              | Para que serve                                              |
| -------------------------------------------------------------------- | ----------------------------------------------------------- |
| `src/lib/media-embed.ts`                                             | `parseMedia`: reconhece o link e monta o endereço do player |
| `src/features/repertorio/components/media-player.tsx`                | botão "Ouvir", player e link externo                        |
| `src/features/repertorio/components/search-shortcut.tsx`             | link de busca que abre em outra aba                         |
| `song-page.tsx`                                                      | o player entra onde ficava o link, em "Sobre a música"      |
| `new-song-page.tsx`, `song-lookup-box.tsx`                           | link do Deezer guardado, atalhos e "Limpar link"            |
| `supabase/functions/_shared/song-lookup.ts`                          | a busca devolve `deezerId` e `deezerUrl`                    |
| `public/_headers`                                                    | `frame-src` com os três players (CSP continua só avisando)  |
| `media-embed.test.ts`, `media-player.test.tsx`, `song-lookup.test.*` | testes, só com texto inventado                              |

### Decisões

- **Player incorporado, nunca download:** o app não baixa nem guarda áudio de ninguém. Quem toca é o
  próprio YouTube, Spotify ou Deezer, dentro das regras de cada um, sem custo de armazenamento.
- **Carregar só no toque em "Ouvir":** abrir a música não chama nenhum terceiro (nem envia cookies a
  eles) e não gasta os dados do celular de quem só quer ver a cifra.
- **A URL da pessoa nunca vai para o `src`:** o player é montado só com o ID conferido por regex,
  em três endereços fixos, com `sandbox`. Link que não é reconhecido continua um link comum.
- **A cifra continua colada, com apenas um link de busca:** cifras são conteúdo de terceiros, e o app
  não copia nem raspa sites. O link abre a pesquisa; quem escolhe e cola é a pessoa.
- **O YouTube também só tem link de busca:** achar o vídeo sozinho pediria uma chave do Google
  (pendência 98).
- **Link colado ou escrito tem prioridade** sobre o do Deezer. O link do Deezer guardado
  automaticamente é trocado se a pessoa escolher outra música e sai se ela buscar de novo ou for
  para o cadastro manual.
- **Além do pedido:** botão "Limpar link", o aviso "O link do Deezer foi guardado" e o link "Abrir
  no …" embaixo do player (o `sandbox` não deixa o player abrir outra aba).
- **Conferido no navegador (Edge, 360 px, CSP bloqueando, serviços reais):** nenhum pedido a
  terceiros antes de "Ouvir", nenhuma violação da CSP, e os três players tocaram.

## Privacidade e README depois da Fase P (11/12/2026)

PR "docs: privacidade cita o player e README atualizado" (branch `docs/privacidade-e-readme`). Sem
migration e sem função nova.

- **Política `2026-12.5` (todos aceitam de novo):** o player e quando ele carrega; presença,
  indisponibilidade (quem vê) e o código dos avisos no celular, que já eram guardados e não
  apareciam no texto.
- **README:** funcionalidades, tabela das Edge Functions, presença, offline e avisos, índice dos
  documentos e instruções antigas de publicação. A lista de funções do `go-live.md` também.

## Fase P completa: vários links, letra e cifra separadas e rolagem (11/12/2026)

PR "feat: vários links por música, player, letra e cifra separadas e rolagem automática" (branch
`feat/musica-completa`), por cima do player da primeira parte. **Tem migration**; ordem de
publicação na pendência 96.

### Arquivos

| Arquivo                                             | Para que serve                                                            |
| --------------------------------------------------- | ------------------------------------------------------------------------- |
| `supabase/migrations/20261211090000_song_links.sql` | tabela, RLS, limite de 5, backfill e `create_song_with_links`             |
| `supabase/tests/song-links.test.sql`                | admin, integrante, sem permissão, inativo, anônimo, limite, backfill, URL |
| `src/lib/song-links.ts`, `src/lib/auto-scroll.ts`   | regras puras dos links e da rolagem                                       |
| `components/song-player.tsx`                        | abas por plataforma, "Ouvir", bloco fixo e recolhível                     |
| `components/song-links-field.tsx`                   | adicionar e remover links (nova música e página)                          |
| `components/auto-scroll.tsx`                        | botão "Rolar" no rodapé da música                                         |
| `components/new-song-page.tsx`                      | campos Letra e Cifra, "Onde ouvir"                                        |
| `_shared/song-lookup.ts`                            | a leitura de um link devolve `platform`                                   |
| `public/_headers`                                   | `encrypted-media` para Spotify e Deezer                                   |

### Decisões

- **Embed, nunca download,** e o player só carrega no toque em "Ouvir" (ver a primeira parte).
- **A cifra continua colada,** com apenas um link de busca: é conteúdo de terceiros.
- **Tabela `song_links` em vez de mais colunas:** vários links, ordem e RLS próprios. A coluna
  `media_url` ficou para não quebrar quem está com o app antigo aberto; o app novo não a usa.
- **Plataforma e `created_by` são do banco:** o cliente nem tem GRANT para enviar.
- **"Líder" não existe mais como perfil** (CHECK no banco): os testes usam um integrante sem
  `songs.manage` no lugar.
- **Letra automática uma vez só:** preenche quando está vazia (ao colar ou sair do campo da cifra) e
  nunca troca o que já está lá.
- **Recolher não esconde o player:** ele fica menor, mas visível (tocar escondido fere as regras do
  YouTube).
- **`encrypted-media`** foi liberado só para os players do Spotify e do Deezer. Sem ele, a mensagem
  "entre na sua conta para ouvir inteira" seria falsa.
- **Rolagem:** para no fim da letra/cifra (não no fim da página) e ao tocar na tela.
- **Só o player fica preso no topo.** Na conferência em 360 px, o bloco inteiro fixo deixava
  70 px de cifra à vista; com abas, ajuda e "Abrir em" rolando junto da página, sobram cerca de
  240 px (380 px recolhido).

### Conferido no navegador (Edge, 360 px, claro e escuro, CSP bloqueando, banco simulado)

Nada de terceiros carrega antes de "Ouvir"; os três players aparecem; sem rolagem lateral; axe sem
violações; a rolagem para ao toque e no fim da cifra. Os avisos de "Permissions policy violation"
vistos no console vêm dos próprios players pedindo sensores e picture-in-picture que o app não
libera. **Não conferido:** áudio tocando e conta do Spotify/Deezer conectada (teste no celular).

Corrigido junto: "sem tom oficial definido" invadia os botões − e + em telas estreitas.

## Fase Q1 — Organizar telas (14/12/2026)

PR "feat: organizar as telas de música (abas, dock de 2 linhas e cadastro em sequência)" (branch
`feat/organizar-telas`, a partir da `main`, seguindo o fluxo do `CLAUDE.md`: sem branches
empilhadas). **Só frontend:** sem migration, sem função, sem segredo.

### Arquivos criados

| Arquivo (`src/features/repertorio/components/`) | Para que serve                                                                              |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `song-tabs.tsx`                                 | abas Cifra \| Letra \| Ouvir \| Detalhes (setas, Home e End; `keepMounted` para edição)     |
| `song-sheet.tsx`                                | painéis Cifra e Letra (conteúdo, editor, avisos de vazio)                                   |
| `song-listen-panel.tsx`                         | aba Ouvir: áudios de referência e lista de links (o player fica logo acima, ver decisões)   |
| `song-links-section.tsx`                        | "Links de onde ouvir" (movido do `song-page.tsx`)                                           |
| `song-details-panel.tsx`                        | aba Detalhes: sobre a música, editar dados, tom oficial, histórico, "Tocada em", velocidade |
| `scroll-speed-field.tsx`                        | as 3 velocidades da rolagem (saíram do dock)                                                |
| `song-play-dock.tsx`                            | dock fixo de 2 linhas                                                                       |
| `song-sequence-nav.tsx`, `song-menu.ts`         | "Anterior / Próxima" do modo culto e o menu ⋯ (movidos)                                     |
| `new-song-parts.tsx`                            | bloco numerado, abas Letra \| Cifra e a barra fixa de baixo                                 |
| `new-song-flow.test.tsx`                        | testes dos 3 blocos e de "Salvar e adicionar outra"                                         |
| `docs/capturas/organizar-telas/`                | capturas 360×800 antes (`antes-*`) e depois (`depois-*`)                                    |

### Arquivos alterados

`song-page.tsx` (de ~750 para ~330 linhas: só estado, URL e montagem), `new-song-page.tsx`,
`song-lookup-box.tsx` (foco por `ref` e o atalho do YouTube saiu daqui), `song-player.tsx`
(`showPicker`), `auto-scroll.tsx`, `features/audio/.../song-audio-bar.tsx` (barra compacta),
`reading-prefs.ts` (`SongPageTab`), `features/tour/tours.ts` (versão 2), testes e `e2e/`.

### Decisões

- **Abas:** "Ouvir" e "Detalhes" não entram na "última aba lembrada" (só Cifra e Letra): quem abre
  uma música quer ler. `?aba=` aceita as quatro. O `?tom=` não muda ao trocar de aba.
- **O player continua tocando em qualquer aba.** Fechar o iframe ao sair de "Ouvir" cortaria o
  vídeo no meio da leitura da cifra, que é o uso mais comum. Por isso o `SongPlayer` fica montado
  acima das abas; só a **escolha** do link (plataformas, "Ouvir", "Abrir em") aparece em "Ouvir".
  Aberto, ele segue visível e fixo no topo (regra do YouTube: nada toca escondido) e fecha pelo
  próprio botão. O mesmo elemento é mantido, então não recarrega.
- **Dock em 2 linhas:** linha 1 = reprodução do áudio de referência (botão, tempo, barra, chip de
  velocidade) + "Rolar"; linha 2 = tom −/+, "Oficial", "Aa". As **3 velocidades da rolagem**
  (Lenta/Média/Rápida) não cabem na linha 1 com o áudio: foram para **Detalhes → Leitura**, e o
  "Rolar" lê a preferência a cada início. Sem áudio, o "Rolar" ocupa a linha inteira.
- **Edição nas abas certas:** letra e cifra editam em suas abas; "Editar dados" e "Definir tom
  oficial" (menu ⋯ ou botões de Detalhes) abrem em Detalhes. A aba em edição fica montada (escondida)
  ao trocar de aba, então nada digitado se perde (antes, os editores de dados e tom ficavam acima
  das abas). "Gravar áudio de referência" abre Ouvir e põe o foco em "Gravar".
- **Nova música:** blocos "1 Qual música?" (busca e título), "2 Letra e cifra" (abas; as duas áreas
  ficam montadas, e um ponto marca a aba preenchida; tom, aviso de formato e prévia ficam na aba
  Cifra) e "3 Onde ouvir" (links e "Procurar no YouTube", que saiu da caixa de busca).
  "Mais detalhes" continua recolhido. O número do bloco é `aria-hidden`: o nome da região é o
  título.
- **Barra fixa:** acima da navegação do celular, com `env(safe-area-inset-bottom)`; no computador,
  colada embaixo. "Salvar música" (Enter também) abre a música; "Salvar e adicionar outra" mantém a
  tela.
- **Salvar e adicionar outra:** só limpa **depois** do sucesso (erro mantém tudo e mostra a
  mensagem). Aviso `role="status"`/`aria-live` com o link para a música salva; limpa título, artista,
  observações, tom, letra, cifra, links, tom oficial e a caixa de busca (recomeça por `key`), mantém a
  **categoria** e devolve o foco à caixa de busca. O guard de "sair sem salvar" ignora a categoria que
  ficou (senão abrir a música recém-salva pediria confirmação). A trava do duplo toque é a mesma
  (`useSingleFlight`) mais um `ref` que vale até abrir a música no "Salvar música".
- **Tutorial `musica`:** versão 2. O passo das abas cita as quatro; o passo "Áudios de referência"
  virou "Ouvir" (aponta para a aba, `data-tour="musica-ouvir"`), porque os áudios deixaram de
  estar na tela de abertura. Quem já viu a versão 1 vê só o passo novo.

### Validação

`lint`, `check:grants`, `typecheck`, `test` (1249 testes) e `build` passam. As capturas foram feitas
no Edge (Chromium) 360×800 com o app real e o banco de mentira dos testes. **Não rodaram aqui:** o
E2E com dados reais (sem Docker; os roteiros em `e2e/` foram ajustados e dependem do CI) e o
`format:check` inteiro (fim de linha do Windows, pendência 24; os arquivos alterados passam no
Prettier).

## Fase S — Sugestões de links do YouTube e atalho do Spotify (14/12/2026)

Branch `feat/sugestoes-de-links`, a partir da `main` com a Q1 já mesclada (PR 39).

### O que foi feito

- **Ação `links` na `song-lookup`** (`{ title, artist, durationSec? }`): consulta a YouTube Data API
  (`search.list` + `videos.list`) com o segredo `YOUTUBE_API_KEY` (`Deno.env`). Sem a chave →
  `{ youtube: null, reason: 'not_configured' }`. Devolve até 3 `{ videoId, title, channel,
durationSec, thumbUrl, bestMatch }`.
- **Código puro e testável** em `supabase/functions/_shared/youtube-links.ts` (sem Deno nem React):
  leitura das respostas, pontuação (`scoreCandidate`/`rankSuggestions`), chave do cache e
  `runLinks`, que recebe `fetch`, chave, cache e o limite diário por parâmetro. A função só liga isso
  às RPCs.
- **Pontuação:** palavras do título no vídeo (+4), artista no título ou canal (+2), duração dentro de
  ±8% (+3; além de ±16% −3), canal "- Topic" (+2) ou oficial/Vevo/igual ao artista (+1,5); descem
  cover, karaokê, playback, instrumental (−5 a −6) e ao vivo (−2,5), a menos que a pessoa tenha
  procurado isso. "Mais parecida" só no 1º e só com nota ≥ 4.
- **Migration `20261214120000_lookup_cache.sql`:** `lookup_cache(key pk, payload jsonb, expires_at)`
  e `lookup_usage(user_id, day, count)`, RLS ligado, **nenhuma policy**, nenhum privilégio para
  `anon`/`authenticated` (só `service_role`, com o comentário `sem-grant`); RPCs `lookup_cache_get`,
  `lookup_cache_put` (7 dias) e `lookup_usage_take` (atômica, dia de São Paulo, teto 40); pg_cron de
  hora em hora limpa as duas tabelas.
- **Cache 7 dias:** a política do YouTube permite guardar respostas por até 30 dias; usamos o menor.
  A chave é `yt1:` + sha-256 de (título limpo, artista, duração em blocos de 5 s): nada digitado fica
  guardado. Acerto de cache não gasta cota nem conta no limite.
- **Limite de 40 buscas novas/pessoa/dia**, decidido no servidor com o `user_id` do JWT. Passou do
  teto, ou 403 `quotaExceeded`/429 do YouTube → `{ youtube: null, reason: 'quota' }`. Falha do
  YouTube (chave inválida, API desligada, resposta fora do formato, tempo esgotado) → 502 genérico;
  as mensagens de erro nunca levam a URL (tem a chave) nem o texto procurado. `verify_jwt`,
  `songs.manage` e os tempos limite continuam.
- **App:** bloco "Sugestões" em "Onde ouvir" (`link-suggestions.tsx`): só busca ao tocar em "Sugerir
  links do YouTube" (cada busca nova gasta cota), cartões com miniatura, título, canal, duração e o
  selo, "Adicionar" pelo mesmo caminho do campo de link (valida com `checkNewLink`), vídeo já
  adicionado (em qualquer formato de link) marcado e desativado, no máximo 5 links, estados de
  carregando, vazio, erro (com "Tentar de novo"), não ativado e limite do dia. Nunca adiciona sozinho.
  Aparece na Nova música (passo 3) e, para quem tem `songs.manage`, em "Links de onde ouvir" da
  música (que agora abre sozinha quando a música não tem nenhum link).
- **Spotify:** "Procurar no Spotify" ao lado de "Procurar no YouTube" (`listen-search-buttons.tsx`):
  `https://open.spotify.com/search/<título artista>` com `encodeURIComponent`, `target="_blank"` e
  `rel="noopener noreferrer"`. Sem Odesli/song.link.
- **CSP:** `img-src` ganhou `https://i.ytimg.com` e `https://*.dzcdn.net` (as capas da busca do
  Deezer já eram bloqueadas no Report-Only; era a pendência da seção da CSP).
- **Duração:** na Nova música, a duração da música escolhida na busca (Deezer) vai para a ação
  `links`, enquanto título e artista continuam os escolhidos.

### Decisões

- **Busca só por toque:** o pedido não dizia quando buscar; buscar ao abrir gastaria 100 unidades de
  cota por tela aberta. O cache e o teto de 40 protegem o resto.
- **RPCs em vez de SQL pela função:** regras de negócio ficam no banco (CLAUDE.md), e a função não
  precisa de privilégio direto nas tabelas.
- **`lookup_usage` sem FK:** a linha vive 2 dias e some pela limpeza; o ID vem do JWT validado. Evita
  amarrar a exclusão de integrante a uma tabela técnica.
- **Cota não é erro:** `reason: 'quota'` volta com 200 para o app mostrar o aviso certo e manter os
  botões de busca; só falha real do YouTube vira 502.
- **`src/types/database.types.ts` à mão:** sem Docker não dá para rodar `supabase gen types`. O
  artefato `e2e-output` do CI traz o gerado para conferir (pendência 110).

### Arquivos

Criados: `supabase/functions/_shared/youtube-links.ts`, `supabase/migrations/20261214120000_lookup_cache.sql`,
`supabase/tests/lookup-cache.test.sql`, `src/lib/youtube-links.test.ts`,
`src/features/repertorio/components/{link-suggestions,listen-search-buttons}.tsx` e
`link-suggestions.test.tsx`. Alterados: `song-lookup/index.ts`, `_shared/song-lookup.ts` (ação
`links`, `readLimited` exportado), `song-lookup.ts` (app: `useLinkSuggestions`, `spotifySearchUrl`),
`song-lookup-box.tsx` (duração em `onChoose`), `new-song-page.tsx`, `song-links-section.tsx`,
`song-listen-panel.tsx`, `public/_headers` e seu teste, `privileges.test.sql`, `api-checks.mjs`,
`database.types.ts`, README, `docs/seguranca.md`, `docs/go-live.md`.

### Validação

`lint`, `check:grants`, `typecheck`, `test` (1322 testes) e `build` passam; os arquivos alterados
passam no Prettier. **Não rodaram aqui:** pgTAP (`lookup-cache.test.sql`, `privileges.test.sql`), o
E2E com dados reais, o `deno check` da função e qualquer chamada à API real do YouTube (sem Docker,
sem Deno e sem chave) — ver pendências 109 a 111.

## Fase Q2 — Modo Acompanhar (15/12/2026)

Branch `feat/modo-acompanhar`, a partir da `main` com a Q1 (PR 39) e a Fase S (PR 40) já mescladas.

### O que foi feito

- **Migration `20261215090000_song_timings.sql`:** `song_timings(song_id, source_kind 'link'|'audio',
source_id, marks jsonb, offset_ms ±30000, chords_fp, origin 'manual'|'lrclib', created_by default
auth.uid(), updated_at)`, única por música + fonte. `marks` é uma lista de no máximo 400
  `{line, t, fp}` validada por CHECK (`song_timings_marks_valid`): `fp` é uma impressão digital de
  8 hex da linha — **nunca o texto**. RLS: leitura por integrante ativo; escrita com `songs.manage`
  (a mesma que edita os links). GRANT de coluna: o cliente só atualiza `marks`, `offset_ms`,
  `chords_fp` e `origin`; `created_by`/`updated_at` vêm do banco. O gatilho de INSERT confere que o
  link é `song_links` **daquela música** e que o áudio é `media_files` de referência dela; apagar o
  link ou o áudio apaga os tempos (gatilhos). pgTAP com visitante, integrante, sem `songs.manage`,
  inativo e admin (51 asserções) e coluna a coluna no `privileges.test.sql`.
- **`src/lib/follow-timing.ts` (puro, 54 testes):** impressão digital (FNV-1a da linha sem acento
  nem pontuação), `locate` (busca binária), `lineProgress`, `reconcileMarks`, `captureTime`
  (toque − 0,3 s, nunca antes da linha anterior), `shiftTime`, `clampOffsetMs`, `parseMarks` (nunca
  lança). **Reconciliação:** alinhamento por programação dinâmica (como um diff): liga marcas e linhas
  de mesma impressão digital, sempre para frente; num refrão repetido vence o alinhamento que liga
  mais marcas e move menos. Marca sem linha igual vira **órfã**: aparece sinalizada e **nunca é
  apagada sozinha** (só por "Remover estas marcas").
- **`MediaClock`** (`follow/clock.ts`): `play, pause, seek, currentTime, duration, setRate?, onState,
destroy`. Adaptadores: **YouTube** (`youtube-clock.ts`, IFrame API: o script
  `https://www.youtube.com/iframe_api` só é injetado quando o modo abre; player em
  `youtube-nocookie.com`; erros 101/150 → "o dono não permite", 100 → apagado/privado, 2/5 →
  indisponível; falha de rede → mensagem própria) e **áudio de referência** (`createAudioClock` sobre o
  `<audio>` do `useAudioEngine`, mantendo tom e velocidade). Spotify/Deezer não entram (não
  informam o tempo).
- **Tela cheia** (`follow-mode.tsx`, `follow-body.tsx`, `follow-sheet-view.tsx`,
  `use-follow-tracking.ts`): portal em `document.body` com `role="dialog" aria-modal`, a página de
  trás fica `inert`, Esc fecha, foco volta ao botão de origem; vídeo **sempre visível** (≥ 200×200).
  Um laço `requestAnimationFrame` lê o relógio, usa `locate` e só faz `setState` quando a linha
  muda; o avanço dentro da linha vai para a variável CSS `--follow-p` direto no elemento (sem
  re-render por quadro) e o destaque varre a linha com `--color-brand-soft`. A linha ativa fica em
  ~35% da altura (rolagem suave); roda/dedo/teclas de rolagem pausam o acompanhamento por 4 s e
  depois recentralizam; tocar numa linha pula o vídeo para o tempo dela. `prefers-reduced-motion`:
  rolagem instantânea e linha inteira destacada. Wake Lock enquanto aberto. Alternador Cifra/Letra
  (a cifra é transposta só para exibir). Sem tempos: aviso "Esta fonte ainda não tem tempos; marque
  para acompanhar" e botão **Rolar** (a rolagem automática de antes, no ritmo de `readScrollSpeed`).
- **Marcar tempos** (`follow-marking.tsx`, só com `songs.manage`): botão grande **Próxima linha** e
  tecla **Espaço** (ignorada sobre botões/campos), "Linha n de N", Desfazer, vídeo a 0,75×.
  **Revisão** (`follow-review.tsx`): ±0,1/±0,5 s por linha, ▶ para ouvir a partir dela, "Definir
  agora" para linha sem tempo, ajuste geral (±0,1/±0,5 s → `offset_ms`), órfãs, Salvar/Descartar.
  Fechar com tempos sem salvar pede confirmação na própria tela.
- **Dados** (`follow/timings.ts`): `useSongTimings` (chave `song-timings`, **fora** do cache
  offline), gravação por "procura a linha e faz `update` ou `insert`" (sem upsert: o cliente não
  tem UPDATE em `song_id`/`source_*`), tudo com `.select()` + `requireAffected()`.
- **Entrada:** botão "Acompanhar com a letra" na aba Ouvir; a tela vive em `?acompanhar=1` (abrir
  empilha no histórico, então o Voltar fecha; Fechar desfaz a entrada, ou só limpa o parâmetro se a
  tela foi aberta pelo endereço).
- **CSP:** `script-src 'self' https://www.youtube.com` + hashes (teste novo garante que nenhum outro
  diretório libera esse endereço e que não há `unsafe-*` nem curinga).

### Decisões

- **Uma só fonte de texto:** o modo usa a cifra quando existe (senão a letra), nas duas visões, para
  as marcas valerem em Cifra e em Letra. A impressão digital não depende do tom.
- **Marcas por `line` + `fp`:** o índice acha a linha na maioria dos casos; o `fp` reencontra a
  linha se a letra for reorganizada e deixa órfã a que sumiu. `chords_fp` (conjunto de todas)
  avisa "a letra mudou depois de marcar" sem comparar texto.
- **Sem upsert:** o GRANT de coluna impede mudar a fonte depois de criada; é o que o gatilho valida.
- **Voltar fecha / Fechar desfaz:** ver "Entrada".
- **Iframe da aba Ouvir:** o player antigo (`SongPlayer`) continua montado atrás da tela cheia; o
  modo pausa os `<audio>`, mas não consegue pausar o iframe (pendência 113).

### Arquivos

Criados: `supabase/migrations/20261215090000_song_timings.sql`, `supabase/tests/song-timings.test.sql`,
`src/lib/follow-timing.ts` (+ teste) e, em `src/features/repertorio/follow/`: `clock.ts`,
`youtube-clock.ts`, `follow-lines.ts`, `sources.ts`, `timings.ts`, `use-follow-tracking.ts`,
`follow-sheet-view.tsx`, `follow-marking.tsx`, `follow-review.tsx`, `follow-body.tsx`,
`follow-mode.tsx` e os testes `clock`, `youtube-clock`, `follow-lines`, `follow-mode`,
`follow-entry` e `follow-audio`. Alterados: `song-page.tsx`, `song-listen-panel.tsx`,
`features/audio/index.ts` (exporta `useAudioEngine`, `mediaTitle`, `MediaItem`), `index.css`
(destaque), `offline-cache.ts`, `public/_headers` e `security-headers.test.mjs`,
`privileges.test.sql`, `database.types.ts`, README, `docs/seguranca.md`.

### Validação

`lint`, `check:grants`, `typecheck`, `test` e `build` — ver o PR. **Não rodaram aqui:** pgTAP
(`song-timings.test.sql`, `privileges.test.sql`) e o E2E com dados reais (sem Docker) e qualquer
teste com o YouTube de verdade — ver pendências 112 e 113.

## Fase T — Novo visual, tom automático e ferramentas de ensaio (18/12/2026)

Branch `feat/visual-tom-ensaio`, a partir da `main` com o modo Acompanhar (PR 41). Cinco commits:
CI, visual, tom, ensaio e docs.

### O que foi feito

- **CI enxuto:** todo `upload-artifact` com `retention-days: 3`; artefatos pesados (`e2e-output`,
  `qa-output`, cobertura, mutação) só se o job falhar; capturas de design só no disparo manual; o E2E
  sempre envia o artefato pequeno **`tipos`** (só `database.types.ts` gerado). `paths-ignore` de
  `docs/**` e `*.md` no CI e no E2E — conferido por `gh api`: **não há** ruleset nem proteção de
  branch com check obrigatório na `main`, então não trava merge de PR só de docs.
- **Visual (design "Louvor ADVOP — novo visual"):** acordes dourados (`#e8b04b` no escuro, `#855400`
  no claro, ≥ 4,5:1 — o teste de contraste cobre acorde sobre chip/superfície), bordas em alfa,
  superfície `--ds-raised` para profundidade no escuro, textos de apoio ≥ 13 px, sem `backdrop-filter`.
  Tela da música com abas Cifra | Letra | Ouvir | Detalhes, selos "Tom A · culto", "Original G +2" e
  BPM (sempre ícone + texto) e rodapé com progresso, Play de 64 px e cinco itens com rótulo (Tom ·
  Velocidade · Rolar · Acompanhar · Texto). **Tom sem modal:** tocar em "Tom" troca o conteúdo do
  rodapé por uma faixa de rolagem lateral (`scroll-snap`, −5 a +6, centro destacado, diferença para o
  oficial embaixo, −/+ e "Oficial (X)"); a cifra muda ao vivo, `?tom=` continua na URL e há uma
  vibração de 10 ms por passo só se existir e o movimento não estiver reduzido. Repertório com cartões
  (caixa do tom, ícones de cifra/áudio/vídeo, selo do dia do próximo culto), chips, busca embaixo no
  celular, barra inferior em pílula com indicador deslizante (transform), esqueleto e entrada
  escalonada (40 ms, só nos 8 primeiros). `prefers-reduced-motion` desliga tudo. "Segurar para
  confirmar" só em apagar música e apagar áudio, com alternativa por toque (dois toques).
- **Tom automático:** `lib/audio/key-detect.ts` em TS puro (FFT própria; sem dependência nova —
  Essentia é AGPL): cromagrama de ~60 s do meio, correlação com o perfil das notas da cifra nas 12
  rotações (sem cifra, Krumhansl-Schmuckler) e BPM por autocorrelação do fluxo espectral, tudo num
  Web Worker cancelável, com limite de tempo (45 s) e de tamanho (45 MB). Migration
  `20261218090000_key_detection.sql`: colunas em `media_files` e `song_links`, CHECKs e RPCs
  `set_media_key` (dono do áudio ou `songs.manage`) e `set_link_key` (`songs.manage`) — a gravação
  vai por RPC, então os GRANTs de coluna e o `privileges.test.sql` não mudam. Interface: "Analisando
  tom…", selo "Tom G detectado", "Parece estar em Bb · Confirmar / Corrigir", "Descobrir tom" nos
  áudios antigos (um de cada vez) e o áudio transpõe a partir do **tom dele**. Vídeos: o player do
  YouTube não muda de tom e o app não acessa o som; o botão "Descobrir tom ouvindo" abre o microfone
  só depois do toque (sem eco/ruído/ganho automáticos, 20 s, sem gravar em arquivo) e a cifra segue o
  tom do vídeo com um toque para voltar ao tom do culto. Quem não edita links guarda o tom só no
  aparelho.
- **Ensaio** (aba Ouvir → "Ferramentas de ensaio", carregadas sob demanda): metrônomo com
  pré-contagem de 1 a 4, cliques agendados no relógio do `AudioContext` com antecedência (nada de
  `setInterval` no som), BPM do áudio, ±1, tap tempo e pisca; repetir trecho A–B pelas marcas do
  Acompanhar ou à mão (A/B com ajuste de 0,1 s), no áudio do app e no relógio do YouTube; afinador YIN
  em TS puro (nota, cents, Lá ajustável de 415 a 466), sem gravar nem enviar nada.

### Decisões

- **Tom automático é sugestão:** com confiança baixa (< 0,6) a tela pergunta; o tom confirmado ou
  corrigido à mão vale como certo. O áudio só transpõe a partir do tom detectado se for confiável.
- **Decodificar no thread principal, analisar no Worker:** `decodeAudioData` não existe no Worker.
- **Escrita por RPC `SECURITY DEFINER`** (não por GRANT de coluna): a regra "dono ou `songs.manage`"
  fica no banco e o teste de privilégios continua igual.
- **Ensaio fora do pacote inicial:** `React.lazy` na aba Ouvir (18,8 kB à parte).
- **Q3 (letra sincronizada da LRCLIB) não foi feita:** o Passo 0 achou só **5/10** músicas
  sincronizadas (< 6) — ver pendência 115.

### Números (celular simulado: 360×800, CPU 4× mais lenta, Chromium; sem emulador Android)

- Pacote inicial JS: `main` 1.202,9 kB (347,6 kB gzip) → agora 1.229,2 kB (356,0 kB gzip), **+26 kB
  (+2,2 %)** por causa da tela nova; o Worker (6,3 kB) e o painel de ensaio (18,8 kB) são arquivos à
  parte. CSS 45,9 → 48,9 kB.
- Tela de entrada, 3 rodadas, mediana, cache desligado: rede "4G" (9 Mbps, 170 ms) FCP 1,23 s · LCP
  1,40 s · bloqueio da thread 254 ms; rede "3G" (1,6 Mbps, 300 ms) FCP 3,00 s · LCP 3,16 s · bloqueio
  249 ms; ~1,3 MB transferidos.
- **Limite honesto:** só a tela de entrada foi medida; as telas de dentro exigem login e banco (sem
  Docker aqui), então a faixa de tom, o dock e a lista **não** foram medidos com a CPU lenta
  (pendência 117).

### Arquivos

Criados: `supabase/migrations/20261218090000_key_detection.sql`, `supabase/tests/key-detection.test.sql`,
`src/lib/audio/{key-detect,key-detect.worker,key-detect-client,microphone,metronome,yin}.ts`,
`src/lib/{ab-loop,motion,video-keys}.ts`, `src/components/common/hold-to-confirm.tsx`,
`features/audio/{use-key-analysis.ts,components/key-row.tsx}`,
`features/repertorio/{video-key.ts,ensaio/*,follow/use-clock-state.ts}` e em `components/`:
`key-strip`, `dock-tool`, `song-badges`, `video-key`. Reescritos: `song-play-dock`,
`song-audio-bar`, `songs-page`, `app-shell` (barra em pílula), `index.css`. Testes de cada peça.

### Validação

`lint`, `check:grants`, `typecheck`, `test`, `build` e `format:check` — ver o PR. **Não rodaram
aqui:** pgTAP (`key-detection.test.sql`) e os roteiros E2E (`fluxos.mjs`/`qa.mjs`, adaptados à faixa
de tom) — ver pendência 116.

## Fase U — Conta e segurança (18/12/2026)

### O que foi feito

- Configurações em abas: **Perfil** (foto reduzida no aparelho para 256 px, sem EXIF), **Segurança**
  (e-mail, senha, 2FA por app autenticador com códigos de recuperação, acessos recentes, sair dos
  outros ou de todos; para o dono, exigir 2FA e transferir a posse), **Avisos** (o que chega no
  celular) e **Meus dados** (baixar e excluir).
- Integrante: último acesso e correção do e-mail por quem administra.
- Banco: `auth_events` (sem IP, 90 dias), `recovery_codes` (só hash), `notification_prefs`,
  `data_requests`, `reauth_grants`, bucket privado `avatars`; `has_permission` exige aal2 de
  admin/dono só com `require_mfa_admins` ligado; desativar integrante encerra as sessões.
- Política de privacidade `2026-12.6` (todos aceitam de novo).

### Decisões

- **Excluir anonimiza.** Apagar `auth.users` cairia em cascata em `profiles` e no histórico.
- **Papel de acesso com senha, no banco.** Pedir só na tela não protegeria nada: a função
  `confirm-password` libera a sessão por 2 minutos e o gatilho de `profiles` confere.
- `require_mfa_admins` entrou em `app_settings` (chave/valor que já existia), sem tabela nova.
- Sem SMTP, o e-mail novo vale na hora e não prova posse; a tela avisa.

### Validação

Ver o PR. O pgTAP (`account-security.test.sql`) e o E2E rodam só no CI. Revisão de segurança em
`docs/seguranca.md`; o que depende do painel está na pendência 123.

## Fase V — Colar cifra no iPhone e busca no Cifra Club (18/12/2026)

- Colagem limpa antes de converter: quebras U+2028/2029/0085, caracteres invisíveis, espaços
  Unicode e linhas dobradas (80% das linhas seguidas de uma vazia).
- "Acordes em cima da letra" converte ao colar, com "Desfazer"; botão "Colar cifra copiada" lê a
  área de transferência só no toque. Campos de cifra com 16 px no celular e sem autocorreção.
- "Procurar no Cifra Club" abre `https://www.cifraclub.com.br/?q=<título artista>` (testado no
  WebKit; `/busca/?q=` dá 404). O app não busca nem lê nada de lá.
- Rascunho da Nova música no `sessionStorage`, apagado ao salvar ou sair da tela.
- Sem migration.

## Fase V.2 — Polimento de toque (18/12/2026)

- Botões encolhem ao toque; formulário abana no erro; troca de tema sem transição; painéis e avisos
  com entrada curta. Tudo parado com "reduzir movimento".
- A barra de navegação já não aparece na tela da música: o que sai da frente ao rolar, na aba Cifra,
  é o rodapé de tom e rolagem. Ele fica com player aberto, áudio, rolagem automática ou faixa de tom.
- Não há toasts no app; a entrada vale para diálogos, menu ⋯, avisos e erros.
- Conferido no WebKit do PC em 360×800.

## Fase W — Ouvir: tela estreita e tom do vídeo/áudio (18/12/2026)

- Player recolhido: miniatura de 128 px e coluna `min-w-0` com os botões quebrando linha; a página
  não fica mais larga que a tela (320 e 360 px, conferido no Chromium; entrou no `e2e/qa.mjs`).
- Só vídeo: aviso na aba Ouvir, selo "Vídeo em X · cifra em Y" e legenda "muda só a cifra". O app
  não baixa áudio de ninguém. "Adicionar áudio" aparece para todo integrante, que já pode enviar.
- Sem tom cadastrado: com áudio, o "Tom" do rodapé mexe no mesmo estado dos "Ajustes do áudio"
  (notas, se o tom do áudio foi descoberto; senão passos). Só com cifra, sobe e desce a cifra.
- Com áudio e cifra sem tom, o rodapé muda só o áudio.
- Cabeçalho: selo "Tom não definido" com "Definir". Sem migration.

## Fase X — Um tom só (18/12/2026)

- `features/repertorio/tone/` (puro, testado) decide o tom de tocar: `?tom=`/culto → meu tom →
  oficial → original. Cifra, legenda, áudio, Acompanhar e Ensaio derivam dele.
- O vídeo não trava mais a cifra: selo "Vídeo em F" com "Tocar em F". A faixa mede a partir do
  original, com marcadores (ícone + texto) em original, oficial, culto, vídeo, áudio e meu tom.
- "Meu tom": tabela `member_song_keys` (migration `20261220090000`), cada um só vê o seu; entra em
  "Exportar meus dados" e é apagado ao excluir a conta.
- Cifra sem `{key:}` que cabe melhor em outro tom que o original: o app pergunta antes de gravar.
  Empate (cifra curta, tom relativo) não pergunta.
- Capotraste só na visualização, guardado no aparelho.
- Áudio enviado acompanha o tom sozinho; ficou um "Ajuste fino" de −2 a +2.
- YouTube na aba Ouvir pela IFrame API, com 50/75/100%. Spotify e Deezer seguem sem velocidade.
- iPhone: `audio.play()` e o `AudioContext` saem direto do toque; o SoundTouch entra depois.
- Emulador: só vídeo, áudio sem tom, áudio com tom, cifra sem áudio e vindo de escala, em 360×800
  e 320×640, sem rolagem lateral. O WebKit do Windows não toca áudio: o play fica para o iPhone.

## Revisão e fechamento (18/12/2026)

- Revisão dos PRs #40 a #47 em `docs/revisao-2026-12.md`. Tom do áudio medido no Chromium
  (440 → 493,9 → 392 Hz): não havia regressão; o teste entrou no E2E.
- Tom: linha de estado na faixa, "Diagnóstico do áudio" para quem edita e aviso quando só há vídeo.
- Áudio: etiqueta e filtro "Sem áudio", envio de vários de uma vez, "Gravar ensaio", "Procurar
  playback" e aviso de espaço. O app continua sem baixar áudio de ninguém.
- BPM e foto nas listas; 2FA nas funções e para integrante com fator (3 migrations).
- Atalho do repertório: título e link que só o admin cadastra.
- Letra sincronizada: 8/10 simples, 5/10 sincronizada; não importada.
- Emulador 360×800 e 320×640 (só vídeo, sem tom, com tom, cifra sem áudio, escala, gravação, lote,
  lista, integrantes): sem rolagem lateral; o seletor "Ordenar por" estourava em 320 px, corrigido.

## Só YouTube, velocidade e arquivos menores (19/12/2026)

- **Só YouTube.** Saíram Deezer e Spotify (busca, player, atalhos e CSP) e, da "Nova música", o
  passo "Onde ouvir" e o "cadastrar manualmente". A caixa de busca aceita nome ou link; "Buscar"
  chama a ação nova `videos` da `song-lookup` (mesma chave, cache e cota das sugestões). O botão
  "Sugerir vídeo do YouTube" mostra até 5 vídeos, com "Assistir".
- **Playback:** removidos o atalho "Procurar playback" e o texto sobre ele.
- **Rodapé da música:** saiu o "Texto" (o tamanho da letra foi para o menu ⋯). "Velocidade" abre um
  painel com − / +, barra e atalhos (50% a 150%, de 5 em 5); o mesmo controle está no
  "Acompanhar". Só com vídeo, passos de 25% (limite do YouTube).
- **Arquivos menores:** WAV, FLAC e MP3/M4A de taxa alta viram AAC 160 kbps (`.m4a`) no aparelho,
  com WebCodecs e um montador de MP4 próprio (`src/lib/audio/m4a.ts`), sem dependência. No Edge:
  WAV de 5,8 MB → 0,6 MB, mesma duração e mesma frequência.
- **Aviso de limite do banco:** já existia (fase de 08/12, notificação aos admins a partir de 85%
  e cartão "Uso do plano gratuito"). Nada novo foi criado.
- Sem migration.
