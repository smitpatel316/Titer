import { expect, test } from "./fixtures";
test("StatinIntensityDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/statin-intensity-bands.html");
  await expect(page.getByTestId("statinintensity-output")).toContainText('Band:', { timeout: 25_000 });
  await page.getByTestId("statinintensity-input-0").fill('-1');
  await expect(page.getByTestId("statinintensity-error")).toBeVisible();
  await page.getByTestId("statinintensity-input-0").fill("40");
  await page.getByTestId("statinintensity-tab-rosuvastatin").click();
  await expect(page.getByTestId("statinintensity-output")).toContainText('Band:');
  await page.getByTestId("statinintensity-tab-simvastatin").click();
  await expect(page.getByTestId("statinintensity-output")).toContainText('Band:');
  await page.getByTestId("statinintensity-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Simvastatin intensity,Value');
});
