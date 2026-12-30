import { expect, test } from "./fixtures";
test("TransformEfficiencyPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/bacterial-transformation-efficiency.html");
  await expect(page.getByTestId("transformeff-output")).toContainText('TE=', { timeout: 25_000 });
  await page.getByTestId("transformeff-input").fill('abc,0.1,0.1');
  await expect(page.getByTestId("transformeff-error")).toBeVisible();
  await page.getByTestId("transformeff-input").fill('200,0.0001,0.1');
  await page.getByTestId("transformeff-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Bacterial transformation efficiency,Value');
});
