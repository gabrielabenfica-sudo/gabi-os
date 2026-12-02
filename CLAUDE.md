# Gabi OS — guia para o Claude Code

App web de gestão pessoal e profissional da Gabriela, em português (pt-BR), moeda BRL e fuso
America/Sao_Paulo. Tem três ambientes (workspaces): **Trabalho TURBO**, **Pessoal Gabriela** e
**Trabalho Mentoria**. Segue o desenho do app do Gabi OS feito no Base44 (menu: Dashboard, Rotina,
Agenda, Tarefas, Roteiros, Anotações, Metas, Objetivos, Revisões), com os recursos a mais que este
repositório já tinha nessas telas. Antes de mudar algo grande, leia `README.md` e `docs/ARQUITETURA.md`.

## Regras do projeto (combinadas com a usuária)

- Nada de protótipo, tela decorativa ou dado fictício: todo número vem de registros reais.
- Não afirmar que uma integração funciona sem testá-la de verdade.
- Toda interface, mensagem de erro e comentário em português do Brasil.
- Só considerar uma tarefa concluída depois de implementada **e** testada (CI verde).
- Finanças, CRM, Mentorados, Conteúdo, MAAS, Relatórios e Notificações foram removidos a pedido da usuária.

## Stack

Next.js 15 (App Router, Server Components + Server Actions) · React 19 · TypeScript · Tailwind 4 ·
componentes no estilo shadcn sobre Radix · Prisma 6 + PostgreSQL 16 · Zod · Argon2id · Vitest ·
Playwright · dnd-kit · FullCalendar · TipTap · rrule · Recharts · sonner · cmdk.

## Onde fica cada coisa

- `src/server/*` — regras de negócio. Funções recebem `userId` explícito e chamam
  `requireWorkspaceAccess(userId, workspaceId, { module, write })` antes de ler/gravar.
  Módulos de permissão: tasks, calendar, notes, goals, habits, content (= Roteiros).
  - `tasks.ts` + `tasks-day.ts` (visão Dia, repetição e conclusão por dia), `calendar.ts`, `notes.ts`,
    `habits.ts`, `routine.ts` (atividades, recorrências, categorias, plano do dia), `scripts.ts`
    (roteiros), `goals.ts`, `reviews.ts` + `review-digest.ts`, `dashboard.ts`, `team.ts`
  - `integrations/` (Google Calendar — testado só com respostas simuladas)
- `src/lib/*` — funções puras e testáveis (datas, recorrência, rotina, tarefas do dia, metas, roteiros).
- `src/app/(app)/<módulo>/` — páginas (`page.tsx` servidor) + `*-client.tsx` + `actions.ts`.
  Ações usam `run()` de `src/server/errors.ts` e retornam `{ ok, data, message } | { ok: false, error }`
  (o campo é **`data`**, não `value`).
- `src/components/ui/*` — design system. Em Server Components use `EmptyState` de
  `@/components/ui/empty-state` (o de `misc.tsx` é client e quebra ao receber ícone do servidor).
- `prisma/schema.prisma` e `prisma/migrations/` · `e2e/*.spec.ts` · `tests/` (fábricas e setup do banco).

## Regras (não quebrar)

- Datas sem hora em `@db.Date` (meia-noite UTC); use os helpers de `src/lib/dates.ts`
  (`ymdToDate`, `dateToYmd`, `zonedToUtc`, `todayYmd`, `formatYmdBR`…).
- Status (de atividade da rotina, compromisso, meta, roteiro etc.) só muda por ação da usuária, nunca sozinho.
- Recorrências da rotina geram uma ocorrência por dia, sem duplicar e sem recriar a que foi removida
  daquele dia. Tarefa que se repete é marcada como feita dia a dia (`TaskCompletion`), sem mudar o status.

## Comandos

```bash
npm ci
npx prisma migrate dev --name <nome>   # nova migração (local, com Postgres rodando)
npm run dev
npm run typecheck
npm run test:unit
DATABASE_URL=postgresql://…/gabi_test npm run test:integration   # banco descartável
npm run build && npm run test:e2e
```

Sem Postgres local: `docker run -d --name gabi-db -e POSTGRES_USER=gabi -e POSTGRES_PASSWORD=gabi -e POSTGRES_DB=gabi -p 5432:5432 postgres:16`.

O GitHub Actions (`.github/workflows/ci.yml`) roda tudo a cada push em `main` e confere se o
schema e as migrações estão sincronizados. O workflow **Manutenção** gera migração e lockfile
quando não há como rodar o npm localmente.

## Testes E2E

- Rodam em série, com a conta `gabriela@exemplo.com` / `SenhaForte#2026` criada em `foundation.spec.ts`.
- Use seletores com escopo (`page.getByRole("dialog")`) e `exact: true` quando o rótulo se repete.
- Nunca `.catch(() => null)` em ações do Playwright: isso esconde erro de seletor.

## Publicação

- **Render** (serviço `gabi-os`, plano free, região Virginia): https://gabi-os.onrender.com.
  Publica sozinho a cada push em `main`. O build roda `prisma migrate deploy` (usa `DIRECT_URL`) e `next build`.
- **Neon** (projeto `gabi-os`, aws-us-east-1): banco de produção.
- Variáveis no Render: `DATABASE_URL` (pooler), `DIRECT_URL`, `ENCRYPTION_KEY`, `APP_URL`,
  `CRON_SECRET`, `ALLOW_REGISTRATION=false`, `NODE_VERSION=22`. Nunca commitar segredos.
- Plano free dorme após 15 min sem uso (primeira abertura ~50 s).
- Agendador (sincroniza o Google Calendar): `.github/workflows/cron.yml` chama `GET /api/cron/notifications` com
  `Authorization: Bearer $CRON_SECRET` a cada 15 min (06:00–23:45 de Brasília). Exige o segredo
  `CRON_SECRET` no GitHub (mesmo valor do Render); a URL vem da variável `APP_URL` do repositório
  (padrão: a do Render). O GitHub desativa agendamentos após 60 dias sem commits no repositório.

## Commits

Mensagens em português, no formato `tipo(escopo): descrição` (feat, fix, test, docs, chore).
