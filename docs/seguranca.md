# Segurança: teste com a chave pública

Procedimento para repetir o teste feito em produção em 07/12/2026. Ele olha o app como um
**visitante sem login**, usando só o que já é público: o endereço do site, o endereço do Supabase e
a chave publicável (`sb_publishable_…`), que vão dentro do próprio app.

Nada aqui apaga ou grava dados. **Nunca** use a chave secreta (`sb_secret_…` / `service_role`) neste
teste: ela passa por cima de tudo e o resultado não valeria nada.

## Preparar (Git Bash)

```bash
SITE=https://SEU-ENDERECO                      # endereço do app
SUPA=https://SEU_PROJECT_REF.supabase.co
KEY=sb_publishable_COLE_AQUI
```

Rode os comandos na pasta do repositório. Não salve esses valores em arquivo versionado.

## 1. Tabelas

```bash
for t in $(grep -ohE "create table( if not exists)? public\.[a-z_]+" supabase/migrations/*.sql | awk -F. '{print $2}' | sort -u); do
  printf '%s ' "$t"
  curl -s -w ' %{http_code}\n' "$SUPA/rest/v1/$t?select=*&limit=1" -H "apikey: $KEY" | cut -c1-120
done
```

**Esperado:** em todas, `401` com `permission denied`. Um `200` é um problema, mesmo com lista
vazia: significa que `anon` ganhou privilégio na tabela.

## 2. Funções (RPCs)

```bash
for f in get_dashboard get_member_contacts reset_my_tours; do
  printf '%s ' "$f"
  curl -s -w ' %{http_code}\n' -X POST "$SUPA/rest/v1/rpc/$f" \
    -H "apikey: $KEY" -H 'Content-Type: application/json' -d '{}' | cut -c1-120
done
```

**Esperado:** `401`/`404`, nunca dados. Essa amostra só cobre funções sem argumentos. A conferência
completa é a consulta abaixo, no **SQL Editor** (só leitura):

```sql
-- Funções SECURITY DEFINER de public que um visitante consegue executar. Esperado: nenhuma linha.
select p.oid::regprocedure as funcao
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.prosecdef
  and has_function_privilege('anon', p.oid, 'execute')
order by 1;
```

O pgTAP (`supabase/tests/trigger-functions.test.sql`) faz a mesma conferência a cada PR, no banco do
CI. A consulta acima confere o banco da nuvem.

## 3. Storage

```bash
curl -s -w ' %{http_code}\n' "$SUPA/storage/v1/bucket" -H "apikey: $KEY"
curl -s -w ' %{http_code}\n' -X POST "$SUPA/storage/v1/object/list/audios" \
  -H "apikey: $KEY" -H 'Content-Type: application/json' -d '{"prefix":"","limit":10}'
curl -s -w ' %{http_code}\n' "$SUPA/storage/v1/object/public/audios/qualquer.mp3"
```

**Esperado:** lista de buckets vazia ou recusada, listagem de `audios` vazia (`[]`) ou recusada, e o
endereço público recusado (o bucket é privado).

## 4. Edge Functions

```bash
for f in $(ls supabase/functions | grep -v '^_'); do
  printf '%s ' "$f"
  curl -s -w ' %{http_code}\n' -X POST "$SUPA/functions/v1/$f" \
    -H "apikey: $KEY" -H 'Content-Type: application/json' -d '{}' | cut -c1-120
done
```

**Esperado:** nenhuma responde `200`. As três de integrantes respondem `401`; `login` responde `400`
(é aberta de propósito, e o corpo vazio não é um login). `send-push` e
`purge-old-recordings` não exigem JWT, mas conferem um segredo próprio: `401`, ou `500`/`503` com
"não configurado" enquanto o segredo não existir (hoje é o caso do `send-push`).

## 5. Cadastro público

Só leitura (não tente criar uma conta para testar):

```bash
curl -s "$SUPA/auth/v1/settings" -H "apikey: $KEY"
```

**Esperado:** `"disable_signup":true`. Contas novas só pela tela de Integrantes.

## 6. Cabeçalhos do site

```bash
curl -sI "$SITE/"
curl -sI "$SITE/sw.js" | grep -i cache-control
```

**Esperado em `/`:**

