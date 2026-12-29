import { expect, test } from "./fixtures";
test("HplcResolutionDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/hplc-resolution-plates.html");
  await expect(page.getByTestId("hplcres-output")).toContainText('Rs=', { timeout: 25_000 });
  await page.getByTestId("hplcres-input-0").fill('-1');
  await expect(page.getByTestId("hplcres-error")).toBeVisible();
  await page.getByTestId("hplcres-input-0").fill("0.6");
  await page.getByTestId("hplcres-tab-plates").click();
  await expect(page.getByTestId("hplcres-output")).toContainText('N=');
  await page.getByTestId("hplcres-tab-tailing").click();
  await expect(page.getByTestId("hplcres-output")).toContainText('T=');
  await page.getByTestId("hplcres-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('USP tailing factor,Value');
});
