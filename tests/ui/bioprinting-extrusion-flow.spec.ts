import { expect, test } from "./fixtures";
test("BioprintingExtrusionFlowDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/bioprinting-extrusion-flow.html");
  await expect(page.getByTestId("bioprint-output")).toContainText('Shear=', { timeout: 25_000 });
  await page.getByTestId("bioprint-input-0").fill('0');
  await expect(page.getByTestId("bioprint-error")).toBeVisible();
  await page.getByTestId("bioprint-input-0").fill("10");
  await page.getByTestId("bioprint-tab-filament").click();
  await expect(page.getByTestId("bioprint-output")).toContainText('Diameter=');
  await page.getByTestId("bioprint-tab-print-time").click();
  await expect(page.getByTestId("bioprint-output")).toContainText('Time=');
  await page.getByTestId("bioprint-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Bioprinting print time,Value');
});
