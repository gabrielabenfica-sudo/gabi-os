/**
 * Regras puras da rotina: ordenação, conflitos, recorrências, resumo do dia,
 * horários livres e indicadores. Nada aqui acessa o banco.
 */
import { addDaysYmd, addMonthsYm, dayOfMonthYmd, endOfMonthYmd, formatYm, startOfWeekYmd, weekdayOfYmd } from "@/lib/dates";

export type RoutineLike = { id: string; startTime: string | null; endTime: string | null; title: string };

export const WEEKDAY_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;
export const WEEKDAY_NAME = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"] as const;

// ─── Status, frequências e categorias ─────────────────────────

export type RoutineStatusKey = "PENDING" | "IN_PROGRESS" | "DONE" | "SKIPPED";
export const STATUS_LABEL: Record<RoutineStatusKey, string> = { PENDING: "Pendente", IN_PROGRESS: "Em andamento", DONE: "Concluída", SKIPPED: "Ignorada" };
export const STATUS_ORDER: RoutineStatusKey[] = ["PENDING", "IN_PROGRESS", "DONE", "SKIPPED"];

export type FrequencyKey = "DAILY" | "WEEKDAYS" | "DAYS_OF_WEEK" | "WEEKLY" | "MONTHLY" | "INTERVAL";
export const FREQUENCY_LABEL: Record<FrequencyKey, string> = {
  DAILY: "Todos os dias",
  WEEKDAYS: "Dias úteis (seg a sex)",
  DAYS_OF_WEEK: "Dias específicos da semana",
  WEEKLY: "Semanalmente",
  MONTHLY: "Mensalmente",
  INTERVAL: "A cada N dias",
};

/** Ícones disponíveis para as categorias (nomes do lucide). */
export const CATEGORY_ICONS = [
  ["Circle", "Círculo"], ["User", "Pessoa"], ["Briefcase", "Maleta"], ["Rocket", "Foguete"], ["GraduationCap", "Formatura"], ["BookOpen", "Livro"],
  ["Sparkles", "Brilho"], ["HeartPulse", "Saúde"], ["Sprout", "Broto"], ["Dumbbell", "Academia"], ["Home", "Casa"], ["Coffee", "Café"],
  ["Star", "Estrela"], ["Sun", "Sol"], ["Users", "Pessoas"], ["Music", "Música"],
] as const;
export type CategoryIcon = (typeof CATEGORY_ICONS)[number][0];
export const CATEGORY_ICON_NAMES = CATEGORY_ICONS.map(([v]) => v) as CategoryIcon[];

/** Sugestões de categorias (criadas só quando a usuária pede). */
export const SUGGESTED_CATEGORIES: { name: string; color: string; icon: CategoryIcon }[] = [
  { name: "Pessoal", color: "#A66F7C", icon: "User" },
  { name: "Trabalho", color: "#5a6b7d", icon: "Briefcase" },
  { name: "TURBO", color: "#3069a8", icon: "Rocket" },
  { name: "Mentoria ROOT", color: "#c0587a", icon: "GraduationCap" },
  { name: "Estudos", color: "#6b5bb5", icon: "BookOpen" },
  { name: "Espiritualidade", color: "#b7791f", icon: "Sparkles" },
  { name: "Saúde e bem-estar", color: "#2f855a", icon: "HeartPulse" },
  { name: "Desenvolvimento pessoal", color: "#0f766e", icon: "Sprout" },
];

// ─── Horários ──────────────────────────────────────────────────

/** "HH:MM" → minutos desde 00:00. */
export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/** Minutos desde 00:00 → "HH:MM". */
export function fromMinutes(mins: number): string {
  return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
}

/** Posição padrão no dia: minutos do início (sem horário vai para o fim). */
export function defaultPosition(startTime: string | null | undefined): number {
  return startTime ? toMinutes(startTime) : 1440;
}

/** Posição entre dois vizinhos (para reordenar arrastando). */
export function positionBetween(before: number | null, after: number | null): number {
  if (before == null && after == null) return 1440;
  if (before == null) return after! - 1;
  if (after == null) return before + 1;
  return (before + after) / 2;
}

/** Itens com horário primeiro, em ordem de início; depois os "sem horário", na ordem em que vieram. */
export function sortRoutine<T extends RoutineLike>(items: T[]): T[] {
  return items
    .map((item, i) => ({ item, i }))
    .sort((a, b) => {
      const sa = a.item.startTime, sb = b.item.startTime;
      if (sa && sb) return sa === sb ? (a.item.endTime ?? "").localeCompare(b.item.endTime ?? "") || a.i - b.i : sa.localeCompare(sb);
      if (sa) return -1;
      if (sb) return 1;
      return a.i - b.i;
    })
    .map((x) => x.item);
}

