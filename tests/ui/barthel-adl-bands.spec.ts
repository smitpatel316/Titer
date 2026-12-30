import { expect, test } from "./fixtures";
test("BarthelAdlDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/barthel-adl-bands.html");
  await expect(page.getByTestId("adlbands-output")).toContainText('Band:', { timeout: 25_000 });
  await page.getByTestId("adlbands-input-0").fill('101');
  await expect(page.getByTestId("adlbands-error")).toBeVisible();
  await page.getByTestId("adlbands-input-0").fill("60");
  await page.getByTestId("adlbands-tab-katz").click();
  await expect(page.getByTestId("adlbands-output")).toContainText('Band:');
  await page.getByTestId("adlbands-tab-lawton").click();
  await expect(page.getByTestId("adlbands-output")).toContainText('Band:');
  await page.getByTestId("adlbands-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Lawton IADL band,Value');
});
