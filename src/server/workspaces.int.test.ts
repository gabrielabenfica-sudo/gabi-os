import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import {
  accessibleWorkspaceIds,
  ForbiddenError,
  listWorkspaces,
  reorderWorkspaces,
  requireWorkspaceAccess,
  updateWorkspace,
} from "./workspaces";
import { exportUserData } from "./export";
import { createTestUser } from "../../tests/factories";

describe("autorização por ambiente", () => {
  it("dona acessa seus ambientes; outra usuária não", async () => {
    const gabi = await createTestUser({ name: "Gabriela" });
    const other = await createTestUser({ name: "Outra" });
    const [turbo] = await listWorkspaces(gabi.id);

    await expect(requireWorkspaceAccess(gabi.id, turbo!.id)).resolves.toBeTruthy();
    await expect(requireWorkspaceAccess(other.id, turbo!.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(updateWorkspace(other.id, turbo!.id, { name: "Invadido", color: "#000000" })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("cada usuária só enxerga os próprios ambientes", async () => {
    const gabi = await createTestUser({ name: "Gabriela" });
    const other = await createTestUser({ name: "Outra" });
    const mine = (await listWorkspaces(gabi.id)).map((w) => w.id);
    const theirs = (await listWorkspaces(other.id)).map((w) => w.id);
    expect(mine).toHaveLength(3);
    expect(await accessibleWorkspaceIds(gabi.id)).toEqual(mine);
    expect(await accessibleWorkspaceIds(gabi.id, mine[1]!)).toEqual([mine[1]]);
    // Filtro com ambiente de outra pessoa não devolve nada
    expect(await accessibleWorkspaceIds(gabi.id, theirs[0]!)).toEqual([]);
    for (const id of theirs) await expect(requireWorkspaceAccess(gabi.id, id)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("ambiente inexistente é recusado", async () => {
    const gabi = await createTestUser();
    await expect(requireWorkspaceAccess(gabi.id, "nao-existe")).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("edição de ambientes", () => {
  it("renomeia, valida cor e registra auditoria", async () => {
    const gabi = await createTestUser();
    const [turbo] = await listWorkspaces(gabi.id);
    await updateWorkspace(gabi.id, turbo!.id, { name: "TURBO", color: "#112233" });
    const updated = await db.workspace.findUniqueOrThrow({ where: { id: turbo!.id } });
    expect(updated.name).toBe("TURBO");
    expect(await db.auditLog.count({ where: { entity: "Workspace", entityId: turbo!.id } })).toBe(1);
    await expect(updateWorkspace(gabi.id, turbo!.id, { name: "X", color: "vermelho" })).rejects.toThrow();
  });

  it("reordena apenas os próprios ambientes", async () => {
    const gabi = await createTestUser();
    const other = await createTestUser();
    const ws = await listWorkspaces(gabi.id);
    const otherWs = await listWorkspaces(other.id);
    const reversed = ws.map((w) => w.id).reverse();
    await reorderWorkspaces(gabi.id, reversed);
    expect((await listWorkspaces(gabi.id)).map((w) => w.id)).toEqual(reversed);
    await expect(reorderWorkspaces(gabi.id, [ws[0]!.id, ws[1]!.id, otherWs[0]!.id])).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("exportação", () => {
  it("inclui os dados da usuária e nunca segredos", async () => {
    const gabi = await createTestUser();
    const other = await createTestUser();
    const data = await exportUserData(gabi.id);
    const json = JSON.stringify(data);
    expect(data.workspaces).toHaveLength(3);
    expect(data.data.taskStatuses.length).toBeGreaterThan(0);
    expect(json).not.toContain("passwordHash");
    expect(json).not.toContain("argon2");
    expect(json).not.toContain("tokenHash");
    const otherIds = (await listWorkspaces(other.id)).map((w) => w.id);
    for (const id of otherIds) expect(json).not.toContain(id);
  });
});