| Cabeçalho                             | Valor                                         |
| ------------------------------------- | --------------------------------------------- |
| `X-Content-Type-Options`              | `nosniff`                                     |
| `X-Frame-Options`                     | `DENY`                                        |
| `Referrer-Policy`                     | `strict-origin-when-cross-origin`             |
| `Strict-Transport-Security`           | `max-age=31536000`                            |
| `Permissions-Policy`                  | microfone, tela acesa e copiar em `self`      |
|                                       | `encrypted-media` só para Spotify e Deezer    |
| `Content-Security-Policy-Report-Only` | com a origem do seu Supabase em `connect-src` |

Em `/` e `/sw.js`, `Cache-Control: public, max-age=0, must-revalidate`.

## 7. O que vai dentro do app

```bash
JS=$(curl -s "$SITE/" | grep -oE '/assets/index-[^"]+\.js' | head -1)
curl -s "$SITE$JS" > /tmp/app.js
grep -oE 'sb_secret_[A-Za-z0-9_-]{10,}' /tmp/app.js      # chave secreta: nada
grep -oE 'eyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{20,}' /tmp/app.js   # token fixo: nada
curl -s -o /dev/null -w '%{content_type}\n' "$SITE$JS.map"             # source map
```

**Esperado:** os dois `grep` sem resultado, e o último respondendo `text/html` (o `.map` não existe;
o site devolve a página do app). A palavra `sb_secret_` sozinha aparece no código da biblioteca do
Supabase e não é uma chave.

## Resultado de 07/12/2026

**Sem problema:** tabelas, Storage e Edge Functions fechados para visitante; cadastro público
desligado; nenhum segredo no app; sem source map.

**Achados:**

| Achado                                                                                                                                                                                                                                                                                       | Correção                                                                                                         |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| O site não enviava nenhum cabeçalho de segurança                                                                                                                                                                                                                                             | `public/_headers`, preenchido no build                                                                           |
| 9 funções de gatilho `SECURITY DEFINER` com EXECUTE para `public`/`anon` (`guard_profile_update`, `guard_song_changes`, `guard_song_official_key`, `handle_new_user`, `log_song_archive`, `log_song_content_version`, `log_song_version`, `notify_assignment_change`, `notify_event_change`) | migration `20261207100000_revoke_trigger_functions.sql` (não eram chamáveis pela API, porque retornam `trigger`) |

## Auditoria do código de 08/12/2026

Revisão de 26 pontos no código (não na nuvem). Sem falha crítica. Três correções, na migration
`20261208090000_security_hardening.sql`:

| Achado                                                                                                                | Correção                                                                     |
| --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Qualquer integrante inseria linhas livres em `audit_logs` (em nome próprio)                                           | só a linha que o app grava, por quem pode excluir; autor e data vêm do banco |
| Textos gravados direto pela API sem limite no banco (nome, música, letra, cifra, evento) e link de música sem formato | CHECKs de tamanho e de `http(s)` no link                                     |
| Endpoint de push aceitava qualquer `https://`: a função `send-push` podia ser apontada para outro servidor (SSRF)     | só serviços de push conhecidos, no banco e na função                         |

Também saiu um aviso crítico de dependência de desenvolvimento (`cross-spawn`). O que não deu para
verificar pelo código está nas pendências 70, 71 e 76.

## Custos e limites de uso (08/12/2026)

Segunda parte da auditoria: o que pode gerar gasto ou consumo sem teto. O app **não usa IA nem
serviço pago por uso**; o risco aqui é estourar a cota dos planos gratuitos (o app para) ou, se um
dia o plano for pago, a fatura crescer.

| Recurso                      | Teto que está no código                                                                                    | O que depende do painel                          |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Áudios (Storage)             | 45 MB por arquivo, só `audio/*`, 3 referências por música, envio bloqueado a 90% do espaço, limpeza diária | cota de armazenamento e de tráfego do plano      |
| Banco                        | limite de tamanho em todo texto; Fale com a gente com limite diário; 10 aparelhos de aviso por conta       | cota de tamanho do banco                         |
| Edge Functions de senha      | login obrigatório e permissão conferida no banco                                                           | cota de chamadas do plano                        |
| `send-push` e limpeza diária | segredo próprio no cabeçalho; sem ele, 401. `send-push`: 10 aparelhos e 10 s por envio                     | segredos cadastrados nas funções                 |
| Site (Cloudflare)            | só arquivos estáticos; nenhum código roda por visita                                                       | plano da conta                                   |
| GitHub Actions               | repositório público; workflows com `timeout-minutes` e `concurrency`                                       | limite de gasto da conta (repositório do backup) |

