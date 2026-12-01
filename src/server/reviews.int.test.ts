import { describe, expect, it } from "vitest";
import { createTestUser } from "../../tests/factories";
import { addDaysYmd, todayYmd } from "@/lib/dates";
import { getReview, listReviews, saveReview } from "./reviews";

const TZ = "America/Sao_Paulo";

describe("revisões", () => {
  it("revisão semanal guarda a reflexão junto dos números do período", async () => {
    const user = await createTestUser();
    const today = todayYmd(TZ);
    const r = await getReview(user.id, "WEEKLY", today, TZ);
    expect(r.saved).toBeNull();
    expect(r.digest.sections.map((s) => s.title)).toContain("Tarefas concluídas");
    await saveReview(user.id, { kind: "WEEKLY", day: today, wins: "Fechei 2 vendas", priorities: "Gravar 3 Reels", rating: 4 }, TZ);
    await saveReview(user.id, { kind: "WEEKLY", day: today, wins: "Fechei 3 vendas", rating: 5 }, TZ);
    const again = await getReview(user.id, "WEEKLY", today, TZ);
    expect(again.saved).toMatchObject({ wins: "Fechei 3 vendas", priorities: null, rating: 5 });
    expect(await listReviews(user.id)).toHaveLength(1);
    await expect(saveReview(user.id, { kind: "MONTHLY", day: addDaysYmd(today, 70), wins: "x" }, TZ)).rejects.toThrow(/ainda não começou/);
    await expect(saveReview(user.id, { kind: "MONTHLY", day: today }, TZ)).rejects.toThrow(/pelo menos um/);
  });
});
