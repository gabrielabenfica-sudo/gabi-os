import { Clapperboard } from "lucide-react";
import { requireUser } from "@/server/auth/current";
import { accessibleWorkspaceIds, listWorkspaces } from "@/server/workspaces";
import { getWorkspaceFilter } from "@/server/workspace-filter";
import { listScripts } from "@/server/scripts";
import { EmptyState } from "@/components/ui/empty-state";
import { ScriptsClient } from "./scripts-client";

export const metadata = { title: "Roteiros" };

export default async function ScriptsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const all = await listWorkspaces(user.id);
  const ids = new Set(await accessibleWorkspaceIds(user.id, "content"));
  const workspaces = all.filter((w) => ids.has(w.id));
  if (!workspaces.length) return <EmptyState icon={Clapperboard} title="Sem acesso aos roteiros" />;
  const filter = await getWorkspaceFilter(all);
  const scripts = await listScripts(user.id, { workspaceIds: filter === "all" ? "all" : [filter] });
  return (
    <ScriptsClient
      scripts={scripts}
      workspaces={workspaces.map((w) => ({ id: w.id, name: w.name, color: w.color }))}
      defaultWorkspaceId={filter !== "all" && ids.has(filter) ? filter : workspaces[0]!.id}
      openId={sp.r ?? null}
      openNew={sp.novo === "1"}
    />
  );
}
