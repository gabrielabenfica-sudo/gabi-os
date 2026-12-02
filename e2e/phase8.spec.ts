import { expect, test } from "./diagnostics";
import { login, ymdSP } from "./helpers";

/** Fase 8: rotina (painel, abas, recorrências, plano do dia, PDF) e exportação de roteiros em um PDF. */
test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }) => {
  await login(page);
});

const uid = () => Date.now().toString(36).slice(-5);

test("rotina: atividades com status, conflito, recorrência, plano, semana, mês, hábitos, indicadores e PDF", async ({ page }) => {
  const day = ymdSP(40);
  const next = ymdSP(41);
  const gravar = `Gravar Reels ${uid()}`;
  const reuniao = `Reunião ${uid()}`;
  const devocional = `Devocional ${uid()}`;
  const item = (title: string) => page.locator(`[data-item="${title}"]`);

  await page.goto("/");
  await page.getByRole("link", { name: "Rotina", exact: true }).first().click();
  await expect(page).toHaveURL(/\/rotina/);
  const panel = page.getByTestId("routine-panel");
  await expect(panel.getByRole("heading", { level: 1 })).toContainText("Gabriela");
  await expect(panel).toContainText("Progresso de hoje");
  await expect(panel).toContainText("Consistência da semana");

  await page.goto(`/rotina?dia=${day}`);
  await expect(page.getByLabel("Dia da rotina")).toHaveValue(day);
  await expect(page.getByText("Nenhuma atividade neste dia")).toBeVisible();

  // Nova atividade: valida o horário dentro do diálogo
  await panel.getByRole("button", { name: "Nova atividade" }).click();
  let dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Dia (ou início da repetição)")).toHaveValue(day);
  await dialog.getByLabel("Atividade", { exact: true }).fill(gravar);
  await dialog.getByLabel("Início", { exact: true }).fill("09:00");
  await dialog.getByLabel("Término", { exact: true }).fill("08:00");
  await dialog.getByRole("button", { name: "Salvar" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("O término precisa ser depois do início.");
  await dialog.getByLabel("Término", { exact: true }).fill("10:00");
  await dialog.getByLabel("Ambiente").selectOption({ label: "Trabalho Mentoria" });
  await dialog.getByLabel("Prioridade").selectOption({ label: "Alta" });
  await dialog.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(item(gravar)).toContainText("Trabalho Mentoria");
  await expect(item(gravar)).toContainText("Alta");

  // Segunda atividade sobreposta: aviso de conflito
  await panel.getByRole("button", { name: "Nova atividade" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Atividade", { exact: true }).fill(reuniao);
  await dialog.getByLabel("Início", { exact: true }).fill("09:30");
  await dialog.getByLabel("Término", { exact: true }).fill("10:30");
  await dialog.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(item(reuniao)).toContainText("Conflito de horário");
  await expect(item(gravar)).toContainText("Conflito de horário");

  // Status: concluir pelo checkbox e ignorar pelo seletor
  await page.getByRole("checkbox", { name: `Concluir ${gravar}` }).check();
  await expect(item(gravar)).toHaveAttribute("data-status", "DONE");
  await page.getByRole("combobox", { name: `Status de ${reuniao}` }).selectOption({ label: "Ignorada" });
  await expect(item(reuniao)).toHaveAttribute("data-status", "SKIPPED");
  // Ignorada não conta como conflito
  await expect(item(gravar)).not.toContainText("Conflito de horário");

  // Persistiu
  await page.reload();
  await expect(item(gravar)).toHaveAttribute("data-status", "DONE");
  await expect(item(reuniao)).toHaveAttribute("data-status", "SKIPPED");
  await expect(page.getByTestId("routine-list").locator("li").first()).toHaveAttribute("data-item", gravar);

  // Atividade recorrente: cada dia ganha a sua ocorrência
  await panel.getByRole("button", { name: "Nova atividade" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Atividade", { exact: true }).fill(devocional);
  await dialog.getByLabel("Início", { exact: true }).fill("06:00");
  await dialog.getByLabel("Término", { exact: true }).fill("06:30");
  await dialog.getByLabel("Repetição", { exact: true }).selectOption({ label: "Todos os dias" });
  await dialog.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Atividade recorrente criada.", { exact: false })).toBeVisible();
  await expect(page.getByTestId("routine-list").locator("li").first()).toHaveAttribute("data-item", devocional);

  // No dia seguinte ela também aparece; excluir lá tira só aquele dia
  await page.getByRole("button", { name: "Próximo dia" }).click();
  await expect(page.getByLabel("Dia da rotina")).toHaveValue(next);
  await expect(item(devocional)).toBeVisible();
  await page.getByRole("button", { name: `Excluir ${devocional}` }).click();
  const confirm = page.getByRole("dialog");
  await expect(confirm).toContainText("Remove só a ocorrência deste dia");
  await confirm.getByRole("button", { name: "Excluir" }).click();
  await expect(item(devocional)).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Nenhuma atividade neste dia")).toBeVisible();
  await page.getByRole("button", { name: "Dia anterior" }).click();
  await expect(item(devocional)).toBeVisible();

  // Recorrências e categorias
  await page.getByRole("button", { name: "Recorrências" }).click();
  await expect(page.getByRole("dialog").locator(`[data-recurrence="${devocional}"]`)).toContainText("Todos os dias");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Categorias" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Criar sugeridas" }).click();
  await expect(page.getByRole("dialog").locator('[data-category="Mentoria ROOT"]')).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Planejar o dia: prioridades aparecem ao lado
  await panel.getByRole("button", { name: "Planejar meu dia" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Prioridade 1").fill("Fechar parceria");
  await dialog.getByRole("button", { name: "Salvar planejamento" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("day-priorities")).toContainText("Fechar parceria");

  // Duplicar e transferir a cópia para o dia seguinte
  await page.getByRole("button", { name: `Duplicar ${reuniao}` }).click();
  await expect(item(`${reuniao} (cópia)`)).toBeVisible();
  await page.getByRole("combobox", { name: `Status de ${reuniao} (cópia)` }).selectOption({ label: "Pendente" });
  await page.getByRole("button", { name: `Transferir ${reuniao} (cópia)` }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Transferir para")).toHaveValue(next);
  await dialog.getByRole("button", { name: "Transferir", exact: true }).click();
  await expect(item(`${reuniao} (cópia)`)).toHaveCount(0);
  await expect(page.getByTestId("routine-moved")).toContainText(`${reuniao} (cópia) →`);

  // PDF da rotina
  const href = await page.getByTestId("routine-pdf").getAttribute("href");
  expect(href).toBe(`/imprimir/rotina?dia=${day}`);
  await page.goto(`${href}&auto=0`);
  const sheet = page.getByTestId("print-routine");
  await expect(sheet).toContainText(devocional);
  await expect(sheet).toContainText(gravar);
  await expect(sheet).toContainText("09:00–10:00");
  await expect(sheet).toContainText("Fechar parceria");
  await expect(sheet).toContainText("1 de 3 concluídos");
  await expect(page.getByRole("button", { name: "Salvar em PDF" })).toBeVisible();

  // Semana: arrastar muda o dia
  await page.goto(`/rotina?aba=semana&dia=${day}`);
  const week = page.getByTestId("week-view");
  const from = week.locator(`[data-day="${day}"]`);
  await expect(from.locator(`[data-week-item="${gravar}"]`)).toBeVisible();
  const target = (await week.locator("[data-day]").evaluateAll((els, d) => els.map((e) => e.getAttribute("data-day")).find((x) => x !== d), day))!;
  const to = week.locator(`[data-day="${target}"]`);
  const a = await from.locator(`[data-week-item="${gravar}"]`).boundingBox();
  const b = await to.boundingBox();
  await page.mouse.move(a!.x + a!.width / 2, a!.y + a!.height / 2);
  await page.mouse.down();
  await page.mouse.move(a!.x + a!.width / 2 + 10, a!.y + a!.height / 2 + 10, { steps: 5 });
  await page.mouse.move(b!.x + b!.width / 2, b!.y + b!.height - 20, { steps: 15 });
  await page.mouse.up();
  await expect(to.locator(`[data-week-item="${gravar}"]`)).toBeVisible();
  await page.reload();
  await expect(week.locator(`[data-day="${target}"] [data-week-item="${gravar}"]`)).toBeVisible();
  await expect(week.locator(`[data-day="${day}"] [data-week-item="${gravar}"]`)).toHaveCount(0);

  // Mês: clicar no dia abre o dia
  await page.getByRole("tab", { name: "Mês" }).click();
  await expect(page).toHaveURL(/aba=mes/);
  const cell = page.locator(`[data-month-day="${day}"]`);
  await expect(cell).toContainText("feitas");
  await cell.click();
  await expect(page).not.toHaveURL(/aba=/);
  await expect(page.getByLabel("Dia da rotina")).toHaveValue(day);

  // Hábitos é uma aba da rotina; o link antigo continua funcionando
  await page.goto("/habitos?novo=1");
  await expect(page).toHaveURL(/\/rotina\?aba=habitos&novo=1/);
  await expect(page.getByRole("dialog")).toContainText("Novo hábito");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tab", { name: "Hábitos" })).toHaveAttribute("aria-selected", "true");

  // Hoje: uma atividade concluída entra no painel e nos indicadores
  const hoje = `Leitura ${uid()}`;
  await page.goto("/rotina");
  await panel.getByRole("button", { name: "Nova atividade" }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Dia (ou início da repetição)")).toHaveValue(ymdSP(0));
  await dialog.getByLabel("Atividade", { exact: true }).fill(hoje);
  await dialog.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("checkbox", { name: `Concluir ${hoje}` }).check();
  await expect(item(hoje)).toHaveAttribute("data-status", "DONE");
  await expect(page.getByTestId("panel-progress")).toContainText("%");

  // Indicadores
  await page.getByRole("tab", { name: "Indicadores" }).click();
  await expect(page).toHaveURL(/aba=indicadores/);
  await expect(page.getByTestId("ind-today")).toContainText("Concluído hoje");
  await expect(page.getByText("Evolução semanal — planejado × executado")).toBeVisible();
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
