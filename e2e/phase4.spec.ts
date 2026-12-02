import { expect, test } from "./diagnostics";
import { login } from "./helpers";

/** Metas: manual com histórico, automática com dados reais e busca global. */
test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }) => {
  await login(page);
});

const uid = () => Date.now().toString(36).slice(-5);

test("metas: manual com histórico e automática com dados reais; busca global", async ({ page }) => {
  const manual = `Ler livros ${uid()}`;
  await page.goto("/metas?nova=1");
  const d = page.getByRole("dialog");
  await d.getByLabel("Título").fill(manual);
  await d.getByLabel("Ambiente").selectOption({ label: "Pessoal Gabriela" });
  await d.getByLabel("Tipo").selectOption("PERSONAL");
  await d.getByLabel("Horizonte").selectOption("YEARLY");
  await d.getByLabel("Unidade").fill("livros");
  await d.getByLabel("Valor-alvo").fill("12");
  await d.getByRole("button", { name: "Criar meta" }).click();
  await expect(page.getByText("Meta criada.")).toBeVisible();
  const detail = page.getByRole("dialog", { name: manual });
  await detail.getByLabel("Novo valor").fill("3");
  await detail.getByRole("button", { name: "Registrar" }).click();
  await expect(detail.getByTestId("goal-progress")).toContainText("3 livros");
  await expect(detail.getByTestId("goal-progress")).toContainText("25% concluído");
  await page.keyboard.press("Escape");
  await expect(page.locator(`[data-goal="${manual}"]`)).toContainText("25% concluído");

  const auto = `Entregas ${uid()}`;
  await page.getByRole("button", { name: "Nova meta" }).click();
  const a = page.getByRole("dialog");
  await a.getByLabel("Título").fill(auto);
  await a.getByLabel("Ambiente").selectOption({ label: "Trabalho Mentoria" });
  await a.getByLabel("Cálculo").selectOption("tasks.done");
  await a.getByLabel("Valor-alvo").fill("50");
  await a.getByRole("button", { name: "Criar meta" }).click();
  const autoDetail = page.getByRole("dialog", { name: auto });
  await expect(autoDetail.getByTestId("goal-progress")).toContainText("Tarefas concluídas, calculado com os dados do app");
  await page.keyboard.press("Escape");

  // Dashboard mostra o cartão de metas
  await page.goto("/");
  await expect(page.locator('[data-widget="goals"]')).toContainText("Metas");

  // Busca global encontra a meta
  await page.keyboard.press("Control+k");
  await page.getByPlaceholder("Buscar tarefas, compromissos, anotações ou páginas…").fill(manual);
  await expect(page.getByRole("option", { name: new RegExp(manual) })).toBeVisible();
});