/** Ordem do dia: posição (padrão = horário), depois horário, depois a ordem em que vieram. */
export function sortDay<T extends { startTime: string | null; position?: number | null }>(items: T[]): T[] {
  return items
    .map((item, i) => ({ item, i }))
    .sort((a, b) => {
      const pa = a.item.position ?? defaultPosition(a.item.startTime);
      const pb = b.item.position ?? defaultPosition(b.item.startTime);
      if (pa !== pb) return pa - pb;
      return (a.item.startTime ?? "99").localeCompare(b.item.startTime ?? "99") || a.i - b.i;
    })
    .map((x) => x.item);
}

/**
 * Ids dos blocos que se sobrepõem a outro. Só contam blocos com início e fim;
 * encostar (um termina 10:00, outro começa 10:00) não é conflito.
 */
export function findOverlaps(items: RoutineLike[]): Set<string> {
  const blocks = items
    .filter((i) => i.startTime && i.endTime && toMinutes(i.endTime) > toMinutes(i.startTime))
    .map((i) => ({ id: i.id, s: toMinutes(i.startTime!), e: toMinutes(i.endTime!) }))
    .sort((a, b) => a.s - b.s);
  const out = new Set<string>();
  for (let i = 0; i < blocks.length; i++) {
    for (let j = i + 1; j < blocks.length && blocks[j]!.s < blocks[i]!.e; j++) {
      out.add(blocks[i]!.id);
      out.add(blocks[j]!.id);
    }
  }
  return out;
}

/** "1h30", "45 min" — ou null quando não há início e fim válidos. */
export function durationLabel(start: string | null, end: string | null): string | null {
  if (!start || !end) return null;
  const mins = toMinutes(end) - toMinutes(start);
  if (mins <= 0) return null;
  const h = Math.floor(mins / 60), m = mins % 60;
  if (!h) return `${m} min`;
  return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
}

/** Chave para não duplicar um bloco (copiar dia, recorrência × item avulso). */
export function routineKey(i: { title: string; startTime: string | null }) {
  return `${i.startTime ?? "--:--"}|${i.title.trim().toLocaleLowerCase("pt-BR")}`;
}

/** Texto curto dos dias da semana ("Todos os dias", "Seg a Sex", "Seg, Qua"). */
export function weekdaysLabel(days: number[]): string {
  const set = [...new Set(days)].filter((d) => d >= 0 && d <= 6).sort((a, b) => a - b);
  if (set.length === 7) return "Todos os dias";
  if (set.length === 5 && [1, 2, 3, 4, 5].every((d) => set.includes(d))) return "Seg a Sex";
  if (set.length === 2 && set.includes(0) && set.includes(6)) return "Fins de semana";
  if (!set.length) return "Nenhum dia";
  return set.map((d) => WEEKDAY_SHORT[d]).join(", ");
}

