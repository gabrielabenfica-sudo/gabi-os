# Gabi OS — Central de Gestão

Aplicativo web de gestão pessoal e profissional, com três ambientes (**Trabalho TURBO**,
**Pessoal** e **Trabalho Mentoria**). Desde dezembro de 2026 segue o mesmo desenho do app do
Gabi OS feito no Base44: Dashboard, Rotina (com Hábitos), Agenda (com Postagens), Tarefas,
Roteiros, Anotações, Metas, Objetivos e Revisões. Os módulos de Finanças, Remuneração TURBO,
Financeiro Mentoria, Resultados, CRM, Mentorados, Conteúdo, MAAS, Relatórios, Notificações e a
integração com o Instagram foram removidos (os conteúdos já cadastrados viraram roteiros).

## Situação atual

| Módulo | Status |
|--------|--------|
| Fundação: autenticação, sessões, ambientes, configurações, equipe, exportação | ✅ Testado no CI |
| Dashboard, Rotina (com Hábitos), Agenda (com Postagens), Tarefas, Roteiros, Anotações | ✅ Testado no CI |
| Metas, Objetivos e Revisões | ✅ Testado no CI |
| Google Calendar | ✅ Testado com respostas simuladas (ver abaixo) |

Nenhuma tela é decorativa: todos os números vêm de registros reais.

## Stack

Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · componentes no padrão shadcn/ui
(Radix) · PostgreSQL 16 · Prisma 6 · Argon2id · Zod · Vitest · Playwright · GitHub Actions.

Detalhes e decisões em [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md).

## Rodar localmente

Pré-requisitos: Node.js 22 e PostgreSQL 16 (ou Docker).

```bash
# 1. Banco (via Docker, se não tiver Postgres instalado)
docker run -d --name gabi-db -e POSTGRES_USER=gabi -e POSTGRES_PASSWORD=gabi \
  -e POSTGRES_DB=gabi -p 5432:5432 postgres:16

# 2. Configuração
cp .env.example .env        # ajuste DATABASE_URL e gere ENCRYPTION_KEY

# 3. Dependências e banco
npm ci
npx prisma migrate deploy

# 4. Executar
npm run dev                 # http://localhost:3000
```

No primeiro acesso, clique em **Criar conta**. A primeira conta é a administradora e recebe os três
ambientes já configurados. Depois disso o cadastro fica fechado (a não ser que `ALLOW_REGISTRATION=true`).

## Variáveis de ambiente

