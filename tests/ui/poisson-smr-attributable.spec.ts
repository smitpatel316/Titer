import { expect, test } from "./fixtures";
test("PoissonSmrAttributablePanel switches tabs, validates inputs, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/poisson-smr-attributable.html");
  await expect(page.getByTestId("smr-output")).toContainText("SMR: 1.500", { timeout: 25_000 });
  await page.getByTestId("smr-tab-paf-levin").click();
  await expect(page.getByTestId("smr-output")).toContainText("PAF: 28.57%");
  await page.getByTestId("smr-tab-direct-std-rate").click();
  await expect(page.getByTestId("smr-output")).toContainText("DSR:");
  await page.getByTestId("smr-strata").fill("NaN,5,1000,0.5\nB,10,1000,0.5");
  await expect(page.getByTestId("smr-error")).toBeVisible();
  await page.getByTestId("smr-tab-smr-byar").click();
  await page.getByTestId("smr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Note");
});