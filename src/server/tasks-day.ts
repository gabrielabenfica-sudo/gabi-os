import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/server/db";
import { AppError, NotFoundError } from "@/server/errors";
import { accessibleWorkspaceIds, requireWorkspaceAccess } from "@/server/workspaces";
import { expandEvents } from "@/server/calendar";
import { setTaskDone, taskCardInclude, type TaskCard } from "@/server/tasks";
import { addDaysYmd, dateToYmd, eachDayYmd, formatYmdBR, startOfWeekYmd, ymdInTz, ymdToDate, zonedToUtc } from "@/lib/dates";
import {
  completionSet, countTasksPerDay, isRecurringTask, isTaskDoneOn, sortDayTasks, taskOccursOn, type DayTaskLike,
} from "@/lib/task-days";

/**
 * Lista "Dia" de Tarefas: tarefas únicas do dia e as que se repetem, com conclusão
 * por dia para as repetidas (sem mexer no status delas).
 */

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");

export type DayTask = TaskCard & { doneOnDay: boolean };

export type DayAgendaEvent = {
  key: string;
  eventId: string;
  title: string;
  allDay: boolean;
  startTime: string | null;
  endTime: string | null;
  location: string | null;
  calendarName: string | null;
  color: string;
  workspace: { id: string; name: string; color: string };
};

export type TaskDayData = {
  day: string;
  week: string[];
  weekCounts: Record<string, number>;
  tasks: DayTask[];
  undated: TaskCard[];
  /** null quando a usuária não tem acesso à agenda em nenhum ambiente do filtro. */
  agenda: DayAgendaEvent[] | null;
};

function asDayLike(t: TaskCard): DayTaskLike {
  return {
    id: t.id,
    dueDate: t.dueDate ? dateToYmd(t.dueDate) : null,
    repeat: t.repeat,
    repeatUntil: t.repeatUntil ? dateToYmd(t.repeatUntil) : null,
    isDone: t.status.isDone,
    priority: t.priority,
    createdAt: t.createdAt.toISOString(),
  };
}

/** Tarefas que podem cair entre `from` e `to` (únicas com prazo no intervalo e repetições ativas). */
async function tasksInRange(workspaceIds: string[], from: string, to: string) {
  return db.task.findMany({
    where: {
      workspaceId: { in: workspaceIds },
      deletedAt: null,
      archivedAt: null,
      isTemplate: false,
      OR: [
        { repeat: "NONE", dueDate: { gte: ymdToDate(from), lte: ymdToDate(to) } },
        {
          repeat: { not: "NONE" },
          dueDate: { lte: ymdToDate(to) },
          OR: [{ repeatUntil: null }, { repeatUntil: { gte: ymdToDate(from) } }],
        },
      ],
    },
    include: taskCardInclude,
    orderBy: { createdAt: "asc" },
    take: 2000,
  });
}

export async function getTaskDay(userId: string, input: { day: string; workspaceFilter?: string | "all"; tz: string }): Promise<TaskDayData> {
  const day = ymd.parse(input.day);
  const filter = input.workspaceFilter ?? "all";
  const ids = await accessibleWorkspaceIds(userId, "tasks", filter);
  const weekStart = startOfWeekYmd(day);
  const week = eachDayYmd(weekStart, addDaysYmd(weekStart, 6));

  const [candidates, undated, agenda] = await Promise.all([
    tasksInRange(ids, week[0]!, week[6]!),
    db.task.findMany({
      where: { workspaceId: { in: ids }, deletedAt: null, archivedAt: null, isTemplate: false, parentId: null, dueDate: null, status: { isDone: false } },
      include: taskCardInclude,
      orderBy: { createdAt: "asc" },
      take: 200,
    }),
    listDayAgendaEvents(userId, day, input.tz, filter),
  ]);

  const recurringIds = candidates.filter((t) => isRecurringTask(t)).map((t) => t.id);
  const completions = recurringIds.length
    ? await db.taskCompletion.findMany({
        where: { taskId: { in: recurringIds }, date: { gte: ymdToDate(week[0]!), lte: ymdToDate(week[6]!) } },
        select: { taskId: true, date: true },
      })
    : [];
  const done = completionSet(completions.map((c) => ({ taskId: c.taskId, date: dateToYmd(c.date) })));

  const byId = new Map(candidates.map((t) => [t.id, t]));
  const like = candidates.map(asDayLike);
  const ofDay = sortDayTasks(like.filter((t) => taskOccursOn(t, day)), day, done);

  return {
    day,
    week,
    weekCounts: countTasksPerDay(like, week),
    tasks: ofDay.map((t) => ({ ...byId.get(t.id)!, doneOnDay: isTaskDoneOn(t, day, done) })),
    undated,
    agenda,
  };
}

