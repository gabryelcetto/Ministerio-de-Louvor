# Piloto: o que conferir antes e o que fazer se algo quebrar

## Antes de chamar as pessoas

**Endereço**

- [ ] O endereço que será divulgado abre o app com `https://` (o `workers.dev` do projeto ou um
      domínio próprio em _Workers & Pages → ministerio-de-louvor → Settings → Domains & Routes_).
- [ ] No Supabase, _Authentication → URL Configuration_: **Site URL** é esse endereço.
- [ ] Na Cloudflare, `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` estão nas variáveis de
      **build**.

**Banco e funções**

- [ ] `git pull` e `npx.cmd supabase db push --remote --dry-run`: não deve sobrar migration. Se
      sobrar, `npx.cmd supabase db push --remote`.
- [ ] As Edge Functions estão publicadas (_Supabase → Edge Functions_): `login`,
      `change-password`, `invite-member`, `reset-member-password`, `song-lookup`,
      `purge-old-recordings`, `send-push`.

- [ ] (Opcional) Sugestões de links do YouTube: segredo `YOUTUBE_API_KEY` criado com
      `npx.cmd supabase secrets set YOUTUBE_API_KEY=...` (passo a passo no README, "Sugestões de
      links do YouTube"). Sem ele o app funciona; só as sugestões ficam desligadas.

**Contas**

- [ ] Pelo menos **dois** administradores ativos (se um perder o acesso, o outro redefine a senha).
- [ ] As contas de demonstração (`@demo.local`) não existem ou estão inativas.
- [ ] Cada pessoa do piloto cadastrada em _Integrantes_ e com a senha provisória entregue em
      particular (ela vale 7 dias).
- [ ] Cadastro público **desligado** (_Authentication → Sign In / Providers → Allow new users to
      sign up_).
- [ ] Verificação em duas etapas ligada nas contas do GitHub, Supabase e Cloudflare.

**Segurança**

- [ ] O teste de [seguranca.md](seguranca.md) passa.
- [ ] App aberto no computador e no celular com o console à vista, sem "Content Security Policy".

**Backup**

- [ ] A execução **agendada** do dia (_ministerio-louvor-ops → Actions_) terminou verde e há uma
      Release `backup-…` de hoje.
- [ ] A chave privada `age` tem uma cópia fora do computador (gerenciador de senhas ou pendrive).
- [ ] Você sabe que os **áudios não entram** no backup.

**Celulares**

- [ ] [teste-em-celulares.md](teste-em-celulares.md) feito num iPhone e num Android.

## Se algo quebrar

| O que está acontecendo                 | Primeiro passo                                                                                              |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Tela branca ou erro depois de publicar | Reverter o deploy na Cloudflare (abaixo)                                                                    |
| Uma pessoa vê a versão antiga          | Fechar o app e abrir de novo; tocar em "Atualizar" no aviso "Nova versão disponível"                        |
| "Não foi possível carregar" para todos | Painel do Supabase: o projeto está pausado? (**Restore**). Ver _Logs_                                       |
| Uma pessoa não entra                   | _Integrantes → a pessoa → Redefinir senha_; conferir se está ativa                                          |
| Ação nova falha com erro               | Faltou o `db push` da última entrega                                                                        |
| Dados apagados ou estragados           | **Não** grave mais nada; siga "Restaurar um backup" em [ops/backup/README.md](../ops/backup/README.md)      |
| Suspeita de senha ou chave vazada      | Redefinir a senha no app; trocar chaves no painel do Supabase; encerrar sessões em _Authentication → Users_ |

Anote a hora, o aparelho, o que a pessoa fez e um print. O **Fale com a gente** (em _Mais_) chega na
Caixa de entrada.

## Reverter o deploy na Cloudflare

1. _Workers & Pages → ministerio-de-louvor → **Deployments**_.
2. No histórico de versões, escolha a última que funcionava → menu **⋯** → **Rollback** (ou
   **Deploy**).
3. Abra o app, aceite a atualização e confira.

Pelo terminal, o equivalente é `npx.cmd wrangler rollback`.

Dois cuidados:

- Isso volta **só o site**. O banco continua como está: migrations não voltam sozinhas.
- O próximo merge na `main` publica de novo. Antes dele, desfaça o problema no código (**Revert** no
  PR, pelo GitHub).
