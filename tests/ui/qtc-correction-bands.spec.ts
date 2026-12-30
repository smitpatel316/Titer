import { expect, test } from "./fixtures";
test("QtcBandsDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/qtc-correction-bands.html");
  await expect(page.getByTestId("qtcbands-output")).toContainText('Band:', { timeout: 25_000 });
  await page.getByTestId("qtcbands-input-0").fill('100');
  await expect(page.getByTestId("qtcbands-error")).toBeVisible();
  await page.getByTestId("qtcbands-input-0").fill("480");
  await page.getByTestId("qtcbands-tab-delta").click();
  await expect(page.getByTestId("qtcbands-output")).toContainText('Band:');
  await page.getByTestId("qtcbands-tab-rr").click();
  await expect(page.getByTestId("qtcbands-output")).toContainText('Band:');
  await page.getByTestId("qtcbands-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Heart rate from RR interval,Value');
});
