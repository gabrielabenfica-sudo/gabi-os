import type { Prisma } from "@prisma/client";
import { db } from "@/server/db";
import { accessibleWorkspaceIds } from "@/server/workspaces";
import { listOccurrences } from "@/server/calendar";
import { listHabits } from "@/server/habits";
import { listGoals } from "@/server/goals";
import { formatGoalValue, SITUATION_LABEL } from "@/lib/goals";
import { addDaysYmd, dateToYmd, endOfMonthYmd, formatYmdBR, ymdToDate, zonedToUtc } from "@/lib/dates";

/** Números do período mostrados na revisão semanal/mensal (só dados registrados). */

type Item = { label: string; detail?: string; link?: string };
export type DigestSection = { title: string; items: Item[]; empty: string };
export type DigestData = { kind: "WEEKLY" | "MONTHLY"; period: { from: string; to: string }; sections: DigestSection[]; stats?: Record<string, number | null> };

function rangeUtc(from: string, to: string, tz: string) {
  return { start: zonedToUtc(from, "00:00", tz), end: zonedToUtc(addDaysYmd(to, 1), "00:00", tz) };
}

async function periodReview(userId: string, kind: "WEEKLY" | "MONTHLY", from: string, to: string, tz: string): Promise<DigestData> {
  const ids = await accessibleWorkspaceIds(userId, "tasks");
  const { start, end } = rangeUtc(from, to, tz);
  const nextFrom = addDaysYmd(to, 1);
  const nextTo = kind === "WEEKLY" ? addDaysYmd(nextFrom, 6) : endOfMonthYmd(nextFrom);
  const next = rangeUtc(nextFrom, nextTo, tz);
  const base: Prisma.TaskWhereInput = { workspaceId: { in: ids }, deletedAt: null, isTemplate: false };
  const [completed, pending, overdue, events, habits, nextEvents, nextDue] = await Promise.all([
    db.task.findMany({ where: { ...base, status: { isDone: true }, completedAt: { gte: start, lt: end } }, select: { id: true, title: true }, take: 50 }),
    db.task.count({ where: { ...base, archivedAt: null, status: { isDone: false } } }),
    // Tarefa que se repete não conta como prazo vencido
    db.task.count({ where: { ...base, archivedAt: null, repeat: "NONE", status: { isDone: false }, dueDate: { lte: ymdToDate(to) } } }),
    listOccurrences(userId, start, end),
    listHabits(userId, { from, to }, tz),
    listOccurrences(userId, next.start, next.end),
    db.task.findMany({
      where: { ...base, archivedAt: null, status: { isDone: false }, dueDate: { gte: ymdToDate(nextFrom), lte: ymdToDate(nextTo) } },
      select: { id: true, title: true, dueDate: true, priority: true },
      orderBy: [{ priority: "desc" }, { dueDate: "asc" }],
      take: 15,
    }),
  ]);
  const done = events.filter((e) => e.status === "DONE").length;
  const held = events.filter((e) => e.status !== "CANCELLED").length;
  const gestao = await managementReview(userId, from, to, tz);
  const rated = habits.filter((h) => h.stats.rate !== null);
  const habitAvg = rated.length ? Math.round(rated.reduce((s, h) => s + h.stats.rate!, 0) / rated.length) : null;
  return {
    kind,
    period: { from, to },
    stats: { completedTasks: completed.length, pendingTasks: pending, overdueTasks: overdue, events: held, eventsDone: done, habitRate: habitAvg },
    sections: [
      { title: "Tarefas concluídas", empty: "Nenhuma tarefa concluída no período.", items: completed.map((t) => ({ label: t.title, link: `/tarefas?t=${t.id}` })) },
      {
        title: "Pendências",
        empty: "Nenhuma pendência.",
        items: [{ label: `${pending} tarefa(s) pendente(s)`, detail: overdue ? `${overdue} com prazo vencido` : undefined, link: "/tarefas" }],
      },
      {
        title: "Compromissos",
        empty: "Nenhum compromisso no período.",
        items: held ? [{ label: `${held} compromisso(s)`, detail: `${done} marcado(s) como concluído(s)`, link: "/agenda" }] : [],
      },
      {
        title: "Hábitos",
        empty: "Nenhum hábito com registro no período.",
        items: rated.map((h) => ({ label: h.name, detail: `${h.stats.rate}% (${h.stats.done}/${h.stats.expected})`, link: "/rotina?aba=habitos" })),
      },
      ...gestao,
      {
        title: kind === "WEEKLY" ? "Prioridades da próxima semana" : "Prioridades do próximo mês",
        empty: "Nada agendado ainda.",
        items: [
          ...nextDue.map((t) => ({ label: t.title, detail: `Prazo ${formatYmdBR(dateToYmd(t.dueDate!))}`, link: `/tarefas?t=${t.id}` })),
          ...(nextEvents.length ? [{ label: `${nextEvents.filter((e) => e.status !== "CANCELLED").length} compromisso(s) na agenda`, link: "/agenda" }] : []),
        ],
      },
    ],
  };
}

/** Roteiros postados e metas do período (somente com dados registrados). */
async function managementReview(userId: string, from: string, to: string, tz: string): Promise<DigestSection[]> {
  const out: DigestSection[] = [];
  const scriptWs = await accessibleWorkspaceIds(userId, "content");
  if (scriptWs.length) {
    const posted = await db.script.findMany({
      where: { workspaceId: { in: scriptWs }, deletedAt: null, status: "POSTED", postDate: { gte: ymdToDate(from), lte: ymdToDate(to) } },
      select: { id: true, title: true },
      orderBy: { postDate: "asc" },
      take: 30,
    });
    out.push({ title: "Roteiros postados", empty: "Nenhum roteiro postado no período.", items: posted.map((c) => ({ label: c.title, link: `/roteiros?r=${c.id}` })) });
  }
  if ((await accessibleWorkspaceIds(userId, "goals")).length) {
    const goals = await listGoals(userId, { status: "ACTIVE" }, tz);
    out.push({
      title: "Metas",
      empty: "Nenhuma meta ativa.",
      items: goals.map((g) => ({
        label: g.title,
        detail: `${SITUATION_LABEL[g.situation]} · ${g.measure === "QUALITATIVE" ? `${g.progress}% das etapas` : `${formatGoalValue(g.currentValue, g.unit)} de ${formatGoalValue(g.targetValue, g.unit)}`}`,
        link: `/metas?meta=${g.id}`,
      })),
    });
  }
  return out;
}

export const buildWeeklyReview = (userId: string, weekStart: string, tz: string) =>
  periodReview(userId, "WEEKLY", weekStart, addDaysYmd(weekStart, 6), tz);

export const buildMonthlyReview = (userId: string, monthStart: string, tz: string) =>
  periodReview(userId, "MONTHLY", monthStart, endOfMonthYmd(monthStart), tz);
