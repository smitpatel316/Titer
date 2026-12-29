import { expect, test } from "./fixtures";
test("TheilSenPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/theil-sen-slope.html");
  await expect(page.getByTestId("theilsen-output")).toContainText('slope=', { timeout: 25_000 });
  await page.getByTestId("theilsen-input").fill('0,abc');
  await expect(page.getByTestId("theilsen-error")).toBeVisible();
  await page.getByTestId("theilsen-input").fill('0,1\n1,3\n2,5');
  await page.getByTestId("theilsen-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Theil-Sen slope,Value');
});