/** "segunda-feira, 26 de outubro de 2026" para uma data "YYYY-MM-DD". */
export function longDate(ymd: string) {
  return new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${ymd}T12:00:00Z`));
}

/** "02/11" para uma data "YYYY-MM-DD". */
export const shortDate = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;

// ─── Recorrências ──────────────────────────────────────────────

export type RecurrenceRule = {
  active?: boolean;
  frequency: FrequencyKey;
  weekdays: number[];
  dayOfMonth: number | null;
  interval: number;
  startDate: string;
  endDate: string | null;
};

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const monthsBetween = (a: string, b: string) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));

/** A atividade recorrente acontece neste dia? */
export function occursOn(r: RecurrenceRule, ymd: string): boolean {
  if (r.active === false) return false;
  if (ymd < r.startDate) return false;
  if (r.endDate && ymd > r.endDate) return false;
  const wd = weekdayOfYmd(ymd);
  const n = Math.max(1, Math.floor(r.interval) || 1);
  switch (r.frequency) {
    case "DAILY":
      return true;
    case "WEEKDAYS":
      return wd >= 1 && wd <= 5;
    case "DAYS_OF_WEEK":
      return r.weekdays.includes(wd);
    case "WEEKLY": {
      const target = r.weekdays.length ? r.weekdays : [weekdayOfYmd(r.startDate)];
      if (!target.includes(wd)) return false;
      const weeks = daysBetween(startOfWeekYmd(r.startDate), startOfWeekYmd(ymd)) / 7;
      return weeks % n === 0;
    }
    case "MONTHLY": {
      const day = r.dayOfMonth || Number(r.startDate.slice(8, 10));
      if (ymd !== dayOfMonthYmd(ymd.slice(0, 7), day)) return false;
      return monthsBetween(r.startDate, ymd) % n === 0;
    }
    case "INTERVAL":
      return daysBetween(r.startDate, ymd) % n === 0;
    default:
      return false;
  }
}

const wdShort = (days: number[]) => [...days].sort((a, b) => a - b).map((d) => WEEKDAY_SHORT[d]!.toLocaleLowerCase("pt-BR")).join(", ");

/** "Todos os dias", "Dias úteis", "A cada 2 semanas (seg)", "Todo mês, dia 10"… */
export function describeFrequency(r: Pick<RecurrenceRule, "frequency" | "weekdays" | "dayOfMonth" | "interval">): string {
  const n = Math.max(1, Math.floor(r.interval) || 1);
  switch (r.frequency) {
    case "DAILY":
      return "Todos os dias";
    case "WEEKDAYS":
      return "Dias úteis";
    case "DAYS_OF_WEEK":
      if (r.weekdays.length === 7) return "Todos os dias";
      return r.weekdays.length ? wdShort(r.weekdays) : "Nenhum dia";
    case "WEEKLY":
      return `${n === 1 ? "Toda semana" : `A cada ${n} semanas`}${r.weekdays.length ? ` (${wdShort(r.weekdays)})` : ""}`;
    case "MONTHLY":
      return `${n === 1 ? "Todo mês" : `A cada ${n} meses`}${r.dayOfMonth ? `, dia ${r.dayOfMonth}` : ""}`;
    case "INTERVAL":
      return n === 1 ? "Todos os dias" : `A cada ${n} dias`;
    default:
      return "—";
  }
}

export type ExistingOccurrence = {
  recurrenceId: string | null;
  originDate: string | null;
  date: string;
  title: string;
  startTime: string | null;
  removed: boolean;
};

/**
 * Ocorrências que faltam criar para os dias informados. Não duplica: pula se já existe
 * ocorrência da mesma recorrência para o dia de origem (mesmo movida, removida ou
 * transferida) ou um item avulso com o mesmo horário e título no dia.
 */
export function missingOccurrences<R extends RecurrenceRule & { id: string; title: string; startTime: string | null }>(
  recurrences: R[],
  existing: ExistingOccurrence[],
  days: string[],
): { recurrence: R; date: string }[] {
  const byOrigin = new Set(existing.filter((i) => i.recurrenceId).map((i) => `${i.recurrenceId}|${i.originDate ?? i.date}`));
  const manual = new Set(existing.filter((i) => !i.recurrenceId && !i.removed).map((i) => `${i.date}|${routineKey(i)}`));
  const out: { recurrence: R; date: string }[] = [];
  for (const d of days) {
    for (const r of recurrences) {
      if (!occursOn(r, d)) continue;
      if (byOrigin.has(`${r.id}|${d}`)) continue;
      if (manual.has(`${d}|${routineKey(r)}`)) continue;
      out.push({ recurrence: r, date: d });
      byOrigin.add(`${r.id}|${d}`);
    }
  }
  return out;
}

// ─── Resumo do dia ─────────────────────────────────────────────

export type StatusLike = { status: RoutineStatusKey; removed?: boolean; movedTo?: string | null };

/** Visível no dia: não removida nem transferida. */
export const isVisible = (i: StatusLike) => !i.removed && !i.movedTo;
export const isDone = (i: StatusLike) => i.status === "DONE";

/**
 * Resumo do dia (só itens visíveis). Ignoradas contam no total (planejadas e não
 * executadas), como no Base44; o percentual é concluídas ÷ total.
 */
export function daySummary(items: StatusLike[]) {
  const vis = items.filter(isVisible);
  const done = vis.filter(isDone).length;
  const skipped = vis.filter((i) => i.status === "SKIPPED").length;
  const total = vis.length;
  return { total, done, skipped, pending: total - done - skipped, percent: total ? Math.round((done * 100) / total) : 0 };
}

/** Próxima atividade (ainda não concluída nem ignorada) a partir de "HH:MM". */
export function nextActivity<T extends StatusLike & { startTime: string | null }>(items: T[], nowHm: string): T | null {
  return (
    items
      .filter((i) => isVisible(i) && i.status !== "DONE" && i.status !== "SKIPPED" && i.startTime && i.startTime >= nowHm)
      .sort((a, b) => a.startTime!.localeCompare(b.startTime!))[0] ?? null
  );
}

/** Faixas livres (≥ `min` minutos) entre os blocos com horário, dentro do expediente. */
export function freeSlots(items: (StatusLike & { startTime: string | null; endTime: string | null })[], dayStart = "06:00", dayEnd = "22:00", min = 15) {
  const start = toMinutes(dayStart);
  const end = toMinutes(dayEnd);
  const blocks = items
    .filter((i) => isVisible(i) && i.status !== "SKIPPED" && i.startTime)
    .map((i) => [toMinutes(i.startTime!), i.endTime ? toMinutes(i.endTime) : toMinutes(i.startTime!) + 30] as const)
    .sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  let cur = start;
  for (const [s, e] of blocks) {
    if (s - cur >= min && s > start) out.push([cur, Math.min(s, end)]);
    cur = Math.max(cur, e);
    if (cur >= end) break;
  }
  if (end - cur >= min) out.push([cur, end]);
  return out.filter(([s, e]) => e - s >= min).map(([s, e]) => ({ start: fromMinutes(s), end: fromMinutes(e), minutes: e - s }));
}

// ─── Indicadores ───────────────────────────────────────────────

export type DatedStatus = StatusLike & { date: string; categoryId?: string | null };

/** Planejado × executado num período (transferidas contam só no dia de destino). */
export function periodStats(items: DatedStatus[], from: string, to: string) {
  const l = items.filter((i) => i.date >= from && i.date <= to && isVisible(i));
  const done = l.filter(isDone).length;
  const skipped = l.filter((i) => i.status === "SKIPPED").length;
  return { planned: l.length, done, skipped, pending: l.length - done - skipped, percent: l.length ? Math.round((done * 100) / l.length) : null };
}
export type PeriodStats = ReturnType<typeof periodStats>;

/** Últimas `weeks` semanas (segunda a domingo), até hoje. */
export function weeklySeries(items: DatedStatus[], today: string, weeks = 8) {
  const thisWeek = startOfWeekYmd(today);
  return Array.from({ length: weeks }, (_, k) => {
    const s = addDaysYmd(thisWeek, -7 * (weeks - 1 - k));
    const e = addDaysYmd(s, 6);
    return { label: shortDate(s), from: s, to: e, ...periodStats(items, s, e < today ? e : today) };
  });
}

/** Últimos `months` meses, até hoje. */
export function monthlySeries(items: DatedStatus[], today: string, months = 6) {
  const ym = today.slice(0, 7);
  return Array.from({ length: months }, (_, k) => {
    const m = addMonthsYm(ym, -(months - 1 - k));
    const s = `${m}-01`;
    const e = endOfMonthYmd(s);
    return { label: formatYm(m, true), from: s, to: e, ...periodStats(items, s, e < today ? e : today) };
  });
}

/** Consistência da semana (segunda → hoje): % concluído e dias com ≥ 80% cumprido. */
export function weekConsistency(items: DatedStatus[], today: string) {
  const s = startOfWeekYmd(today);
  const st = periodStats(items, s, today);
  let daysWithRoutine = 0;
  let daysAccomplished = 0;
  for (let d = s; d <= today; d = addDaysYmd(d, 1)) {
    const p = periodStats(items, d, d);
    if (!p.planned) continue;
    daysWithRoutine++;
    if ((p.percent ?? 0) >= 80) daysAccomplished++;
  }
  return { ...st, daysWithRoutine, daysAccomplished };
}

/** Planejado × executado por categoria num período (null = sem categoria). */
export function statsByCategory(items: DatedStatus[], from: string, to: string) {
  const map = new Map<string | null, { planned: number; done: number }>();
  for (const i of items) {
    if (i.date < from || i.date > to || !isVisible(i)) continue;
    const k = i.categoryId ?? null;
    const c = map.get(k) ?? { planned: 0, done: 0 };
    c.planned++;
    if (isDone(i)) c.done++;
    map.set(k, c);
  }
  return [...map.entries()].map(([categoryId, v]) => ({ categoryId, ...v, percent: Math.round((v.done * 100) / v.planned) })).sort((a, b) => b.planned - a.planned);
}
