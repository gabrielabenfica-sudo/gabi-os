/**
 * Regras da lista "Dia" de Tarefas: tarefa única (um dia) e tarefa que se repete.
 * Funções puras, sem acesso ao banco. Datas sempre como "YYYY-MM-DD".
 */
import { weekdayOfYmd } from "@/lib/dates";

export const TASK_REPEATS = ["NONE", "DAILY", "WEEKDAYS", "WEEKLY", "MONTHLY"] as const;
export type TaskRepeatValue = (typeof TASK_REPEATS)[number];

export const REPEAT_LABEL: Record<TaskRepeatValue, string> = {
  NONE: "Não repete",
  DAILY: "Todo dia",
  WEEKDAYS: "Dias úteis (seg a sex)",
  WEEKLY: "Toda semana",
  MONTHLY: "Todo mês",
};

/** Texto curto para o cartão. */
export const REPEAT_SHORT: Record<TaskRepeatValue, string> = {
  NONE: "",
  DAILY: "todo dia",
  WEEKDAYS: "dias úteis",
  WEEKLY: "toda semana",
  MONTHLY: "todo mês",
};

export type DayTaskLike = {
  id: string;
  /** Prazo (tarefa única) ou início da repetição. */
  dueDate: string | null;
  repeat: TaskRepeatValue;
  repeatUntil: string | null;
  /** Status de concluída (só vale para a tarefa única). */
  isDone: boolean;
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  createdAt?: string;
};

export const isRecurringTask = (t: { repeat: TaskRepeatValue | string | null | undefined }) => !!t.repeat && t.repeat !== "NONE";

/** A tarefa aparece neste dia? Única: no prazo. Repetida: conforme a regra, a partir do prazo e até o fim. */
export function taskOccursOn(t: Pick<DayTaskLike, "dueDate" | "repeat" | "repeatUntil">, ymd: string): boolean {
  if (!t.dueDate) return false;
  if (!isRecurringTask(t)) return t.dueDate === ymd;
  if (ymd < t.dueDate) return false;
  if (t.repeatUntil && ymd > t.repeatUntil) return false;
  const wd = weekdayOfYmd(ymd);
  switch (t.repeat) {
    case "DAILY":
      return true;
    case "WEEKDAYS":
      return wd >= 1 && wd <= 5;
    case "WEEKLY":
      return wd === weekdayOfYmd(t.dueDate);
    case "MONTHLY":
      // Mesmo dia do mês; meses sem esse dia (ex.: 31) ficam de fora
      return ymd.slice(8, 10) === t.dueDate.slice(8, 10);
    default:
      return false;
  }
}

export const completionKey = (taskId: string, ymd: string) => `${taskId}|${ymd}`;

/** Conjunto de conclusões por dia ("tarefaId|YYYY-MM-DD"). */
export function completionSet(records: { taskId: string; date: string }[]): Set<string> {
  return new Set(records.map((r) => completionKey(r.taskId, r.date)));
}

/** Feita neste dia? Repetidas são marcadas dia a dia; únicas usam o status. */
export function isTaskDoneOn(t: Pick<DayTaskLike, "id" | "repeat" | "isDone">, ymd: string, done: Set<string>): boolean {
  return isRecurringTask(t) ? done.has(completionKey(t.id, ymd)) : t.isDone;
}

const PRIORITY_WEIGHT: Record<DayTaskLike["priority"], number> = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

/** Ordem do dia: pendentes primeiro, depois por prioridade e pela criação. */
export function sortDayTasks<T extends DayTaskLike>(list: T[], ymd: string, done: Set<string>): T[] {
  return [...list].sort(
    (a, b) =>
      Number(isTaskDoneOn(a, ymd, done)) - Number(isTaskDoneOn(b, ymd, done)) ||
      (PRIORITY_WEIGHT[a.priority] ?? 2) - (PRIORITY_WEIGHT[b.priority] ?? 2) ||
      (a.createdAt ?? "").localeCompare(b.createdAt ?? ""),
  );
}

/** Quantas tarefas (únicas ou repetidas) caem em cada dia da lista. */
export function countTasksPerDay(list: Pick<DayTaskLike, "dueDate" | "repeat" | "repeatUntil">[], days: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of days) out[d] = list.filter((t) => taskOccursOn(t, d)).length;
  return out;
}

/** Valida as datas de uma repetição. Devolve a mensagem de erro ou null. */
export function repeatError(input: { repeat: TaskRepeatValue; dueDate: string | null; repeatUntil: string | null }): string | null {
  if (!isRecurringTask(input)) return null;
  if (!input.dueDate) return "Escolha o dia em que a repetição começa.";
  if (input.repeatUntil && input.repeatUntil < input.dueDate) return "\"Repetir até\" não pode ser antes do início.";
  return null;
}
