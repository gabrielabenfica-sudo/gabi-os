import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { listWorkspaces } from "@/server/workspaces";
import { createTestUser } from "../../tests/factories";
import { todayYmd } from "@/lib/dates";
import { createScript, deleteScript, listScripts, scriptsForExport, updateScript } from "./scripts";
import { createGoal, listGoals } from "./goals";
import { listReviews, saveReview } from "./reviews";
import { searchAll } from "./search";

const TZ = "America/Sao_Paulo";

/** Isolamento entre usuárias e permissões por módulo. */
describe("permissões e isolamento", () => {
  it("outra usuária não enxerga roteiros, metas, revisões nem resultados de busca", async () => {
    const a = await createTestUser({ name: "Gabriela" });
    const b = await createTestUser({ name: "Outra" });
    const wsA = await listWorkspaces(a.id);
    const mentoria = wsA.find((w) => w.kind === "MENTORIA")!;
    const pessoal = wsA.find((w) => w.kind === "PESSOAL")!;
    const script = await createScript(a.id, { workspaceId: mentoria.id, title: "Segredo de lançamento" });
    await createGoal(a.id, { workspaceId: pessoal.id, type: "PERSONAL", title: "Meta secreta", targetValue: 10 });
    await saveReview(a.id, { kind: "WEEKLY", day: todayYmd(TZ), wins: "x" }, TZ);

    expect(await listScripts(b.id)).toEqual([]);
    expect(await scriptsForExport(b.id, [script.id])).toEqual([]);
    expect(await listGoals(b.id, {}, TZ)).toEqual([]);
    expect(await listReviews(b.id)).toEqual([]);
    expect(await searchAll(b.id, "Segredo", TZ)).toEqual([]);
    expect(await searchAll(b.id, "Meta secreta", TZ)).toEqual([]);
    expect((await searchAll(a.id, "Segredo", TZ)).map((r) => r.type)).toContain("script");
    // Outra usuária não cria, altera nem exclui roteiro no ambiente da dona
    await expect(createScript(b.id, { workspaceId: mentoria.id, title: "Invasão" })).rejects.toThrow();
    await expect(updateScript(b.id, script.id, { workspaceId: mentoria.id, title: "Invasão" })).rejects.toThrow();
    await expect(deleteScript(b.id, script.id)).rejects.toThrow();
  });

  it("colaboradora só vê roteiros se tiver o módulo liberado", async () => {
    const owner = await createTestUser({ name: "Gabriela" });
    const mentoria = (await listWorkspaces(owner.id)).find((w) => w.kind === "MENTORIA")!;
    await createScript(owner.id, { workspaceId: mentoria.id, title: "Reels de bastidores" });
    const helper = await createTestUser({ name: "Assistente" });
    const member = await db.workspaceMember.create({ data: { workspaceId: mentoria.id, userId: helper.id, role: "VIEWER", modules: ["tasks"] } });
    expect(await listScripts(helper.id)).toEqual([]);
    await db.workspaceMember.update({ where: { id: member.id }, data: { modules: ["tasks", "content"] } });
    expect((await listScripts(helper.id)).map((s) => s.title)).toEqual(["Reels de bastidores"]);
    // Leitora não escreve
    await expect(createScript(helper.id, { workspaceId: mentoria.id, title: "Novo" })).rejects.toThrow();
  });
});
