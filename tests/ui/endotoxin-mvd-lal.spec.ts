import { expect, test } from "./fixtures";
test("EndotoxinMvdLalDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/endotoxin-mvd-lal.html");
  await expect(page.getByTestId("endotoxin-output")).toContainText('EL=', { timeout: 25_000 });
  await page.getByTestId("endotoxin-input-0").fill('0');
  await expect(page.getByTestId("endotoxin-error")).toBeVisible();
  await page.getByTestId("endotoxin-input-0").fill("10");
  await page.getByTestId("endotoxin-tab-mvd").click();
  await expect(page.getByTestId("endotoxin-output")).toContainText('MVD=');
  await page.getByTestId("endotoxin-tab-dilution-check").click();
  await expect(page.getByTestId("endotoxin-output")).toContainText('VALID');
  await page.getByTestId("endotoxin-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Endotoxin dilution check,Value');
});
