import { expect, test } from "./fixtures";
test("JensenShannonDivergencePanel computes JSD, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/jensen-shannon-divergence.html");
  await expect(page.getByTestId("jsd-output")).toContainText("JSD=", { timeout: 25_000 });
  await page.getByTestId("jsd-input").fill("1 2");
  await expect(page.getByTestId("jsd-error")).toBeVisible();
  await page.getByTestId("jsd-input").fill("10 20 30 40\n40 30 20 10");
  await expect(page.getByTestId("jsd-output")).toContainText("JS=");
  await page.getByTestId("jsd-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Jensen-Shannon Metric,Value,Notes");
});
