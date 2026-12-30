import { expect, test } from "./fixtures";
test("Chao1RichnessEstimatorPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/chao1-richness-estimator.html");
  await expect(page.getByTestId("chao-output")).toContainText("Chao1=11.00", { timeout: 25_000 });
  await page.getByTestId("chao-input").fill("0 0");
  await expect(page.getByTestId("chao-error")).toBeVisible();
  await page.getByTestId("chao-input").fill("1 1 1 1 2 2 5 12 28");
  await expect(page.getByTestId("chao-output")).toContainText("Comp=");
  await page.getByTestId("chao-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Chao1 Richness Metric,Value,Notes");
});
