import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { listWorkspaces } from "@/server/workspaces";
import { createTestUser } from "../../tests/factories";
import { addDaysYmd, todayYmd } from "@/lib/dates";
import { addGoalStep, createGoal, getGoal, listGoals, recordGoalValue, updateGoalStep } from "./goals";
import { createTask, setTaskDone } from "./tasks";

const TZ = "America/Sao_Paulo";

async function setup() {
  const user = await createTestUser({ name: "Gabriela" });
  const ws = await listWorkspaces(user.id);
  const mentoria = ws.find((w) => w.kind === "MENTORIA")!;
  const pessoal = ws.find((w) => w.kind === "PESSOAL")!;
  return { user, mentoria, pessoal };
}

describe("metas", () => {
  it("meta automática conta tarefas concluídas no período e não duplica o histórico", async () => {
    const { user, mentoria } = await setup();
    const today = todayYmd(TZ);
    const goal = await createGoal(user.id, { workspaceId: mentoria.id, type: "PROFESSIONAL", title: "Entregas", targetValue: 4, autoMetric: "tasks.done", startDate: today, dueDate: addDaysYmd(today, 30) });
    const t = await createTask(user.id, { workspaceId: mentoria.id, title: "Revisar" });
    await setTaskDone(user.id, t.id, true, TZ);
    const view = await getGoal(user.id, goal.id, TZ);
    expect(view.currentValue).toBe(1);
    expect(view.progress).toBe(25);
    expect(view.history.filter((h) => h.auto)).toHaveLength(1);
    await listGoals(user.id, {}, TZ); // segunda leitura no mesmo dia não duplica
    expect(await db.goalProgress.count({ where: { goalId: goal.id } })).toBe(1);
    await expect(recordGoalValue(user.id, goal.id, { value: 1, date: today })).rejects.toThrow(/automaticamente/);
    await expect(createGoal(user.id, { workspaceId: mentoria.id, type: "FINANCIAL", title: "X", targetValue: 1, autoMetric: "mentoria.revenue", startDate: today, dueDate: today })).rejects.toThrow();
  });

  it("manual guarda histórico; qualitativa usa etapas", async () => {
    const { user, pessoal } = await setup();
    const today = todayYmd(TZ);
    const manual = await createGoal(user.id, { workspaceId: pessoal.id, type: "PERSONAL", title: "Ler 12 livros", targetValue: 12, startValue: 0, unit: "livros" });
    await recordGoalValue(user.id, manual.id, { value: 3, date: addDaysYmd(today, -1) });
    await recordGoalValue(user.id, manual.id, { value: 2, date: addDaysYmd(today, -5) }); // registro antigo não volta o valor atual
    const mv = await getGoal(user.id, manual.id, TZ);
    expect(mv.currentValue).toBe(3);
    expect(mv.progress).toBe(25);
    expect(mv.history.map((h) => h.value)).toEqual([2, 3]);

    const qual = await createGoal(user.id, { workspaceId: pessoal.id, type: "DEVELOPMENT", title: "Curso de oratória", measure: "QUALITATIVE", steps: ["Inscrever", "Assistir módulos"] });
    const step = await addGoalStep(user.id, qual.id, { title: "Apresentar" });
    await updateGoalStep(user.id, step.id, { done: true });
    expect((await getGoal(user.id, qual.id, TZ)).progress).toBe(33);
  });
});
