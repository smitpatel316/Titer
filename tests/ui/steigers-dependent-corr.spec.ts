import { expect, test } from "./fixtures";
test("SteigersDependentCorrPanel switches tabs, validates r, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/steigers-dependent-corr.html");
  await expect(page.getByTestId("stg-output")).toContainText("Williams t:", { timeout: 25_000 });
  await page.getByTestId("stg-tab-nonoverlapping-steiger").click();
  await expect(page.getByTestId("stg-output")).toContainText("Steiger Z:");
  await page.getByTestId("stg-rjk").fill("1.2");
  await expect(page.getByTestId("stg-error")).toBeVisible();
  await page.getByTestId("stg-rjk").fill("0.70");
  await page.getByTestId("stg-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value");
});