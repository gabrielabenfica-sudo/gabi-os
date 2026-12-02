import { expect, test } from "./diagnostics";
import { login, ymdSP } from "./helpers";

/**
 * Tarefas, visão "Dia" (padrão): tarefa única, tarefa que se repete todo dia,
 * marcação por dia e faixa da semana. Depende da conta criada em foundation.spec.ts.
 */
test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }) => {
  await login(page);
});

const addDays = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const mondayOf = (ymd: string) => {
  const wd = new Date(`${ymd}T00:00:00Z`).getUTCDay();
  return addDays(ymd, wd === 0 ? -6 : 1 - wd);
};

test("dia: tarefa única, tarefa diária marcada só em um dia e faixa da semana", async ({ page }) => {
  const today = ymdSP(0);
  const tomorrow = ymdSP(1);

  await page.goto("/tarefas");
  await expect(page.getByRole("tab", { name: "Dia", exact: true })).toHaveAttribute("aria-selected", "true");
  const list = page.getByRole("list", { name: "Tarefas do dia" });

  // Tarefa única no dia de hoje (o prazo já vem preenchido com o dia aberto)
  await page.getByRole("button", { name: "Nova tarefa", exact: true }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("Título", { exact: true }).fill("Comprar presente");
  await expect(dialog.getByLabel("Prazo", { exact: true })).toHaveValue(today);
  await dialog.getByRole("button", { name: "Criar tarefa" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(list.locator('[data-day-task="Comprar presente"]')).toBeVisible();

  // Tarefa que se repete todo dia, a partir de hoje
  await page.getByRole("button", { name: "Nova tarefa", exact: true }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Título", { exact: true }).fill("Meditar");
  await dialog.getByLabel("Repetição", { exact: true }).selectOption("DAILY");
  await expect(dialog.getByLabel("Começa em", { exact: true })).toHaveValue(today);
  await expect(dialog.getByLabel("Repetir até", { exact: true })).toHaveValue("");
  await dialog.getByRole("button", { name: "Criar tarefa" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const meditar = list.locator('[data-day-task="Meditar"]');
  await expect(meditar).toBeVisible();
  await expect(meditar).toContainText("todo dia");
  await expect(page.getByTestId("dia-progresso")).toHaveText("0 de 2 feitas");

  // Marca a diária como feita hoje
  await list.getByRole("checkbox", { name: "Marcar Meditar como feita" }).click();
  await expect(meditar).toHaveAttribute("data-done", "true");
  await expect(page.getByTestId("dia-progresso")).toHaveText("1 de 2 feitas");

  // Amanhã: a diária aparece pendente; a única não aparece
  await page.getByRole("button", { name: "Próximo dia" }).click();
  await expect(page).toHaveURL(new RegExp(`dia=${tomorrow}`));
  await expect(meditar).toHaveAttribute("data-done", "false");
  await expect(list.locator('[data-day-task="Comprar presente"]')).toHaveCount(0);
  await expect(page.getByTestId("dia-progresso")).toHaveText("0 de 1 feitas");

  // De volta a hoje (recarregando): continua feita só hoje
  await page.getByRole("button", { name: "Hoje", exact: true }).click();
  await expect(page).not.toHaveURL(/dia=/);
  await page.reload();
  await expect(meditar).toHaveAttribute("data-done", "true");
  await expect(page.getByTestId("dia-progresso")).toHaveText("1 de 2 feitas");

  // Faixa da semana: ponto no dia de hoje; escolher outro dia da semana
  const strip = page.getByRole("group", { name: "Dias da semana" });
  await expect(strip.locator(`[data-day="${today}"]`)).toHaveAttribute("data-has-tasks", "true");
  await expect(strip.locator(`[data-day="${today}"]`)).toHaveAttribute("aria-pressed", "true");
  const monday = mondayOf(today);
  const other = monday === today ? addDays(today, 1) : monday;
  const otherHasTasks = other > today; // só a diária (a partir de hoje) cai depois de hoje
  await expect(strip.locator(`[data-day="${other}"]`)).toHaveAttribute("data-has-tasks", String(otherHasTasks));
  await strip.locator(`[data-day="${other}"]`).click();
  await expect(page).toHaveURL(new RegExp(`dia=${other}`));
  await expect(strip.locator(`[data-day="${other}"]`)).toHaveAttribute("aria-pressed", "true");
  if (otherHasTasks) {
    await expect(meditar).toHaveAttribute("data-done", "false");
  } else {
    await expect(page.getByText("Nenhuma tarefa neste dia")).toBeVisible();
  }

  // As outras visualizações continuam lá: a diária aparece no Kanban
  await page.getByRole("tab", { name: "Kanban", exact: true }).click();
  await expect(page).toHaveURL(/view=kanban/);
  await expect(page.locator('[data-column="A fazer"] [data-task-title="Meditar"]')).toBeVisible();
});
