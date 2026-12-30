import { expect, test } from "./fixtures";
test("RenyiDivergenceDiscretePanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/renyi-divergence-discrete.html");
  await expect(page.getByTestId("rdiv-output")).toContainText("D2=", { timeout: 25_000 });
  await page.getByTestId("rdiv-input").fill("1 2\n1 0");
  await expect(page.getByTestId("rdiv-error")).toBeVisible();
  await page.getByTestId("rdiv-input").fill("10 20 30 40\n25 25 25 25");
  await expect(page.getByTestId("rdiv-output")).toContainText("BCd=");
  await page.getByTestId("rdiv-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Renyi Divergence Metric,Value,Notes");
});
