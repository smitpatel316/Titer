import { expect, test } from "./fixtures";
test("PkAccumulationSsIndexDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/pk-accumulation-ss-index.html");
  await expect(page.getByTestId("pkss-output")).toContainText('R_ss=', { timeout: 25_000 });
  await page.getByTestId("pkss-input-0").fill('0');
  await expect(page.getByTestId("pkss-error")).toBeVisible();
  await page.getByTestId("pkss-input-0").fill("12");
  await page.getByTestId("pkss-tab-peak-trough-fluctuation").click();
  await expect(page.getByTestId("pkss-output")).toContainText('Fluctuation=');
  await page.getByTestId("pkss-tab-washout-threshold").click();
  await expect(page.getByTestId("pkss-output")).toContainText('Washout=');
  await page.getByTestId("pkss-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('PK washout,Value');
});
