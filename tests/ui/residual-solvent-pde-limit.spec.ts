import { expect, test } from "./fixtures";
test("ResidualSolventPdeLimitDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/residual-solvent-pde-limit.html");
  await expect(page.getByTestId("solventpde-output")).toContainText('Limit=', { timeout: 25_000 });
  await page.getByTestId("solventpde-input-0").fill('0');
  await expect(page.getByTestId("solventpde-error")).toBeVisible();
  await page.getByTestId("solventpde-input-0").fill("8.9");
  await page.getByTestId("solventpde-tab-dose-limit").click();
  await expect(page.getByTestId("solventpde-output")).toContainText('Limit=');
  await page.getByTestId("solventpde-tab-exposure").click();
  await expect(page.getByTestId("solventpde-output")).toContainText('% of PDE');
  await page.getByTestId("solventpde-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Residual solvent exposure,Value');
});
