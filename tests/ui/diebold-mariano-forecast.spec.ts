import { expect, test } from "./fixtures";
test("DieboldMarianoPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/diebold-mariano-forecast.html");
  await expect(page.getByTestId("dm-output")).toContainText('DM=', { timeout: 25_000 });
  await page.getByTestId("dm-input").fill('0.1,abc');
  await expect(page.getByTestId("dm-error")).toBeVisible();
  await page.getByTestId("dm-input").fill('0.21 0.18 0.25 0.12 0.3 0.16 0.22 0.19 0.27 0.14');
  await page.getByTestId("dm-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Diebold-Mariano forecast comparison,Value');
});
