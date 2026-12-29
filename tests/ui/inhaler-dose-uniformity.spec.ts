import { expect, test } from "./fixtures";
test("InhalerDoseDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/inhaler-dose-uniformity.html");
  await expect(page.getByTestId("inhaler-output")).toContainText('% label', { timeout: 25_000 });
  await page.getByTestId("inhaler-input-0").fill('-1');
  await expect(page.getByTestId("inhaler-error")).toBeVisible();
  await page.getByTestId("inhaler-input-0").fill("85");
  await page.getByTestId("inhaler-tab-fine-particle").click();
  await expect(page.getByTestId("inhaler-output")).toContainText('FPF');
  await page.getByTestId("inhaler-tab-uniformity").click();
  await expect(page.getByTestId("inhaler-output")).toContainText('Within window:');
  await page.getByTestId("inhaler-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Inhaler dose uniformity,Value');
});
