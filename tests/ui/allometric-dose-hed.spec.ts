import { expect, test } from "./fixtures";
test("AllometricDoseHedDialog switches tabs, validates NOAEL, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/allometric-dose-hed.html");
  await expect(page.getByTestId("hed-output")).toContainText("HED:", { timeout: 25_000 });
  await page.getByTestId("hed-tab-bsa-dose").click();
  await expect(page.getByTestId("hed-output")).toContainText("BSA:");
  await page.getByTestId("hed-tab-mabel-dose").click();
  await expect(page.getByTestId("hed-output")).toContainText("MABEL:");
  await page.getByTestId("hed-tab-fda-hed-mrsd").click();
  await page.getByTestId("hed-noael").fill("-5");
  await expect(page.getByTestId("hed-error")).toBeVisible();
  await page.getByTestId("hed-noael").fill("10");
  await page.getByTestId("hed-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units / Note");
});
