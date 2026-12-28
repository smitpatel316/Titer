import { expect, test } from "./fixtures";
test("InhaledDryPowderBlendingDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/inhaled-dry-powder-blending.html");
  await expect(page.getByTestId("dpi-output")).toContainText('Carrier=', { timeout: 25_000 });
  await page.getByTestId("dpi-input-0").fill('0');
  await expect(page.getByTestId("dpi-error")).toBeVisible();
  await page.getByTestId("dpi-input-0").fill("4");
  await page.getByTestId("dpi-tab-emitted-fine-dose").click();
  await expect(page.getByTestId("dpi-output")).toContainText('FPD=');
  await page.getByTestId("dpi-tab-usp905-acceptance").click();
  await expect(page.getByTestId("dpi-output")).toContainText('AV=');
  await page.getByTestId("dpi-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('USP <905> content uniformity,Value');
});
