import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/server/db";
import { AppError, NotFoundError } from "@/server/errors";
import { accessibleWorkspaceIds, requireWorkspaceAccess } from "@/server/workspaces";
import { listOccurrences } from "@/server/calendar";
import { listTasks } from "@/server/tasks";
import { listScripts } from "@/server/scripts";
import { listHabits } from "@/server/habits";
import { addDaysYmd, addMonthsYm, dateToYmd, eachDayYmd, endOfMonthYmd, startOfMonthYmd, startOfWeekYmd, ymdToDate, zonedToUtc } from "@/lib/dates";
import {
  CATEGORY_ICON_NAMES, daySummary, defaultPosition, isVisible, missingOccurrences, monthlySeries, nextActivity, occursOn, periodStats, routineKey, sortDay,
  sortRoutine, statsByCategory, SUGGESTED_CATEGORIES, toMinutes, weekConsistency, weeklySeries, type FrequencyKey, type RecurrenceRule, type RoutineStatusKey,
} from "@/lib/routine";

/**
 * Rotina: atividades do dia, recorrências, categorias e plano do dia. É pessoal de
 * cada usuária; o ambiente é só uma etiqueta, por isso não depende das permissões
 * de módulo — mas a usuária precisa ser membro do ambiente escolhido.
 *
 * O status de uma atividade só muda por ação da usuária, nunca sozinho.
 */

/** Até quantos dias à frente as ocorrências recorrentes são gravadas. */
export const HORIZON_DAYS = 62;
/** Quantos dias para trás a rotina recupera ocorrências que ainda não foram geradas. */
export const RETRO_DAYS = 31;

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido.");
const optId = z.string().nullable().optional();
const priority = z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]);
const status = z.enum(["PENDING", "IN_PROGRESS", "DONE", "SKIPPED"]);
const frequency = z.enum(["DAILY", "WEEKDAYS", "DAYS_OF_WEEK", "WEEKLY", "MONTHLY", "INTERVAL"]);

const activityFields = {
  title: z.string().trim().min(1, "Informe a atividade.").max(200),
  startTime: hhmm.nullable().optional(),
  endTime: hhmm.nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  workspaceId: optId,
  categoryId: optId,
  taskId: optId,
  priority: priority.default("MEDIUM"),
  project: z.string().trim().max(120).nullable().optional(),
};

function checkTimes<T extends { startTime?: string | null; endTime?: string | null }>(v: T, ctx: z.RefinementCtx) {
  if (v.endTime && !v.startTime) ctx.addIssue({ code: "custom", message: "Informe o horário de início.", path: ["startTime"] });
  if (v.startTime && v.endTime && toMinutes(v.endTime) <= toMinutes(v.startTime)) {
    ctx.addIssue({ code: "custom", message: "O término precisa ser depois do início.", path: ["endTime"] });
  }
}

export const routineItemSchema = z
  .object({ date: ymd, ...activityFields, status: status.optional(), isExtra: z.boolean().optional() })
  .superRefine(checkTimes);
export type RoutineItemInput = z.input<typeof routineItemSchema>;

export const recurrenceSchema = z
  .object({
    ...activityFields,
    frequency,
    weekdays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
    dayOfMonth: z.number().int().min(1, "Dia entre 1 e 31.").max(31, "Dia entre 1 e 31.").nullable().optional(),
    interval: z.number().int().min(1, "Use um número entre 1 e 365.").max(365, "Use um número entre 1 e 365.").default(1),
    startDate: ymd,
    endDate: ymd.nullable().optional(),
  })
  .superRefine((v, ctx) => {
    checkTimes(v, ctx);
    if (v.frequency === "DAYS_OF_WEEK" && !v.weekdays.length) ctx.addIssue({ code: "custom", message: "Escolha pelo menos um dia da semana.", path: ["weekdays"] });
    if (v.endDate && v.endDate < v.startDate) ctx.addIssue({ code: "custom", message: "O fim da repetição precisa ser depois do início.", path: ["endDate"] });
  });
export type RecurrenceInput = z.input<typeof recurrenceSchema>;

export const categorySchema = z.object({
  name: z.string().trim().min(1, "Informe o nome.").max(60),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida.").default("#A66F7C"),
  icon: z.enum(CATEGORY_ICON_NAMES as [string, ...string[]]).default("Circle"),
  position: z.number().int().min(0).max(999).optional(),
});
export type CategoryInput = z.input<typeof categorySchema>;

