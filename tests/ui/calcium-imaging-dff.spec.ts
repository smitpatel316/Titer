import { expect, test } from "./fixtures";
test("CalciumImagingDffDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/calcium-imaging-dff.html");
  await expect(page.getByTestId("calcium-output")).toContainText('dF/F0=', { timeout: 25_000 });
  await page.getByTestId("calcium-input-0").fill('-1');
  await expect(page.getByTestId("calcium-error")).toBeVisible();
  await page.getByTestId("calcium-input-0").fill("150");
  await page.getByTestId("calcium-tab-snr").click();
  await expect(page.getByTestId("calcium-output")).toContainText('SNR=');
  await page.getByTestId("calcium-tab-bleach-correction").click();
  await expect(page.getByTestId("calcium-output")).toContainText('Corrected=');
  await page.getByTestId("calcium-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Calcium imaging bleach correction,Value');
});
