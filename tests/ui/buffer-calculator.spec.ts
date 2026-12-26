import { expect, test } from "./fixtures";

test("BufferCalculatorDialog computes Tris/HEPES recipes, warns out-of-range, and emits table", async ({ page }) => {
  await page.goto("/tests/ui/buffer-calculator.html");
  await expect(page.getByTestId("buf-pka")).toHaveText("8.06", { timeout: 25_000 });
  await expect(page.getByTestId("buf-row-acid")).toContainText("Tris-HCl");

  await page.getByTestId("buf-preset").selectOption("hepes");
  await expect(page.getByTestId("buf-pka")).toHaveText("7.48");
  await page.getByTestId("buf-ph").fill("5.5");
  await expect(page.getByTestId("buf-warnings")).toContainText("1.0 unit from pKa");

  await page.getByTestId("buf-create-table").click();
  await expect(page.locator("#created")).toHaveText("Component,Role,Conc (mM),MW (g/mol),Mass (g)");
});
