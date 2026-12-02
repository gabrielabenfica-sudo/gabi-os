import { requireUser } from "@/server/auth/current";
import { db } from "@/server/db";
import { accessibleWorkspaceIds, listWorkspaces } from "@/server/workspaces";
import { getWorkspaceFilter } from "@/server/workspace-filter";
import { listAssignees, listLabels, listProjects, listTasks, type TaskFilters } from "@/server/tasks";
import { getTaskDay } from "@/server/tasks-day";
import { dateToYmd, todayYmd, ymdToDate } from "@/lib/dates";
import { TasksClient, type TasksView } from "./tasks-client";

export const metadata = { title: "Tarefas" };

const VIEWS: TasksView[] = ["dia", "kanban", "lista", "calendario", "linha", "responsavel", "projeto"];

type SP = Record<string, string | undefined>;

export default async function TasksPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const allWorkspaces = await listWorkspaces(user.id);
  const [taskWsIdList, calendarWsIds] = await Promise.all([accessibleWorkspaceIds(user.id, "tasks"), accessibleWorkspaceIds(user.id, "calendar")]);
  const taskWsIds = new Set(taskWsIdList);
  const workspaces = allWorkspaces.filter((w) => taskWsIds.has(w.id));
  const agendaWorkspaceIds = allWorkspaces.filter((w) => w.role !== "VIEWER" && calendarWsIds.includes(w.id)).map((w) => w.id);
  const filter = await getWorkspaceFilter(allWorkspaces);
  // A lista "Dia" é a visualização padrão; as demais continuam no seletor
  const view: TasksView = VIEWS.includes(sp.view as TasksView) ? (sp.view as TasksView) : "dia";
  const today = todayYmd(user.timezone);
  const day = sp.dia && /^\d{4}-\d{2}-\d{2}$/.test(sp.dia) && dateToYmd(ymdToDate(sp.dia)) === sp.dia ? sp.dia : today;

  // O Kanban mostra um ambiente por vez (cada ambiente tem suas colunas)
  const boardWs =
    (sp.ws && workspaces.some((w) => w.id === sp.ws) && sp.ws) ||
    (filter !== "all" ? filter : undefined) ||
    workspaces[0]?.id;
  const scope = view === "kanban" ? boardWs ?? "all" : filter;

  const filters: TaskFilters = {
    workspaceId: scope,
    search: sp.q,
    projectId: sp.projeto,
    labelId: sp.etiqueta,
    assignee: sp.resp,
    priority: (["LOW", "MEDIUM", "HIGH", "URGENT"] as const).find((p) => p === sp.prioridade),
    overdue: sp.atrasadas === "1",
    includeDone: view === "kanban" ? true : sp.concluidas === "1",
    includeArchived: sp.arquivadas === "1",
    templates: sp.modelos === "1",
    topLevelOnly: view === "kanban",
  };

  const [tasks, dayData, statuses, projects, labels, assignees] = await Promise.all([
    view === "dia" ? Promise.resolve([]) : listTasks(user.id, filters, user.timezone),
    view === "dia" ? getTaskDay(user.id, { day, workspaceFilter: filter, tz: user.timezone }) : Promise.resolve(null),
    db.taskStatus.findMany({ where: { workspaceId: { in: [...taskWsIds] } }, orderBy: { position: "asc" } }),
    listProjects(user.id),
    listLabels(user.id),
    listAssignees(user.id),
  ]);

  return (
    <TasksClient
      view={view}
      boardWorkspaceId={boardWs ?? null}
      globalFilter={filter}
      tasks={tasks}
      dayData={dayData}
      meta={{
        workspaces: workspaces.map((w) => ({ id: w.id, name: w.name, color: w.color })),
        statuses,
        projects: projects.map((p) => ({ id: p.id, workspaceId: p.workspaceId, name: p.name, color: p.color })),
        labels: labels.map((l) => ({ id: l.id, workspaceId: l.workspaceId, name: l.name, color: l.color })),
        assignees,
        today,
        tz: user.timezone,
        agendaWorkspaceIds,
      }}
      openTaskId={sp.t ?? null}
      openNew={sp.nova === "1"}
    />
  );
}
