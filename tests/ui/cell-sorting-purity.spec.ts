import { expect, test } from "./fixtures";
test("CellSortingPurityDialog switches tabs, validates rate, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cell-sorting-purity.html");
  await expect(page.getByTestId("facs-output")).toContainText("Abort=", { timeout: 25_000 });
  await page.getByTestId("facs-rate").fill("-10");
  await expect(page.getByTestId("facs-error")).toBeVisible();
  await page.getByTestId("facs-tab-sort-time-yield").click();
  await page.getByTestId("facs-tab-collection-tube-vol").click();
  await expect(page.getByTestId("facs-output")).toContainText("Final=");
  await page.getByTestId("facs-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Collection Metric,Value");
});