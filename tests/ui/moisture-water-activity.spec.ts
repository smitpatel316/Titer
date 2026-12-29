import { expect, test } from "./fixtures";
test("MoistureWaterActivityDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/moisture-water-activity.html");
  await expect(page.getByTestId("moisture-output")).toContainText('LOD=', { timeout: 25_000 });
  await page.getByTestId("moisture-input-0").fill('-1');
  await expect(page.getByTestId("moisture-error")).toBeVisible();
  await page.getByTestId("moisture-input-0").fill("9.8");
  await page.getByTestId("moisture-tab-dry-basis").click();
  await expect(page.getByTestId("moisture-output")).toContainText('Dry basis=');
  await page.getByTestId("moisture-tab-water-activity").click();
  await expect(page.getByTestId("moisture-output")).toContainText('aw=');
  await page.getByTestId("moisture-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Water activity band,Value');
});
