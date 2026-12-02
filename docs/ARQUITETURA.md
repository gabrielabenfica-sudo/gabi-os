# Arquitetura

## Visão geral

Monólito modular em Next.js (App Router). A interface usa Server Components para leitura e
Server Actions para escrita. Toda regra de negócio fica em `src/server/*`, em funções que recebem
o `userId` explicitamente. Assim elas são testáveis sem o framework e a autorização nunca depende
do cliente.

```
src/
  app/
    (auth)/          login, cadastro e ações de autenticação
    (app)/           área autenticada (layout com menu, dashboard, configurações…)
    api/             exportação, anexos, callbacks OAuth, cron, health check
  components/
    ui/              design system (botão, campos, card, diálogo, menus…)
    shell/           menu lateral, filtro de ambiente, paleta de comandos
  lib/               regras puras e testáveis (datas, recorrência, rotina, tarefas do dia,
                     metas, roteiros, conversões Google)
  server/            regras de negócio, autenticação, autorização, auditoria
    integrations/    Google Calendar
prisma/              schema e migrações versionadas
e2e/                 testes Playwright
tests/               setup do banco de teste e fábricas
```

## Ambientes e autorização

- Cada registro de negócio pertence a um `Workspace` (TURBO, PESSOAL ou MENTORIA).
- `WorkspaceMember` define o papel (OWNER, ADMIN, EDITOR, VIEWER) e, para EDITOR/VIEWER, a lista
  explícita de módulos permitidos (tarefas, agenda, anotações, metas, hábitos e roteiros — a chave
  do módulo de roteiros é `content`).
- `requireWorkspaceAccess(userId, workspaceId, { module, write })` é chamado no servidor antes de
  qualquer leitura ou escrita.
- O filtro de ambiente no topo é um cookie validado no servidor contra os ambientes da usuária.
- Equipe (`/configuracoes/equipe`): a dona ou uma administradora convida por link de uso único
  (7 dias; só o SHA-256 do token fica no banco), escolhendo papel e módulos. Colaboradoras
  convidadas não ganham ambientes próprios.
- Rotina (atividades, recorrências, categorias, plano do dia) e revisões são pessoais (pertencem à
  usuária, não a um ambiente; o ambiente da atividade é só uma etiqueta) e nunca são compartilhadas.

## Autenticação e sessões

- Senhas com Argon2id (parâmetros OWASP). Força mínima: 10 caracteres e 2 classes de caractere.
- Sessões no banco: o cookie guarda um token aleatório de 256 bits; o banco guarda só o SHA-256.
  Cookie `httpOnly`, `sameSite=lax`, `secure` em produção. Validade de 30 dias com renovação.
- Bloqueio após 5 tentativas falhas em 15 minutos (por e-mail) e limite por IP.
- Mensagem de erro genérica e verificação de hash mesmo para e-mail inexistente (evita enumeração).
- Trocar a senha encerra as demais sessões. As sessões ativas podem ser revogadas em Configurações.
- O cadastro fecha depois da primeira conta.
- Middleware redireciona para `/login` sem cookie; a validação real ocorre no servidor.
- Server Actions do Next.js verificam a origem (proteção CSRF); cabeçalhos de segurança aplicados
  globalmente (`X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`).

## Rotina, tarefas e roteiros

- Rotina: `RoutineItem` (atividade de um dia, com status PENDING/IN_PROGRESS/DONE/SKIPPED),
  `RoutineRecurrence` (todo dia, dias úteis, dias da semana, semanal, mensal ou a cada N dias,
  com início e fim), `RoutineCategory` e `DayPlan` (prioridades, expediente e revisão do dia).
  As ocorrências são geradas ao abrir um período, com chave única recorrência + dia de origem:
  nunca duplicam nem voltam depois de removidas daquele dia. Status só muda por ação da usuária.
- Tarefas: a repetição (todo dia, dias úteis, toda semana, todo mês, com fim opcional) começa no
  prazo; a tarefa repetida é marcada como feita por dia em `TaskCompletion` e não fica “atrasada”.
- Roteiros (`Script`): título, gancho, texto, formato, status (ideia, pronto, gravado, postado) e
  dia da postagem, que alimenta a aba Postagens da agenda, o Dashboard e as revisões.

## Metas e revisões

- Meta quantitativa (UP: atingir; DOWN com valor inicial: reduzir; DOWN sem valor inicial:
  limite) ou qualitativa (etapas). O progresso e a situação (no ritmo, abaixo do ritmo, limite…)
  são calculados em `src/lib/goals.ts`; o status salvo só muda por ação da usuária.
- Metas automáticas leem os módulos (tarefas concluídas, realização dos hábitos) no período da
  meta. Uma leitura por dia é guardada em `GoalProgress` para o histórico.
- Objetivos são metas com `isObjective`, agrupados por área da vida.
- As revisões mostram os números do período calculados pelos próprios módulos.

## Integrações

- **Google Calendar** (`src/server/integrations/google-calendar.ts`): OAuth 2.0 com `state` em
  cookie httpOnly; tokens AES-256-GCM; renovação automática. Leitura dos calendários marcados e
  ligados a um ambiente, janela de 60 dias para trás e 12 meses para frente (`singleEvents`),
  com exclusão do que sumiu no Google. Escrita imediata das alterações locais nos ambientes
  ligados; falha marca `PENDING_PUSH`/`PENDING_DELETE` e é reenviada na próxima sincronização.
  Séries criadas no app não voltam duplicadas. O status do compromisso é só do app.
- Sincronização: ao abrir a agenda (se passaram 10 min) e pelo agendador. Tudo fica em
  `IntegrationSyncLog` e o último erro aparece em Configurações → Integrações.
- Os testes de integração simulam as respostas das APIs (fetch substituído) no formato
  documentado; a validação contra contas reais depende das credenciais de produção.

## Auditoria e privacidade

- `AuditLog` registra cadastro, login/logout, troca de senha, alterações de perfil e de ambientes,
  exportações, alterações de roteiros e metas (com antes/depois), convites e mudanças de permissão.
- Campos com `password`, `token` ou `secret` no nome nunca entram no log.
- Tokens OAuth ficam criptografados com AES-256-GCM (`src/server/crypto.ts`, chave em `ENCRYPTION_KEY`).
- A exportação JSON inclui todos os dados da usuária e exclui segredos.
