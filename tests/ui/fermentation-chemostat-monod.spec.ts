import { expect, test } from "./fixtures";
test("FermentationChemostatMonodDialog switches tabs, validates washout, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/fermentation-chemostat-monod.html");
  await expect(page.getByTestId("monod-output")).toContainText("X: 4.90 g/L", { timeout: 25_000 });
  await page.getByTestId("monod-tab-washout-productivity").click();
  await expect(page.getByTestId("monod-output")).toContainText("D_opt:");
  await page.getByTestId("monod-tab-yield-rq-balance").click();
  await expect(page.getByTestId("monod-output")).toContainText("RQ:");
  await page.getByTestId("monod-tab-chemostat-steady").click();
  await page.getByTestId("monod-d").fill("0.9");
  await expect(page.getByTestId("monod-error")).toBeVisible();
  await page.getByTestId("monod-d").fill("0.3");
  await page.getByTestId("monod-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Value");
});