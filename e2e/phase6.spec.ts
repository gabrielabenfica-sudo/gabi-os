import { expect, test } from "./diagnostics";
import { login } from "./helpers";

/** Tela de integrações (só Google Calendar). */
test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }) => {
  await login(page);
});

test("integrações mostram o estado real da configuração", async ({ page }) => {
  await page.goto("/configuracoes/integracoes");
  await expect(page.getByTestId("google-integration")).toContainText(/Ainda não configurado|Conectar Google Calendar/);
  await expect(page.getByTestId("meta-integration")).toHaveCount(0);
  // Sem credenciais, iniciar o OAuth volta com aviso em vez de quebrar
  const res = await page.request.get("/api/integrations/google/start", { maxRedirects: 0 });
  expect([302, 307]).toContain(res.status());
});
