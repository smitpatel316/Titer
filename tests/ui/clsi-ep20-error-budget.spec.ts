import { expect, test } from "./fixtures";
test("ClsiEp20ErrorBudgetPanel computes TE/sigma, validates TEa, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep20-error-budget.html");
  await expect(page.getByTestId("ep20-output")).toContainText("TE=5.80%", { timeout: 25_000 });
  await page.getByTestId("ep20-tea").fill("0");
  await expect(page.getByTestId("ep20-error")).toBeVisible();
  await page.getByTestId("ep20-tea").fill("10");
  await expect(page.getByTestId("ep20-output")).toContainText("σ=4.25");
  await page.getByTestId("ep20-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("EP20 Error Budget Metric,Value,Notes");
});