export const dayPlanSchema = z
  .object({
    priorities: z.array(z.string().trim().max(200)).max(3, "No máximo 3 prioridades.").default([]),
    dayStart: hhmm.default("06:00"),
    dayEnd: hhmm.default("22:00"),
    notes: z.string().trim().max(4000).nullable().optional(),
  })
  .refine((v) => toMinutes(v.dayEnd) > toMinutes(v.dayStart), { message: "O fim do expediente precisa ser depois do início.", path: ["dayEnd"] });
export type DayPlanInput = z.input<typeof dayPlanSchema>;

export const dayReviewSchema = z.object({
  achievement: z.string().trim().max(2000).nullable().optional(),
  tomorrowPriority: z.string().trim().max(200).nullable().optional(),
  reviewNotes: z.string().trim().max(4000).nullable().optional(),
  carryToTomorrow: z.boolean().default(true),
});
export type DayReviewInput = z.input<typeof dayReviewSchema>;

// ═══════════════════════════════════════════════════════════════
// Apoio
// ═══════════════════════════════════════════════════════════════

const itemInclude = {
  workspace: { select: { id: true, name: true, color: true } },
  category: { select: { id: true, name: true, color: true, icon: true } },
  task: { select: { id: true, title: true } },
} as const;

type ItemRow = Prisma.RoutineItemGetPayload<{ include: typeof itemInclude }>;

/** Converte as datas do banco em "YYYY-MM-DD" para a interface. */
function toView(i: ItemRow) {
  return {
    id: i.id,
    date: dateToYmd(i.date),
    originDate: i.originDate ? dateToYmd(i.originDate) : null,
    movedTo: i.movedTo ? dateToYmd(i.movedTo) : null,
    title: i.title,
    startTime: i.startTime,
    endTime: i.endTime,
    notes: i.notes,
    status: i.status as RoutineStatusKey,
    priority: i.priority,
    project: i.project,
    isExtra: i.isExtra,
    removed: i.removed,
    recurrenceId: i.recurrenceId,
    position: i.position,
    completedAt: i.completedAt,
    workspaceId: i.workspaceId,
    categoryId: i.categoryId,
    taskId: i.taskId,
    workspace: i.workspace,
    category: i.category,
    task: i.task,
  };
}
export type RoutineItemView = ReturnType<typeof toView>;

async function assertRefs(userId: string, d: { workspaceId?: string | null; categoryId?: string | null; taskId?: string | null }) {
  if (d.workspaceId) await requireWorkspaceAccess(userId, d.workspaceId);
  if (d.categoryId && !(await db.routineCategory.findFirst({ where: { id: d.categoryId, userId }, select: { id: true } }))) throw new NotFoundError("Categoria");
  if (d.taskId) {
    const task = await db.task.findFirst({ where: { id: d.taskId, deletedAt: null }, select: { workspaceId: true } });
    if (!task) throw new NotFoundError("Tarefa");
    await requireWorkspaceAccess(userId, task.workspaceId, { module: "tasks" });
  }
}

const activityData = (d: z.output<typeof routineItemSchema> | z.output<typeof recurrenceSchema>) => ({
  title: d.title,
  startTime: d.startTime || null,
  endTime: d.startTime ? d.endTime || null : null,
  notes: d.notes || null,
  workspaceId: d.workspaceId || null,
  categoryId: d.categoryId || null,
  taskId: d.taskId || null,
  priority: d.priority,
  project: d.project || null,
});

const statusPatch = (s: RoutineStatusKey) => ({ status: s, completedAt: s === "DONE" ? new Date() : null });

// ═══════════════════════════════════════════════════════════════
// Ocorrências das recorrências (geradas quando o dia é lido)
// ═══════════════════════════════════════════════════════════════

type RecurrenceRow = Prisma.RoutineRecurrenceGetPayload<object>;

const toRule = (r: RecurrenceRow): RecurrenceRule & { id: string; title: string; startTime: string | null } => ({
  id: r.id,
  title: r.title,
  startTime: r.startTime,
  active: r.active,
  frequency: r.frequency as FrequencyKey,
  weekdays: r.weekdays,
  dayOfMonth: r.dayOfMonth,
  interval: r.interval,
  startDate: dateToYmd(r.startDate),
  endDate: r.endDate ? dateToYmd(r.endDate) : null,
});

/**
 * Garante que cada recorrência ativa tenha sua ocorrência gravada nos dias das faixas
 * (até HORIZON_DAYS à frente de hoje). Idempotente: nunca duplica nem recria uma
 * ocorrência que a usuária removeu daquele dia (chave única recorrência + dia de origem).
 * Devolve quantas ocorrências foram criadas.
 */
