import { expect, test } from "./fixtures";
test("RubinMiPoolingPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/rubin-mi-pooling.html");
  await expect(page.getByTestId("rubin-output")).toContainText('Pooled=', { timeout: 25_000 });
  await page.getByTestId("rubin-input").fill('1.0,abc');
  await expect(page.getByTestId("rubin-error")).toBeVisible();
  await page.getByTestId("rubin-input").fill('1.0,0.2\n1.2,0.2');
  await page.getByTestId("rubin-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Rubin multiple-imputation pooling,Value');
});
