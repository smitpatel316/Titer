import { expect, test } from "./fixtures";
test("CellTranswellMigrationDialog switches tabs, validates density, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cell-transwell-migration.html");
  await expect(page.getByTestId("tw-output")).toContainText("Cells=", { timeout: 25_000 });
  await page.getByTestId("tw-density").fill("-10");
  await expect(page.getByTestId("tw-error")).toBeVisible();
  await page.getByTestId("tw-tab-invasion-index-pct").click();
  await expect(page.getByTestId("tw-output")).toContainText("Invasion=30.0%");
  await page.getByTestId("tw-tab-teer-ohm-cm2").click();
  await expect(page.getByTestId("tw-output")).toContainText("TEER=330.0");
  await page.getByTestId("tw-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("TEER Barrier Integrity,Value");
});