/**
 * Marca (ou desmarca) a tarefa como feita no dia. Repetida: registro do dia, status intacto.
 * Única: muda o status para a coluna de concluídas (ou reabre).
 */
export async function setTaskDoneOnDay(userId: string, taskId: string, dayInput: string, done: boolean, tz?: string) {
  const day = ymd.parse(dayInput);
  const task = await db.task.findFirst({ where: { id: taskId, deletedAt: null } });
  if (!task) throw new NotFoundError("Tarefa");
  await requireWorkspaceAccess(userId, task.workspaceId, { module: "tasks", write: true });

  if (!isRecurringTask(task)) {
    const updated = await setTaskDone(userId, taskId, done, tz);
    return { recurring: false, done: updated.status.isDone };
  }

  const like = { dueDate: task.dueDate ? dateToYmd(task.dueDate) : null, repeat: task.repeat, repeatUntil: task.repeatUntil ? dateToYmd(task.repeatUntil) : null };
  if (!taskOccursOn(like, day)) throw new AppError("Esta tarefa não acontece neste dia.");

  const date = ymdToDate(day);
  await db.$transaction(async (tx) => {
    const existing = await tx.taskCompletion.findUnique({ where: { taskId_date: { taskId, date } } });
    if (done && !existing) {
      await tx.taskCompletion.create({ data: { taskId, date, userId } });
      await tx.taskHistory.create({ data: { taskId, field: "completion", toValue: `Feita em ${formatYmdBR(day)}` } });
    } else if (!done && existing) {
      await tx.taskCompletion.delete({ where: { id: existing.id } });
      await tx.taskHistory.create({ data: { taskId, field: "completion", toValue: `Desmarcada em ${formatYmdBR(day)}` } });
    }
  });
  return { recurring: true, done };
}

const hmIn = (d: Date, tz: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);

/**
 * Compromissos da Google Agenda (sincronizados) no dia, só para leitura.
 * Ficam de fora os compromissos ligados a uma tarefa (o espelho de "Colocar na agenda").
 */
export async function listDayAgendaEvents(userId: string, dayInput: string, tz: string, workspaceFilter: string | "all" = "all"): Promise<DayAgendaEvent[] | null> {
  const day = ymd.parse(dayInput);
  const ids = await accessibleWorkspaceIds(userId, "calendar", workspaceFilter);
  if (!ids.length) return null;
  // Janela folgada; o recorte exato é feito depois (dia inteiro em UTC, com horário no fuso)
  const wideFrom = ymdToDate(addDaysYmd(day, -1));
  const wideTo = ymdToDate(addDaysYmd(day, 2));
  const where: Prisma.CalendarEventWhereInput = {
    workspaceId: { in: ids },
    deletedAt: null,
    externalCalendarId: { not: null },
    taskId: null,
    status: { not: "CANCELLED" },
    OR: [
      { rrule: null, start: { lt: wideTo }, end: { gt: wideFrom } },
      { rrule: { not: null }, start: { lt: wideTo } },
    ],
  };
  const events = await db.calendarEvent.findMany({
    where,
    include: {
      workspace: { select: { id: true, name: true, color: true } },
      externalCalendar: { select: { name: true, color: true } },
    },
  });
  if (!events.length) return [];
  const byId = new Map(events.map((e) => [e.id, e]));
  const timedFrom = zonedToUtc(day, "00:00", tz);
  const timedTo = zonedToUtc(addDaysYmd(day, 1), "00:00", tz);
  const allDayFrom = ymdToDate(day);
  const allDayTo = ymdToDate(addDaysYmd(day, 1));
  const occurrences = [
    ...expandEvents(events.filter((e) => e.allDay), allDayFrom, allDayTo),
    ...expandEvents(events.filter((e) => !e.allDay), timedFrom, timedTo),
  ];
  return occurrences
    .map((o) => {
      const e = byId.get(o.eventId)!;
      return {
        key: o.key,
        eventId: o.eventId,
        title: o.title,
        allDay: o.allDay,
        startTime: o.allDay ? null : ymdInTz(o.start, tz) === day ? hmIn(o.start, tz) : "00:00",
        endTime: o.allDay ? null : ymdInTz(o.end, tz) === day ? hmIn(o.end, tz) : "23:59",
        location: o.location,
        calendarName: e.externalCalendar?.name ?? null,
        color: e.externalCalendar?.color ?? o.workspace.color,
        workspace: o.workspace,
      };
    })
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || (a.startTime ?? "").localeCompare(b.startTime ?? ""));
}
