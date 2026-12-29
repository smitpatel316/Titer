import { expect, test } from "./fixtures";
test("HuberBiweightLocationPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/huber-biweight-location.html");
  await expect(page.getByTestId("huberloc-output")).toContainText('Huber=', { timeout: 25_000 });
  await page.getByTestId("huberloc-input").fill('1,2,3');
  await expect(page.getByTestId("huberloc-error")).toBeVisible();
  await page.getByTestId("huberloc-input").fill('1,2,3,4,5');
  await page.getByTestId("huberloc-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Robust location,Value');
});
