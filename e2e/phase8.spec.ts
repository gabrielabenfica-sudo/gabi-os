import { expect, test } from "./diagnostics";
import { login, ymdSP } from "./helpers";

/** Fase 8: rotina do dia (blocos, rotina padrão, PDF) e exportação de roteiros em um PDF. */
test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }) => {
  await login(page);
});

const uid = () => Date.now().toString(36).slice(-5);

test("rotina do dia: blocos com horário, conflito, feito, rotina padrão e PDF", async ({ page }) => {
  const day = ymdSP(40);
  const gravar = `Gravar Reels ${uid()}`;
  const reuniao = `Reunião ${uid()}`;
  const devocional = `Devocional ${uid()}`;

  await page.goto("/");
  await page.getByRole("link", { name: "Rotina do dia" }).first().click();
  await expect(page).toHaveURL(/\/rotina/);
  await page.goto(`/rotina?dia=${day}`);
  await expect(page.getByLabel("Dia da rotina")).toHaveValue(day);

  const form = page.getByRole("form", { name: "Adicionar bloco" });
  await form.getByLabel("Início").fill("09:00");
  await form.getByLabel("Fim").fill("10:00");
  await form.getByLabel("Atividade").fill(gravar);
  await form.getByLabel("Ambiente").selectOption({ label: "Trabalho Mentoria" });
  await form.getByRole("button", { name: "Adicionar" }).click();
  await expect(page.locator(`[data-item="${gravar}"]`)).toBeVisible();
  // O próximo bloco já começa quando o anterior terminou
  await expect(form.getByLabel("Início")).toHaveValue("10:00");

  await form.getByLabel("Início").fill("09:30");
  await form.getByLabel("Fim").fill("10:30");
  await form.getByLabel("Atividade").fill(reuniao);
  await form.getByRole("button", { name: "Adicionar" }).click();
  await expect(page.locator(`[data-item="${reuniao}"]`)).toBeVisible();
  await expect(page.locator(`[data-item="${reuniao}"]`)).toContainText("Conflito de horário");
  await expect(page.locator(`[data-item="${gravar}"]`)).toContainText("Trabalho Mentoria");

  await page.getByRole("checkbox", { name: `${gravar}: a fazer` }).click();
  await expect(page.locator(`[data-item="${gravar}"]`)).toHaveAttribute("data-done", "1");
  await expect(page.getByTestId("routine-progress")).toHaveText("1 de 2 · 50%");

  // Persistiu
  await page.reload();
  await expect(page.locator(`[data-item="${gravar}"]`)).toHaveAttribute("data-done", "1");
  await expect(page.getByTestId("routine-list").locator("li").first()).toHaveAttribute("data-item", gravar);

  // Rotina padrão: cria um bloco para todos os dias e aplica neste dia
  await page.getByRole("button", { name: "Rotina padrão", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Novo bloco" }).click();
  const tpl = page.getByRole("dialog");
  await tpl.getByLabel("Atividade").fill(devocional);
  await tpl.getByLabel("Início").fill("06:00");
  await tpl.getByLabel("Fim").fill("06:30");
  await tpl.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Bloco adicionado à rotina padrão.")).toBeVisible();
  await expect(page.getByRole("dialog").locator(`[data-template="${devocional}"]`)).toContainText("Todos os dias");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByRole("button", { name: "Mais ações da rotina" }).click();
  await page.getByRole("menuitem", { name: "Aplicar rotina padrão" }).click();
  await expect(page.getByText(/Rotina padrão aplicada/)).toBeVisible();
  await expect(page.getByTestId("routine-list").locator("li").first()).toHaveAttribute("data-item", devocional);

  // PDF da rotina
  const href = await page.getByTestId("routine-pdf").getAttribute("href");
  expect(href).toBe(`/imprimir/rotina?dia=${day}`);
  await page.goto(`${href}&auto=0`);
  const sheet = page.getByTestId("print-routine");
  await expect(sheet).toContainText(devocional);
  await expect(sheet).toContainText(gravar);
  await expect(sheet).toContainText("09:00–10:00");
  await expect(sheet).toContainText("1 de 3 concluídos");
  await expect(page.getByRole("button", { name: "Salvar em PDF" })).toBeVisible();
});

test("roteiros: cria, marca o dia da postagem e exporta vários em um PDF só", async ({ page }) => {
  const id = uid();
  const titles = [`Roteiro alfa ${id}`, `Roteiro beta ${id}`, `Roteiro gama ${id}`];
  const today = ymdSP(0);
  await page.goto("/roteiros");
  for (const [i, title] of titles.entries()) {
    await page.getByRole("button", { name: "Novo roteiro", exact: true }).click();
    const d = page.getByRole("dialog");
    await d.getByLabel("Título do vídeo").fill(title);
    await d.getByLabel("Ambiente").selectOption({ label: "Trabalho Mentoria" });
    if (i === 0) await d.getByLabel("Dia da postagem").fill(today);
    await d.getByLabel("Gancho").fill(`Gancho ${i}`);
    await d.getByLabel("Roteiro", { exact: true }).fill(`Fala ${i}\nSegunda linha ${i}`);
    await d.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator(`[data-script="${title}"]`)).toBeVisible();
  }
  await expect(page.locator(`[data-script="${titles[0]}"]`)).toContainText("Postagem em");
  await expect(page.locator(`[data-script="${titles[1]}"]`)).toContainText("Sem dia marcado");

  // Editar: muda o status
  await page.locator(`[data-script="${titles[1]}"]`).click();
  const e = page.getByRole("dialog");
  await e.getByLabel("Status").selectOption({ label: "Gravado" });
  await e.getByRole("button", { name: "Salvar" }).click();
  await expect(page.locator(`[data-script="${titles[1]}"]`)).toContainText("Gravado");

  // Agenda de postagens: o roteiro com dia aparece no dia; os sem dia ficam listados à parte
  await page.goto("/agenda?aba=postagens");
  await expect(page.locator(`[data-day="${today}"]`)).toContainText(titles[0]!);
  await expect(page.getByRole("heading", { name: "Roteiros sem dia" })).toBeVisible();

  // Seleção e PDF na ordem escolhida
  await page.goto("/roteiros");
  await page.getByRole("button", { name: "Exportar PDF" }).click();
  await page.getByRole("checkbox", { name: `Selecionar ${titles[2]}` }).check();
  await page.getByRole("checkbox", { name: `Selecionar ${titles[0]}` }).check();
  // Marcar não abre o roteiro
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Exportar PDF (2)" }).click();
  const dlg = page.getByRole("dialog");
  await expect(dlg.getByTestId("ordem-item")).toHaveText([titles[2]!, titles[0]!]);
  await dlg.getByRole("button", { name: `Subir ${titles[0]}` }).click();
  await expect(dlg.getByTestId("ordem-item")).toHaveText([titles[0]!, titles[2]!]);
  const href = await dlg.getByTestId("export-scripts").getAttribute("href");
  expect(href).toMatch(/^\/imprimir\/roteiros\?ids=/);
  await page.goto(`${href}&auto=0`);
  const sheet = page.getByTestId("print-scripts");
  await expect(sheet.locator("article")).toHaveCount(2);
  await expect(sheet.locator("article").first()).toContainText(titles[0]!);
  await expect(sheet).toContainText("Gancho 0");
  await expect(sheet).toContainText("Segunda linha 2");
  await expect(sheet).not.toContainText(titles[1]!);
  await expect(page.getByLabel("Cada roteiro em uma página")).toBeChecked();
});
