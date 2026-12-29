import { expect, test } from "./fixtures";
test("CleaningValidationMacoDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cleaning-validation-maco.html");
  await expect(page.getByTestId("maco-output")).toContainText('MACO=', { timeout: 25_000 });
  await page.getByTestId("maco-input-0").fill('0');
  await expect(page.getByTestId("maco-error")).toBeVisible();
  await page.getByTestId("maco-input-0").fill("100");
  await page.getByTestId("maco-tab-swab").click();
  await expect(page.getByTestId("maco-output")).toContainText('ug/swab');
  await page.getByTestId("maco-tab-rinse").click();
  await expect(page.getByTestId("maco-output")).toContainText('Limit=');
  await page.getByTestId("maco-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Cleaning-validation rinse limit,Value');
});