export async function ensureOccurrences(userId: string, ranges: [string, string][], today: string): Promise<number> {
  const limit = addDaysYmd(ymd.parse(today), HORIZON_DAYS);
  const days = new Set<string>();
  for (const [from, to] of ranges) {
    const end = to < limit ? to : limit;
    if (ymd.parse(from) <= end) for (const d of eachDayYmd(from, end)) days.add(d);
  }
  if (!days.size) return 0;
  const recurrences = await db.routineRecurrence.findMany({ where: { userId, active: true } });
  if (!recurrences.length) return 0;
  const sorted = [...days].sort();
  const from = ymdToDate(sorted[0]!), to = ymdToDate(sorted[sorted.length - 1]!);
  const existing = await db.routineItem.findMany({
    where: { userId, OR: [{ date: { gte: from, lte: to } }, { originDate: { gte: from, lte: to } }] },
    select: { recurrenceId: true, originDate: true, date: true, title: true, startTime: true, removed: true },
  });
  const missing = missingOccurrences(
    recurrences.map(toRule),
    existing.map((e) => ({ ...e, date: dateToYmd(e.date), originDate: e.originDate ? dateToYmd(e.originDate) : null })),
    sorted,
  );
  if (!missing.length) return 0;
  const byId = new Map(recurrences.map((r) => [r.id, r]));
  const r = await db.routineItem.createMany({
    data: missing.map(({ recurrence, date }) => {
      const m = byId.get(recurrence.id)!;
      return {
        userId,
        date: ymdToDate(date),
        originDate: ymdToDate(date),
        recurrenceId: m.id,
        title: m.title,
        startTime: m.startTime,
        endTime: m.endTime,
        notes: m.notes,
        workspaceId: m.workspaceId,
        categoryId: m.categoryId,
        taskId: m.taskId,
        priority: m.priority,
        project: m.project,
        position: defaultPosition(m.startTime),
      };
    }),
    // Outra requisição pode ter gerado ao mesmo tempo: a chave única impede a duplicata
    skipDuplicates: true,
  });
  return r.count;
}

/** Faixas usadas pela tela: dias recentes (recuperação), a semana de hoje e o que está sendo visto. */
export function defaultRanges(today: string, extra: [string, string][] = []): [string, string][] {
  const week = startOfWeekYmd(today);
  return [[addDaysYmd(today, -RETRO_DAYS), today], [week, addDaysYmd(week, 6)], ...extra];
}

// ═══════════════════════════════════════════════════════════════
// Atividades
// ═══════════════════════════════════════════════════════════════

/** Todas as atividades com data no intervalo (inclui removidas e transferidas; a tela filtra). */
export async function listRoutineRange(userId: string, from: string, to: string): Promise<RoutineItemView[]> {
  const items = await db.routineItem.findMany({
    where: { userId, date: { gte: ymdToDate(ymd.parse(from)), lte: ymdToDate(ymd.parse(to)) } },
    include: itemInclude,
    orderBy: [{ date: "asc" }, { position: "asc" }, { createdAt: "asc" }],
  });
  return sortDay(items.map(toView)).sort((a, b) => a.date.localeCompare(b.date));
}

/** Atividades visíveis de um dia, na ordem do dia. */
export async function listRoutineDay(userId: string, date: string) {
  return (await listRoutineRange(userId, date, date)).filter(isVisible);
}

async function ownItem(userId: string, id: string) {
  const item = await db.routineItem.findFirst({ where: { id, userId } });
  if (!item) throw new NotFoundError("Atividade da rotina");
  return item;
}

export async function createRoutineItem(userId: string, input: RoutineItemInput) {
  const d = routineItemSchema.parse(input);
  await assertRefs(userId, d);
  const st = d.status ?? "PENDING";
  const item = await db.routineItem.create({
    data: { userId, date: ymdToDate(d.date), ...activityData(d), isExtra: d.isExtra ?? false, position: defaultPosition(d.startTime), ...statusPatch(st) },
    include: itemInclude,
  });
  return toView(item);
}

export async function updateRoutineItem(userId: string, id: string, input: RoutineItemInput) {
  const before = await ownItem(userId, id);
  const d = routineItemSchema.parse(input);
  await assertRefs(userId, d);
  const data: Prisma.RoutineItemUncheckedUpdateInput = { date: ymdToDate(d.date), ...activityData(d) };
  if (d.isExtra !== undefined) data.isExtra = d.isExtra;
  if ((d.startTime || null) !== before.startTime) data.position = defaultPosition(d.startTime);
  if (d.status && d.status !== before.status) Object.assign(data, statusPatch(d.status));
  return toView(await db.routineItem.update({ where: { id }, data, include: itemInclude }));
}

export async function setRoutineItemStatus(userId: string, id: string, newStatus: RoutineStatusKey) {
  const item = await ownItem(userId, id);
  const s = status.parse(newStatus);
  if (item.status === s) return item;
  return db.routineItem.update({ where: { id }, data: statusPatch(s) });
}

