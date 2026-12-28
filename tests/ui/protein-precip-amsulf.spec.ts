import { expect, test } from "./fixtures";
test("ProteinPrecipAmsulfDialog switches tabs, validates target %, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/protein-precip-amsulf.html");
  await expect(page.getByTestId("ams-output")).toContainText("g/L", { timeout: 25_000 });
  await page.getByTestId("ams-target").fill("10");
  await expect(page.getByTestId("ams-error")).toBeVisible();
  await page.getByTestId("ams-tab-two-step-cut-plan").click();
  await expect(page.getByTestId("ams-output")).toContainText("Step1=");
  await page.getByTestId("ams-tab-dialysis-salt-decay").click();
  await expect(page.getByTestId("ams-output")).toContainText("Residual=");
  await page.getByTestId("ams-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Dialysis Metric,Value");
});