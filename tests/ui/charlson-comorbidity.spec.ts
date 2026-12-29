import { expect, test } from "./fixtures";
test("CharlsonDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/charlson-comorbidity.html");
  await expect(page.getByTestId("charlson-output")).toContainText('Band:', { timeout: 25_000 });
  await page.getByTestId("charlson-input-0").fill('41');
  await expect(page.getByTestId("charlson-error")).toBeVisible();
  await page.getByTestId("charlson-input-0").fill("3");
  await page.getByTestId("charlson-tab-age").click();
  await expect(page.getByTestId("charlson-output")).toContainText('Band:');
  await page.getByTestId("charlson-tab-survival").click();
  await expect(page.getByTestId("charlson-output")).toContainText('Band:');
  await page.getByTestId("charlson-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Charlson 10-year survival estimate,Value');
});
