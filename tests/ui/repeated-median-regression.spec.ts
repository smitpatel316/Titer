import { expect, test } from "./fixtures";
test("RepeatedMedianRegressionPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/repeated-median-regression.html");
  await expect(page.getByTestId("repmed-output")).toContainText('slope=', { timeout: 25_000 });
  await page.getByTestId("repmed-input").fill('1,3\n2,5');
  await expect(page.getByTestId("repmed-error")).toBeVisible();
  await page.getByTestId("repmed-input").fill('1,3\n2,5\n3,7\n4,9\n5,11');
  await page.getByTestId("repmed-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Repeated-median regression,Value');
});
