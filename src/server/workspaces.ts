import type { WorkspaceKind } from "@prisma/client";
import { z } from "zod";
import { db } from "@/server/db";
import { audit } from "@/server/audit";

/**
 * O Gabi OS é de uso individual: cada ambiente pertence a uma única pessoa
 * (`Workspace.ownerId`) e só ela lê ou grava os dados dele. Não há equipe,
 * convites nem papéis.
 */

export class ForbiddenError extends Error {
  constructor(message = "Você não tem permissão para acessar este recurso.") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export type WorkspaceSummary = {
  id: string;
  name: string;
  kind: WorkspaceKind;
  color: string;
  position: number;
};

export async function listWorkspaces(userId: string): Promise<WorkspaceSummary[]> {
  return db.workspace.findMany({
    where: { ownerId: userId },
    select: { id: true, name: true, kind: true, color: true, position: true },
    orderBy: { position: "asc" },
  });
}

/**
 * Autorização no servidor. Deve ser chamada antes de qualquer leitura ou
 * escrita de dados de um ambiente: só a dona do ambiente passa.
 */
export async function requireWorkspaceAccess(userId: string, workspaceId: string) {
  const workspace = await db.workspace.findUnique({ where: { id: workspaceId } });
  if (!workspace || workspace.ownerId !== userId) throw new ForbiddenError();
  return workspace;
}

/** Ambientes da usuária, opcionalmente filtrados por um id ("all" = todos). */
export async function accessibleWorkspaceIds(userId: string, filter: string | "all" = "all"): Promise<string[]> {
  const owned = await db.workspace.findMany({ where: { ownerId: userId }, select: { id: true }, orderBy: { position: "asc" } });
  return owned.map((w) => w.id).filter((id) => filter === "all" || id === filter);
}

const updateSchema = z.object({
  name: z.string().trim().min(1, "Informe um nome.").max(60),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida."),
});

export async function updateWorkspace(userId: string, workspaceId: string, input: unknown) {
  const workspace = await requireWorkspaceAccess(userId, workspaceId);
  const data = updateSchema.parse(input);
  const updated = await db.workspace.update({ where: { id: workspaceId }, data });
  await audit({
    userId,
    workspaceId,
    entity: "Workspace",
    entityId: workspaceId,
    action: "update",
    before: { name: workspace.name, color: workspace.color },
    after: data,
  });
  return updated;
}

export async function reorderWorkspaces(userId: string, orderedIds: string[]) {
  const owned = await db.workspace.findMany({ where: { ownerId: userId }, select: { id: true } });
  const ownedIds = new Set(owned.map((w) => w.id));
  if (orderedIds.length !== ownedIds.size || !orderedIds.every((id) => ownedIds.has(id))) {
    throw new ForbiddenError("Lista de ambientes inválida.");
  }
  await db.$transaction(orderedIds.map((id, position) => db.workspace.update({ where: { id }, data: { position } })));
}

export const WORKSPACE_FILTER_COOKIE = "gabi_ws";
