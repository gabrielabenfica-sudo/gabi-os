import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { ForbiddenError, listWorkspaces } from "@/server/workspaces";
import { archiveTask, createTask, deleteTask, duplicateTask, isOverdue, listTasks, setTaskDone, taskStats, updateTask } from "./tasks";
import { getTaskDay, listDayAgendaEvents, setTaskDoneOnDay } from "./tasks-day";
import { computeAutoMetric } from "./goals";
import { createTestUser } from "../../tests/factories";
import { addDaysYmd, todayYmd, ymdToDate } from "@/lib/dates";

const TZ = "America/Sao_Paulo";
// 2026-12-02 é quarta-feira; semana de 30/11 (segunda) a 06/12 (domingo)
const WED = "2026-12-02";

async function setup() {
  const user = await createTestUser();
  const [turbo, pessoal, mentoria] = await listWorkspaces(user.id);
  return { user, turbo: turbo!, pessoal: pessoal!, mentoria: mentoria! };
}

describe("tarefas do dia: lista", () => {
  it("mostra únicas no prazo e repetidas nos dias da regra, com pontos da semana e 'sem dia'", async () => {
    const { user, turbo, pessoal } = await setup();
    const once = await createTask(user.id, { workspaceId: turbo.id, title: "Enviar proposta", dueDate: WED, priority: "LOW" });
    const daily = await createTask(user.id, { workspaceId: pessoal.id, title: "Beber água", dueDate: "2026-12-01", repeat: "DAILY", priority: "HIGH" });
    const weekdays = await createTask(user.id, { workspaceId: turbo.id, title: "Responder e-mails", dueDate: "2026-11-02", repeat: "WEEKDAYS" });
    await createTask(user.id, { workspaceId: turbo.id, title: "Semanal de terça", dueDate: "2026-11-24", repeat: "WEEKLY" });
    await createTask(user.id, { workspaceId: turbo.id, title: "Encerrada", dueDate: "2026-11-01", repeat: "DAILY", repeatUntil: "2026-11-30" });
    await createTask(user.id, { workspaceId: turbo.id, title: "Sem dia" });
    const archived = await createTask(user.id, { workspaceId: turbo.id, title: "Arquivada", dueDate: WED });
    await archiveTask(user.id, archived.id);
    await duplicateTask(user.id, once.id, { asTemplate: true });

    const data = await getTaskDay(user.id, { day: WED, tz: TZ });
    expect(data.week[0]).toBe("2026-11-30");
    expect(data.week[6]).toBe("2026-12-06");
    // Pendentes por prioridade: alta, média, baixa
    expect(data.tasks.map((t) => t.title)).toEqual(["Beber água", "Responder e-mails", "Enviar proposta"]);
    expect(data.tasks.every((t) => !t.doneOnDay)).toBe(true);
    expect(data.weekCounts).toEqual({
      "2026-11-30": 2, // dias úteis + encerrada (último dia)
      "2026-12-01": 3, // água (início) + dias úteis + semanal de terça
      "2026-12-02": 3,
      "2026-12-03": 2,
      "2026-12-04": 2,
      "2026-12-05": 1, // sábado: só a água
      "2026-12-06": 1,
    });
    expect(data.undated.map((t) => t.title)).toEqual(["Sem dia"]);

    // Filtro de ambiente
    const onlyPessoal = await getTaskDay(user.id, { day: WED, tz: TZ, workspaceFilter: pessoal.id });
    expect(onlyPessoal.tasks.map((t) => t.id)).toEqual([daily.id]);
    expect(weekdays.repeat).toBe("WEEKDAYS");
  });

  it("valida a repetição e não mistura com a repetição antiga", async () => {
    const { user, turbo } = await setup();
    await expect(createTask(user.id, { workspaceId: turbo.id, title: "X", repeat: "DAILY" })).rejects.toThrow(/começa/);
    await expect(createTask(user.id, { workspaceId: turbo.id, title: "X", dueDate: WED, repeat: "DAILY", repeatUntil: "2026-12-01" })).rejects.toThrow(/antes do início/);
    await expect(
      createTask(user.id, { workspaceId: turbo.id, title: "X", dueDate: WED, repeat: "DAILY", rrule: "FREQ=WEEKLY;INTERVAL=1" }),
    ).rejects.toThrow(/só um tipo/);

    // Passar a repetir dia a dia substitui a repetição antiga
    const legacy = await createTask(user.id, { workspaceId: turbo.id, title: "Antiga", dueDate: WED, rrule: "FREQ=WEEKLY;INTERVAL=1" });
    const changed = await updateTask(user.id, legacy.id, { repeat: "WEEKLY", repeatUntil: "2027-01-31" });
    expect(changed.rrule).toBeNull();
    expect(changed.repeat).toBe("WEEKLY");
    expect(changed.repeatUntil!.toISOString().slice(0, 10)).toBe("2027-01-31");
    // Concluir a tarefa (status) não cria cópia, pois não há repetição antiga
    await setTaskDone(user.id, legacy.id, true);
    expect(await db.task.count({ where: { recurrenceParentId: legacy.id } })).toBe(0);

    // Voltar para "não repete" limpa o "repetir até"
    const back = await updateTask(user.id, legacy.id, { repeat: "NONE" });
    expect(back.repeatUntil).toBeNull();
    const hist = await db.taskHistory.findMany({ where: { taskId: legacy.id, field: "repeat" }, orderBy: { createdAt: "asc" } });
    expect(hist.map((h) => h.toValue)).toEqual(["WEEKLY", "NONE"]);
  });
});

