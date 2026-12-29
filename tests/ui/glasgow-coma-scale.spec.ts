import { expect, test } from "./fixtures";
test("GlasgowComaDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/glasgow-coma-scale.html");
  await expect(page.getByTestId("gcs-output")).toContainText('GCS', { timeout: 25_000 });
  await page.getByTestId("gcs-input-0").fill('0');
  await expect(page.getByTestId("gcs-error")).toBeVisible();
  await page.getByTestId("gcs-input-0").fill("4");
  await page.getByTestId("gcs-tab-severity").click();
  await expect(page.getByTestId("gcs-output")).toContainText('Band:');
  await page.getByTestId("gcs-tab-airway").click();
  await expect(page.getByTestId("gcs-output")).toContainText('At/below 8:');
  await page.getByTestId("gcs-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('GCS airway threshold,Value');
});
