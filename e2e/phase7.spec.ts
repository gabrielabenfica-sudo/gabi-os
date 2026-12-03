import { expect, test } from "./diagnostics";
import { login } from "./helpers";

/** Fase 7: verificações gerais. O app é de uso individual (sem equipe nem convites). */
test.describe.configure({ mode: "serial" });

test("sem equipe: configurações não oferecem convites e as rotas antigas não existem", async ({ page }) => {
  await login(page);
  await page.goto("/configuracoes");
  await expect(page.getByRole("heading", { name: "Perfil e preferências" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Gerenciar equipe" })).toHaveCount(0);
  for (const p of ["/configuracoes/equipe", "/convite/qualquer-token"]) {
    const res = await page.goto(p);
    expect(res?.status(), p).toBe(404);
  }
});

test("páginas principais abrem sem erro e o menu lista os módulos", async ({ page }) => {
  await login(page);
  const pages = ["/", "/rotina", "/agenda", "/agenda?aba=postagens", "/tarefas", "/roteiros", "/anotacoes", "/metas", "/objetivos", "/revisoes", "/configuracoes", "/configuracoes/integracoes"];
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
