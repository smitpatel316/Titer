import { expect, test } from "./fixtures";
test("WarfarinInrMaintenanceDialog switches tabs, validates dose, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/warfarin-inr-maintenance.html");
  await expect(page.getByTestId("war-output")).toContainText("New=38.5 mg/wk", { timeout: 25_000 });
  await page.getByTestId("war-weekly").fill("0");
  await expect(page.getByTestId("war-error")).toBeVisible();
  await page.getByTestId("war-weekly").fill("35");
  await page.getByTestId("war-tab-warfarin-split-daily-regimen").click();
  await expect(page.getByTestId("war-output")).toContainText("Avg=5.0 mg/d");
  await page.getByTestId("war-tab-warfarin-ttr-rosendaal").click();
  await expect(page.getByTestId("war-output")).toContainText("TTR=62.5%");
  await page.getByTestId("war-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Rosendaal Interval TTR,Value");
});
