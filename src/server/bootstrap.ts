import type { Prisma, WorkspaceKind } from "@prisma/client";
import { firstName } from "@/lib/utils";

/** Estruturas padrão criadas para cada nova usuária. Tudo é editável depois. */

export const DEFAULT_TASK_STATUSES = [
  { name: "Ideias / Backlog", category: "BACKLOG", isDone: false },
  { name: "A fazer", category: "TODO", isDone: false },
  { name: "Em andamento", category: "IN_PROGRESS", isDone: false },
  { name: "Aguardando", category: "WAITING", isDone: false },
  { name: "Em revisão", category: "REVIEW", isDone: false },
  { name: "Concluído", category: "DONE", isDone: true },
] as const;

export function defaultWorkspaces(userName: string): { name: string; kind: WorkspaceKind; color: string }[] {
  return [
    { name: "Trabalho TURBO", kind: "TURBO", color: "#373039" },
    { name: `Pessoal ${firstName(userName)}`, kind: "PESSOAL", color: "#A66F7C" },
    { name: "Trabalho Mentoria", kind: "MENTORIA", color: "#B8AAA4" },
  ];
}

/** Cria ambientes e estruturas padrão dentro de uma transação já aberta. */
export async function bootstrapUserData(tx: Prisma.TransactionClient, user: { id: string; name: string }) {
  const workspaces = [];
  for (const [position, ws] of defaultWorkspaces(user.name).entries()) {
    const workspace = await tx.workspace.create({
      data: {
        ...ws,
        position,
        ownerId: user.id,
        members: { create: { userId: user.id, role: "OWNER" } },
        taskStatuses: {
          create: DEFAULT_TASK_STATUSES.map((s, i) => ({ ...s, position: i })),
        },
      },
    });
    workspaces.push(workspace);
  }

  return workspaces;
}