| Variável | Obrigatória | Descrição |
|----------|-------------|-----------|
| `DATABASE_URL` | Sim | Conexão PostgreSQL |
| `ENCRYPTION_KEY` | Sim em produção | 32 bytes em base64 para criptografar tokens de integração. Gere com `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |
| `APP_URL` | Sim em produção | URL pública (callbacks OAuth) |
| `ALLOW_REGISTRATION` | Não | `true` libera novos cadastros após a primeira conta |
| `CRON_SECRET` | Não | Ativa o agendador `/api/cron/notifications` (o caminho antigo foi mantido), que mantém a agenda do Google sincronizada. O workflow **Agendador** (`.github/workflows/cron.yml`) chama a rota a cada 15 min das 6h às 23h45 (Brasília) usando o segredo `CRON_SECRET` do repositório. Sem ele, a agenda sincroniza quando você a abre |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Não | Google Calendar. No Google Cloud: ative a Calendar API e crie um ID do cliente OAuth (aplicativo da Web) com redirecionamento `APP_URL/api/integrations/google/callback` |

Sem essas variáveis, a tela **Configurações → Integrações** mostra o que falta configurar; o resto do app funciona normalmente.

## Testes

```bash
npm run typecheck
npm run test:unit
DATABASE_URL=postgresql://…/gabi_test npm run test:integration   # usa um banco DESCARTÁVEL (é limpo a cada teste)
npm run build && npm run test:e2e                                 # sobe o app e testa no Chromium
```

O GitHub Actions roda tudo isso a cada push em `main`, com um Postgres próprio, e também verifica se
`schema.prisma` e as migrações estão sincronizados.

## Publicação

Em produção: **https://gabi-os.onrender.com** (Render, plano gratuito) com banco no **Neon**.
Cada push em `main` publica sozinho; o build aplica as migrações antes de compilar.

Para publicar em outro lugar: crie um Postgres (Neon, Supabase…), defina `DATABASE_URL`,
`ENCRYPTION_KEY` e `APP_URL`, e use o build `npx prisma migrate deploy && npm run build` e o
comando `npm start`. No plano gratuito do Render o app dorme após 15 minutos sem uso (a primeira
abertura leva cerca de 50 segundos).

## Módulos

- **Dashboard**: hoje, semana, mês ou período personalizado; indicadores (rotina de hoje, compromissos, tarefas, postagens, hábitos); cartões reordenáveis e ocultáveis (rotina do dia, próximo compromisso, prioridades, atrasadas, hábitos, metas, próximas postagens, gráfico de concluídas); criação rápida; busca global com Ctrl+K.
- **Rotina** (`/rotina`): painel do dia (progresso, concluídas/pendentes, próxima atividade, consistência da semana) e abas Hoje, Semana (arrastar muda o dia), Mês, Hábitos e Indicadores. Atividades com horário, status (pendente, em andamento, concluída, ignorada), prioridade, categoria, ambiente, tarefa e projeto; aviso de conflito de horário; duplicar, transferir para outro dia, copiar outro dia; plano do dia (3 prioridades, expediente, horários livres, tarefas extraordinárias) e revisão do fim do dia; impressão/PDF. Recorrências (todo dia, dias úteis, dias da semana, a cada N semanas/meses/dias, com início e fim): cada dia ganha a própria ocorrência, gerada quando o período é aberto (até 62 dias à frente e recuperando os últimos 31), sem duplicar nem recriar a que foi excluída daquele dia. Status nunca muda sozinho.
- **Hábitos** (aba da Rotina; `/habitos` redireciona): frequência diária, dias específicos ou X vezes por semana; marcação dos últimos 7 dias, calendário do período, percentual e sequência. Dia não marcado reduz o percentual, mas não vira pendência.
- **Agenda** (`/agenda`): dia, semana, mês, lista e linha do tempo; os três ambientes juntos ou filtrados. Antes de salvar, verifica sobreposição com todos os ambientes (eventos "livres", de dia inteiro e cancelados não bloqueiam); você escolhe outro horário ou confirma. Arrastar para reagendar também verifica. Status nunca muda sozinho. Aba **Postagens**: os roteiros no dia em que cada vídeo vai ao ar, em grade do mês, com os roteiros sem dia à parte.
- **Tarefas** (`/tarefas`): visão **Dia** (padrão, como no Base44): lista do dia com a faixa da semana, tarefa única ou que se repete (todo dia, dias úteis, toda semana, todo mês, com fim opcional) — a repetida é marcada como feita dia a dia, sem mudar o status —, tarefas sem dia e os compromissos do Google do dia; opção de colocar a tarefa na agenda. Também: Kanban com arrastar e soltar, lista, calendário, linha do tempo, agrupamento por responsável e por projeto; checklist, subtarefas, comentários, etiquetas, links, arquivos, tempo estimado e registrado, histórico, recorrência, modelos, duplicar e arquivar. Colunas personalizáveis por ambiente. Atraso é calculado pelo prazo e pelo status, nunca para concluídas.
- **Roteiros** (`/roteiros`): título, gancho, roteiro, formato (Reels, carrossel, stories, post, vídeo longo), status (ideia, roteiro pronto, gravado, postado), ambiente e dia da postagem. Exporta vários roteiros em um PDF, na ordem escolhida.
- **Anotações** (`/anotacoes`): cadernos por ambiente e subcadernos, editor com títulos, listas, checklists, tabelas, links e imagens, salvamento automático com proteção contra sobrescrever versão mais nova, favoritos, busca no conteúdo, lixeira, vínculos com tarefas/compromissos/projetos e anexos.
- **Metas** (`/metas`): quantitativas (aumentar ou reduzir; sem valor inicial, “reduzir” funciona como limite) ou qualitativas (por etapas), com horizonte mensal, trimestral, anual ou personalizado, ritmo esperado × realizado e histórico em gráfico. Cálculo automático com dados reais: tarefas concluídas e realização dos hábitos.
- **Objetivos** (`/objetivos`): objetivos pessoais de longo prazo, agrupados por área da vida, com as mesmas regras de progresso das metas.
- **Revisões** (`/revisoes`): semanal e mensal, com os números do período (tarefas, agenda, hábitos, roteiros postados, metas) e a reflexão (vitórias, desafios, aprendizados, prioridades e nota).
- **Google Calendar** (Configurações → Integrações): conecta uma ou mais contas, escolhe quais calendários sincronizar e em qual ambiente cada um entra. Traz eventos (60 dias para trás, 12 meses para frente) e envia ao Google o que é criado, alterado ou excluído no app nos ambientes ligados. Falhas ficam pendentes e são reenviadas.
- **Equipe** (Configurações → Equipe): convite por link de uso único (7 dias) com papel (administradora, editora, leitora) e módulos liberados. Remoção encerra o acesso na hora.

> **Sobre os testes do Google Calendar:** os testes automáticos verificam toda a lógica do app (mapeamento, renovação de token, envio, pendências) com respostas simuladas no formato da documentação da API. A primeira conexão com uma conta real só pode ser feita depois de configurar as credenciais acima.

## Manutenção

O workflow **Manutenção** (aba *Actions*) atualiza o `package-lock.json` e cria novas migrações a partir
do `schema.prisma`, fazendo commit automaticamente.