Achado corrigido: `save_push_subscription` não limitava os aparelhos por conta (migration
`20261208100000_push_device_cap.sql`).

**Como desligar rápido**, sem mexer no código:

- **Tudo:** pausar o projeto no painel do Supabase (_Project Settings → General_). O site continua
  abrindo, mas ninguém entra.
- **Uma chave vazada:** trocar a chave em _Project Settings → API Keys_ e atualizar a variável do
  build na Cloudflare.
- **Avisos no celular:** apagar o segredo `PUSH_WEBHOOK_SECRET` das Edge Functions (a função passa
  a responder 500) ou os dois segredos `send_push_*` do Vault (o banco deixa de chamar).
- **Limpeza diária:** desativar o workflow `purge-recordings` no GitHub, ou apagar `CRON_SECRET`
  (a função responde 503).
- **Uma pessoa abusando:** desativar o integrante na tela Integrantes (perde o acesso na hora).

O plano de cada serviço, os alertas de uso e o limite de gasto ficam nos painéis: pendência 80.

### Aviso de 85% do plano gratuito

O plano gratuito não avisa dentro do app antes de travar: banco acima de 500 MB fica em somente
leitura (ninguém salva nada), e os áudios têm 1 GB. O app agora avisa antes.

- **Onde ver o uso:** Configurações → "Uso do plano gratuito". Duas barras (Banco de dados e
  Áudios), com usado, limite e porcentagem. Só aparece para quem tem `permissions.manage`.
- **Quando avisa:** todo dia às 05:07 (Brasília) o banco mede o uso. Se um dos dois chegou a 85%,
  cada administrador ativo recebe uma notificação no app, e fica uma linha `usage_alert` na
  auditoria. O aviso não se repete enquanto continuar acima; volta a valer depois que o uso cair
  abaixo de 80% e subir de novo.
- **O que fazer quando avisar:**
  - _Áudios:_ apagar gravações de ensaio e áudios de referência antigos (o espaço é liberado na
    hora; gravações de ensaio já saem sozinhas depois de 90 dias).
  - _Banco:_ falar com o responsável técnico. Ele vê no painel do Supabase quais tabelas ocupam
    mais e faz a limpeza pelo SQL Editor, com backup antes.
- **Onde ficam os números:** tabela `usage_limits` (limite, limiar de aviso e de rearme de cada
  recurso). Se o plano mudar, basta alterar a linha no SQL Editor; a tela e o aviso acompanham.
- **Sem custo:** nada externo. Não manda e-mail; quem não abre o app só vê a notificação quando
  entrar (ou no celular, se os avisos estiverem ligados).

O número do banco é o `pg_database_size`, o mesmo critério do Supabase; o painel (_Database →
Usage_) pode mostrar um valor um pouco diferente por causa do momento da medição.

### Teste de ataque

`e2e/api-checks.mjs` roda no workflow E2E contra um Supabase de verdade (com os privilégios da
nuvem simulados) e tenta, pela API, o que a interface não deixa: integrante se promovendo,
forjando auditoria, gravando texto gigante, apontando o push para outro servidor e registrando
aparelhos em série; e visitante sem login lendo tabelas, chamando RPC, listando áudios e chamando
as funções. Cada tentativa precisa ser recusada para o PR passar.

Esses testes foram escritos pela mesma IA que escreveu o app. Eles provam que as brechas
conhecidas estão fechadas; não substituem um teste feito por outra pessoa ou ferramenta
(pendência 81).

## Limite de tentativas de login

O login do app passa pela Edge Function `login`; quem decide o bloqueio é o banco
(`20261208120000_login_throttle.sql`).

| Erros seguidos com o mesmo e-mail | Espera       |
| --------------------------------- | ------------ |
| 3                                 | 15 s         |
| mais 3                            | 30 s         |
| depois, a cada 3                  | 60, 120, 240 |
| e então                           | 480 s        |
| teto                              | 900 s        |

- Zera no login certo, ou depois de 30 minutos sem erro.
- Tentativa durante o bloqueio não chama o Auth, não conta e não aumenta a espera.
- Só senha errada conta. Falha do Auth (limite dele, erro, rede) não conta.
- Várias chamadas ao mesmo tempo: só passam as que cabem antes do bloqueio.
- E-mail que não existe recebe as mesmas respostas: não dá para descobrir quem tem conta.
- O banco guarda só o sha256 do e-mail, nunca o e-mail nem a senha. As linhas somem depois de um
  dia sem uso (tarefa `login-attempts-purge`).
