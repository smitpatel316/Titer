import { expect, test } from "./fixtures";
test("ChiSquareDivergencePanel computes chi2/Delta, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/chi-square-divergence.html");
  await expect(page.getByTestId("csq-output")).toContainText("χ²=", { timeout: 25_000 });
  await page.getByTestId("csq-input").fill("0 1\n1 1");
  await expect(page.getByTestId("csq-error")).toBeVisible();
  await page.getByTestId("csq-input").fill("10 20 30 40\n40 30 20 10");
  await expect(page.getByTestId("csq-output")).toContainText("Δ=");
  await page.getByTestId("csq-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Chi-Square Divergence,Value,Notes");
});
