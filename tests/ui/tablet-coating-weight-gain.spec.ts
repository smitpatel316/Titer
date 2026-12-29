import { expect, test } from "./fixtures";
test("TabletCoatingDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/tablet-coating-weight-gain.html");
  await expect(page.getByTestId("coating-output")).toContainText('Gain', { timeout: 25_000 });
  await page.getByTestId("coating-input-0").fill('-1');
  await expect(page.getByTestId("coating-error")).toBeVisible();
  await page.getByTestId("coating-input-0").fill("515");
  await page.getByTestId("coating-tab-mass").click();
  await expect(page.getByTestId("coating-output")).toContainText('mg');
  await page.getByTestId("coating-tab-yield").click();
  await expect(page.getByTestId("coating-output")).toContainText('Yield');
  await page.getByTestId("coating-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Coating batch yield,Value');
});
