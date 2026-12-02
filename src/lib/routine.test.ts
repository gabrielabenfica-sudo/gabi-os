import { describe, expect, it } from "vitest";
import {
  daySummary, describeFrequency, durationLabel, findOverlaps, freeSlots, missingOccurrences, monthlySeries, nextActivity, occursOn, periodStats, positionBetween,
  routineKey, sortDay, sortRoutine, statsByCategory, toMinutes, weekConsistency, weekdaysLabel, weeklySeries, type RecurrenceRule, type RoutineStatusKey,
} from "./routine";

const item = (id: string, startTime: string | null, endTime: string | null) => ({ id, startTime, endTime, title: id });

describe("rotina do dia", () => {
  it("converte horário em minutos", () => {
    expect(toMinutes("00:00")).toBe(0);
    expect(toMinutes("07:30")).toBe(450);
    expect(toMinutes("23:59")).toBe(1439);
  });

  it("ordena por horário e deixa os itens sem horário no fim, na ordem original", () => {
    const sorted = sortRoutine([item("livre1", null, null), item("almoco", "12:00", "13:00"), item("livre2", null, null), item("academia", "06:30", "07:30"), item("reuniao", "12:00", "12:30")]);
    expect(sorted.map((i) => i.id)).toEqual(["academia", "reuniao", "almoco", "livre1", "livre2"]);
  });

  it("detecta sobreposição, mas não blocos que só encostam", () => {
    const overlaps = findOverlaps([
      item("a", "08:00", "09:00"),
      item("b", "09:00", "10:00"), // encosta em a
      item("c", "09:30", "11:00"), // sobrepõe b
      item("d", "13:00", null), // sem fim: não entra
      item("e", "10:30", "10:45"), // dentro de c
    ]);
    expect([...overlaps].sort()).toEqual(["b", "c", "e"]);
  });

  it("calcula duração legível", () => {
    expect(durationLabel("08:00", "09:30")).toBe("1h30");
    expect(durationLabel("08:00", "10:00")).toBe("2h");
    expect(durationLabel("08:00", "08:45")).toBe("45 min");
    expect(durationLabel("09:00", "08:00")).toBeNull();
    expect(durationLabel("09:00", null)).toBeNull();
  });

  it("gera a mesma chave para o mesmo bloco, ignorando maiúsculas e espaços", () => {
    expect(routineKey({ title: " Academia ", startTime: "06:30" })).toBe(routineKey({ title: "academia", startTime: "06:30" }));
    expect(routineKey({ title: "Academia", startTime: null })).not.toBe(routineKey({ title: "Academia", startTime: "06:30" }));
  });

  it("descreve os dias da semana", () => {
    expect(weekdaysLabel([0, 1, 2, 3, 4, 5, 6])).toBe("Todos os dias");
    expect(weekdaysLabel([5, 4, 3, 2, 1])).toBe("Seg a Sex");
    expect(weekdaysLabel([6, 0])).toBe("Fins de semana");
    expect(weekdaysLabel([1, 3])).toBe("Seg, Qua");
    expect(weekdaysLabel([])).toBe("Nenhum dia");
  });
});

const rule = (r: Partial<RecurrenceRule>): RecurrenceRule => ({ frequency: "DAILY", weekdays: [], dayOfMonth: null, interval: 1, startDate: "2026-10-01", endDate: null, ...r });

