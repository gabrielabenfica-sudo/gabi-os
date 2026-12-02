import { expect, test } from "./diagnostics";
import { login } from "./helpers";

/** Revisões: números do período e reflexão salva. */
test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }) => {
  await login(page);
});

test("revisão semanal: números do período e reflexão salva", async ({ page }) => {
  await page.goto("/revisoes");
  await expect(page.getByTestId("review-digest")).toContainText("Tarefas concluídas");
  await page.getByRole("radio", { name: "4 de 5" }).click();
  await page.getByLabel("Vitórias").fill("Rotina de conteúdo funcionou");
  await page.getByLabel("Prioridades da próxima semana").fill("Fechar 2 mentorias");
  await page.getByRole("button", { name: "Salvar revisão" }).click();
  await expect(page.getByText("Revisão salva.")).toBeVisible();
  await expect(page.getByTestId("review-history")).toContainText("Rotina de conteúdo funcionou");
  await page.reload();
  await expect(page.getByLabel("Vitórias")).toHaveValue("Rotina de conteúdo funcionou");

  await page.getByRole("tab", { name: "Mensal" }).click();
  await expect(page.getByLabel("Prioridades do próximo mês")).toBeVisible();
});
