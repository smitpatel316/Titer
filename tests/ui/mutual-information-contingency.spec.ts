import { expect, test } from "./fixtures";
test("MutualInfoPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/mutual-information-contingency.html");
  await expect(page.getByTestId("mutinfo-output")).toContainText('MI=', { timeout: 25_000 });
  await page.getByTestId("mutinfo-input").fill('10,abc\n0,10');
  await expect(page.getByTestId("mutinfo-error")).toBeVisible();
  await page.getByTestId("mutinfo-input").fill('10,0\n0,10');
  await page.getByTestId("mutinfo-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Mutual information (contingency),Value');
});
