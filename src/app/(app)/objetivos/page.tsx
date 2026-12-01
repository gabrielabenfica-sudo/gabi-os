import { Target } from "lucide-react";
import { requireUser } from "@/server/auth/current";
import { accessibleWorkspaceIds, listWorkspaces } from "@/server/workspaces";
import { listGoals } from "@/server/goals";
import { OBJECTIVE_AREAS } from "@/lib/goals";
import { EmptyState } from "@/components/ui/empty-state";
import { todayYmd } from "@/lib/dates";
import { GoalsClient } from "../metas/goals-client";

export const metadata = { title: "Objetivos" };

/** Objetivos pessoais: mesmas regras das metas, marcados como objetivo e agrupados por área da vida. */
export default async function ObjectivesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const all = await listWorkspaces(user.id);
  const ids = new Set(await accessibleWorkspaceIds(user.id, "goals"));
  const workspaces = all.filter((w) => ids.has(w.id));
  if (!workspaces.length) return <EmptyState icon={Target} title="Sem acesso aos objetivos" />;
  const status = sp.status ?? "ACTIVE";
  const goals = await listGoals(user.id, { status, type: sp.tipo, objectives: true }, user.timezone);
  return (
    <GoalsClient
      mode="objectives"
      categories={OBJECTIVE_AREAS}
      goals={goals}
      status={status}
      workspaces={workspaces.map((w) => ({ id: w.id, name: w.name, color: w.color, kind: w.kind }))}
      defaultWorkspaceId={workspaces.find((w) => w.kind === "PESSOAL")?.id ?? workspaces[0]!.id}
      today={todayYmd(user.timezone)}
      openId={sp.meta ?? null}
      openNew={sp.nova === "1"}
    />
  );
}
