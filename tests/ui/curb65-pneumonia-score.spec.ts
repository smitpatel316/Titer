import { expect, test } from "./fixtures";
test("Curb65Dialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/curb65-pneumonia-score.html");
  await expect(page.getByTestId("curb65-output")).toContainText('mortality', { timeout: 25_000 });
  await page.getByTestId("curb65-input-0").fill('9');
  await expect(page.getByTestId("curb65-error")).toBeVisible();
  await page.getByTestId("curb65-input-0").fill("2");
  await page.getByTestId("curb65-tab-band").click();
  await expect(page.getByTestId("curb65-output")).toContainText('Band:');
  await page.getByTestId("curb65-tab-urea").click();
  await expect(page.getByTestId("curb65-output")).toContainText('points');
  await page.getByTestId("curb65-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('CURB-65 urea criterion,Value');
});
