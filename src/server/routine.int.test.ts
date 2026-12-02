import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { listWorkspaces } from "@/server/workspaces";
import { createTestUser } from "../../tests/factories";
import {
  clearRoutineDay, copyRoutineDay, createCategory, createRecurrence, createRoutineItem, createSuggestedCategories, deleteCategory, deleteRoutineItem,
  duplicateRoutineItem, endRecurrence, ensureOccurrences, getDayPlan, listCategories, listRecurrences, listRoutineDay, listRoutineRange, moveRoutineItem,
  reactivateRecurrence, routineDayContext, routineIndicators, routineMonth, routinePanel, saveDayAsRecurrence, saveDayPlan, saveDayReview, setRoutineItemStatus,
  transferRoutineItems, updateRecurrence, updateRoutineItem,
} from "./routine";
import { createEvent } from "./calendar";
import { createTask } from "./tasks";
import { createScript, deleteScript, scriptsForExport } from "./scripts";
import { exportUserData } from "./export";

const TZ = "America/Sao_Paulo";
// 2026-11-02 é segunda-feira; 2026-11-03, terça; 2026-11-04, quarta
const MON = "2026-11-02";
const TUE = "2026-11-03";
const WED = "2026-11-04";

async function setup() {
  const user = await createTestUser();
  const [turbo, pessoal, mentoria] = await listWorkspaces(user.id);
  return { user, turbo: turbo!, pessoal: pessoal!, mentoria: mentoria! };
}

