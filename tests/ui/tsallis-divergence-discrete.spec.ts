import { expect, test } from "./fixtures";
test("TsallisDivergenceDiscretePanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/tsallis-divergence-discrete.html");
  await expect(page.getByTestId("tdiv-output")).toContainText("Dq=", { timeout: 25_000 });
  await page.getByTestId("tdiv-input").fill("1 2\n-1 2");
  await expect(page.getByTestId("tdiv-error")).toBeVisible();
  await page.getByTestId("tdiv-input").fill("10 20 30 40\n25 25 25 25");
  await expect(page.getByTestId("tdiv-output")).toContainText("Asym=");
  await page.getByTestId("tdiv-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Tsallis Divergence Metric,Value,Notes");
});