- "Trocar senha" usa o mesmo limite para a senha atual (por conta, não por e-mail).

**Para liberar alguém na hora** (SQL Editor): `delete from public.login_attempts;` apaga todos os
bloqueios.

### O que este limite não faz

- **Quem chamar o Supabase Auth direto não passa por ele.** O endereço do Auth e a chave publicável
  são públicos. Nesse caminho, a defesa é o limite por IP do painel (_Authentication → Rate
  Limits_, pendência 76) e a senha forte.
- **Todos os logins do app chegam ao Auth pelo endereço da função.** O limite por IP do Auth passa
  a ser dividido entre todo mundo (padrão: 30 a cada 5 minutos). Muitos logins ao mesmo tempo, ou
  alguém martelando a função com e-mails diferentes, podem fazer o login responder "tente de novo
  em alguns minutos" para todos. Quem já está logado não é afetado. Ver pendência 87. **Isso some
  quando o IP real é repassado ao Auth** (seção a seguir).
- **Risco aceito:** um terceiro que saiba o e-mail de alguém pode forçar uma espera de até 15
  minutos para essa pessoa.
- Um CAPTCHA (Cloudflare Turnstile no Auth) cobriria o caminho direto: pendência 88.

## Limite de tentativas e IP real

**Por quê.** O Supabase Auth limita sign-ins por IP (padrão: 30 a cada 5 minutos). Como o login
sai da Edge Function `login`, o Auth enxerga sempre o IP da função, e esse limite vira da igreja
inteira. O Supabase tem o recurso _IP address forwarding_: ligado no painel, o Auth usa o IP que a
função informa no cabeçalho `Sb-Forwarded-For`, e o limite passa a valer por pessoa.

**O que a função faz** (`login` e a conferência da senha atual em `change-password`, via
`supabase/functions/_shared/auth-client.ts` e `client-ip.ts`):

- Lê o IP **só** do cabeçalho `cf-connecting-ip` (a Cloudflare o preenche com o IP da conexão). O
  `x-forwarded-for` não é usado: quem chama pode escrever o que quiser nele.
- Só repassa um **IP único e válido** (IPv4 ou IPv6, até 45 caracteres; nada de lista, vírgula,
  espaço, porta ou zona). Na dúvida, não envia.
- Exige uma **chave secreta** (`sb_secret_...`): a chave publicável e as chaves legadas
  `anon`/`service_role` não servem para isso. Ela fica no segredo `AUTH_SECRET_KEY` da função
  (o nome não pode começar com `SUPABASE_`). **Nunca** no repositório, em `.env.example`, em log ou
  em teste.
- Cria o cliente do Auth **a cada requisição**, com a chave secreta e o cabeçalho.
- **Fallback:** sem `AUTH_SECRET_KEY`, ou sem IP válido, a função se comporta como antes (chave
  anon, sem cabeçalho). O login nunca falha por causa disso. Sem o segredo, sai um `console.warn`
  por inicialização; sem IP válido, um `console.warn` por chamada, **sem o IP**.
- O IP é dado pessoal (LGPD): não é gravado em tabela, nem registrado em log, nem devolvido na
  resposta. O limite por e-mail (`login_attempts`) não muda.
- A documentação oficial não diz como o Auth trata cabeçalho ausente, inválido ou com vários IPs;
  por isso a função nunca envia nada além de um IP único e validado.

**Passos do dono** (nesta ordem; não precisa de `db push`):

1. Painel → _Project Settings → API Keys_: copiar uma chave secreta (`sb_secret_...`), criando uma
   se não houver. Nunca colar a chave em chat, issue ou commit.
2. `npx.cmd supabase secrets set AUTH_SECRET_KEY=<cole a chave> --project-ref SEU_PROJECT_REF`
3. Painel → _Authentication → Rate Limits_ → ligar **Enable IP address forwarding**.
4. `npx.cmd supabase functions deploy login --use-api` e
   `npx.cmd supabase functions deploy change-password --use-api`.
5. Testar: entrar no app pelo celular e pelo computador. Nos logs da função `login` (_Edge
   Functions → login → Logs_), conferir que **não** aparece "cf-connecting-ip ausente ou
   inválido" nem "AUTH_SECRET_KEY ausente". Se aparecer, o IP não chegou ao Auth: o recurso não
   pegou (pendência 76).
