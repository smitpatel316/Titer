import { expect, test } from "./fixtures";
test("Abcd2HasBledCapriniDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/abcd2-hasbled-caprini.html");
  await expect(page.getByTestId("riskbands-output")).toContainText('Band:', { timeout: 25_000 });
  await page.getByTestId("riskbands-input-0").fill('8');
  await expect(page.getByTestId("riskbands-error")).toBeVisible();
  await page.getByTestId("riskbands-input-0").fill("5");
  await page.getByTestId("riskbands-tab-has-bled").click();
  await expect(page.getByTestId("riskbands-output")).toContainText('Band:');
  await page.getByTestId("riskbands-tab-caprini").click();
  await expect(page.getByTestId("riskbands-output")).toContainText('Band:');
  await page.getByTestId("riskbands-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Caprini VTE risk,Value');
});
