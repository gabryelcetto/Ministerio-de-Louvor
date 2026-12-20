# Pendências

Itens que dependem do dono do projeto ou que ficaram em aberto. Cada item diz **o quê**, **por quê** e
**o que fazer**.

## Abertas

### 32. Backup diário: conferir a execução agendada e guardar a chave — dono

- **Situação em 07/12/2026:** o repositório privado `gabryelcetto/ministerio-louvor-ops` roda o
  `Backup do banco` com os secrets cadastrados e publica o dump criptografado como **Release**
  (não mais artefato: a cota de artefatos da conta estourou e as execuções #14 a #16 falharam).
  Ficam as 30 Releases mais recentes. As execuções manuais #17 e #19 passaram. A agendada #18 ainda
  rodou o workflow antigo, porque a troca só entrou na `main` de lá depois.
- **O que fazer:** conferir que a **próxima execução agendada** termina verde e cria a Release do
  dia, e guardar uma cópia da chave privada `age` fora do computador (sem ela o backup não abre).
- **Lembrete:** os áudios do Storage não entram no backup do banco.

### 2. Vitest falha no Windows quando a pasta é aberta como `c:\` (minúsculo)

- **O quê:** `npm test` acusa `Cannot read properties of undefined (reading 'config')`.
- **Por quê:** o VS Code abre o projeto como `c:\Minist-rio-de-Louvor`; o Node resolve o Vitest por dois
  caminhos (`c:` e `C:`) e carrega duas cópias. No CI (Linux) não acontece.
- **O que fazer:** rode os testes num terminal aberto em `C:\Minist-rio-de-Louvor` (C maiúsculo), ou abra
  a pasta no VS Code pelo caminho com `C:` maiúsculo.

### 3. Contas e chaves (só o dono pode criar)

- Projeto Supabase (plano Free), `.env.local` com `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY`,
  conta Cloudflare (Workers Free) conectada ao repositório. Passo a passo no PR mais recente.

### 8. Commit de merge sem linha de coautoria

- O commit `Merge branch 'feat/fase-b-banco' into feat/fase-c-cifras` (usado para levar a correção do
  teste pgTAP para a fase C sem reescrever histórico) saiu sem a linha `Co-authored-by`.

### 11. `CLAUDE.md` recriado no repositório

- **O quê:** o `CLAUDE.md` citado nas instruções não estava versionado. Na fase E foi criado um
  com as regras atualizadas (fluxo de branches a partir da `main`, coautoria, fim da regra 5.1) e
  as convenções que aparecem no diário. Se existir uma versão local mais completa, junte as duas.

### 14. Conferir o texto dos hinos do seed com um hinário impresso antigo

- **O quê:** o seed traz a 1ª estrofe de 4 hinos em português de domínio público: "Santo! Santo!
  Santo!" e "Mais Perto Quero Estar" (trad. João Gomes da Rocha, 1861–1947), "Sou Feliz com
  Jesus" (trad. W. E. Entzminger, 1859–1930) e "Doxologia" (trad. Sarah P. Kalley, 1825–1907).
  As **autorias** foram conferidas no hymnary.org; o **texto** foi escrito na forma tradicional
  do Cantor Cristão, mas não foi possível conferir palavra por palavra (os sites de busca não
  reproduzem letras).
- **Por quê:** hinários recentes trazem versões revisadas ("alt."), e a revisão pode ter direitos
  próprios. Vale a versão antiga.
- **O que fazer:** comparar com uma edição anterior a 1956 (ex.: Cantor Cristão ou Salmos e
  Hinos antigos). Se alguma diferir de forma relevante ou houver dúvida, trocar o texto por um
  fictício marcado "(exemplo)" — o teste `src/lib/chords/seed.test.ts` garante que letra, cifra
  e tom continuam consistentes.
- **Fora do seed:** "Castelo Forte" (trad. J. Eduardo von Hafe, 1886) ficou de fora porque não
  foi possível confirmar a data de falecimento do tradutor.

### 19. Instalação do app só testada em navegador simulado

- **O quê:** o botão "Instalar app" (Android/Chrome, via `beforeinstallprompt`), o passo a passo
  do iPhone e o aviso no Início foram conferidos no Chromium simulando Pixel e iPhone, com o
  evento de instalação **disparado à mão**. Não houve teste em aparelho de verdade.
- **O que fazer:** publicar (HTTPS é obrigatório para instalar) e conferir:
  - Android/Chrome: aviso no Início → "Instalar" abre a janela do Chrome; depois de instalado, o
    aviso some e Configurações mostra "App instalado neste aparelho";
  - iPhone/Safari: "Ver como instalar" → seguir os passos; abrir pelo ícone (tela cheia);
  - ícone e tela de abertura (fundo creme) no Android e no iPhone.

### 20. Ícone feito por script

- **O quê:** o ícone (chama do Louvor ADVOP sobre fundo `#121214`, desenho aprovado) é gerado
  por `scripts/generate-icons.mjs` (`npm i --no-save sharp` antes). Se o desenho mudar, trocar o
  SVG no script e no `<FlameLogo>` e rodar de novo.

### 21. Workflow "Deploy banco" ainda não executado

- **O quê:** `.github/workflows/deploy-db.yml` foi escrito e validado (YAML e sintaxe dos scripts),
  mas não rodou: depende do environment `staging` com os secrets/variable e de um projeto real.
- **CLI do Supabase:** o workflow usa `--remote` (07/12/2026). O `--linked` anterior ainda
  funcionava na 3.2.0 e na 3.5.0, com o aviso de que sai na v4. O CI confere que os flags do deploy
  aparecem na ajuda do `db push` (da 3.2.0, a versão fixada no CI).
- **O que fazer:** configurar o `staging` (README), rodar uma vez **sem** seed e conferir o log da
  "Prévia (dry run)". Depois de um deploy bem-sucedido, **fixar a versão** da CLI (`version: X.Y.Z`
  no lugar de `latest`) para o deploy não mudar sozinho.

### 22. Docker desta máquina danificado (disco cheio)

- **O quê:** em 20/11 o disco C: chegou a 0 bytes livres durante o download da imagem do Postgres
  do Supabase. O sistema de arquivos interno do Docker Desktop ficou com arquivos de 0 bytes
  (ex.: `docker-entrypoint.sh` da imagem `supabase/postgres`), e o `supabase start` não sobe
  mesmo baixando a imagem de novo. Por isso a validação com dados reais foi feita no runner do
  GitHub Actions (workflow **E2E (dados reais)**), que usa o mesmo Supabase local em Docker.
- **Já feito (autorizado):** `npm cache clean --force` e `docker image prune -a` (apagou as
  imagens paradas, inclusive `aluno-app`, `controle-equipamentos-docker-web`, `mysql:8.0`,
  `nginx` e `node:20-alpine`; os **volumes** do controle-equipamentos foram preservados).
- **O que fazer:** liberar espaço no C: (deixar 15 GB ou mais livres) e, no Docker Desktop,
  _Troubleshoot → Clean / Purge data_ (isso **apaga os volumes**, inclusive os do
  controle-equipamentos: faça backup antes) ou reinstalar o Docker Desktop. Depois,
  `npx supabase start` deve funcionar aqui também.

### 23. Fixar a versão da CLI também no "Deploy banco"

- **O quê:** os workflows CI e E2E passaram a usar `supabase/setup-cli` com `version: 3.2.0`
  (com `latest`, o job `db` falhou uma vez por limite de requisições da API do GitHub). O
  `deploy-db.yml` continua com `latest` (ver pendência 21).
- **O que fazer:** depois do primeiro deploy bem-sucedido, trocar para `version: 3.2.0`.

### 24. `npm run format:check` falha no Windows por fim de linha

- **O quê:** com `core.autocrlf=true`, o Git entrega os arquivos com CRLF e o Prettier (que
  espera LF) acusa uns 80 arquivos. No Git e no CI os arquivos estão em LF e formatados
  (conferido convertendo os arquivos alterados para LF).
- **O que fazer (opcional):** adicionar `.gitattributes` com `* text=auto eol=lf` e rodar
  `git add --renormalize .`, ou `git config core.autocrlf input` nesta máquina.

### 25. Partes do roteiro que continuam manuais

- Rede lenta/offline (estados "Carregando…" e "Tentar de novo"), comunicado agendado no futuro,
  inativar integrante pelo SQL Editor, Safari do iPhone e instalação do app (pendência 19). O
  resto de `docs/roteiro-de-teste.md` roda no workflow **E2E (dados reais)**.

### 26. "Workers Builds" da Cloudflare falha em branches de PR

- **O quê:** a integração da Cloudflare com o GitHub (conectada depois do PR #9) passou na `main`,
  mas falha no PR "fix: validação com dados reais" desde o 1º commit, que só adicionou `e2e/` e
  um workflow. Localmente, `npm run build` e `npx wrangler deploy --dry-run` passam (13 arquivos
  de `dist/`, sem erro). O log fica no painel da Cloudflare, que exige login.
- **Provável causa:** configuração de builds de branches **não-produção** (comando de deploy
  dessas branches, normalmente `npx wrangler versions upload`, ou variáveis `VITE_*` definidas só
  para produção).
- **O que fazer:** abrir o link "Details" do check "Workers Builds" no PR e ler o log. Em
  _Workers & Pages → ministerio-de-louvor → Settings → Build_, conferir "Non-production branch
  deploy command" e se as variáveis de build valem para todas as branches (ou desligar builds de
  branches não-produção, se não quiser prévias).

### 28. Conferir os privilégios na nuvem

- **O quê:** `20261120200000_explicit_grants.sql` foi aplicada na nuvem em 21/11/2026 (`db push`,
  junto com as demais). Falta só a conferência visual.
- **O que fazer:** no SQL Editor da nuvem, a consulta abaixo deve
  mostrar `DELETE, INSERT, SELECT, UPDATE` para `authenticated` em cada tabela (exceto
  `profiles`, sem linha de tabela, e `notifications`, só `SELECT`) e **nenhuma** linha de
  `anon`:

  ```sql
  select table_name, grantee, string_agg(privilege_type, ', ' order by privilege_type)
  from information_schema.role_table_grants
  where table_schema = 'public' and grantee in ('anon', 'authenticated')
  group by 1, 2
  order by 1, 2;
  ```

### 35. Detecção de tom é uma sugestão

- **O quê:** o tom sugerido na "Nova música" vem do campo harmônico e do primeiro/último acorde.
  Músicas modais ou com muitas modulações podem sugerir o tom relativo (ex.: Em no lugar de G).
  A pessoa confirma ou troca antes de salvar.

### 37. Testar a gravação em aparelhos de verdade

- **O quê:** o E2E grava com o microfone falso do Chromium. Falta conferir no **iPhone/Safari**
  (AAC, Wake Lock a partir do iOS 16.4, gravação com a tela bloqueada) e num Android barato
  (consumo de bateria numa gravação de 1–2 h).
- **Atenção:** no iPhone a gravação para se a tela bloquear ou o app for para o fundo; os pedaços
  gravados até ali ficam salvos e aparecem como "não enviada".

### 38. Arquivos do Storage fora do backup

- **O quê:** o backup diário (Release no repositório privado) leva só o banco. Os áudios de
  referência (que não expiram) precisam de cópia à parte se forem importantes: baixar pelo painel
  (Storage → audios).

### 39. Disco do Docker nesta máquina

- **O quê:** `docker_data.vhdx` (~9 GB) não encolhe sozinho depois que as imagens são apagadas.
  Para recuperar o espaço no C:, compactar o disco virtual do Docker Desktop (como administrador)
  ou usar _Troubleshoot → Clean / Purge data_ (apaga também os volumes de outros projetos).

### 43. Bloqueio de 90% conta o bucket inteiro

- **O quê:** o uso vem da soma do tamanho dos arquivos do bucket `audios` (o mesmo número de
  Configurações). Arquivos "órfãos" (upload sem registro) contam até a limpeza diária apagá-los.
- **Atenção:** o banco não sabe o tamanho do arquivo **antes** do envio; quem está em 89% ainda
  consegue enviar um arquivo de até 45 MB, passando um pouco de 90%. O limite de 1 GB do plano
  continua longe.

### 48. Mutantes sobreviventes nos módulos com score mais baixo — baixo

- **O quê:** score geral de 78,95% (alto 85, baixo 70, quebra 65). Os menores:
  `src/lib/audio/format.ts` (61%), `src/lib/errors.ts` (66%), `src/lib/chords/paste.ts` (67%),
  `src/lib/chords/convert.ts` (68%), `src/lib/password.ts` (69%).
- **O que fazer:** abrir o artefato **mutacao** (relatório HTML) e escrever testes que matem os
  sobreviventes relevantes até passar de 85%.

### 49. Testes de tela: `isDirty` do react-hook-form no happy-dom

- **O quê:** no happy-dom, o `isDirty` não muda ao digitar; o teste de "Editar dados" envia o
  formulário direto (`fireEvent.submit`). No navegador o botão funciona (coberto pelo E2E).

### 50. Novo visual: conferir em celulares de verdade — médio

- **O quê:** o visual "Louvor ADVOP" foi testado com Vitest (happy-dom) e, no CI, com Playwright
  (Chromium, WebKit e Firefox emulando celular). Falta conferir em aparelho: cor da barra do
  navegador no claro/escuro, área segura do iPhone (barra inferior e dock), Wake Lock no modo
  tocar e a troca de tema com o app instalado.
- **O que fazer:** abrir o app no celular (Ctrl+Shift+R no computador ou fechar e abrir o app
  instalado, por causa do cache do PWA) e seguir o checklist do PR.

### 53. Fase G: telas novas conferidas só no CI — médio

- **O quê:** comunicados com público, agenda por mês, modo culto, repertório do evento,
  integrantes e funções foram testados com Vitest (happy-dom), pgTAP no CI (e localmente num
  Postgres em WASM) e Playwright no CI. Falta usar em celulares de verdade: gesto de deslizar
  no modo culto, Web Share com arquivo de áudio, .ics no iPhone e no Android.
- **Função desativada:** some das telas de escolha, mas `create_event_with_team` ainda aceita uma
  função desativada se alguém chamar a RPC à mão (a tela não oferece). Endurecer se for preciso.

### 54. Avisos no celular (Web Push): conferir num aparelho de verdade — dono / médio

- **O quê:** a cadeia está testada por partes: pgTAP (inscrição, RLS, disparo pelo pg_net com o
  segredo do Vault), Vitest (regras do aviso, da tela e do service worker) e `deno check` da
  função `send-push`. O envio de verdade (biblioteca `web-push` no Deno, serviço de push do
  Google/Apple) não roda no CI: precisa das chaves VAPID, que ficam só com o dono.
- **O que fazer:** depois do passo a passo do PR da Fase H, ativar em Configurações → "Receber
  avisos no celular" num Android (Chrome) e num iPhone com o app instalado (iOS 16.4+), escalar a
  pessoa e conferir o aviso e o toque abrindo a escala.

### 55. Comunicado agendado: atraso de até 5 minutos — baixo

- **O quê:** o job `publicar-comunicados` (pg_cron) roda a cada 5 minutos; o comunicado aparece e
  avisa entre 0 e 5 minutos depois da hora marcada. A tela pede pelo menos 5 minutos de
  antecedência. Se o pg_cron estiver desligado no projeto, os agendados não saem: conferir em
  Database → Extensions (pg_cron) e em `select * from cron.job`.

### 56. Modo offline: limites conhecidos — baixo

- **O quê:** o cache salvo vale 7 dias e guarda só o que já foi aberto (mais as músicas das 2
  próximas escalas da pessoa). Áudio não fica salvo. Salvar e enviar arquivos ficam desativados
  sem internet; "favoritar" sem internet fica na fila e é enviado quando a conexão volta.
- **E2E:** roda com o servidor de desenvolvimento e o service worker bloqueado; o teste abre a
  música sem internet navegando dentro do app (recarregar a página offline depende do service
  worker do build de produção, conferido à mão).

### 57. Publicar o Fale com a gente na nuvem — dono

- **O quê:** migration `20261128090000_feedback.sql`. O app sai sozinho pela Cloudflare no merge,
  mas **Fale com a gente, a caixa de entrada e o WhatsApp só funcionam depois da migration**.
- **O que fazer (logo depois do merge):**
  1. `npx.cmd supabase db push --remote --dry-run` (deve listar só essa migration) e depois
     `npx.cmd supabase db push --remote`;
  2. em Configurações → Atendimento, preencher o WhatsApp de suporte;
  3. avisar a liderança de que a **Caixa de entrada** fica em **Mais**.

### 58. Apagar mensagens do Fale com a gente é pelo SQL Editor — baixo

- **O quê:** pela API ninguém apaga mensagens (a política de privacidade diz que ficam até o
  ministério apagar, e que a exclusão se pede ao administrador). Não há botão no app.
- **O que fazer quando pedirem:** no SQL Editor da nuvem, apagar pelo `id` ou pela pessoa
  (`delete from public.feedback where user_id = '<id da pessoa>';`). As cópias de segurança
  guardam por até 30 dias. Se os pedidos ficarem frequentes, criar o botão de excluir.

### 59. Fale com a gente: conferir em celulares de verdade — dono / baixo

- **O quê:** testado com Vitest e, no CI, com Playwright. Falta tocar em "Falar pelo WhatsApp"
  num Android e num iPhone (abrir o aplicativo certo) e escrever sem internet no app instalado.

### 60. QA: dois casos de borda offline não concluem — baixo

- **O quê:** "Offline ao salvar" e "Offline ao enviar áudio" (`e2e/qa.mjs`) terminam como aviso
  médio por tempo esgotado no clique. Já acontecia antes da Fase I (visto também no PR #24).
- **Provável causa:** desde a Fase H o botão fica desativado sem internet, e o roteiro ainda
  tenta clicar nele.
- **O que fazer:** trocar o clique pela conferência de que o botão está desativado.

### 61. Publicar a exclusão de música e o tutorial na nuvem — dono

Depois do merge do PR da Fase J: `git pull` e `npx.cmd supabase db push --remote`
(`20261129090000_delete_song.sql` e `20261129100000_tour_progress.sql`). Publique o banco logo:
o app novo sem as migrations não exclui músicas e não guarda o que já foi visto no tutorial (ele
não aparece, porque não há como saber).

### 62. Arquivos que sobram ao excluir uma música ou um evento — baixo

Se um áudio não sair do Storage depois da exclusão, o app avisa na tela e registra os caminhos. A
limpeza diária apaga arquivos sem registro; para conferir:

```sql
select created_at, entity_id as musica_ou_evento, details -> 'paths' as caminhos
from public.audit_logs
where action = 'storage_cleanup_pending'
order by created_at desc;
```

### 64. Fase J: conferir em celulares de verdade — dono / baixo

Posição do cartão com a área segura do iPhone, foco e leitor de tela (TalkBack/VoiceOver) e o
tutorial sem internet. O roteiro completo, que também cobre as pendências 19, 37, 50, 53, 54 e 59,
está em [`teste-em-celulares.md`](teste-em-celulares.md).

### 65. Publicar a exclusão de evento na nuvem — dono

Depois do merge do PR da Fase K: `git pull` e `npx.cmd supabase db push --remote`
(`20261207090000_delete_event.sql`). Publique o banco logo: o app novo sem a migration mostra
"Excluir evento", mas não consegue excluir.

### 66. Gravação não enviada de um evento excluído fica presa no aparelho — baixo

Uma gravação de ensaio que ainda não foi enviada fica guardada no celular de quem gravou e só
aparece na tela daquele ensaio. Se o ensaio for excluído antes do envio, ela não tem mais por onde
ser baixada. O diálogo só conta as gravações já enviadas. Se acontecer na prática, criar uma lista
de "gravações não enviadas" fora do evento.

### 67. Comunicado agendado para a equipe de um evento excluído — baixo

O diálogo de exclusão avisa, mas não impede: se o evento for excluído mesmo assim, o comunicado é
publicado sem destinatários. Se o dono preferir, dá para recusar a exclusão nesse caso.

### 68. Publicar o ajuste das funções de gatilho na nuvem — dono

Depois do merge do PR de segurança: `git pull` e `npx.cmd supabase db push --remote`
(`20261207100000_revoke_trigger_functions.sql`). Depois, a consulta da seção 2 de
[`seguranca.md`](seguranca.md) não deve trazer nenhuma linha.

### 69. Passar a CSP de Report-Only para bloquear — dono / médio

Hoje o navegador só avisa. Depois de usar o app publicado no celular e no computador sem nenhuma
violação no console, trocar o nome do cabeçalho em `public/_headers` (ver `seguranca.md`). Até lá,
a CSP não protege nada; os outros cabeçalhos já valem.

### 70. Testar escalada de privilégio como integrante comum pela API — médio

O teste de 07/12/2026 foi como visitante. Falta entrar com uma **conta de teste** de integrante e
tentar, direto pela API, o que só o admin pode (mudar perfil de acesso, permissões, apagar de
outros, ler telefones). O E2E cobre parte disso no banco do CI (`e2e/api-checks.mjs`); na nuvem
ainda não foi feito.

### 71. Restauração do backup não testada com um dump real — decisão do dono

O autoteste restaura um backup do banco **do CI**. Um dump da nuvem nunca foi aberto e restaurado.
O dono decidiu não fazer esse teste por agora (`ops/backup/README.md` tem o passo a passo).

### 72. Avisos do Security Advisor que são intencionais

"Signed-In Users Can Execute SECURITY DEFINER Function": são as funções que o app chama. Cada uma
confere `has_permission()` ou `auth.uid()` por dentro. Não revogar.

### 73. README ainda mostra `db push` sem `--remote` — baixo

As seções de configuração do README usam `supabase db push` sem `--remote`, que na CLI 3 mira o
banco **local**. Para a nuvem, usar `npx.cmd supabase db push --remote`.

### 74. "Backup: 30 dias" na política de privacidade é aproximado — baixo

A poda mantém as 30 Releases mais recentes, e só roda quando um backup dá certo. Com um por dia,
são 30 dias; se os backups pararem, os antigos ficam por mais tempo. Se isso importar, podar por
data no repositório privado.

### 75. Publicar os ajustes da auditoria de segurança na nuvem — dono

Depois do merge do PR "auditoria de segurança": `git pull` e `npx.cmd supabase db push --remote`
(`20261208090000_security_hardening.sql`), e publicar a função alterada:
`npx.cmd supabase functions deploy send-push --use-api`. As CHECKs entram sem conferir linhas
antigas; para ver se alguma está fora do limite (opcional), rode no SQL Editor
`alter table public.songs validate constraint songs_text_limits;` (e o mesmo para as outras).

### 76. Conferir no painel o que a auditoria não alcança — dono / médio

O repositório só traz a configuração do Supabase **local**. No painel da nuvem, conferir em
_Authentication_: limite de tentativas (Rate Limits), senha mínima de 10 caracteres com letras e
números, cadastro público desligado, e, se o plano permitir, proteção contra senha vazada e tempo
máximo de sessão. O app já limita as tentativas pela função `login`, mas quem chamar o Auth direto
não passa por ela: nesse caminho, o limite do painel é a única barreira contra força bruta.

**Limite do painel e IP real.** Hoje o Auth vê sempre o IP da função, então o limite por IP é da
igreja inteira: **não mexer nele** (apertar derrubaria o login de todos). Com o IP real repassado
(`AUTH_SECRET_KEY` + _Enable IP address forwarding_, passos em
[`docs/seguranca.md`](seguranca.md#limite-de-tentativas-e-ip-real)) **e conferido** (sem o aviso de
IP ausente nos logs da função `login`), o limite passa a valer por pessoa; só então vale pensar em
apertá-lo. Publicar isso é a pendência 91.

### 77. Avisos moderados em ferramentas de build — baixo

`npm audit` ainda aponta 6 avisos moderados (`glob`/`minimatch`, vindos de `vite-plugin-pwa` e do
Stryker). São ferramentas de build e teste, não vão para o navegador, e a única correção hoje é
voltar o `vite-plugin-pwa` para a versão 1. `npm audit --omit=dev` continua em zero. Rever quando
sair versão corrigida.

### 78. Endurecimentos opcionais — baixo

- **CORS `*` nas Edge Functions:** não é explorável (a autenticação é por token no cabeçalho, não
  por cookie), mas dá para limitar à origem do app com uma variável de ambiente.
- **Actions por tag** (`@v4`, `@v1`) nos workflows: fixar pelo hash do commit evita que uma tag
  alterada rode com os segredos do deploy.
- **Senha provisória pelo WhatsApp:** o botão monta um link `wa.me` com a senha no endereço. Ela
  vale 7 dias e é trocada no primeiro acesso; se preferir, deixar só o botão de copiar.
- **Avisos no celular em navegador fora da lista** (Chrome/Edge/Samsung, Firefox, Safari): a
  inscrição é recusada. Acrescentar o serviço em `PUSH_SERVICE_HOSTS` e na CHECK do banco.

### 79. Publicar o teto de aparelhos de aviso na nuvem — dono

Depois do merge do PR "auditoria de custos": `git pull`, `npx.cmd supabase db push --remote`
(`20261208100000_push_device_cap.sql`) e `npx.cmd supabase functions deploy send-push --use-api`.

### 80. Conferir planos, alertas e limite de gasto nos painéis — dono / médio

Nada disso aparece no repositório:

- **Supabase** (_Organization → Billing_ e _Usage_): confirmar que o plano é o Free (sem cartão,
  não gera fatura: ao estourar a cota o projeto é restringido). Se um dia for para o Pro, manter o
  **Spend Cap ligado**. Ver se o e-mail de aviso de uso chega a alguém que lê.
- **Cloudflare** (_Workers & Pages → Plans_): confirmar o plano Free e, em _Notifications_, criar
  um aviso de uso.
- **GitHub** (_Settings → Billing → Budgets_): limite de gasto de Actions em zero. O repositório do
  app é público; o do backup é privado e consome minutos da conta.

### 81. Teste de invasão independente — médio

A auditoria e os testes de ataque (`e2e/api-checks.mjs`, pgTAP) foram feitos pela mesma IA que
escreveu o app. Antes de abrir para mais gente, vale um segundo olhar: outra pessoa, ou outra
ferramenta (por exemplo OWASP ZAP no endereço do piloto, e o _Security Advisor_ do Supabase),
com uma conta de integrante comum. Junto com a pendência 70.

### 82. Publicar o aviso de uso do plano na nuvem — dono

Depois do merge do PR "aviso de uso do plano gratuito": `git pull` e
`npx.cmd supabase db push --remote` (`20261208110000_usage_alerts.sql`). Para conferir: entrar como
admin, abrir Configurações e ver o cartão "Uso do plano gratuito"; no SQL Editor,
`select jobname, schedule from cron.job;` deve listar `aviso-uso-do-plano`.

### 83. Aviso de uso: o que não foi testado com dados reais — baixo

- **O job rodando sozinho na nuvem.** O pgTAP chama a função do job direto; o agendamento em si
  (`pg_cron` às 05:07) só roda de verdade no projeto da nuvem. Conferir no dia seguinte em
  `select status, start_time from cron.job_run_details order by start_time desc limit 5;`.
- **A notificação num banco realmente cheio.** O teste rebaixa o limite para 1 MB dentro de uma
  transação; ninguém encheu 425 MB de verdade.
- **Número do painel x número do app.** Pode haver pequena diferença (ver `docs/seguranca.md`).

### 84. Limite de 1 GB dos áudios em dois lugares — baixo

`usage_limits` é a fonte do aviso e do cartão novo. O bloqueio de envios a 90%
(`audio_upload_block_bytes`) e o cartão "Espaço dos áudios" (`get_storage_usage`) continuam com o
1 GB escrito neles: mudar essas funções estava fora do escopo e elas fazem parte de uma trava de
envios simultâneos. Se o plano mudar, alterar os dois. Os dois cartões de Configurações também
mostram os áudios; dá para juntar num só.

### 85. Política de privacidade: atualizar a região quando o banco mudar — dono / janeiro

A política diz que os dados ficam nos **Estados Unidos**. Na migração de janeiro o banco passa para
**São Paulo**: junto com a migração, trocar a frase em `src/app/privacy-page.tsx` e subir
`PRIVACY_VERSION` (todos aceitam de novo). Observação: o site (arquivos estáticos, sem dados
pessoais) é servido pela rede da Cloudflare, que responde do ponto mais próximo de cada pessoa, e
não só dos Estados Unidos; se a revisão jurídica pedir precisão, ajustar essa parte da frase.

### 86. Faixa de nova versão: conferir no iPhone — dono / baixo

Os testes cobrem a faixa e o clique, mas não a troca do service worker num aparelho de verdade. Na
próxima publicação, abrir o app instalado no iPhone e no Android: a faixa "Nova versão disponível"
aparece, "Atualizar" recarrega na versão nova e, fechando, ela volta na abertura seguinte.

### 87. Limite por IP do Auth agora é dividido por todos os logins — dono / médio

Com o login passando pela função `login`, o Auth enxerga o endereço da função, não o de cada
pessoa. O limite de _sign-ins_ por IP (padrão: 30 a cada 5 minutos) vira um balde único: num dia de
cadastro de muita gente, ou com alguém martelando a função, o login pode ficar indisponível por
alguns minutos para todos (sessões abertas não são afetadas). Não foi medido na nuvem. Correção
oficial: repassar o IP de quem chamou no cabeçalho `Sb-Forwarded-For`, usando uma **chave secreta**
nova (`sb_secret_…`, a `service_role` antiga não serve) e ligando _IP Address Forwarding_ em
_Authentication → Rate Limits_. Documentação:
<https://supabase.com/docs/guides/auth/rate-limits/ip-forwarding>. **O código já repassa o IP**
(PR "repasse do IP real ao Auth"); falta o dono publicar e ligar a opção: pendência 91.

### 88. CAPTCHA no Auth (Cloudflare Turnstile) — decisão futura

O limite da função `login` não vale para quem chama o Supabase Auth direto. O Turnstile ligado no
Auth cobriria esse caminho; exige conta na Cloudflare, um componente na tela de login e ajuste na
função `login` para repassar o token.

### 89. Tabela do limite de login pode crescer com e-mails inventados — baixo

A função é aberta: cada e-mail diferente cria uma linha em `login_attempts`. O que segura: a
limpeza de hora em hora (apaga o que passou de um dia), a cota de chamadas de funções do plano e o
aviso de 85% do banco.

### 90. Publicar o limite de login na nuvem, antes do merge — dono

Ordem obrigatória, porque o site publica sozinho no merge: `npx.cmd supabase db push --remote`
(migration `20261208120000_login_throttle.sql`), `npx.cmd supabase functions deploy login
--use-api`, `npx.cmd supabase functions deploy change-password --use-api`, testar na tela e **só
então** fazer o merge.

### 91. Publicar o repasse do IP real ao Auth — dono

Depois do merge do PR "repasse do IP real ao Auth": seguir os passos da seção _Limite de
tentativas e IP real_ de [`docs/seguranca.md`](seguranca.md#limite-de-tentativas-e-ip-real)
(chave secreta → `supabase secrets set AUTH_SECRET_KEY` → ligar _IP address forwarding_ → deploy de
`login` e `change-password` → conferir os logs). Sem isso nada muda: a função segue no fallback.

### 92. Publicar a busca de músicas (`song-lookup`) antes do merge — dono

`npx.cmd supabase functions deploy song-lookup --use-api` **antes** do merge, porque o site publica
sozinho. Sem migration, sem `db push` e sem segredo. Depois, testar no celular: buscar por nome,
colar um link do YouTube, usar uma letra e cadastrar uma música sem a busca.

- **Sem teste com a função publicada:** a lógica foi exercida contra os serviços reais a partir do
  computador de desenvolvimento, não a partir dos servidores do Supabase. Se algum serviço recusar
  esses IPs, a tela mostra "Busca indisponível agora"; o motivo aparece nos logs da função.
- **Portão da função** (401, 400, 403): checado só no workflow E2E do CI (`e2e/api-checks.mjs`).

### 93. Busca de músicas: limites conhecidos — baixo

- **Deezer:** cerca de 50 chamadas a cada 5 s por IP, e os IPs das Edge Functions são
  compartilhados com outros projetos. Estouro vira "Busca indisponível agora".
- **Sem limite por pessoa na função:** quem tem `songs.manage` pode chamá-la à vontade (conta na
  cota gratuita de chamadas do Supabase).
- **Letras gospel:** o LRCLIB é colaborativo. No teste de 11/12/2026, 9 de 10 tinham letra; o texto
  pode ter erros, por isso a conferência antes de usar. Não há segunda busca só pelo título.
- **Links:** o Spotify não informa o artista. Links curtos (`link.deezer.com`, `spotify.link`) não
  são aceitos. Título de vídeo fora do padrão pode ser adivinhado errado (dá para corrigir na
  caixa).
- **Duplicada:** a busca do repertório compara o texto inteiro com o título ou com o artista.
  Digitar "música artista" só mostra a já salva depois de escolher uma sugestão.
- **Direitos autorais:** letras de terceiros podem ser protegidas. `LYRICS_LOOKUP_ENABLED` desliga a
  busca de letra.

### 94. Antes de a CSP passar a bloquear: capas da busca

- Incluir `https://cdn-images.dzcdn.net` em `img-src` (`public/_headers`): são as capas da busca.
  Hoje (só aviso) elas aparecem, com aviso no console.
- O `frame-src` dos players já entrou na Fase P.
- Cadastro de várias músicas de uma vez: pendência 99.

### 95. Contraste do vermelho de erro sobre o fundo da página (tema claro) — baixo

O axe reprova `text-destructive` direto sobre o fundo (fora de cartão). Já era assim nas mensagens
de campo dos formulários; os avisos da busca usam a cor normal do texto.

### 96. Publicar a Fase P completa, nesta ordem — dono

1. `git switch main` e `git pull`; depois traga a branch do PR sem mesclar
   (`gh pr checkout 38`), porque a migration nova está nela.
2. `npx.cmd supabase db push --remote --dry-run` (deve listar só
   `20261211090000_song_links.sql`) e então `npx.cmd supabase db push --remote`.
3. `npx.cmd supabase functions deploy song-lookup --use-api`.
4. Só então o merge.
5. No celular: uma música com link do YouTube, uma com Spotify e uma só com Deezer.

### 97. Player: o que não toca inteiro — baixo

- **Spotify e Deezer:** só tocam inteiros para quem está logado no serviço naquele navegador; sem
  login, um trecho. No YouTube toca inteira. **Não foi testado com uma conta logada.** Navegadores
  que bloqueiam cookies de terceiros (Safari/iPhone) podem tocar só o trecho mesmo logado.
- **Tela cheia no YouTube:** não funciona dentro do app (`fullscreen=()`). "Abrir em YouTube"
  resolve.
- **Vídeo com incorporação desativada pelo dono:** o app não percebe; aparece o aviso do próprio
  YouTube, com a orientação embaixo.
- **Sem internet** o player não carrega (o botão "Ouvir" fica desligado).

### 98. Achar o vídeo do YouTube sozinho

Exigiria uma chave da API do Google (YouTube Data API), que é uma conta do dono e um segredo a mais
na função. Hoje o app só abre a busca e a pessoa cola o link.

### 99. Fase Q: cadastro de várias músicas de uma vez

Ficou fora das fases O e P.

### 101. Fase Q: letra sincronizada com a música

Destacar o verso que está tocando. Precisa de tempos por linha e de controlar o player por script,
o que hoje o app não faz (os iframes são simples).

### 102. Histórico não registra os links — baixo

Antes, trocar o link aparecia no histórico da música. Os links de `song_links` não entram no
histórico nem na restauração de versões.

### 103. `media_url`: coluna antiga — baixo

Continua no banco para apps antigos; um trigger copia para `song_links` o que ainda for gravado
nela. Endereços antigos que não começam com http(s) não foram copiados. Remover a coluna só numa
migration futura, depois que todos estiverem no app novo.

### 104. Fase Q1: dock e barra fixa em celulares de verdade — dono / médio

- **O quê:** conferido no Chromium em 360×800 com banco de mentira. Falta tocar num Android barato e
  num iPhone: altura do dock de 2 linhas com o teclado fechado, a barra "Salvar" com a área segura,
  o foco voltando à busca depois de "Salvar e adicionar outra" (teclado aberto) e o leitor de tela
  anunciando "Música salva".
- **O que fazer:** seguir o passo a passo do PR da Fase Q1 e marcar em
  [`teste-em-celulares.md`](teste-em-celulares.md).

### 105. Fase Q1: roteiros E2E ajustados, mas não executados aqui — baixo

`e2e/fluxos.mjs` e `e2e/qa.mjs` passaram a abrir as abas "Ouvir" e "Detalhes" (cifra, player,
áudios de referência e velocidade da rolagem). Rodam no workflow **E2E (dados reais)** do PR; se
algum seletor falhar, ajustar lá.

### 106. A velocidade da rolagem mudou de lugar — baixo

As 3 velocidades (Lenta/Média/Rápida) saíram do dock (para caber em 2 linhas) e estão em
**Detalhes → Leitura**. Se a equipe sentir falta delas no dock, dá para voltar com um chip que
alterna a velocidade ao lado do "Rolar" (custa largura da barra do áudio em 360 px).

### 107. Cadastro de várias músicas de uma vez: só em parte (ver 99)

"Salvar e adicionar outra" cobre o cadastro **em sequência** (uma por vez, mantendo a categoria).
Importar uma lista de títulos de uma vez continua fora.

### 109. Fase S: o dono precisa criar a chave do YouTube — dono / baixo

Sem a chave, o app funciona: o bloco "Sugestões" avisa que não está ativado e os botões "Procurar no
YouTube" e "Procurar no Spotify" continuam. Para ativar, siga o passo a passo do README ("Sugestões
de links do YouTube"): chave da YouTube Data API v3 no Google Cloud → `supabase secrets set
YOUTUBE_API_KEY=...`. A cota gratuita (10.000 unidades/dia ≈ 99 buscas novas/dia para todo o
ministério) é o limite real; cache de 7 dias e teto de 40 buscas por pessoa por dia a protegem.

### 110. Fase S: falta só a conferência com a API real do YouTube — baixo

No PR 40 o CI confirmou o que não dava para rodar localmente: pgTAP (`lookup-cache.test.sql`,
`privileges.test.sql`), E2E com dados reais (`api-checks.mjs`: `links` sem chave responde
`not_configured`; visitante e admin não leem `lookup_cache`/`lookup_usage` nem chamam as RPCs) e
`deno check` (que pegou um erro de tipo, já corrigido). Ficam abertos: (a) uma busca **real** no
YouTube depois que o dono criar a chave (item 109): a leitura das respostas segue o formato
documentado de `search.list`/`videos.list` e os testes usam JSON inventado; (b) `database.types.ts`
foi atualizado **à mão** para as duas tabelas e as três RPCs: compare com o artefato `e2e-output`
(`database.types.generated.ts`) e, se houver diferença, troque pelo gerado.

### 111. Fase S: a duração só entra quando a música veio da busca — baixo

A pontuação por duração (±8%) usa a duração que o Deezer informa ao escolher uma sugestão na Nova
música (e só enquanto título e artista continuam os escolhidos). Música digitada à mão e a página da
música (que não guarda a duração) buscam sem ela: a pontuação cai para título, artista, canal e as
palavras penalizadas. Guardar a duração na música exigiria uma coluna nova (fora desta fase).

### 112. Fase Q2: só o CI confere o banco; tipos feitos à mão — baixo

Sem Docker, o pgTAP (`song-timings.test.sql`, `privileges.test.sql`) e o E2E com dados reais só
rodam no CI do PR: confira o resultado lá. `database.types.ts` ganhou a tabela `song_timings` **à
mão**: compare com o artefato `e2e-output` (`database.types.generated.ts`) e, se houver diferença,
troque pelo gerado. O E2E (`api-checks.mjs`) ainda não tem um caso de visitante/sem permissão
barrado em `song_timings` (o pgTAP já cobre).

### 113. Fase Q2: falta testar em celular de verdade — dono / médio

Os testes simulam o relógio. Falta conferir, num Android e num iPhone: o vídeo do YouTube dentro da
tela cheia (tamanho, toque, rotação), o Wake Lock, a rolagem manual com o dedo, o toque numa linha, o
Espaço no computador e o erro 101/150 com um vídeo que bloqueia embutir. Também: o player da aba
**Ouvir** (`SongPlayer`, iframe) continua montado atrás da tela cheia e o modo **não** consegue
pausá-lo; se alguém deixar um vídeo tocando lá, o som se soma. Se acontecer, o caminho é desmontar o
`SongPlayer` enquanto `?acompanhar=1` estiver na URL.

### 114. Fase Q2: o modo usa uma só fonte de texto — baixo

Com cifra cadastrada, o modo mostra a letra **da cifra** (nas duas visões); a "Letra" da outra aba
só entra se não houver cifra. Se as duas forem diferentes, a diferença não aparece aqui. Os tempos
são por fonte (cada vídeo/áudio tem os seus).

### 115. Fase Q3 (futura): letra sincronizada da LRCLIB e outras fontes — baixo

Ficou **de fora** de propósito: letra sincronizada (LRCLIB; `origin = 'lrclib'` já é aceito pela
tabela), Spotify e Deezer (não informam o tempo). Os tempos ainda não vêm de nenhuma fonte externa.

**Sondagem de 18/12/2026 (Fase T, 10 músicas do repertório de teste, só a existência, sem guardar
letra):** 8/10 com letra simples e **5/10** com letra sincronizada. Como ficou abaixo de 6/10, a
importação como sugestão para o modo Acompanhar **não** foi feita. Músicas gospel em português e
hinos antigos são os que mais faltam. Vale refazer a sondagem se o repertório mudar muito.

Refeita na revisão de fechamento (18/12/2026): mesmo resultado, **8/10** simples e **5/10**
sincronizada. A importação continua de fora.

### 116. Fase T: só o CI confere o banco e os roteiros E2E — médio

Sem Docker, o pgTAP (`key-detection.test.sql`, 34 asserções) e os roteiros `e2e/fluxos.mjs` e
`e2e/qa.mjs` (adaptados à faixa de tom) não rodam na máquina local: confira no CI do PR. O primeiro
CI achou, e o PR já corrige, o som sendo cortado ao abrir a faixa de tom (o `<audio>` era remontado)
e o nome acessível dos itens do rodapé (WCAG 2.5.3). `database.types.ts` foi trocado pelo gerado
(artefato **`tipos`**); o gerado usa `NonNullable<Json>` e exigiu um ajuste em `follow/timings.ts`.

### 117. Fase T: sem emulador Android; telas de dentro sem medir com CPU lenta — médio

Esta máquina não tem emulador Android (só `platform-tools` e `cmdline-tools`, sem imagem de
sistema). A conferência foi no Chromium com tela 360×800, CPU 4× mais lenta e rede lenta, e só da
tela de entrada (números no diário). Falta, num celular de verdade ou no emulador: fluidez da faixa
de tom (`scroll-snap`), do dock e da lista de músicas, a barra em pílula com a área segura do
iPhone/Android, a vibração de 10 ms e a leitura dos contrastes ao sol. Para medir as telas de dentro
no CI, o E2E teria de ligar o throttling por CDP (`Emulation.setCPUThrottlingRate`).

### 118. Fase T: limites da detecção de tom e do BPM — baixo

É uma sugestão (ver 35). Músicas com modulação, só voz, áudio muito ruidoso ou arranjos modais
podem dar o tom relativo; o BPM pode sair no dobro ou na metade (há um viés para ~110 BPM). Arquivos
acima de 45 MB não são analisados (a pessoa informa o tom). A decodificação (`decodeAudioData`) roda
no thread principal e, em celulares fracos, pode travar a tela por instantes com arquivos grandes.
Não há mais de uma análise ao mesmo tempo (fila de uma).

### 120. Fase T: "Descobrir tom ouvindo" e o microfone — dono / médio

Testado só com sinais sintéticos e microfone falso. Falta conferir num aparelho: a permissão do
navegador (e o texto quando negada), o eco do alto-falante do celular (com o vídeo tocando perto do
microfone o resultado é bom; com fone de ouvido não escuta nada) e o `Permissions-Policy`
(`microphone=(self)` já está em `public/_headers`; o CSP ainda é só "Report-Only").

### 121. Fase T: ensaio em aparelhos de verdade — dono / baixo

Metrônomo e afinador usam `AudioContext`: conferir no iPhone (Safari só liga o som após um toque; o
app já liga no toque do botão), a latência com fone Bluetooth (o pisca visual não compensa o atraso
do som) e o afinador com instrumentos reais. O repetir trecho no YouTube depende do `seekTo` do
player (pode haver um pequeno corte ao voltar ao A e, sem buffer, uma pausa); o player da aba Ouvir
(iframe) continua à parte e pode tocar junto (ver 113).

### 122. Fase T: mutação fora do processamento de sinal e QA offline antigo — baixo

- `key-detect*.ts`, `yin.ts` e `microphone.ts` ficaram **fora** do Stryker (`stryker.config.mjs`): a
  rodada do PR passou dos 45 min e foi cancelada (cada teste processa áudio sintético). Se quiser
  medir, rode o workflow de Mutação à mão (180 min) só com esses arquivos.
- O roteiro de QA já avisava (desde antes desta fase) "Offline ao salvar" e "Offline ao enviar áudio"
  como **médio**: com o app offline o botão de salvar/enviar fica desligado (`needsNetwork`), então
  o clique do roteiro espera até o tempo esgotar. É o roteiro que está desatualizado, não o app.

### 123. Conta e segurança: publicar e configurar o painel — dono / alto

- Publicar **antes** do merge: `db push --dry-run`, `db push` e `functions deploy <nome> --use-api`
  de `change-email`, `admin-change-email`, `revoke-sessions`, `export-my-data`,
  `delete-my-account`, `transfer-ownership`, `mfa-recovery`, `confirm-password`, `login`,
  `change-password` e `send-push`. Entre o `db push` e o merge, o app antigo não consegue mudar
  papel de acesso (o banco já pede a senha).
- Painel do Supabase: conferir _Authentication → Multi-Factor_ (TOTP ligado), senha mínima 10 e
  "Refresh token rotation". O `config.toml` vale só para o ambiente local.
- **Tempo máximo de sessão e encerramento por inatividade são do plano pago:** não configurados.
- Depois de publicado, testar na nuvem: ativar o 2FA, gerar códigos, usar um, trocar e-mail,
  baixar e excluir uma conta de teste.

### 126. Conta e segurança: o que ficou por conferir — baixo

- pgTAP (`account-security.test.sql`) só roda no CI.
- Fotos de quem é anonimizado por `delete-my-account` são apagadas pela função; se a chamada ao
  Storage falhar, sobra o arquivo (fica registrado no log da função).

### 127. Colar cifra no iPhone: falta o aparelho de verdade — baixo

- Conferido no WebKit do PC (360×800), não num iPhone: colar, "Colar cifra copiada" (o iOS mostra
  o próprio balão "Colar") e a volta do Cifra Club.
- O rascunho da Nova música fica no `sessionStorage`: sobrevive a recarregar a página, mas não se o
  iOS encerrar o app instalado. O editor de cifra de música existente não tem rascunho.
- A correção de linhas dobradas só vale a partir de 4 linhas com texto, para não mexer em trecho
  curto.

### 128. Mutação lenta quando a conversão de cifra muda — baixo

`paste.ts`, `convert.ts` e `theme.ts` também são cobertos por testes de tela, e a mutação em PR passa
de 45 min (limite subido para 120). Se incomodar: uma configuração de teste só para a mutação, sem os
`*.test.tsx`, conferindo antes se a nota continua acima do mínimo.

### 129. Polimento de toque: sem iPhone real — baixo

Conferir no aparelho: o `:active` dos botões no Safari, o abanar com o teclado aberto, e o rodapé
com o "elástico" da rolagem e a barra do Safari recolhendo.

### 130. Ouvir em tela estreita: conferir no Android — baixo

Medido no Chromium do PC (320 e 360 px) com o player simulado. Falta o aparelho: player real do
YouTube recolhido (miniatura de 128 px) e a faixa de tom com áudio de verdade.

### 131. Um tom só: testar em iPhone real — médio

Testar em iPhone real: tom do áudio, play no primeiro toque, tela bloqueada. O WebKit do Windows
usado aqui não reproduz áudio; a troca de tom foi medida no Chromium (`e2e/audio-tom.mjs`). Conferir
também a velocidade do YouTube no aparelho. A migration `20261220090000` e o pgTAP
`member-song-keys.test.sql` rodam só no CI (sem Docker no PC).

**Dono:** sem o `db push` da `20261220090000`, "Salvar como meu tom" responde "Atualização do banco
pendente". O `scripts/publicar-nuvem.ps1` publica.

### 132. Fechamento de dezembro: publicar na nuvem — dono / alto

Três migrations novas (`20261222090000` espaço dos áudios visível a quem envia, `20261222090100`
2FA do integrante, `20261222090200` atalho do repertório) e mudanças em `change-password`,
`invite-member` e `reset-member-password`. **O que fazer:** seguir `docs/passo-a-passo-dono.md`
(começa por `scripts/publicar-nuvem.ps1`, antes do merge). Os pgTAP novos
(`member-mfa.test.sql`, `repertoire-link.test.sql`) rodam só no CI.

Integrante com 2FA cadastrado passa a precisar do código para qualquer operação que use
`has_permission`, com ou sem a chave "Exigir 2FA de admin e dono" (ela vale só para admin e dono).

### 133. Depende de iPhone real — médio

Gravar ensaio (formato, tela ligada, limite de 12 min, ouvir antes de enviar), envio de vários
áudios pelo app Arquivos, linha de estado do tom e "Diagnóstico do áudio". Roteiro em
`docs/teste-no-celular.md`.

### 134. `export_my_data` pela API não pede o segundo fator — baixo

A tela e a Edge Function pedem; a RPC chamada direto com uma sessão aal1 devolve os dados da própria
pessoa. Exigir aal2 pede uma migration.

### 135. Excluir a conta mantém o texto do "Fale com a gente" — baixo

O nome sai, o texto fica. Se o texto citar a própria pessoa, o admin apaga à mão. Decidir se
`anonymize_account` deve apagar as mensagens.

### 136. Publicar a `song-lookup` e definir a chave do YouTube — dono / alto

Depois do merge: `npx.cmd supabase functions deploy song-lookup --use-api` (sem isso, "Buscar" dá
erro). A busca por nome e as sugestões precisam do segredo `YOUTUBE_API_KEY`, que **não** estava
definido em 18/12; sem ele, só colar o link funciona. Passo a passo no README.

### 137. Arquivo menor e velocidade: conferir em celular real — médio

A compressão foi medida só no Edge do computador. Em iPhone antes do iOS 26 o app envia o
original (limite de 45 MB). Conferir no Android e no iPhone: enviar um WAV e mudar a velocidade no
vídeo e no áudio.

### 138. Links antigos do Spotify e do Deezer — baixo

Continuam no banco e na lista de quem edita, mas não tocam no app. Apagar se não fizerem falta.

## Resolvidas recentemente

- **119 (BPM nos cartões):** vem na mesma consulta das músicas com áudio (18/12/2026).
- **124 e 125 (2FA):** `has_permission` exige aal2 de integrante com fator; `change-password`,
  `reset-member-password` e `invite-member` conferem o 2FA (18/12/2026). Publicação: pendência 132.
- **126, parte da foto:** avatar de 40 px nas listas de integrantes, com iniciais de reserva
  (18/12/2026).

- **100 (privacidade citar o player):** incluído no texto, na versão `2026-12.5`, junto com
  presença, indisponibilidade e o código dos avisos no celular, que faltavam (11/12/2026).

- **63 (tutorial na lista de dados da privacidade):** incluído no texto, na versão `2026-12.3`
  (08/12/2026).

- **6. Público dos comunicados** — PR "feat(gestao)" (Fase G): o comunicado tem público e o banco
  só mostra a quem faz parte dele.
- **40 e 42. Redefinição de senha e "gravar na música" na nuvem** — migrations publicadas
  (ver "Situação em 03/12/2026").
- **52. Controlador dos dados (LGPD)** — "Assembleia de Deus Voz Profética (ADVOP)" em
  `src/lib/privacy.ts`; `PRIVACY_VERSION` subiu para `2026-12` (todos aceitam de novo).
- **13, 17, 27, 30, 31, 41 e 51** — PR "feat(gestao)" (Fase G): "Carregar mais" nas listas;
  evento + equipe numa transação (create_event_with_team); song_versions/audit_logs sem
  update/delete pela API; troca de senha pela Edge Function change-password; senha provisória
  de 7 dias e "Esqueci minha senha"; redefinição encerra as sessões; E2E do PR #20 rodou verde.

- **44 a 47. Salvar duas vezes, espera sem internet e mensagens do envio de áudio** — PR
  "feat(design): novo visual Louvor ADVOP":
  - `useSingleFlight` (`src/hooks`): duplo clique em "Salvar letra", "Salvar cifra", "Salvar tom
    oficial", "Salvar dados" e "Salvar música" grava uma vez só (trava em ref, vale no mesmo
    instante do clique).
  - `fetchWithTimeout` (`src/lib/network.ts`) no cliente Supabase: sem internet falha na hora;
    sem resposta em 15 s desiste. A tela mostra "Sem conexão. Tente de novo." e o texto digitado
    continua no campo.
  - Envio de áudio: falha na hora sem internet e desiste depois de 30 s sem progresso; a
    gravação continua no aparelho para "Tentar de novo".
  - `UploadError` agora é `UserFacingError`: "O arquivo passou do limite de 45 MB" e as outras
    mensagens do envio chegam à tela. Todas vêm de `src/lib/messages.ts`.
- **34. Funções novas do ministério nasciam "instrumental"** — tela **Integrantes → Funções do
  ministério**: o grupo (Cantores/Instrumentistas) é obrigatório ao cadastrar e pode ser trocado
  na lista; o banco não tem mais valor padrão (PR "admin redefine senha de integrante").
- **29, 33 e 36. Publicar cadastro, base ADVOP e áudios na nuvem** — feito em 21/11/2026:
  `db push` das migrations até `20261123090000_audio.sql`, Edge Functions `invite-member` e
  `purge-old-recordings` publicadas, `CRON_SECRET` configurado (função e environment `staging`),
  limpeza testada em dry run. Conferir no painel do Auth a regra de senha (10 caracteres, letras e
  números), se ainda não estiver.

- **Cadastro de integrantes** — Edge Function `invite-member`, tela, primeiro acesso e
  "Trocar senha" (PR "cadastro de integrantes").

- **403 em quase tudo no projeto da nuvem** — migration
  `20261120200000_explicit_grants.sql`; CI e E2E agora simulam a nuvem e testam os privilégios
  (ver diário).

- **4. pgTAP sem rodar com banco** — rodam no job `db` do CI e no workflow E2E; todos passam.
- **5. Tipos escritos à mão** — `src/types/database.types.ts` agora é o gerado pelo Supabase
  (idêntico ao gerado no CI); tipos de domínio em `src/types/app.types.ts`.
- **9. Telas da fase E sem dados reais** — 84/84 telas (3 perfis × celular/desktop) sem erro de
  API, de console ou rolagem lateral; FKs, `get_dashboard`, busca sem acento, `read_at`,
  contagem de não lidas, `get_member_contacts` e RLS de `profiles` conferidos.
- **15. demo-users.sql não executado** — roda a cada execução do E2E (perfis, funções e escalas).
- **16. Fase F sem dados reais** — editar letra/cifra/tom oficial, histórico com restauração,
  montar escala e notificações conferidos (29/29 passos), além das recusas do banco chamando a
  API direto (12/12).

- **7. Comunicados e Integrantes sem atalho no celular** — menu "Mais" na barra inferior.
- **10. Fase E incompleta** — Repertório, Notificações, Comunicados e Integrantes entregues.
- **12. Grafia do baixo na transposição** — fase F: cada nota (tônica e baixo) é escrita pelo
  grau no tom de destino; `A/G` de E para G sai `C/Bb`.
- **18. Configurações provisória** — tela de Configurações com perfil, tema, instalar e sair.

## Situação em 21/11/2026 (tarde)

- **PR "teste estrutural, mutação e QA":** cobertura com limites (projeto 95% de linhas),
  arquitetura (dependency-cruiser), mutação (Stryker, score inicial 78,95%) e QA em 3
  navegadores × 4 tamanhos; 4 correções altas; médios nas pendências 44 a 47.

## Situação em 21/11/2026 (dia)

- **PR "gravar na música":** gravação direto na tela da música (componente de gravação comum ao
  ensaio), nome do áudio, limite de 3 referências por música e bloqueio a 90% do espaço. Falta o
  `db push` (pendência 42).

## Situação em 21/11/2026 (noite)

- **Na `main`:** fases A a F, CI/E2E com simulação da nuvem, GRANT explícito, cadastro de
  integrantes, base ADVOP, backup (scripts) e áudios. Tag `v0.2.0`.
- **Na nuvem:** todas as migrations até `20261123090000_audio.sql`, Edge Functions `invite-member`
  e `purge-old-recordings`, `CRON_SECRET` configurado.
- **PR "admin redefine senha de integrante" (aberto, sem merge):** Edge Function
  `reset-member-password`, botão em Integrantes, tela de funções do ministério (pendência 34).

## Situação em 03/12/2026

- **Na nuvem:** as migrations até `20261127110000` e as Edge Functions `change-password`,
  `reset-member-password` e `send-push` estão publicadas.
- **Avisos no celular:** **não** estão configurados (chaves VAPID e segredos no Vault). Sem eles,
  a opção fica escondida.
- **Falta testar em celulares de verdade:** pendências 37, 50, 53 e 54.
- **Contas do ministério:** a migração para elas depende de conversa com o cliente.