describe("tarefas do dia: marcar como feita", () => {
  it("repetida é marcada só naquele dia, sem mudar o status; única usa o status", async () => {
    const { user, turbo } = await setup();
    const daily = await createTask(user.id, { workspaceId: turbo.id, title: "Alongar", dueDate: "2026-11-30", repeat: "DAILY" });
    const once = await createTask(user.id, { workspaceId: turbo.id, title: "Pagar boleto", dueDate: WED });

    await setTaskDoneOnDay(user.id, daily.id, WED, true, TZ);
    await setTaskDoneOnDay(user.id, daily.id, WED, true, TZ); // idempotente
    let day = await getTaskDay(user.id, { day: WED, tz: TZ });
    expect(day.tasks.find((t) => t.id === daily.id)!.doneOnDay).toBe(true);
    // Pendentes primeiro
    expect(day.tasks.map((t) => t.title)).toEqual(["Pagar boleto", "Alongar"]);
    expect((await getTaskDay(user.id, { day: "2026-12-03", tz: TZ })).tasks.find((t) => t.id === daily.id)!.doneOnDay).toBe(false);
    const stillOpen = await db.task.findUniqueOrThrow({ where: { id: daily.id }, include: { status: true } });
    expect(stillOpen.status.isDone).toBe(false);
    expect(stillOpen.completedAt).toBeNull();
    expect(await db.taskCompletion.count({ where: { taskId: daily.id } })).toBe(1);

    await setTaskDoneOnDay(user.id, daily.id, WED, false, TZ);
    day = await getTaskDay(user.id, { day: WED, tz: TZ });
    expect(day.tasks.find((t) => t.id === daily.id)!.doneOnDay).toBe(false);
    const hist = await db.taskHistory.findMany({ where: { taskId: daily.id, field: "completion" }, orderBy: { createdAt: "asc" } });
    expect(hist.map((h) => h.toValue)).toEqual(["Feita em 02/12/2026", "Desmarcada em 02/12/2026"]);

    // Fora da regra (antes do início) não aceita
    await expect(setTaskDoneOnDay(user.id, daily.id, "2026-11-29", true, TZ)).rejects.toThrow(/não acontece/);

    const res = await setTaskDoneOnDay(user.id, once.id, WED, true, TZ);
    expect(res).toEqual({ recurring: false, done: true });
    const doneOnce = await db.task.findUniqueOrThrow({ where: { id: once.id }, include: { status: true } });
    expect(doneOnce.status.isDone).toBe(true);
    day = await getTaskDay(user.id, { day: WED, tz: TZ });
    expect(day.tasks.find((t) => t.id === once.id)!.doneOnDay).toBe(true);
  });

  it("respeita permissões: outra usuária e colaboradora só leitura não marcam", async () => {
    const { user, mentoria } = await setup();
    const t = await createTask(user.id, { workspaceId: mentoria.id, title: "Mentoria", dueDate: WED, repeat: "DAILY" });
    const intruder = await createTestUser();
    await expect(setTaskDoneOnDay(intruder.id, t.id, WED, true, TZ)).rejects.toBeInstanceOf(ForbiddenError);
    expect((await getTaskDay(intruder.id, { day: WED, tz: TZ })).tasks).toHaveLength(0);

    const helper = await createTestUser();
    await db.workspaceMember.create({ data: { workspaceId: mentoria.id, userId: helper.id, role: "VIEWER", modules: ["tasks"] } });
    const seen = await getTaskDay(helper.id, { day: WED, tz: TZ, workspaceFilter: mentoria.id });
    expect(seen.tasks.map((x) => x.id)).toEqual([t.id]);
    expect(seen.agenda).toBeNull(); // sem módulo de agenda
    await expect(setTaskDoneOnDay(helper.id, t.id, WED, true, TZ)).rejects.toBeInstanceOf(ForbiddenError);
    expect(await db.taskCompletion.count()).toBe(0);
  });
});

