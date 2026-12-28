import { expect, test } from "./fixtures";
test("OrganChipPerfusionDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/organ-chip-perfusion.html");
  await expect(page.getByTestId("chip-output")).toContainText('Shear=', { timeout: 25_000 });
  await page.getByTestId("chip-input-0").fill('0');
  await expect(page.getByTestId("chip-error")).toBeVisible();
  await page.getByTestId("chip-input-0").fill("60");
  await page.getByTestId("chip-tab-residence-time").click();
  await expect(page.getByTestId("chip-output")).toContainText('Residence=');
  await page.getByTestId("chip-tab-oxygen-delivery").click();
  await expect(page.getByTestId("chip-output")).toContainText('O2=');
  await page.getByTestId("chip-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Organ-chip oxygen delivery,Value');
});