/** Excluir: avulsa é apagada; ocorrência recorrente só sai deste dia (e não volta). */
export async function deleteRoutineItem(userId: string, id: string): Promise<"deleted" | "removed"> {
  const item = await ownItem(userId, id);
  if (item.recurrenceId) {
    await db.routineItem.update({ where: { id }, data: { removed: true } });
    return "removed";
  }
  await db.routineItem.delete({ where: { id } });
  return "deleted";
}

export async function duplicateRoutineItem(userId: string, id: string) {
  const i = await ownItem(userId, id);
  const copy = await db.routineItem.create({
    data: {
      userId, date: i.date, title: `${i.title} (cópia)`.slice(0, 200), startTime: i.startTime, endTime: i.endTime, notes: i.notes, workspaceId: i.workspaceId,
      categoryId: i.categoryId, taskId: i.taskId, priority: i.priority, project: i.project, isExtra: i.isExtra, position: i.position + 0.5,
    },
    include: itemInclude,
  });
  return toView(copy);
}

/** Muda o dia (arrastar na semana) e/ou a posição (arrastar no dia). O dia de origem não muda. */
export async function moveRoutineItem(userId: string, id: string, patch: { date?: string; position?: number }) {
  await ownItem(userId, id);
  const data: Prisma.RoutineItemUncheckedUpdateInput = {};
  if (patch.date) data.date = ymdToDate(ymd.parse(patch.date));
  if (patch.position != null) data.position = z.number().finite().parse(patch.position);
  if (!Object.keys(data).length) return null;
  return db.routineItem.update({ where: { id }, data });
}

/**
 * Transfere pendentes para outro dia: cria a atividade no destino e marca a original
 * como transferida (ela sai do dia, mas o histórico fica). Devolve quantas foram.
 */
export async function transferRoutineItems(userId: string, ids: string[], toDate: string) {
  const to = ymd.parse(toDate);
  const items = await db.routineItem.findMany({ where: { userId, id: { in: ids }, removed: false, movedTo: null } });
  if (!items.length) throw new AppError("Escolha pelo menos uma atividade para transferir.");
  if (items.some((i) => dateToYmd(i.date) === to)) throw new AppError("Escolha um dia diferente para transferir.");
  if (items.some((i) => i.status === "DONE" || i.status === "SKIPPED")) throw new AppError("Só atividades pendentes ou em andamento podem ser transferidas.");
  await db.$transaction(async (tx) => {
    for (const i of items) {
      await tx.routineItem.create({
        data: {
          userId, date: ymdToDate(to), title: i.title, startTime: i.startTime, endTime: i.endTime, notes: i.notes, workspaceId: i.workspaceId,
          categoryId: i.categoryId, taskId: i.taskId, priority: i.priority, project: i.project, isExtra: i.isExtra, position: i.position,
        },
      });
      await tx.routineItem.update({ where: { id: i.id }, data: { movedTo: ymdToDate(to) } });
    }
  });
  return items.length;
}

/** Recomeça o dia: apaga as avulsas e tira as recorrentes só deste dia. */
export async function clearRoutineDay(userId: string, date: string) {
  const day = ymdToDate(ymd.parse(date));
  const [deleted, removed] = await db.$transaction([
    db.routineItem.deleteMany({ where: { userId, date: day, recurrenceId: null, movedTo: null } }),
    db.routineItem.updateMany({ where: { userId, date: day, recurrenceId: { not: null }, removed: false, movedTo: null }, data: { removed: true } }),
  ]);
  return deleted.count + removed.count;
}

const visibleKeys = async (userId: string, date: string) =>
  new Set((await db.routineItem.findMany({ where: { userId, date: ymdToDate(date), removed: false, movedTo: null }, select: { title: true, startTime: true } })).map(routineKey));

/** Copia as atividades de outro dia como pendentes (sem duplicar o que já existe). */
export async function copyRoutineDay(userId: string, fromDate: string, toDate: string) {
  const from = ymd.parse(fromDate), to = ymd.parse(toDate);
  if (from === to) throw new AppError("Escolha um dia diferente para copiar.");
  const source = (await db.routineItem.findMany({ where: { userId, date: ymdToDate(from), removed: false, movedTo: null }, orderBy: { position: "asc" } }));
  if (!source.length) throw new AppError("Não há rotina nesse dia para copiar.");
  const keys = await visibleKeys(userId, to);
  const fresh = source.filter((s) => !keys.has(routineKey(s)));
  if (fresh.length) {
    await db.routineItem.createMany({
      data: fresh.map((s) => ({
        userId, date: ymdToDate(to), title: s.title, startTime: s.startTime, endTime: s.endTime, notes: s.notes, workspaceId: s.workspaceId,
        categoryId: s.categoryId, taskId: s.taskId, priority: s.priority, project: s.project, isExtra: s.isExtra, position: s.position,
      })),
    });
  }
  return fresh.length;
}

