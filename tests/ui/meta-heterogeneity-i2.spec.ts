import { expect, test } from "./fixtures";
test("MetaHeterogeneityPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/meta-heterogeneity-i2.html");
  await expect(page.getByTestId("metai2-output")).toContainText('I2=', { timeout: 25_000 });
  await page.getByTestId("metai2-input").fill('0.2,abc\n0.5,0.15');
  await expect(page.getByTestId("metai2-error")).toBeVisible();
  await page.getByTestId("metai2-input").fill('0.2,0.1\n0.5,0.15');
  await page.getByTestId("metai2-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Meta-analysis heterogeneity (I2),Value');
});
