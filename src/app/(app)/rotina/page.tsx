import type { ReactNode } from "react";
import { requireUser } from "@/server/auth/current";
import { accessibleWorkspaceIds, listWorkspaces } from "@/server/workspaces";
import { getWorkspaceFilter } from "@/server/workspace-filter";
import { listHabits } from "@/server/habits";
import {
  defaultRanges, ensureOccurrences, getDayPlan, listCategories, listRecurrences, listRoutineRange, routineDayContext, routineIndicators, routineMonth, routinePanel,
  routineSupport,
} from "@/server/routine";
import { addDaysYmd, endOfMonthYmd, greetingFor, isValidYm, startOfWeekYmd, todayYmd } from "@/lib/dates";
import { RoutineClient, type Tab } from "./routine-client";
import { HabitsClient } from "./habits-client";

export const metadata = { title: "Rotina" };

const TABS: Tab[] = ["hoje", "semana", "mes", "habitos", "indicadores"];
const PERIODS = [7, 30, 90] as const;
const isYmd = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

export default async function RoutinePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const tz = user.timezone;
  const now = new Date();
  const today = todayYmd(tz, now);
  const nowHm = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  const tab = TABS.find((t) => t === sp.aba) ?? "hoje";
  const date = isYmd(sp.dia) ? sp.dia! : today;
  const month = sp.mes && isValidYm(sp.mes) ? sp.mes : date.slice(0, 7);
  const weekStart = startOfWeekYmd(date);

  // Gera as ocorrências das recorrências (sem duplicar) para os dias em uso e recupera dias recentes
  const extra: [string, string][] = [[date, date]];
  if (tab === "semana") extra.push([weekStart, addDaysYmd(weekStart, 6)]);
  if (tab === "mes") extra.push([startOfWeekYmd(`${month}-01`), addDaysYmd(startOfWeekYmd(endOfMonthYmd(`${month}-01`)), 6)]);
  await ensureOccurrences(user.id, defaultRanges(today, extra), today);

  const [workspaces, categories, recurrences, support, panel, plan, dayItems] = await Promise.all([
    listWorkspaces(user.id),
    listCategories(user.id),
    listRecurrences(user.id),
    routineSupport(user.id),
    routinePanel(user.id, today, nowHm),
    getDayPlan(user.id, date),
    listRoutineRange(user.id, date, date),
  ]);

  const [context, weekItems, monthDays, indicators] = await Promise.all([
    tab === "hoje" ? routineDayContext(user.id, date, tz) : null,
    tab === "semana" ? listRoutineRange(user.id, weekStart, addDaysYmd(weekStart, 6)) : null,
    tab === "mes" ? routineMonth(user.id, month, today, tz) : null,
    tab === "indicadores" ? routineIndicators(user.id, today, tz) : null,
  ]);

  let habits: ReactNode = null;
  if (tab === "habitos") {
    const period = PERIODS.find((p) => String(p) === sp.periodo) ?? 30;
    const showArchived = sp.arquivados === "1";
    const from = addDaysYmd(today, -(period - 1));
    const ids = new Set(await accessibleWorkspaceIds(user.id, "habits"));
    const habitWorkspaces = workspaces.filter((w) => ids.has(w.id));
    const filter = await getWorkspaceFilter(workspaces);
    const list = await listHabits(user.id, { workspaceId: filter, from, to: today, includeInactive: showArchived }, tz);
    habits = (
      <HabitsClient
        habits={showArchived ? list.filter((h) => !h.active) : list}
        workspaces={habitWorkspaces.map((w) => ({ id: w.id, name: w.name, color: w.color, kind: w.kind }))}
        period={period}
        from={from}
        today={today}
        showArchived={showArchived}
        openNew={sp.novo === "1"}
      />
    );
  }

  return (
    <RoutineClient
      tab={tab}
      today={today}
      date={date}
      month={month}
      greeting={greetingFor(now, tz)}
      firstName={user.name.trim().split(/\s+/)[0] ?? ""}
      panel={panel}
      plan={plan}
      dayItems={dayItems}
      support={{ workspaces: workspaces.map((w) => ({ id: w.id, name: w.name, color: w.color })), categories, recurrences, ...support }}
      context={context}
      weekItems={weekItems}
      monthDays={monthDays}
      indicators={indicators}
      habits={habits}
    />
  );
}