/**
 * Transforma as atividades avulsas de um dia em recorrências nos dias da semana escolhidos.
 * Se já existe a mesma recorrência por dias da semana, só acrescenta os dias. Devolve quantas foram criadas.
 */
export async function saveDayAsRecurrence(userId: string, date: string, weekdays: number[], today: string) {
  const days = z.array(z.number().int().min(0).max(6)).min(1, "Escolha pelo menos um dia da semana.").parse(weekdays);
  const day = ymd.parse(date);
  const items = await db.routineItem.findMany({ where: { userId, date: ymdToDate(day), removed: false, movedTo: null, recurrenceId: null }, orderBy: { position: "asc" } });
  if (!items.length) throw new AppError("Não há atividades avulsas neste dia para repetir.");
  const existing = await db.routineRecurrence.findMany({ where: { userId, active: true, frequency: "DAYS_OF_WEEK" } });
  const sorted = [...new Set(days)].sort();
  // Começa no dia escolhido, mas nunca no passado (não cria pendências em dias que já foram)
  const start = ymdToDate(day > today ? day : today);
  let created = 0;
  await db.$transaction(async (tx) => {
    for (const i of items) {
      const same = existing.find((t) => routineKey(t) === routineKey(i) && t.endTime === i.endTime);
      if (same) {
        await tx.routineRecurrence.update({ where: { id: same.id }, data: { weekdays: [...new Set([...same.weekdays, ...sorted])].sort() } });
      } else {
        await tx.routineRecurrence.create({
          data: {
            userId, frequency: "DAYS_OF_WEEK", weekdays: sorted, startDate: start, title: i.title, startTime: i.startTime, endTime: i.endTime, notes: i.notes,
            workspaceId: i.workspaceId, categoryId: i.categoryId, taskId: i.taskId, priority: i.priority, project: i.project,
          },
        });
        created++;
      }
    }
  });
  return created;
}

// ═══════════════════════════════════════════════════════════════
// Recorrências
// ═══════════════════════════════════════════════════════════════

const recurrenceInclude = {
  workspace: { select: { id: true, name: true, color: true } },
  category: { select: { id: true, name: true, color: true, icon: true } },
} as const;

export async function listRecurrences(userId: string) {
  const rows = await db.routineRecurrence.findMany({ where: { userId }, include: recurrenceInclude, orderBy: [{ active: "desc" }, { startTime: "asc" }, { createdAt: "asc" }] });
  return sortRoutine(
    rows.map((r) => ({
      ...r,
      frequency: r.frequency as FrequencyKey,
      startDate: dateToYmd(r.startDate),
      endDate: r.endDate ? dateToYmd(r.endDate) : null,
    })),
  );
}
export type RecurrenceView = Awaited<ReturnType<typeof listRecurrences>>[number];

const recurrenceData = (d: z.output<typeof recurrenceSchema>) => ({
  ...activityData(d),
  frequency: d.frequency,
  weekdays: d.frequency === "DAYS_OF_WEEK" || d.frequency === "WEEKLY" ? [...new Set(d.weekdays)].sort() : [],
  dayOfMonth: d.frequency === "MONTHLY" ? d.dayOfMonth ?? null : null,
  interval: ["WEEKLY", "MONTHLY", "INTERVAL"].includes(d.frequency) ? d.interval : 1,
  startDate: ymdToDate(d.startDate),
  endDate: d.endDate ? ymdToDate(d.endDate) : null,
});

export async function createRecurrence(userId: string, input: RecurrenceInput) {
  const d = recurrenceSchema.parse(input);
  await assertRefs(userId, d);
  return db.routineRecurrence.create({ data: { userId, ...recurrenceData(d) } });
}

async function ownRecurrence(userId: string, id: string) {
  const r = await db.routineRecurrence.findFirst({ where: { id, userId } });
  if (!r) throw new NotFoundError("Recorrência");
  return r;
}

/** Ocorrências futuras ainda intocadas (pendentes, no próprio dia de origem). */
const untouchedFuture = (recurrenceId: string, today: string) => ({
  recurrenceId,
  date: { gt: ymdToDate(today) },
  status: "PENDING" as const,
  removed: false,
  movedTo: null,
});

/**
 * Edita a recorrência. Só as ocorrências futuras ainda pendentes (e não movidas) mudam;
 * hoje e o passado ficam como estão — é o histórico.
 */
