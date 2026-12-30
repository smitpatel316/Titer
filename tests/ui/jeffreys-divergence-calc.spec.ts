import { expect, test } from "./fixtures";
test("JeffreysDivergenceCalcPanel computes PSI/Bin, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/jeffreys-divergence-calc.html");
  await expect(page.getByTestId("jef-output")).toContainText("PSI=", { timeout: 25_000 });
  await page.getByTestId("jef-input").fill("0 1\n1 1");
  await expect(page.getByTestId("jef-error")).toBeVisible();
  await page.getByTestId("jef-input").fill("10 20 30 40\n40 30 20 10");
  await expect(page.getByTestId("jef-output")).toContainText("Bin=");
  await page.getByTestId("jef-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Jeffreys / PSI Metric,Value,Notes");
});
