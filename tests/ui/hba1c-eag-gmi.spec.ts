import { expect, test } from "./fixtures";
test("Hba1cEagGmiDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/hba1c-eag-gmi.html");
  await expect(page.getByTestId("hba1c-output")).toContainText('eAG=', { timeout: 25_000 });
  await page.getByTestId("hba1c-input-0").fill('0');
  await expect(page.getByTestId("hba1c-error")).toBeVisible();
  await page.getByTestId("hba1c-input-0").fill("7");
  await page.getByTestId("hba1c-tab-gmi").click();
  await expect(page.getByTestId("hba1c-output")).toContainText('GMI=');
  await page.getByTestId("hba1c-tab-ifcc").click();
  await expect(page.getByTestId("hba1c-output")).toContainText('mmol/mol');
  await page.getByTestId("hba1c-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('HbA1c IFCC conversion,Value');
});