describe("tarefas do dia: atrasos, contagens e metas", () => {
  it("repetida não fica atrasada; conta para hoje até ser marcada e entra nas concluídas do período", async () => {
    const { user, turbo } = await setup();
    const today = todayYmd(TZ);
    const daily = await createTask(user.id, { workspaceId: turbo.id, title: "Diária", dueDate: addDaysYmd(today, -3), repeat: "DAILY" });
    await createTask(user.id, { workspaceId: turbo.id, title: "Atrasada", dueDate: addDaysYmd(today, -1) });

    expect((await listTasks(user.id, { workspaceId: turbo.id, overdue: true }, TZ)).map((t) => t.title)).toEqual(["Atrasada"]);
    const all = await listTasks(user.id, { workspaceId: turbo.id }, TZ);
    expect(all.filter((t) => isOverdue(t, today)).map((t) => t.title)).toEqual(["Atrasada"]);

    let stats = await taskStats(user.id, turbo.id, TZ, { from: addDaysYmd(today, -6), to: today });
    expect(stats).toMatchObject({ overdue: 1, dueToday: 1, doneInRange: 0 });

    await setTaskDoneOnDay(user.id, daily.id, today, true, TZ);
    await setTaskDoneOnDay(user.id, daily.id, addDaysYmd(today, -1), true, TZ);
    stats = await taskStats(user.id, turbo.id, TZ, { from: addDaysYmd(today, -6), to: today });
    expect(stats).toMatchObject({ overdue: 1, dueToday: 0, doneInRange: 2 });

    // Meta automática "tarefas concluídas": cada dia marcado conta
    const goal = { workspaceId: turbo.id, autoMetric: "tasks.done", startDate: ymdToDate(addDaysYmd(today, -6)), dueDate: ymdToDate(today) };
    expect(await computeAutoMetric(user.id, goal, TZ)).toBe(2);
  });
});

describe("tarefas do dia: colocar na agenda", () => {
  it("cria, atualiza e tira o compromisso de dia inteiro que espelha a tarefa única", async () => {
    const { user, pessoal } = await setup();
    const t = await createTask(user.id, { workspaceId: pessoal.id, title: "Consulta", dueDate: WED, inAgenda: true, description: "Levar exames" });
    expect(t.agendaEventId).not.toBeNull();
    let ev = await db.calendarEvent.findUniqueOrThrow({ where: { id: t.agendaEventId! } });
    expect(ev).toMatchObject({ title: "Consulta", allDay: true, taskId: t.id, workspaceId: pessoal.id, description: "Levar exames", deletedAt: null });
    expect(ev.start.toISOString()).toBe("2026-12-02T00:00:00.000Z");
    expect(ev.end.toISOString()).toBe("2026-12-03T00:00:00.000Z");

    // Mudou o dia e o título: o compromisso acompanha, sem perder o lembrete ajustado na agenda
    await db.calendarEvent.update({ where: { id: ev.id }, data: { reminderMinutes: 60 } });
    await updateTask(user.id, t.id, { title: "Consulta médica", dueDate: "2026-12-04" });
    ev = await db.calendarEvent.findUniqueOrThrow({ where: { id: ev.id } });
    expect(ev).toMatchObject({ title: "Consulta médica", reminderMinutes: 60 });
    expect(ev.start.toISOString()).toBe("2026-12-04T00:00:00.000Z");
    expect(await db.calendarEvent.count({ where: { deletedAt: null } })).toBe(1);

    // Desmarcar tira da agenda
    const off = await updateTask(user.id, t.id, { inAgenda: false });
    expect(off.agendaEventId).toBeNull();
    expect((await db.calendarEvent.findUniqueOrThrow({ where: { id: ev.id } })).deletedAt).not.toBeNull();

    // Marcar de novo e virar repetida: sai da agenda (repetidas não vão para a agenda)
    const on = await updateTask(user.id, t.id, { inAgenda: true });
    expect(on.agendaEventId).not.toBeNull();
    const rec = await updateTask(user.id, t.id, { repeat: "WEEKLY" });
    expect(rec.agendaEventId).toBeNull();
    expect(await db.calendarEvent.count({ where: { deletedAt: null } })).toBe(0);

    // Repetida pedindo agenda: ignorado
    const r2 = await createTask(user.id, { workspaceId: pessoal.id, title: "Rep", dueDate: WED, repeat: "DAILY", inAgenda: true });
    expect(r2.agendaEventId).toBeNull();

    // Excluir a tarefa tira o compromisso
    const t3 = await createTask(user.id, { workspaceId: pessoal.id, title: "Dentista", dueDate: WED, inAgenda: true });
    await deleteTask(user.id, t3.id);
    expect((await db.calendarEvent.findUniqueOrThrow({ where: { id: t3.agendaEventId! } })).deletedAt).not.toBeNull();
  });

  it("exige permissão de escrita na agenda", async () => {
    const { user, mentoria } = await setup();
    const helper = await createTestUser();
    await db.workspaceMember.create({ data: { workspaceId: mentoria.id, userId: helper.id, role: "EDITOR", modules: ["tasks"] } });
    await expect(createTask(helper.id, { workspaceId: mentoria.id, title: "X", dueDate: WED, inAgenda: true })).rejects.toBeInstanceOf(ForbiddenError);
    expect(await db.task.count()).toBe(0);
    const ok = await createTask(helper.id, { workspaceId: mentoria.id, title: "Sem agenda", dueDate: WED });
    expect(ok.agendaEventId).toBeNull();
    // A dona colocou na agenda; a colaboradora sem agenda não consegue mudar o dia
    await updateTask(user.id, ok.id, { inAgenda: true });
    await expect(updateTask(helper.id, ok.id, { dueDate: "2026-12-05" })).rejects.toBeInstanceOf(ForbiddenError);
    expect((await db.task.findUniqueOrThrow({ where: { id: ok.id } })).dueDate!.toISOString().slice(0, 10)).toBe(WED);
  });
});