6. **Para desfazer:** apagar o segredo (`npx.cmd supabase secrets unset AUTH_SECRET_KEY --project-ref
SEU_PROJECT_REF`) e/ou desligar a opção no painel, ou reverter o PR.

Ligar a opção **sem** a função enviando o cabeçalho (ou o contrário) não derruba o login, mas só
com as duas pontas o limite do Auth passa a valer por pessoa.

## A CSP (Content-Security-Policy)

Ela diz ao navegador de onde o app pode carregar coisas. Está em **Report-Only**: o navegador avisa
no console e **não bloqueia nada**.

- O modelo é `public/_headers`. No build, `scripts/security-headers.mjs` coloca a origem do
  Supabase (de `VITE_SUPABASE_URL`) e o hash do script que fica dentro do `index.html`.
- O E2E percorre o app no build de produção e falha em qualquer violação (`e2e/cabecalhos.mjs`).
- **Para passar a bloquear:** depois de usar o app no celular e no computador sem nenhuma violação
  no console, troque em `public/_headers` o nome `Content-Security-Policy-Report-Only` por
  `Content-Security-Policy` (um PR de uma linha).
- Recurso novo que venha de fora (vídeo incorporado, fonte, ferramenta de estatística) precisa
  entrar na política. O **Web Analytics** da Cloudflare, se ligado num domínio próprio, injeta um
  script que a política recusa.
- `frame-src` libera só os três players da página da música (`youtube-nocookie.com`,
  `open.spotify.com` e `widget.deezer.com`). O iframe só existe depois do toque em "Ouvir", leva
  `sandbox` e o endereço é montado com o ID do link, nunca com a URL digitada.
- `script-src` libera, além do próprio app e do hash do `index.html`, **só** `https://www.youtube.com`: o
  modo Acompanhar carrega `/iframe_api` (e o `www-widgetapi.js` que ele puxa) para ler o tempo do
  vídeo. O script é injetado só quando a tela abre, nunca com a página da música. O player continua
  em `youtube-nocookie.com`. Sem `unsafe-inline`, `unsafe-eval` nem curinga (o teste confere).
- `img-src` libera `https://i.ytimg.com` (miniaturas das sugestões do YouTube) e
  `https://*.dzcdn.net` (capas da busca do Deezer; sem isso o navegador avisava a violação). Só
  imagens: nenhum script nem conexão desses endereços. A URL da miniatura é sempre montada a partir
  do ID do vídeo.
- `Permissions-Policy`: `encrypted-media` é liberado só para o próprio app, `open.spotify.com` e
  `widget.deezer.com`. Sem isso o player não consegue tocar a música inteira nem para quem está
  logado. Os demais recursos continuam desligados.
- O app instalado recebe os cabeçalhos novos quando a pessoa aceita a atualização.

## Sugestões de links do YouTube

Ação `links` da Edge Function `song-lookup` (migration `20261214120000_lookup_cache.sql`).

- **Chave:** só o segredo `YOUTUBE_API_KEY` da função (Deno.env). Nunca no app, no repositório nem
  em log: a URL do YouTube leva a chave, por isso os erros registram só o nome do serviço e o motivo
  (`youtube: search respondeu 403`), nunca a URL nem o texto procurado. Restrinja a chave à
  YouTube Data API v3 no Google Cloud.
- **Quem chama:** `verify_jwt` continua ligado, `has_permission('songs.manage')` é conferido como o
  próprio usuário, e só depois a função usa a service role, apenas para as RPCs abaixo.
- **Cache e limite:** `lookup_cache` e `lookup_usage` têm RLS ligado, **nenhuma policy** e nenhum
  privilégio para `anon`/`authenticated` (só `service_role`). As RPCs `lookup_cache_get`,
  `lookup_cache_put` e `lookup_usage_take` são `security definer` com `search_path` vazio e execução
  só para `service_role`. O `user_id` do limite vem do JWT validado, nunca do corpo. O pgTAP
  `supabase/tests/lookup-cache.test.sql` e a verificação de API do E2E conferem que visitante,
  integrante e admin não leem as tabelas nem executam as RPCs.
- **Privacidade:** a chave do cache é um hash sha-256 do título, artista e duração (nada digitado
  fica guardado); o cache dura 7 dias (o YouTube permite até 30); `lookup_usage` guarda só ID da
  pessoa, dia e contagem, e some em 2 dias. Cache e uso são limpos de hora em hora (pg_cron).
