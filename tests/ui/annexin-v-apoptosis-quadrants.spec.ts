import { expect, test } from "./fixtures";
test("AnnexinQuadrantsPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/annexin-v-apoptosis-quadrants.html");
  await expect(page.getByTestId("annexin-output")).toContainText('live=', { timeout: 25_000 });
  await page.getByTestId("annexin-input").fill('700\nabc\n100\n50');
  await expect(page.getByTestId("annexin-error")).toBeVisible();
  await page.getByTestId("annexin-input").fill('700\n150\n100\n50');
  await page.getByTestId("annexin-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Annexin V apoptosis quadrants,Value');
});
