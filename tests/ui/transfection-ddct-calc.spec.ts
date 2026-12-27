import { expect, test } from "./fixtures";

test("TransfectionDdctDialog computes siRNA mix and ddCt knockdown, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/transfection-ddct-calc.html");
  await expect(page.getByTestId("tx-stock-well")).toHaveText("0.625 µL", { timeout: 25_000 });
  await page.getByTestId("tx-wells").fill("2.5");
  await expect(page.getByTestId("tx-error")).toBeVisible();
  await page.getByTestId("tx-wells").fill("24");
  await page.getByTestId("tx-tab-ddct").click();
  await expect(page.getByTestId("tx-knockdown")).toHaveText("83.5%");
  await page.getByTestId("tx-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});
