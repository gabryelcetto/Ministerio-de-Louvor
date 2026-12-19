# Passo a passo do dono

## 1. Publicar (antes do merge)

- [ ] `git fetch origin` e `git checkout chore/revisao-e-fechamento`
- [ ] `powershell -ExecutionPolicy Bypass -File scripts\publicar-nuvem.ps1` (pede **SIM** antes de
      mexer no banco)
- [ ] Fazer o merge do PR no GitHub
- [ ] Esperar o Cloudflare publicar e abrir o app: a faixa de nova versão aparece

## 2. Painel do Supabase

- [ ] _Authentication → Multi-Factor_: **TOTP** ligado
- [ ] Senha mínima: **10** caracteres, com letras e números
- [ ] _Refresh token rotation_ ligada

## 3. Chave do YouTube (só se ainda não definiu)

- [ ] No seu terminal (não guarde a chave em arquivo):
      `npx.cmd supabase secrets set YOUTUBE_API_KEY=<sua chave>`

## 4. 2FA, nesta ordem

- [ ] Configurações → ativar o 2FA na sua conta
- [ ] Gerar os **códigos de recuperação** e guardar fora do celular
- [ ] Sair e entrar de novo numa **janela anônima**, usando o código do aplicativo
- [ ] Só então ligar **"Exigir 2FA de admin e dono"**
- [ ] Avisar os outros admins: sem 2FA eles deixam de administrar até cadastrar

## 5. Pendências antigas

- [ ] **32 (backup):** `backup.yml` só roda depois de criar os secrets `SUPABASE_DB_URL` e
      `BACKUP_PASSPHRASE` no environment `staging` (repositório privado)
- [ ] **69 (CSP):** usar o app uma semana sem avisos de CSP no console e trocar para bloquear
- [ ] **76 (painel):** cadastro público desligado, confirmação de e-mail, regras de senha e sessões
- [ ] **80 (custos):** conferir o plano do Supabase e da Cloudflare, alertas de uso e limite de
      gasto em R$ 0

## 6. Conferir se as funções estão no ar

- [ ] Painel → _Edge Functions_: cada função do script aparece com a data de hoje e sem erro
- [ ] Abrir uma por uma não é preciso; se algo falhar no app, ver _Edge Functions → a função → Logs_

## 7. Depois

- [ ] Rodar o roteiro de [teste no celular](teste-no-celular.md)
- [ ] Se o GitHub avisar de espaço: `powershell -ExecutionPolicy Bypass -File scripts\limpar-artefatos.ps1`