describe("tarefas do dia: compromissos da Google Agenda", () => {
  it("lista só os eventos do Google no dia (dia inteiro e com horário), sem o espelho das tarefas", async () => {
    const { user, turbo, pessoal } = await setup();
    const conn = await db.calendarConnection.create({ data: { userId: user.id, provider: "google", accountEmail: "gabi@gmail.com", status: "PENDING" } });
    const cal = await db.externalCalendar.create({ data: { connectionId: conn.id, externalId: "primary", name: "Pessoal Google", color: "#3366ff", workspaceId: pessoal.id } });
    const g = (data: { title: string; start: string; end: string; allDay?: boolean; rrule?: string; taskId?: string; ws?: string }) =>
      db.calendarEvent.create({
        data: {
          workspaceId: data.ws ?? pessoal.id, title: data.title, start: new Date(data.start), end: new Date(data.end), allDay: data.allDay ?? false,
          rrule: data.rrule ?? null, taskId: data.taskId ?? null, externalCalendarId: cal.id, externalId: data.title, syncState: "SYNCED",
        },
      });
    // 14h–15h em São Paulo (UTC-3)
    await g({ title: "Reunião", start: "2026-12-02T17:00:00Z", end: "2026-12-02T18:00:00Z" });
    await g({ title: "Feriado", start: "2026-12-02T00:00:00Z", end: "2026-12-03T00:00:00Z", allDay: true });
    await g({ title: "Ontem dia inteiro", start: "2026-12-01T00:00:00Z", end: "2026-12-02T00:00:00Z", allDay: true });
    await g({ title: "Terapia", start: "2026-11-25T12:00:00Z", end: "2026-11-25T13:00:00Z", rrule: "FREQ=WEEKLY;INTERVAL=1" });
    await g({ title: "Amanhã 00h30", start: "2026-12-03T03:30:00Z", end: "2026-12-03T04:00:00Z" });
    const task = await createTask(user.id, { workspaceId: pessoal.id, title: "Ligada", dueDate: WED });
    await g({ title: "Espelho", start: "2026-12-02T00:00:00Z", end: "2026-12-03T00:00:00Z", allDay: true, taskId: task.id });
    // Evento só do app (sem Google) não entra
    await db.calendarEvent.create({ data: { workspaceId: pessoal.id, title: "Local", start: new Date("2026-12-02T15:00:00Z"), end: new Date("2026-12-02T16:00:00Z") } });

    const list = await listDayAgendaEvents(user.id, WED, TZ);
    expect(list!.map((e) => [e.title, e.startTime, e.endTime])).toEqual([
      ["Feriado", null, null],
      ["Terapia", "09:00", "10:00"],
      ["Reunião", "14:00", "15:00"],
    ]);
    expect(list![0]).toMatchObject({ calendarName: "Pessoal Google", color: "#3366ff" });
    expect((await getTaskDay(user.id, { day: WED, tz: TZ })).agenda!.map((e) => e.title)).toEqual(["Feriado", "Terapia", "Reunião"]);
    expect(await listDayAgendaEvents(user.id, WED, TZ, turbo.id)).toEqual([]);
  });
});
