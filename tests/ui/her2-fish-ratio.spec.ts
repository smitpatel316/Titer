import { expect, test } from "./fixtures";
test("Her2FishRatioDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/her2-fish-ratio.html");
  await expect(page.getByTestId("her2fish-output")).toContainText('Ratio=', { timeout: 25_000 });
  await page.getByTestId("her2fish-input-0").fill('-1');
  await expect(page.getByTestId("her2fish-error")).toBeVisible();
  await page.getByTestId("her2fish-input-0").fill("6");
  await page.getByTestId("her2fish-tab-copy-band").click();
  await expect(page.getByTestId("her2fish-output")).toContainText('copies/cell');
  await page.getByTestId("her2fish-tab-fraction").click();
  await expect(page.getByTestId("her2fish-output")).toContainText('% amplified');
  await page.getByTestId("her2fish-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('HER2 amplified-cell fraction,Value');
});