describe("recorrências", () => {
  it("cada frequência cai nos dias certos", () => {
    expect(occursOn(rule({}), "2026-10-03")).toBe(true);
    expect(occursOn(rule({}), "2026-09-30")).toBe(false); // antes do início
    expect(occursOn(rule({ endDate: "2026-10-10" }), "2026-10-11")).toBe(false); // depois do fim
    expect(occursOn(rule({ endDate: "2026-10-10" }), "2026-10-10")).toBe(true);
    expect(occursOn(rule({ active: false }), "2026-10-05")).toBe(false);
    expect(occursOn(rule({ frequency: "WEEKDAYS" }), "2026-10-03")).toBe(false); // sábado
    expect(occursOn(rule({ frequency: "WEEKDAYS" }), "2026-10-05")).toBe(true); // segunda
    expect(occursOn(rule({ frequency: "DAYS_OF_WEEK", weekdays: [2, 4] }), "2026-10-06")).toBe(true); // terça
    expect(occursOn(rule({ frequency: "DAYS_OF_WEEK", weekdays: [2, 4] }), "2026-10-07")).toBe(false);
    expect(occursOn(rule({ frequency: "DAYS_OF_WEEK", weekdays: [] }), "2026-10-07")).toBe(false);
  });

  it("semanal a cada N semanas, com ou sem dias escolhidos", () => {
    // Início na semana de 01/10 (quinta): conta semanas a partir da segunda 28/09
    const quinzenal = rule({ frequency: "WEEKLY", interval: 2, weekdays: [1] });
    expect(["2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26"].map((d) => occursOn(quinzenal, d))).toEqual([false, true, false, true]);
    // Sem dias escolhidos: o dia da semana do início (quinta)
    const semanal = rule({ frequency: "WEEKLY" });
    expect(occursOn(semanal, "2026-10-08")).toBe(true);
    expect(occursOn(semanal, "2026-10-09")).toBe(false);
  });

  it("mensal: dia 31 vira o último dia em meses menores; a cada N meses", () => {
    const mensal = rule({ frequency: "MONTHLY", dayOfMonth: 31, startDate: "2026-01-01" });
    expect(occursOn(mensal, "2026-02-28")).toBe(true);
    expect(occursOn(mensal, "2026-04-30")).toBe(true);
    expect(occursOn(mensal, "2026-05-30")).toBe(false);
    expect(occursOn(mensal, "2026-05-31")).toBe(true);
    // Sem dia do mês: o dia do início; a cada 3 meses
    const trimestral = rule({ frequency: "MONTHLY", interval: 3, startDate: "2026-01-15" });
    expect(["2026-01-15", "2026-02-15", "2026-04-15", "2026-04-14", "2026-07-15"].map((d) => occursOn(trimestral, d))).toEqual([true, false, true, false, true]);
  });

  it("a cada N dias a partir do início", () => {
    const tres = rule({ frequency: "INTERVAL", interval: 3 });
    expect(["2026-10-01", "2026-10-02", "2026-10-04", "2026-10-07", "2026-10-08"].map((d) => occursOn(tres, d))).toEqual([true, false, true, true, false]);
  });

  it("descreve a frequência", () => {
    expect(describeFrequency(rule({}))).toBe("Todos os dias");
    expect(describeFrequency(rule({ frequency: "WEEKDAYS" }))).toBe("Dias úteis");
    expect(describeFrequency(rule({ frequency: "DAYS_OF_WEEK", weekdays: [3, 1] }))).toBe("seg, qua");
    expect(describeFrequency(rule({ frequency: "WEEKLY", interval: 2, weekdays: [1] }))).toBe("A cada 2 semanas (seg)");
    expect(describeFrequency(rule({ frequency: "MONTHLY", dayOfMonth: 10 }))).toBe("Todo mês, dia 10");
    expect(describeFrequency(rule({ frequency: "INTERVAL", interval: 3 }))).toBe("A cada 3 dias");
  });

  it("não duplica ocorrência já gerada, movida ou removida, nem item avulso igual", () => {
    const m = { ...rule({}), id: "m", title: "Leitura", startTime: "06:30" };
    const days = ["2026-10-05", "2026-10-06", "2026-10-07"];
    const base = { title: "Leitura", startTime: "06:30", removed: false };
    const existing = [
      { ...base, recurrenceId: "m", date: "2026-10-05", originDate: "2026-10-05" },
      { ...base, recurrenceId: "m", date: "2026-10-09", originDate: "2026-10-06" }, // movida para outro dia
      { ...base, recurrenceId: "m", date: "2026-10-07", originDate: "2026-10-07", removed: true },
    ];
    expect(missingOccurrences([m], existing, days)).toHaveLength(0);
    expect(missingOccurrences([m], [], days).map((o) => o.date)).toEqual(days);
    // Item avulso igual (mesmo horário e título, ignorando maiúsculas) evita duplicar; removido não
    const manual = { recurrenceId: null, originDate: null, date: "2026-10-05", title: "leitura", startTime: "06:30", removed: false };
    expect(missingOccurrences([m], [manual], ["2026-10-05"])).toHaveLength(0);
    expect(missingOccurrences([m], [{ ...manual, removed: true }], ["2026-10-05"])).toHaveLength(1);
    // Mesmo dia pedido duas vezes: uma ocorrência só
    expect(missingOccurrences([m], [], ["2026-10-05", "2026-10-05"])).toHaveLength(1);
  });
});

