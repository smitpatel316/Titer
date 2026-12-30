import { expect, test } from "./fixtures";
test("CohenHPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cohen-h-proportions.html");
  await expect(page.getByTestId("cohenh-output")).toContainText('h=', { timeout: 25_000 });
  await page.getByTestId("cohenh-input").fill('abc,0.3');
  await expect(page.getByTestId("cohenh-error")).toBeVisible();
  await page.getByTestId("cohenh-input").fill('0.5,0.3');
  await page.getByTestId("cohenh-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Cohen h (proportions),Value');
});