export async function updateRecurrence(userId: string, id: string, input: RecurrenceInput, today: string) {
  await ownRecurrence(userId, id);
  const d = recurrenceSchema.parse(input);
  await assertRefs(userId, d);
  const data = recurrenceData(d);
  return db.$transaction(async (tx) => {
    const saved = await tx.routineRecurrence.update({ where: { id }, data });
    const rule = toRule(saved);
    const future = (await tx.routineItem.findMany({ where: untouchedFuture(id, today) })).filter((i) => i.originDate && i.originDate.getTime() === i.date.getTime());
    const patch = activityData(d);
    for (const i of future) {
      if (!occursOn(rule, dateToYmd(i.date))) {
        await tx.routineItem.delete({ where: { id: i.id } });
        continue;
      }
      await tx.routineItem.update({ where: { id: i.id }, data: { ...patch, ...(patch.startTime !== i.startTime ? { position: defaultPosition(patch.startTime) } : {}) } });
    }
    return saved;
  });
}

/** Encerra (ou exclui) a recorrência: apaga só as próximas ocorrências pendentes; o histórico fica. */
export async function endRecurrence(userId: string, id: string, today: string, opts: { delete?: boolean } = {}) {
  await ownRecurrence(userId, id);
  await db.$transaction(async (tx) => {
    await tx.routineItem.deleteMany({ where: untouchedFuture(id, today) });
    if (opts.delete) await tx.routineRecurrence.delete({ where: { id } });
    else await tx.routineRecurrence.update({ where: { id }, data: { active: false, endDate: ymdToDate(today) } });
  });
}

/** Reativa uma recorrência encerrada, a partir de hoje. */
export async function reactivateRecurrence(userId: string, id: string, today: string) {
  const r = await ownRecurrence(userId, id);
  const start = dateToYmd(r.startDate);
  return db.routineRecurrence.update({ where: { id }, data: { active: true, endDate: null, startDate: ymdToDate(start > today ? start : today) } });
}

// ═══════════════════════════════════════════════════════════════
// Categorias
// ═══════════════════════════════════════════════════════════════

export async function listCategories(userId: string) {
  return db.routineCategory.findMany({ where: { userId }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true, name: true, color: true, icon: true, position: true } });
}
export type CategoryView = Awaited<ReturnType<typeof listCategories>>[number];

export async function createCategory(userId: string, input: CategoryInput) {
  const d = categorySchema.parse(input);
  const position = d.position ?? (await db.routineCategory.count({ where: { userId } }));
  return db.routineCategory.create({ data: { userId, name: d.name, color: d.color, icon: d.icon, position } });
}

export async function updateCategory(userId: string, id: string, input: CategoryInput) {
  if (!(await db.routineCategory.findFirst({ where: { id, userId } }))) throw new NotFoundError("Categoria");
  const d = categorySchema.parse(input);
  return db.routineCategory.update({ where: { id }, data: { name: d.name, color: d.color, icon: d.icon, ...(d.position != null ? { position: d.position } : {}) } });
}

/** Excluir a categoria não apaga as atividades: elas ficam sem categoria. */
export async function deleteCategory(userId: string, id: string) {
  if (!(await db.routineCategory.findFirst({ where: { id, userId } }))) throw new NotFoundError("Categoria");
  await db.routineCategory.delete({ where: { id } });
}

/** Cria as categorias sugeridas que ainda não existem (pelo nome). Devolve quantas criou. */
export async function createSuggestedCategories(userId: string) {
  const existing = await listCategories(userId);
  const names = new Set(existing.map((c) => c.name.trim().toLocaleLowerCase("pt-BR")));
  const fresh = SUGGESTED_CATEGORIES.filter((c) => !names.has(c.name.toLocaleLowerCase("pt-BR")));
  if (fresh.length) await db.routineCategory.createMany({ data: fresh.map((c, i) => ({ userId, ...c, position: existing.length + i })) });
  return fresh.length;
}

// ═══════════════════════════════════════════════════════════════
// Plano e revisão do dia
// ═══════════════════════════════════════════════════════════════

export async function getDayPlan(userId: string, date: string) {
  const p = await db.dayPlan.findUnique({ where: { userId_date: { userId, date: ymdToDate(ymd.parse(date)) } } });
  return p ? { ...p, date: dateToYmd(p.date) } : null;
}
export type DayPlanView = NonNullable<Awaited<ReturnType<typeof getDayPlan>>>;