- **Erros:** falha do YouTube (chave inválida, API desligada, resposta fora do formato, tempo
  esgotado) vira 502 genérico ("A busca está indisponível agora."). Cota (403 `quotaExceeded`, 429
  ou o limite diário) **não** é erro: a resposta é `{ youtube: null, reason: 'quota' }`.
- **Imagens:** as miniaturas vêm de `i.ytimg.com` (CSP `img-src`), com `referrerpolicy="no-referrer"`.

## Avisos do Security Advisor que são esperados

"Signed-In Users Can Execute SECURITY DEFINER Function": as funções que o app chama são liberadas
para `authenticated` de propósito, e cada uma confere `has_permission()` ou `auth.uid()` por dentro.

## O que este teste não cobre

- Uma **conta de integrante comum** tentando fazer o que só o admin pode, direto pela API
  (pendência 70).
- Restauração do backup (pendência 71).

## Conta e segurança (18/12/2026)

Revisão do PR `feat/conta-seguranca`. "OK" = conferido no código ou por teste; o pgTAP só roda no
CI e nada aqui foi testado na nuvem.

| Item                                                                                                | Evidência                                                                                                                                                                                                                                            | Status                     |
| --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Senha de novo para e-mail, excluir conta, transferir posse                                          | `_shared/account-handlers.ts`, com o mesmo limite de tentativas do login; `src/lib/account.test.ts`                                                                                                                                                  | OK                         |
| Senha de novo para mudar papel de acesso (inclusive convidar admin)                                 | `confirm-password` + gatilho `guard_profile_update` (`reauth_grants`, 2 min, mesma sessão); `account-security.test.sql`                                                                                                                              | OK                         |
| O servidor não confia em `user_id` do cliente                                                       | o id sai do JWT (`_account/serve.ts`); alvo de terceiro só em `admin-change-email` e `transfer-ownership`, conferido no banco                                                                                                                        | OK                         |
| Funções novas com `verify_jwt`; conta inativa recusada                                              | `supabase/config.toml`, `_account/serve.ts`                                                                                                                                                                                                          | OK                         |
| Tabelas novas com RLS e GRANT explícito; nada para `anon`                                           | `npm run check:grants`, `privileges.test.sql`, `account-security.test.sql`                                                                                                                                                                           | OK                         |
| RPCs novas conferem permissão                                                                       | `member_last_access` e `prepare_member_email_change`: `has_permission`; `export_my_data` e `my_recovery_codes_left`: `auth.uid()`; `set_require_mfa`: dono + aal2; `anonymize_account`, `transfer_ownership`, `purge_auth_events`: só `service_role` | OK                         |
| Registro de acessos sem IP, 90 dias                                                                 | `auth_events` sem coluna de IP; tarefa `limpar-acessos`                                                                                                                                                                                              | OK                         |
| Auditoria sem dado pessoal nas ações novas                                                          | só ação e id                                                                                                                                                                                                                                         | OK                         |
| Excluir conta anonimiza, sem apagar `auth.users`                                                    | `anonymize_account`; dono e último admin são recusados                                                                                                                                                                                               | OK                         |
| Segredos no repositório                                                                             | busca por chaves secretas, tokens JWT e chaves privadas; só `.env.example` versionado                                                                                                                                                                | OK                         |
| Dependências                                                                                        | `npm audit --omit=dev`: 0. No de desenvolvimento, 6 moderadas (cadeia do Stryker/minimatch)                                                                                                                                                          | OK em produção             |
| Cabeçalhos com YouTube e microfone                                                                  | `public/_headers`: `microphone=(self)`, YouTube em `script-src`/`frame-src`; QR do 2FA em `data:` já coberto por `img-src`                                                                                                                           | OK                         |
| CSP ainda só avisa (Report-Only)                                                                    | `public/_headers`                                                                                                                                                                                                                                    | Registrado (ver "A CSP")   |
| 2FA de integrante comum é cobrado pela tela e pelas funções sensíveis, não pelo RLS                 | o pedido limita o aal2 no banco a admin/dono com a exigência ligada                                                                                                                                                                                  | Registrado (pendência 124) |
| `change-password`, `reset-member-password` e `invite-member` (integrante) não pedem o código do 2FA | funções anteriores a esta fase                                                                                                                                                                                                                       | Registrado (pendência 125) |
| Trocar e-mail não prova posse da caixa                                                              | sem SMTP; aviso na tela                                                                                                                                                                                                                              | Aceito                     |
