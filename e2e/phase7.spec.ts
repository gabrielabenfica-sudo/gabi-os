import { expect, test } from "./diagnostics";
import { login } from "./helpers";

/** Fase 7: equipe (convite com módulos restritos) e verificações gerais. */
test.describe.configure({ mode: "serial" });

test("convite: colaboradora entra só com os módulos liberados", async ({ page, browser }) => {
  await login(page);
  await page.goto("/configuracoes/equipe");
  await page.getByLabel("Ambiente da equipe").selectOption({ label: "Trabalho Mentoria" });
  await expect(page).toHaveURL(/ws=/);
  await page.waitForLoadState("networkidle");
  await expect(page.getByLabel("Ambiente da equipe")).toHaveValue(/.+/);
  const email = `assistente${Date.now().toString(36)}@exemplo.com`;
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  // Só Roteiros: desmarca tarefas e agenda, marca Roteiros
  await page.locator("#new-tasks").uncheck();
  await page.locator("#new-calendar").uncheck();
  await page.locator("#new-content").check();
  await page.getByRole("button", { name: "Gerar convite" }).click();
  const link = await page.getByLabel("Link do convite").inputValue();
  expect(link).toContain("/convite/");

  // Navegador sem sessão: aceita o convite criando a conta
  const ctx = await browser.newContext({ locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
  const guest = await ctx.newPage();
  await guest.goto(new URL(link).pathname);
  await expect(guest.getByRole("heading", { name: /Convite para/ })).toBeVisible();
  await guest.getByLabel("Nome").fill("Ana Assistente");
  await guest.getByLabel("Senha", { exact: true }).fill("SenhaForte#2026");
  await guest.getByLabel("Confirmar senha").fill("SenhaForte#2026");
  await guest.getByRole("button", { name: "Criar conta e entrar" }).click();
  await expect(guest).toHaveURL("/");

  // Roteiros visíveis; metas não
  await guest.goto("/roteiros");
  await expect(guest.getByRole("heading", { name: "Roteiros" })).toBeVisible();
  await guest.goto("/metas");
  await expect(guest.getByText("Sem acesso às metas")).toBeVisible();
  // O link não pode ser reutilizado
  await guest.goto(new URL(link).pathname);
  await expect(guest.getByRole("heading", { name: "Convite inválido" })).toBeVisible();
  await ctx.close();

  // A dona vê a nova pessoa na equipe
  await page.reload();
  await expect(page.locator(`[data-member="${email}"]`)).toContainText("Ana Assistente");
});

test("páginas principais abrem sem erro e o menu lista os módulos", async ({ page }) => {
  await login(page);
  const pages = ["/", "/rotina", "/agenda", "/agenda?aba=postagens", "/tarefas", "/roteiros", "/anotacoes", "/metas", "/objetivos", "/revisoes", "/configuracoes", "/configuracoes/integracoes", "/configuracoes/equipe"];
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
  for (const p of pages) {
    const res = await page.goto(p);
    expect(res?.status(), p).toBeLessThan(400);
    await expect(page.locator("main")).not.toContainText("Algo deu errado");
  }
  expect(errors).toEqual([]);
  const nav = page.getByRole("navigation").first();
  for (const label of ["Dashboard", "Rotina", "Agenda", "Tarefas", "Roteiros", "Anotações", "Metas", "Objetivos", "Revisões"]) await expect(nav.getByRole("link", { name: label, exact: true })).toBeVisible();
  for (const label of ["CRM", "Mentorados", "Conteúdo", "MAAS", "Relatórios", "Finanças pessoais"]) await expect(nav.getByRole("link", { name: label, exact: true })).toHaveCount(0);
  // Módulos removidos não existem mais
  for (const p of ["/financas/pessoal", "/mentoria/crm", "/conteudo", "/maas", "/relatorios", "/notificacoes"]) {
    const res = await page.goto(p);
    expect(res?.status(), p).toBe(404);
  }
});