const st = (id: string, date: string, status: RoutineStatusKey, extra: Partial<{ startTime: string | null; endTime: string | null; removed: boolean; movedTo: string | null; categoryId: string | null }> = {}) => ({
  id, date, status, startTime: null, endTime: null, removed: false, movedTo: null, categoryId: null, ...extra,
});

describe("resumo do dia e indicadores", () => {
  const dia = [
    st("a", "2026-10-05", "DONE", { startTime: "08:00", endTime: "10:00" }),
    st("b", "2026-10-05", "PENDING", { startTime: "12:00", endTime: "13:00" }),
    st("c", "2026-10-05", "SKIPPED"),
    st("d", "2026-10-05", "PENDING", { movedTo: "2026-10-06" }),
    st("e", "2026-10-05", "DONE", { removed: true }),
    st("f", "2026-10-05", "IN_PROGRESS", { startTime: "15:00" }),
  ];

  it("resume o dia só com as visíveis (ignoradas contam como planejadas)", () => {
    expect(daySummary(dia)).toEqual({ total: 4, done: 1, skipped: 1, pending: 2, percent: 25 });
    expect(daySummary([])).toEqual({ total: 0, done: 0, skipped: 0, pending: 0, percent: 0 });
  });

  it("acha a próxima atividade com horário", () => {
    expect(nextActivity(dia, "07:00")?.id).toBe("b");
    expect(nextActivity(dia, "12:30")?.id).toBe("f");
    expect(nextActivity(dia, "16:00")).toBeNull();
  });

  it("calcula horários livres dentro do expediente", () => {
    expect(freeSlots(dia, "07:00", "16:00")).toEqual([
      { start: "07:00", end: "08:00", minutes: 60 },
      { start: "10:00", end: "12:00", minutes: 120 },
      { start: "13:00", end: "15:00", minutes: 120 },
      { start: "15:30", end: "16:00", minutes: 30 },
    ]);
    expect(freeSlots([], "06:00", "06:10")).toEqual([]);
  });

  it("ordena por posição e calcula posição entre vizinhos", () => {
    const items = [{ id: "x", startTime: "09:00", position: 540 }, { id: "y", startTime: null, position: null }, { id: "z", startTime: "10:00", position: 300 }];
    expect(sortDay(items).map((i) => i.id)).toEqual(["z", "x", "y"]);
    expect(positionBetween(540, 600)).toBe(570);
    expect(positionBetween(null, 600)).toBe(599);
    expect(positionBetween(540, null)).toBe(541);
    expect(positionBetween(null, null)).toBe(1440);
  });

  it("planejado × executado, consistência da semana e séries", () => {
    // 2026-11-04 é quarta; semana começa na segunda 02/11
    const items = [
      st("1", "2026-11-02", "DONE"), st("2", "2026-11-02", "DONE", { categoryId: "k" }), // 100%
      st("3", "2026-11-03", "DONE", { categoryId: "k" }), st("4", "2026-11-03", "PENDING"), // 50%
      st("5", "2026-11-04", "SKIPPED"), // 0%
      st("6", "2026-11-05", "DONE"), // amanhã: fora
      st("7", "2026-10-30", "DONE"), // semana passada
    ];
    expect(periodStats(items, "2026-11-02", "2026-11-04")).toEqual({ planned: 5, done: 3, skipped: 1, pending: 1, percent: 60 });
    expect(periodStats(items, "2026-12-01", "2026-12-31").percent).toBeNull();
    expect(weekConsistency(items, "2026-11-04")).toMatchObject({ percent: 60, daysWithRoutine: 3, daysAccomplished: 1 });
    const weeks = weeklySeries(items, "2026-11-04", 2);
    expect(weeks.map((w) => [w.label, w.planned, w.done])).toEqual([["26/10", 1, 1], ["02/11", 5, 3]]);
    const months = monthlySeries(items, "2026-11-04", 2);
    expect(months.map((m) => [m.label, m.planned])).toEqual([["out/2026", 1], ["nov/2026", 5]]);
    expect(statsByCategory(items, "2026-11-01", "2026-11-04")).toEqual([
      { categoryId: null, planned: 3, done: 1, percent: 33 },
      { categoryId: "k", planned: 2, done: 2, percent: 100 },
    ]);
  });
});
