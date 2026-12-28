import { expect, test } from "./fixtures";
test("SterileFilterVmaxDialog switches tabs, validates safety factor, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/sterile-filter-vmax.html");
  await expect(page.getByTestId("sfv-output")).toContainText("Vmax=", { timeout: 25_000 });
  await page.getByTestId("sfv-tab-area-safety-factor").click();
  await page.getByTestId("sfv-sf").fill("0.5");
  await expect(page.getByTestId("sfv-error")).toBeVisible();
  await page.getByTestId("sfv-tab-flux-pressure-drop").click();
  await expect(page.getByTestId("sfv-output")).toContainText("LMH");
  await page.getByTestId("sfv-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value");
});