describe("rotina do dia", () => {
  it("cria atividades, ordena pelo horário, muda status, edita, duplica e remove", async () => {
    const { user, pessoal, turbo } = await setup();
    await createRoutineItem(user.id, { date: MON, title: "Responder e-mails" });
    await createRoutineItem(user.id, { date: MON, title: "Reunião de marketing", startTime: "10:00", endTime: "11:00", workspaceId: turbo.id, priority: "HIGH" });
    const gym = await createRoutineItem(user.id, { date: MON, title: "Academia", startTime: "06:30", endTime: "07:30", workspaceId: pessoal.id });
    await createRoutineItem(user.id, { date: TUE, title: "Outro dia", startTime: "08:00" });

    let day = await listRoutineDay(user.id, MON);
    expect(day.map((i) => i.title)).toEqual(["Academia", "Reunião de marketing", "Responder e-mails"]);
    expect(day[0]).toMatchObject({ status: "PENDING", priority: "MEDIUM", position: 390, workspace: { name: pessoal.name } });
    expect(day[1]!.priority).toBe("HIGH");

    await setRoutineItemStatus(user.id, gym.id, "DONE");
    let row = await db.routineItem.findUniqueOrThrow({ where: { id: gym.id } });
    expect(row.completedAt).toBeInstanceOf(Date);
    await setRoutineItemStatus(user.id, gym.id, "IN_PROGRESS");
    row = await db.routineItem.findUniqueOrThrow({ where: { id: gym.id } });
    expect(row).toMatchObject({ status: "IN_PROGRESS", completedAt: null });

    await updateRoutineItem(user.id, gym.id, { date: MON, title: "Academia (perna)", startTime: "06:00", endTime: "07:00", workspaceId: pessoal.id, status: "DONE" });
    day = await listRoutineDay(user.id, MON);
    expect(day[0]).toMatchObject({ title: "Academia (perna)", startTime: "06:00", status: "DONE", position: 360 });

    const copy = await duplicateRoutineItem(user.id, gym.id);
    expect(copy).toMatchObject({ title: "Academia (perna) (cópia)", status: "PENDING", recurrenceId: null });
    expect((await listRoutineDay(user.id, MON)).map((i) => i.title).slice(0, 2)).toEqual(["Academia (perna)", "Academia (perna) (cópia)"]);

    expect(await deleteRoutineItem(user.id, gym.id)).toBe("deleted");
    expect((await listRoutineDay(user.id, MON)).map((i) => i.title)).toEqual(["Academia (perna) (cópia)", "Reunião de marketing", "Responder e-mails"]);
    expect(await clearRoutineDay(user.id, MON)).toBe(3);
    expect(await listRoutineDay(user.id, MON)).toHaveLength(0);
    expect(await listRoutineDay(user.id, TUE)).toHaveLength(1);
  });

  it("valida horários e referências", async () => {
    const { user } = await setup();
    await expect(createRoutineItem(user.id, { date: MON, title: "X", startTime: "10:00", endTime: "09:00" })).rejects.toThrow(/término precisa ser depois/);
    await expect(createRoutineItem(user.id, { date: MON, title: "X", endTime: "09:00" })).rejects.toThrow();
    await expect(createRoutineItem(user.id, { date: MON, title: "X", startTime: "25:00" })).rejects.toThrow();
    await expect(createRoutineItem(user.id, { date: MON, title: "   " })).rejects.toThrow();
    await expect(createRoutineItem(user.id, { date: MON, title: "X", categoryId: "inexistente" })).rejects.toThrow(/Categoria não encontrad/);
    await expect(createRecurrence(user.id, { title: "X", frequency: "DAYS_OF_WEEK", weekdays: [], startDate: MON })).rejects.toThrow(/dia da semana/);
    await expect(createRecurrence(user.id, { title: "X", frequency: "DAILY", startDate: TUE, endDate: MON })).rejects.toThrow(/fim da repetição/);
  });

  it("isola a rotina de cada usuária e não aceita ambiente, categoria ou tarefa de outra pessoa", async () => {
    const a = await setup();
    const b = await setup();
    const item = await createRoutineItem(a.user.id, { date: MON, title: "Particular" });
    expect(await listRoutineDay(b.user.id, MON)).toHaveLength(0);
    await expect(setRoutineItemStatus(b.user.id, item.id, "DONE")).rejects.toThrow(/não encontrad/);
    await expect(deleteRoutineItem(b.user.id, item.id)).rejects.toThrow(/não encontrad/);
    await expect(moveRoutineItem(b.user.id, item.id, { date: TUE })).rejects.toThrow(/não encontrad/);
    await expect(createRoutineItem(b.user.id, { date: MON, title: "Intrusa", workspaceId: a.pessoal.id })).rejects.toThrow();
    const cat = await createCategory(a.user.id, { name: "Saúde", color: "#2f855a", icon: "HeartPulse" });
    await expect(createRoutineItem(b.user.id, { date: MON, title: "Intrusa", categoryId: cat.id })).rejects.toThrow(/Categoria/);
    await expect(deleteCategory(b.user.id, cat.id)).rejects.toThrow(/não encontrad/);
    const task = await createTask(a.user.id, { workspaceId: a.turbo.id, title: "Tarefa dela" });
    await expect(createRoutineItem(b.user.id, { date: MON, title: "Intrusa", taskId: task.id })).rejects.toThrow();
    const rec = await createRecurrence(a.user.id, { title: "Devocional", frequency: "DAILY", startDate: MON });
    await expect(updateRecurrence(b.user.id, rec.id, { title: "Hack", frequency: "DAILY", startDate: MON }, MON)).rejects.toThrow(/não encontrad/);
    expect(await listRecurrences(b.user.id)).toHaveLength(0);
    await ensureOccurrences(b.user.id, [[MON, WED]], MON);
    expect(await listRoutineDay(b.user.id, MON)).toHaveLength(0);
  });

  it("gera ocorrências das recorrências sem duplicar, sem recriar removidas e sem mudar status sozinho", async () => {
    const { user, pessoal } = await setup();
    const cat = await createCategory(user.id, { name: "Espiritualidade", color: "#b7791f", icon: "Sparkles" });
    const task = await createTask(user.id, { workspaceId: pessoal.id, title: "Ler Provérbios" });
    const rec = await createRecurrence(user.id, {
      title: "Leitura", startTime: "06:30", endTime: "07:00", frequency: "DAILY", startDate: MON, categoryId: cat.id, workspaceId: pessoal.id, taskId: task.id,
      priority: "HIGH", project: "Fé",
    });
    await createRecurrence(user.id, { title: "Planejar a semana", startTime: "08:00", frequency: "DAYS_OF_WEEK", weekdays: [1], startDate: MON });
    // Chamadas simultâneas não duplicam (chave única recorrência + dia de origem)
    const [x, y] = await Promise.all([ensureOccurrences(user.id, [[MON, WED]], MON), ensureOccurrences(user.id, [[MON, WED]], MON)]);
    expect(x + y).toBe(4);
    expect(await ensureOccurrences(user.id, [[MON, WED], [MON, MON]], MON)).toBe(0);
    const mon = await listRoutineDay(user.id, MON);
    expect(mon.map((i) => i.title)).toEqual(["Leitura", "Planejar a semana"]);
    expect(mon[0]).toMatchObject({
      recurrenceId: rec.id, originDate: MON, status: "PENDING", priority: "HIGH", project: "Fé", category: { name: "Espiritualidade" }, task: { title: "Ler Provérbios" },
    });

    // Concluir segunda não conclui terça
    await setRoutineItemStatus(user.id, mon[0]!.id, "DONE");
    expect((await listRoutineDay(user.id, TUE))[0]!.status).toBe("PENDING");

    // Excluir a ocorrência de terça tira só aquele dia, e ela não volta
    const tue = (await listRoutineDay(user.id, TUE))[0]!;
    expect(await deleteRoutineItem(user.id, tue.id)).toBe("removed");
    await ensureOccurrences(user.id, [[MON, WED]], MON);
    expect(await listRoutineDay(user.id, TUE)).toHaveLength(0);
    expect(await listRoutineDay(user.id, WED)).toHaveLength(1);

    // Mover quarta para sexta não faz quarta ganhar outra
    const wed = (await listRoutineDay(user.id, WED))[0]!;
    await moveRoutineItem(user.id, wed.id, { date: "2026-11-06" });
    await ensureOccurrences(user.id, [[WED, WED]], MON);
    expect(await listRoutineDay(user.id, WED)).toHaveLength(0);
    expect((await listRoutineDay(user.id, "2026-11-06")).map((i) => [i.title, i.originDate])).toEqual([["Leitura", WED]]);

    // Item avulso igual no dia evita duplicar
    await createRoutineItem(user.id, { date: "2026-11-05", title: "leitura", startTime: "06:30" });
    await ensureOccurrences(user.id, [["2026-11-05", "2026-11-05"]], MON);
    expect(await listRoutineDay(user.id, "2026-11-05")).toHaveLength(1);

    // Horizonte: nada além de 62 dias à frente de hoje
    await ensureOccurrences(user.id, [["2027-03-01", "2027-03-02"]], MON);
    expect(await listRoutineRange(user.id, "2027-03-01", "2027-03-02")).toHaveLength(0);
  });

  it("editar a recorrência muda só os próximos dias pendentes; encerrar mantém o histórico", async () => {
    const { user } = await setup();
    const today = TUE;
    const rec = await createRecurrence(user.id, { title: "Leitura", startTime: "06:30", frequency: "DAILY", startDate: MON });
    await ensureOccurrences(user.id, [[MON, "2026-11-08"]], today);
    const at = async (d: string) => (await listRoutineRange(user.id, d, d)).filter((i) => i.recurrenceId === rec.id);
    const thu = (await at("2026-11-05"))[0]!;
    await setRoutineItemStatus(user.id, thu.id, "IN_PROGRESS"); // já mexida: fica como está

    // Passa a ser só nos dias úteis, com outro nome e horário
    await updateRecurrence(user.id, rec.id, { title: "Leitura bíblica", startTime: "07:00", frequency: "WEEKDAYS", startDate: MON }, today);
    expect((await at(MON))[0]!.title).toBe("Leitura");
    expect((await at(TUE))[0]!.title).toBe("Leitura");
    expect((await at(WED))[0]).toMatchObject({ title: "Leitura bíblica", startTime: "07:00", position: 420 });
    expect((await at("2026-11-05"))[0]).toMatchObject({ title: "Leitura", status: "IN_PROGRESS" });
    expect(await at("2026-11-07")).toHaveLength(0); // sábado saiu
    await ensureOccurrences(user.id, [[MON, "2026-11-08"]], today);
    expect(await at("2026-11-07")).toHaveLength(0);

    // Encerrar apaga só as próximas pendentes
    await endRecurrence(user.id, rec.id, today);
    expect(await at(MON)).toHaveLength(1);
    expect(await at(TUE)).toHaveLength(1);
    expect(await at(WED)).toHaveLength(0);
    expect(await at("2026-11-05")).toHaveLength(1); // em andamento fica
    await ensureOccurrences(user.id, [[today, "2026-11-10"]], today);
    expect(await at("2026-11-06")).toHaveLength(0);
    expect((await listRecurrences(user.id))[0]).toMatchObject({ active: false, endDate: today });

    await reactivateRecurrence(user.id, rec.id, today);
    await ensureOccurrences(user.id, [[today, "2026-11-06"]], today);
    expect(await at("2026-11-06")).toHaveLength(1);

    // Excluir a recorrência: o histórico fica, sem vínculo
    await endRecurrence(user.id, rec.id, today, { delete: true });
    expect(await listRecurrences(user.id)).toHaveLength(0);
    expect((await listRoutineDay(user.id, MON))[0]).toMatchObject({ title: "Leitura", recurrenceId: null });
  });

  it("transfere pendentes para outro dia guardando o histórico", async () => {
    const { user } = await setup();
    const a = await createRoutineItem(user.id, { date: MON, title: "Editar vídeo", startTime: "14:00", isExtra: true });
    const b = await createRoutineItem(user.id, { date: MON, title: "Já feito" });
    await setRoutineItemStatus(user.id, b.id, "DONE");
    await expect(transferRoutineItems(user.id, [b.id], TUE)).rejects.toThrow(/pendentes/);
    await expect(transferRoutineItems(user.id, [a.id], MON)).rejects.toThrow(/dia diferente/);
    expect(await transferRoutineItems(user.id, [a.id], TUE)).toBe(1);
    expect((await listRoutineDay(user.id, MON)).map((i) => i.title)).toEqual(["Já feito"]);
    const all = await listRoutineRange(user.id, MON, MON);
    expect(all.find((i) => i.id === a.id)!.movedTo).toBe(TUE);
    expect((await listRoutineDay(user.id, TUE))[0]).toMatchObject({ title: "Editar vídeo", status: "PENDING", isExtra: true, startTime: "14:00" });
  });

  it("copia outro dia e transforma o dia em recorrência", async () => {
    const { user } = await setup();
    const a = await createRoutineItem(user.id, { date: MON, title: "Gravar Reels", startTime: "14:00", endTime: "16:00" });
    await createRoutineItem(user.id, { date: MON, title: "Academia", startTime: "06:30", endTime: "07:30" });
    await setRoutineItemStatus(user.id, a.id, "DONE");
    await createRoutineItem(user.id, { date: TUE, title: "academia", startTime: "06:30" });

    expect(await copyRoutineDay(user.id, MON, TUE)).toBe(1); // "Academia" já existia na terça
    const tue = await listRoutineDay(user.id, TUE);
    expect(tue.map((i) => i.title)).toEqual(["academia", "Gravar Reels"]);
    expect(tue.find((i) => i.title === "Gravar Reels")!.status).toBe("PENDING");
    await expect(copyRoutineDay(user.id, "2026-11-10", TUE)).rejects.toThrow(/Não há rotina/);

    expect(await saveDayAsRecurrence(user.id, MON, [1], MON)).toBe(2);
    // De novo para quarta: só acrescenta o dia às mesmas recorrências
    expect(await saveDayAsRecurrence(user.id, MON, [3], MON)).toBe(0);
    const recs = await listRecurrences(user.id);
    expect(recs).toHaveLength(2);
    expect(recs.every((r) => r.frequency === "DAYS_OF_WEEK" && r.weekdays.join() === "1,3" && r.startDate === MON)).toBe(true);
    // Na segunda as avulsas já existem: as recorrências não duplicam
    await ensureOccurrences(user.id, [[MON, WED]], MON);
    expect(await listRoutineDay(user.id, MON)).toHaveLength(2);
    expect((await listRoutineDay(user.id, WED)).map((i) => i.title)).toEqual(["Academia", "Gravar Reels"]);
  });

  it("categorias: sugeridas sem repetir e exclusão sem apagar atividades", async () => {
    const { user } = await setup();
    await createCategory(user.id, { name: "pessoal", color: "#111111", icon: "User" });
    expect(await createSuggestedCategories(user.id)).toBe(7);
    expect(await createSuggestedCategories(user.id)).toBe(0);
    const cats = await listCategories(user.id);
    expect(cats).toHaveLength(8);
    expect(cats[0]!.name).toBe("pessoal");
    await expect(createCategory(user.id, { name: "X", color: "vermelho" })).rejects.toThrow(/Cor/);
    const item = await createRoutineItem(user.id, { date: MON, title: "Com categoria", categoryId: cats[1]!.id });
    await deleteCategory(user.id, cats[1]!.id);
    expect((await listRoutineDay(user.id, MON)).find((i) => i.id === item.id)!.categoryId).toBeNull();
  });

  it("plano e revisão do dia levam a prioridade para amanhã", async () => {
    const { user } = await setup();
    expect(await getDayPlan(user.id, MON)).toBeNull();
    await saveDayPlan(user.id, MON, { priorities: ["Gravar", "", "Treinar"], dayStart: "07:00", dayEnd: "20:00", notes: "Dia cheio" });
    expect(await getDayPlan(user.id, MON)).toMatchObject({ priorities: ["Gravar", "Treinar"], dayStart: "07:00", dayEnd: "20:00", notes: "Dia cheio" });
    await expect(saveDayPlan(user.id, MON, { dayStart: "20:00", dayEnd: "07:00" })).rejects.toThrow(/expediente/);
    await expect(saveDayPlan(user.id, MON, { priorities: ["a", "b", "c", "d"] })).rejects.toThrow(/3 prioridades/);

    await saveDayReview(user.id, MON, { achievement: "Gravei 3 vídeos", tomorrowPriority: "Editar vídeos", reviewNotes: "ok" });
    const plan = await getDayPlan(user.id, MON);
    expect(plan).toMatchObject({ achievement: "Gravei 3 vídeos", tomorrowPriority: "Editar vídeos", priorities: ["Gravar", "Treinar"] });
    expect(plan!.reviewedAt).toBeInstanceOf(Date);
    expect((await getDayPlan(user.id, TUE))!.priorities).toEqual(["Editar vídeos"]);
    // Revisar de novo não repete a prioridade de amanhã
    await saveDayReview(user.id, MON, { tomorrowPriority: "Editar vídeos" });
    expect((await getDayPlan(user.id, TUE))!.priorities).toEqual(["Editar vídeos"]);
    await saveDayReview(user.id, MON, { tomorrowPriority: "Outra", carryToTomorrow: false });
    expect((await getDayPlan(user.id, TUE))!.priorities).toEqual(["Editar vídeos"]);
  });

  it("painel, mês e indicadores usam só os registros", async () => {
    const { user, turbo } = await setup();
    const cat = await createCategory(user.id, { name: "TURBO", color: "#3069a8", icon: "Rocket" });
    const a = await createRoutineItem(user.id, { date: MON, title: "Reunião", startTime: "09:00", categoryId: cat.id });
    await createRoutineItem(user.id, { date: MON, title: "Gravar", startTime: "15:00" });
    const c = await createRoutineItem(user.id, { date: MON, title: "Ignorar", startTime: "18:00" });
    await createRoutineItem(user.id, { date: TUE, title: "Terça", startTime: "08:00" });
    await setRoutineItemStatus(user.id, a.id, "DONE");
    await setRoutineItemStatus(user.id, c.id, "SKIPPED");

    const panel = await routinePanel(user.id, MON, "10:00");
    expect(panel.today).toEqual({ total: 3, done: 1, skipped: 1, pending: 1, percent: 33 });
    expect(panel.next).toMatchObject({ title: "Gravar", startTime: "15:00" });
    expect(panel.week).toMatchObject({ planned: 3, done: 1, daysWithRoutine: 1, daysAccomplished: 0 });

    await createEvent(user.id, { workspaceId: turbo.id, title: "Call", allDay: false, startDate: MON, startTime: "15:00", endDate: MON, endTime: "16:00" }, TZ);
    const month = await routineMonth(user.id, "2026-11", MON, TZ);
    expect(month[0]!.date).toBe("2026-10-26");
    const mon = month.find((d) => d.date === MON)!;
    expect(mon).toMatchObject({ inMonth: true, summary: { total: 3, done: 1 }, events: [{ title: "Call", time: "15:00" }] });
    expect(month.find((d) => d.date === "2026-10-26")!.inMonth).toBe(false);
    await createRecurrence(user.id, { title: "Muito longe", frequency: "DAILY", startDate: MON });
    const far = await routineMonth(user.id, "2027-02", MON, TZ);
    expect(far.find((d) => d.date === "2027-02-15")!.projected).toBe(1);
    expect(await listRoutineRange(user.id, "2027-02-01", "2027-02-28")).toHaveLength(0);

    const ind = await routineIndicators(user.id, TUE, TZ);
    expect(ind.hasData).toBe(true);
    expect(ind.today).toMatchObject({ planned: 1, done: 0 });
    expect(ind.week).toMatchObject({ planned: 4, done: 1, skipped: 1, percent: 25 });
    expect(ind.weekly).toHaveLength(8);
    expect(ind.monthly).toHaveLength(6);
    expect(ind.byCategory).toEqual([
      { categoryId: null, planned: 3, done: 0, percent: 0, name: "Sem categoria", color: null },
      { categoryId: cat.id, planned: 1, done: 1, percent: 100, name: "TURBO", color: "#3069a8" },
    ]);
    expect(ind.habits).toBeNull();
  });

  it("mostra compromissos, prazos e postagens do dia", async () => {
    const { user, turbo, mentoria } = await setup();
    await createEvent(user.id, { workspaceId: turbo.id, title: "Reunião com cliente", allDay: false, startDate: MON, startTime: "15:00", endDate: MON, endTime: "16:00" }, TZ);
    await createEvent(user.id, { workspaceId: turbo.id, title: "Outro dia", allDay: false, startDate: TUE, startTime: "15:00", endDate: TUE, endTime: "16:00" }, TZ);
    await createTask(user.id, { workspaceId: turbo.id, title: "Enviar relatório", dueDate: MON });
    await createScript(user.id, { workspaceId: mentoria.id, title: "Reel bastidores", postDate: MON });
    await createScript(user.id, { workspaceId: mentoria.id, title: "Outro dia", postDate: TUE });
    await createScript(user.id, { workspaceId: mentoria.id, title: "Sem dia" });

    const ctx = await routineDayContext(user.id, MON, TZ);
    expect(ctx.map((c) => [c.kind, c.title, c.startTime])).toEqual([
      ["event", "Reunião com cliente", "15:00"],
      ["task", "Enviar relatório", null],
      ["post", "Postar: Reel bastidores", null],
    ]);
    expect(ctx[0]!.endTime).toBe("16:00");
  });

  it("entra na exportação de dados da usuária", async () => {
    const { user } = await setup();
    await createRoutineItem(user.id, { date: MON, title: "Bloco exportado" });
    await createRecurrence(user.id, { title: "Recorrência exportada", frequency: "DAYS_OF_WEEK", weekdays: [1], startDate: MON });
    await createCategory(user.id, { name: "Categoria exportada" });
    await saveDayPlan(user.id, MON, { priorities: ["Prioridade exportada"] });
    const data = await exportUserData(user.id);
    expect(data.data.routineItems.map((i) => i.title)).toContain("Bloco exportado");
    expect(data.data.routineRecurrences.map((i) => i.title)).toContain("Recorrência exportada");
    expect(data.data.routineCategories.map((i) => i.name)).toContain("Categoria exportada");
    expect(data.data.dayPlans[0]!.priorities).toEqual(["Prioridade exportada"]);
  });
});

describe("exportar roteiros", () => {
  it("devolve os roteiros escolhidos na ordem pedida, sem os excluídos nem os de outra pessoa", async () => {
    const { user, mentoria, turbo } = await setup();
    const other = await setup();
    const a = await createScript(user.id, { workspaceId: mentoria.id, title: "A", hook: "Gancho A", body: "Roteiro A" });
    const b = await createScript(user.id, { workspaceId: turbo.id, title: "B", body: "Roteiro B" });
    const c = await createScript(user.id, { workspaceId: mentoria.id, title: "C" });
    const alheio = await createScript(other.user.id, { workspaceId: other.mentoria.id, title: "Alheio", body: "Segredo" });
    await deleteScript(user.id, c.id);

    const out = await scriptsForExport(user.id, [b.id, alheio.id, a.id, c.id, b.id, "inexistente"]);
    expect(out.map((i) => i.title)).toEqual(["B", "A"]);
    expect(out[1]).toMatchObject({ hook: "Gancho A", body: "Roteiro A" });
    expect(out[0]!.workspace.name).toBe(turbo.name);
    expect(await scriptsForExport(user.id, [])).toEqual([]);
    expect(await db.script.count({ where: { id: alheio.id } })).toBe(1);
  });
});
