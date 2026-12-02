import { describe, expect, it } from "vitest";
import {
  completionSet, countTasksPerDay, isRecurringTask, isTaskDoneOn, repeatError, sortDayTasks, taskOccursOn, type DayTaskLike,
} from "./task-days";

// 2026-12-02 é quarta-feira
const base: DayTaskLike = { id: "t", dueDate: "2026-12-02", repeat: "NONE", repeatUntil: null, isDone: false, priority: "MEDIUM" };
const t = (patch: Partial<DayTaskLike>): DayTaskLike => ({ ...base, ...patch });

describe("taskOccursOn", () => {
  it("tarefa única só aparece no prazo; sem prazo não aparece", () => {
    expect(taskOccursOn(base, "2026-12-02")).toBe(true);
    expect(taskOccursOn(base, "2026-12-03")).toBe(false);
    expect(taskOccursOn(t({ dueDate: null }), "2026-12-02")).toBe(false);
    expect(taskOccursOn(t({ dueDate: null, repeat: "DAILY" }), "2026-12-02")).toBe(false);
  });

  it("todo dia: a partir do início e até o fim (inclusive)", () => {
    const daily = t({ repeat: "DAILY", repeatUntil: "2026-12-05" });
    expect(taskOccursOn(daily, "2026-12-01")).toBe(false);
    expect(taskOccursOn(daily, "2026-12-02")).toBe(true);
    expect(taskOccursOn(daily, "2026-12-05")).toBe(true);
    expect(taskOccursOn(daily, "2026-12-06")).toBe(false);
    expect(taskOccursOn(t({ repeat: "DAILY" }), "2027-06-30")).toBe(true);
  });

  it("dias úteis: segunda a sexta", () => {
    const wd = t({ repeat: "WEEKDAYS" });
    expect(taskOccursOn(wd, "2026-12-04")).toBe(true); // sexta
    expect(taskOccursOn(wd, "2026-12-05")).toBe(false); // sábado
    expect(taskOccursOn(wd, "2026-12-06")).toBe(false); // domingo
    expect(taskOccursOn(wd, "2026-12-07")).toBe(true); // segunda
  });

  it("toda semana: no mesmo dia da semana do início", () => {
    const weekly = t({ repeat: "WEEKLY" });
    expect(taskOccursOn(weekly, "2026-12-09")).toBe(true);
    expect(taskOccursOn(weekly, "2026-12-10")).toBe(false);
    expect(taskOccursOn(weekly, "2026-11-25")).toBe(false); // antes do início
  });

  it("todo mês: no mesmo dia do mês; meses sem o dia ficam de fora", () => {
    const monthly = t({ repeat: "MONTHLY", dueDate: "2026-12-31" });
    expect(taskOccursOn(monthly, "2027-01-31")).toBe(true);
    expect(taskOccursOn(monthly, "2027-02-28")).toBe(false);
    expect(taskOccursOn(t({ repeat: "MONTHLY" }), "2027-01-02")).toBe(true);
  });
});

describe("conclusão por dia e ordem", () => {
  it("repetida é feita dia a dia; única usa o status", () => {
    const done = completionSet([{ taskId: "r", date: "2026-12-02" }]);
    const rec = t({ id: "r", repeat: "DAILY", isDone: true });
    expect(isRecurringTask(rec)).toBe(true);
    expect(isTaskDoneOn(rec, "2026-12-02", done)).toBe(true);
    expect(isTaskDoneOn(rec, "2026-12-03", done)).toBe(false);
    expect(isTaskDoneOn(t({ isDone: true }), "2026-12-02", done)).toBe(true);
    expect(isTaskDoneOn(t({ isDone: false }), "2026-12-02", done)).toBe(false);
  });

  it("pendentes primeiro, depois prioridade e criação", () => {
    const done = completionSet([{ taskId: "rep", date: "2026-12-02" }]);
    const list = [
      t({ id: "baixa", priority: "LOW", createdAt: "1" }),
      t({ id: "feita-urgente", priority: "URGENT", isDone: true }),
      t({ id: "rep", repeat: "DAILY", priority: "URGENT" }),
      t({ id: "alta", priority: "HIGH", createdAt: "2" }),
      t({ id: "media-b", createdAt: "4" }),
      t({ id: "media-a", createdAt: "3" }),
    ];
    expect(sortDayTasks(list, "2026-12-02", done).map((x) => x.id)).toEqual(["alta", "media-a", "media-b", "baixa", "feita-urgente", "rep"]);
  });

  it("conta tarefas por dia (para os pontos da semana)", () => {
    const counts = countTasksPerDay([base, t({ repeat: "WEEKDAYS" })], ["2026-12-02", "2026-12-05", "2026-12-07"]);
    expect(counts).toEqual({ "2026-12-02": 2, "2026-12-05": 0, "2026-12-07": 1 });
  });

  it("valida início e fim da repetição", () => {
    expect(repeatError({ repeat: "NONE", dueDate: null, repeatUntil: null })).toBeNull();
    expect(repeatError({ repeat: "DAILY", dueDate: null, repeatUntil: null })).toMatch(/começa/);
    expect(repeatError({ repeat: "DAILY", dueDate: "2026-12-02", repeatUntil: "2026-12-01" })).toMatch(/antes do início/);
    expect(repeatError({ repeat: "DAILY", dueDate: "2026-12-02", repeatUntil: "2026-12-02" })).toBeNull();
  });
});