export async function saveDayPlan(userId: string, date: string, input: DayPlanInput) {
  const d = dayPlanSchema.parse(input);
  const data = { priorities: d.priorities.filter(Boolean), dayStart: d.dayStart, dayEnd: d.dayEnd, notes: d.notes || null };
  const day = ymdToDate(ymd.parse(date));
  return db.dayPlan.upsert({ where: { userId_date: { userId, date: day } }, create: { userId, date: day, ...data }, update: data });
}

/** Revisão do fim do dia. Se pedido, leva a prioridade de amanhã para o plano de amanhã (até 3). */
export async function saveDayReview(userId: string, date: string, input: DayReviewInput) {
  const d = dayReviewSchema.parse(input);
  const day = ymd.parse(date);
  const data = { achievement: d.achievement || null, tomorrowPriority: d.tomorrowPriority || null, reviewNotes: d.reviewNotes || null, reviewedAt: new Date() };
  return db.$transaction(async (tx) => {
    const saved = await tx.dayPlan.upsert({ where: { userId_date: { userId, date: ymdToDate(day) } }, create: { userId, date: ymdToDate(day), ...data }, update: data });
    const next = d.tomorrowPriority?.trim();
    if (d.carryToTomorrow && next) {
      const tomorrow = ymdToDate(addDaysYmd(day, 1));
      const plan = await tx.dayPlan.findUnique({ where: { userId_date: { userId, date: tomorrow } } });
      const current = plan?.priorities ?? [];
      if (!current.includes(next) && current.length < 3) {
        await tx.dayPlan.upsert({ where: { userId_date: { userId, date: tomorrow } }, create: { userId, date: tomorrow, priorities: [next] }, update: { priorities: [...current, next] } });
      }
    }
    return saved;
  });
}

// ═══════════════════════════════════════════════════════════════
// Leituras da tela (painel, mês, indicadores, apoio)
// ═══════════════════════════════════════════════════════════════

const leanSelect = { date: true, status: true, removed: true, movedTo: true, categoryId: true, startTime: true, title: true, id: true } as const;
async function leanRange(userId: string, from: string, to: string) {
  const rows = await db.routineItem.findMany({ where: { userId, date: { gte: ymdToDate(from), lte: ymdToDate(to) } }, select: leanSelect, orderBy: { position: "asc" } });
  return rows.map((r) => ({ ...r, status: r.status as RoutineStatusKey, date: dateToYmd(r.date), movedTo: r.movedTo ? dateToYmd(r.movedTo) : null }));
}

/** Painel do dia (sempre sobre hoje): progresso, próxima atividade e consistência da semana. */
export async function routinePanel(userId: string, today: string, nowHm: string) {
  const week = startOfWeekYmd(today);
  const items = await leanRange(userId, week, addDaysYmd(week, 6));
  const todays = items.filter((i) => i.date === today);
  const next = nextActivity(todays, nowHm);
  return {
    today: daySummary(todays),
    next: next ? { id: next.id, title: next.title, startTime: next.startTime } : null,
    week: weekConsistency(items, today),
  };
}
export type RoutinePanel = Awaited<ReturnType<typeof routinePanel>>;

