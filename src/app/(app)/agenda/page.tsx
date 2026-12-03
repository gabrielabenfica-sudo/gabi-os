import { requireUser } from "@/server/auth/current";
import { db } from "@/server/db";
import { listWorkspaces } from "@/server/workspaces";
import { getWorkspaceFilter } from "@/server/workspace-filter";
import { listProjects } from "@/server/tasks";
import { addDaysYmd, endOfMonthYmd, isValidYm, startOfWeekYmd, todayYmd } from "@/lib/dates";
import { listScripts } from "@/server/scripts";
import { LinkTabs } from "@/components/ui/misc";
import { AgendaClient } from "./agenda-client";
import { PostsAgenda } from "./posts-agenda";

export const metadata = { title: "Agenda" };

export default async function AgendaPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const all = await listWorkspaces(user.id);
  const workspaces = all;
  const filter = await getWorkspaceFilter(all);
  const today = todayYmd(user.timezone);
  const aba = sp.aba === "postagens" && workspaces.length ? "postagens" : "agenda";
  const tabs = workspaces.length ? (
    <LinkTabs
      current={aba}
      tabs={[
        { key: "agenda", href: "/agenda", label: "Agenda" },
        { key: "postagens", href: "/agenda?aba=postagens", label: "Postagens" },
      ]}
    />
  ) : null;

  if (aba === "postagens") {
    const month = sp.mes && isValidYm(sp.mes) ? sp.mes : today.slice(0, 7);
    const gridStart = startOfWeekYmd(`${month}-01`);
    const gridEnd = addDaysYmd(startOfWeekYmd(endOfMonthYmd(`${month}-01`)), 6);
    const scope = filter === "all" ? ("all" as const) : [filter];
    const [scripts, everything] = await Promise.all([
      listScripts(user.id, { workspaceIds: scope, from: gridStart, to: gridEnd }),
      listScripts(user.id, { workspaceIds: scope }),
    ]);
    const scriptWorkspaces = workspaces.map((w) => ({ id: w.id, name: w.name, color: w.color }));
    return (
      <PostsAgenda
        month={month}
        today={today}
        scripts={scripts}
        undated={everything.filter((s) => !s.postDate)}
        workspaces={scriptWorkspaces}
        defaultWorkspaceId={filter !== "all" && workspaces.some((w) => w.id === filter) ? filter : scriptWorkspaces[0]!.id}
        tabs={tabs}
      />
    );
  }

  const taskWs = workspaces.map((w) => w.id);
  const [tasks, projects] = await Promise.all([
    db.task.findMany({
      where: { workspaceId: { in: taskWs }, deletedAt: null, archivedAt: null, isTemplate: false, status: { isDone: false } },
      select: { id: true, title: true, workspaceId: true },
      orderBy: { updatedAt: "desc" },
      take: 300,
    }),
    listProjects(user.id),
  ]);

  return (
    <AgendaClient
      workspaces={workspaces.map((w) => ({ id: w.id, name: w.name, color: w.color }))}
      initialVisible={filter === "all" ? workspaces.map((w) => w.id) : [filter]}
      tz={user.timezone}
      today={today}
      tabs={tabs}
      tasks={tasks}
      projects={projects.map((p) => ({ id: p.id, name: p.name, workspaceId: p.workspaceId }))}
      openEventId={sp.e ?? null}
      openNew={sp.novo === "1"}
    />
  );
}
