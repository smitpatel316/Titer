import { expect, test } from "./fixtures";
test("BuishandRangeChangepointPanel computes k*/R/Q, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/buishand-range-changepoint.html");
  await expect(page.getByTestId("br-output")).toContainText("k*=5", { timeout: 25_000 });
  await page.getByTestId("br-input").fill("1 2 3 4 5");
  await expect(page.getByTestId("br-error")).toBeVisible();
  await page.getByTestId("br-input").fill("10 10.5 9.8 10.2 10.1 15.1 14.9 15.3 15.0 14.8");
  await expect(page.getByTestId("br-output")).toContainText("R=");
  await page.getByTestId("br-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Buishand Range Metric,Value,Note");
});