const hmIn = (d: Date, tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
const ymdIn = (d: Date, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

/** Mês em grade (segunda a domingo): progresso de cada dia, recorrências previstas além do horizonte e compromissos. */
export async function routineMonth(userId: string, month: string, today: string, tz: string) {
  const gridStart = startOfWeekYmd(`${month}-01`);
  const gridEnd = addDaysYmd(startOfWeekYmd(endOfMonthYmd(`${month}-01`)), 6);
  const [items, recurrences, events] = await Promise.all([
    leanRange(userId, gridStart, gridEnd),
    db.routineRecurrence.findMany({ where: { userId, active: true } }),
    listOccurrences(userId, zonedToUtc(gridStart, "00:00", tz), zonedToUtc(addDaysYmd(gridEnd, 1), "00:00", tz)),
  ]);
  const limit = addDaysYmd(today, HORIZON_DAYS);
  const rules = recurrences.map(toRule);
  return eachDayYmd(gridStart, gridEnd).map((d) => {
    const dayEvents = events
      .filter((e) => e.status !== "CANCELLED" && (e.allDay ? dateToYmd(e.start) : ymdIn(e.start, tz)) === d)
      .map((e) => ({ key: e.key, title: e.title, time: e.allDay ? null : hmIn(e.start, tz), color: e.workspace.color }));
    return {
      date: d,
      inMonth: d.slice(0, 7) === month,
      summary: daySummary(items.filter((i) => i.date === d)),
      // Além do horizonte gravado, só a projeção das recorrências (sem gravar nada)
      projected: d > limit ? rules.filter((r) => occursOn(r, d)).length : 0,
      events: dayEvents,
    };
  });
}
export type MonthDay = Awaited<ReturnType<typeof routineMonth>>[number];

/** Indicadores calculados só com as atividades e hábitos registrados. */
export async function routineIndicators(userId: string, today: string, tz: string) {
  const monthStart = startOfMonthYmd(today);
  const from6m = `${addMonthsYm(today.slice(0, 7), -5)}-01`;
  const from8w = addDaysYmd(startOfWeekYmd(today), -49);
  const from = from6m < from8w ? from6m : from8w;
  const [items, categories, habits] = await Promise.all([leanRange(userId, from, today), listCategories(userId), listHabits(userId, { from: monthStart, to: today }, tz)]);
  // Hábitos: soma de feitos ÷ soma de esperados no mês
  let hDone = 0, hExpected = 0;
  for (const h of habits) {
    hDone += Math.min(h.stats.done, h.stats.expected);
    hExpected += h.stats.expected;
  }
  const byId = new Map(categories.map((c) => [c.id, c]));
  return {
    hasData: items.some(isVisible) || habits.length > 0,
    today: periodStats(items, today, today),
    week: periodStats(items, startOfWeekYmd(today), today),
    month: periodStats(items, monthStart, today),
    habits: hExpected ? Math.round((hDone * 100) / hExpected) : null,
    weekly: weeklySeries(items, today, 8),
    monthly: monthlySeries(items, today, 6),
    byCategory: statsByCategory(items, monthStart, today).map((c) => {
      const cat = c.categoryId ? byId.get(c.categoryId) : null;
      return { ...c, name: cat?.name ?? "Sem categoria", color: cat?.color ?? null };
    }),
  };
}
export type RoutineIndicators = Awaited<ReturnType<typeof routineIndicators>>;

/** Tarefas abertas (para vincular) e nomes de projetos (sugestões). */
export async function routineSupport(userId: string) {
  const ids = await accessibleWorkspaceIds(userId, "tasks");
  const [tasks, projects] = await Promise.all([
    db.task.findMany({
      where: { workspaceId: { in: ids }, deletedAt: null, archivedAt: null, isTemplate: false, status: { isDone: false } },
      select: { id: true, title: true },
      orderBy: { createdAt: "desc" },
      take: 300,
    }),
    db.project.findMany({ where: { workspaceId: { in: ids }, archived: false }, select: { name: true }, orderBy: { name: "asc" } }),
  ]);
  return { tasks, projects: [...new Set(projects.map((p) => p.name))] };
}

// ═══════════════════════════════════════════════════════════════
// O que mais acontece no dia (agenda, tarefas, postagens)
// ═══════════════════════════════════════════════════════════════

export type DayContextEntry = {
  kind: "event" | "task" | "post";
  id: string;
  title: string;
  startTime: string | null;
  endTime: string | null;
  workspace: { id: string; name: string; color: string };
  href: string;
};

/** Compromissos, tarefas com prazo e postagens do dia — para montar a rotina em volta deles. */
export async function routineDayContext(userId: string, date: string, tz: string): Promise<DayContextEntry[]> {
  const day = ymd.parse(date);
  const from = zonedToUtc(day, "00:00", tz);
  const to = zonedToUtc(addDaysYmd(day, 1), "00:00", tz);
  const [events, tasks, scripts] = await Promise.all([
    listOccurrences(userId, from, to),
    listTasks(userId, { dueFrom: day, dueTo: day, includeDone: false, topLevelOnly: true }, tz),
    listScripts(userId, { from: day, to: day }),
  ]);
  const out: DayContextEntry[] = [];
  for (const e of events) {
    if (e.status === "CANCELLED") continue;
    // Para eventos que começam no dia anterior ou terminam no seguinte, recorta ao dia
    const startsToday = !e.allDay && ymdIn(e.start, tz) === day;
    const endsToday = !e.allDay && ymdIn(e.end, tz) === day;
    out.push({
      kind: "event",
      id: e.key,
      title: e.title,
      startTime: e.allDay ? null : startsToday ? hmIn(e.start, tz) : "00:00",
      endTime: e.allDay ? null : endsToday ? hmIn(e.end, tz) : "23:59",
      workspace: e.workspace,
      href: `/agenda?v=timeline&e=${e.eventId}`,
    });
  }
  for (const t of tasks) {
    out.push({ kind: "task", id: t.id, title: t.title, startTime: null, endTime: null, workspace: t.workspace, href: `/tarefas?t=${t.id}` });
  }
  for (const s of scripts) {
    out.push({ kind: "post", id: s.id, title: `Postar: ${s.title}`, startTime: null, endTime: null, workspace: s.workspace, href: `/roteiros?r=${s.id}` });
  }
  return sortRoutine(out);
}

