import { expect, test } from "./fixtures";
test("AlphaDivergenceDiscretePanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/alpha-divergence-discrete.html");
  await expect(page.getByTestId("adiv-output")).toContainText("Da=", { timeout: 25_000 });
  await page.getByTestId("adiv-input").fill("1 2\n1 -2");
  await expect(page.getByTestId("adiv-error")).toBeVisible();
  await page.getByTestId("adiv-input").fill("10 20 30 40\n25 25 25 25");
  await expect(page.getByTestId("adiv-output")).toContainText("BC=");
  await page.getByTestId("adiv-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Alpha-Divergence Metric,Value,Notes");
});
