import { expect, test } from "./fixtures";
test("PredictionErrorPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/prediction-error-metrics.html");
  await expect(page.getByTestId("prederr-output")).toContainText('RMSE=', { timeout: 25_000 });
  await page.getByTestId("prederr-input").fill('1,abc\n2,2');
  await expect(page.getByTestId("prederr-error")).toBeVisible();
  await page.getByTestId("prederr-input").fill('1,1\n2,2\n3,4');
  await page.getByTestId("prederr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Prediction error metrics,Value');
});
