# CLAUDE.md — Ministério de Louvor

Instruções para o agente que trabalha neste repositório. Antes de qualquer ação, leia também
`docs/pendencias.md` e `docs/diario-de-bordo.md`.

> Este arquivo não existia no repositório até a fase E (as regras eram passadas por mensagem).
> A seção "Fluxo de trabalho" abaixo traz as regras **em vigor desde 19/11/2026**, que valem mais
> que qualquer versão anterior destas instruções.

## Fluxo de trabalho (atualizado em 19/11/2026)

1. **Branches:** a `main` já existe no GitHub. **Não empilhe branches.** Cada entrega sai da
   `main` atualizada (`git fetch origin main` + branch nova a partir de `origin/main`) e abre PR
   **direto para a `main`**.
2. **Nunca faça push na `main`.** Ela só muda por merge de PR.
3. **Coautoria obrigatória em todo commit**, inclusive commits de merge (linha `Co-Authored-By`
   no fim da mensagem).
4. **Sem limite de horário:** a antiga regra 5.1 (parar às 05:00) foi **revogada**. A execução
   segue até a entrega estar completa e validada.

## Validação antes de abrir PR

```bash
npm run lint
npm run check:grants
npm run typecheck
npm test
VITE_SUPABASE_URL=https://exemplo.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_ci_placeholder npm run build
npm run format:check
```

- Os testes pgTAP (`supabase test db`) rodam no job `db` do CI. Sem Docker/banco local, não rode
  `supabase start` nem `supabase test db`; registre em `docs/pendencias.md` o que ficou sem teste
  com dados reais.

## Convenções do código

- Textos da interface e documentação em **português**.
- Toda autorização mora no Postgres (RLS + `has_permission`). `usePermission()` é só para a
  interface.
- Perfis de acesso: só `admin` e `member` (o valor `leader` do enum não é usado; uma CHECK
  impede). Grupos cantor(a)/instrumentista vêm de `ministry_functions.section` e **não** são
  permissão. Padrões por perfil: migration `20261122090000_advop_roles_songs.sql` e tabela no
  README. Nome da igreja/app: `src/config/brand.ts`.
- Em `profiles`, sempre liste as colunas no `select` (a coluna `phone` não é legível pela API).
- `src/types/database.types.ts` é **gerado** (`npx supabase gen types typescript --local`; não
  edite à mão). O artefato **`tipos`** do workflow E2E traz o arquivo gerado de cada PR (só ele, sempre; o
  `e2e-output` pesado só é enviado se o E2E falhar).
  Tipos de domínio, o estreitamento das colunas com CHECK e o formato do `get_dashboard` ficam
  em `src/types/app.types.ts`; o cliente usa `AppDatabase`. Importe tipos de
  `@/types/app.types`. Strings de `select` devem ser um literal único (sem `${}` ou `+`), senão o
  supabase-js não infere o resultado.
- Toda migration nova pede: tipos regenerados, teste pgTAP e o workflow **E2E (dados reais)**
  verde (`e2e/`).
- **Toda tabela nova tem GRANT explícito na mesma migration**, além de RLS e políticas. Projetos
  novos do Supabase **não** concedem privilégios de tabela em `public` para `anon`/`authenticated`
  (o Supabase local concede): sem GRANT, a API responde 403 antes do RLS. Padrão:
  `grant select, insert, update, delete on public.<tabela> to authenticated;` (só o necessário
  quando a tabela for restrita; colunas sensíveis com GRANT de coluna, como em `profiles`).
  **Nada para `anon`.** Sequences novas: `grant usage, select on sequence ... to authenticated`.
  O `npm run check:grants` (CI) falha se faltar o GRANT; exceção só com o comentário
  `-- sem-grant: public.<tabela> — motivo`. O CI e o E2E rodam `supabase/ci/simular-nuvem.sql`
  antes das migrations para reproduzir a nuvem, e `supabase/tests/privileges.test.sql` confere os
  privilégios de cada tabela — ajuste o teste se a tabela nova tiver regra de coluna.
- Erros para o usuário só via `friendlyError()` (`src/lib/errors.ts`); escritas pedem `.select()` e
  passam por `requireAffected()` (o RLS barra UPDATE/DELETE sem erro, com 0 linhas).
- Botões dentro de `<form>` sempre com `type` explícito (`button` ou `submit`).
- Cores só por tokens do tema (`src/index.css`); nada de cor fixa nos componentes.
- Datas sempre no fuso `America/Sao_Paulo` (`src/lib/dates.ts`), o mesmo dos triggers do banco.
- **Edge Functions** (`supabase/functions`, Deno): validar o JWT e conferir a permissão chamando o
  banco **como o próprio usuário** antes de usar a service role. A service role
  (`SUPABASE_SERVICE_ROLE_KEY`, variável padrão das funções) só para o que exige o Auth admin;
  regras de negócio ficam em RPCs do banco. Erros em português no corpo `{ error }`. Código
  compartilhado com o app (sem Deno/React) em `supabase/functions/_shared`. A CI roda
  `deno check`; o E2E sobe o edge-runtime.
- Registre cada fase em `docs/diario-de-bordo.md` e o que ficou em aberto em `docs/pendencias.md`.
