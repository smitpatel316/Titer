import { expect, test } from "./fixtures";
test("BowleyMedcoupleSkewPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/bowley-medcouple-skew.html");
  await expect(page.getByTestId("skew-output")).toContainText('MC=', { timeout: 25_000 });
  await page.getByTestId("skew-input").fill('1, 2, NaN, 4, 5');
  await expect(page.getByTestId("skew-error")).toBeVisible();
  await page.getByTestId("skew-input").fill('1, 2, 3, 4, 5, 6, 7');
  await page.getByTestId("skew-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Robust skewness,Value');
});
