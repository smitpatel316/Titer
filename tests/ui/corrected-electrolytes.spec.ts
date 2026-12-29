import { expect, test } from "./fixtures";
test("CorrectedElectrolytesDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/corrected-electrolytes.html");
  await expect(page.getByTestId("correlec-output")).toContainText('Corrected Na=', { timeout: 25_000 });
  await page.getByTestId("correlec-input-0").fill('0');
  await expect(page.getByTestId("correlec-error")).toBeVisible();
  await page.getByTestId("correlec-input-0").fill("130");
  await page.getByTestId("correlec-tab-corrected-calcium").click();
  await expect(page.getByTestId("correlec-output")).toContainText('Corrected Ca=');
  await page.getByTestId("correlec-tab-water-deficit").click();
  await expect(page.getByTestId("correlec-output")).toContainText('Deficit=');
  await page.getByTestId("correlec-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Free-water deficit,Value');
});
