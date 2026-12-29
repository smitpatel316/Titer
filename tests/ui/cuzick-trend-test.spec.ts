import { expect, test } from "./fixtures";
test("CuzickTrendTestPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cuzick-trend-test.html");
  await expect(page.getByTestId("cuzick-output")).toContainText('z=', { timeout: 25_000 });
  await page.getByTestId("cuzick-input").fill('0: 1,2\n1: 3,4');
  await expect(page.getByTestId("cuzick-error")).toBeVisible();
  await page.getByTestId("cuzick-input").fill('0: 1,2,3\n1: 4,5,6\n2: 7,8,9');
  await page.getByTestId("cuzick-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Cuzick trend test,Value');
});
