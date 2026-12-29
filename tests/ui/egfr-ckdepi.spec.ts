import { expect, test } from "./fixtures";
test("EgfrCkdepiDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/egfr-ckdepi.html");
  await expect(page.getByTestId("egfr-output")).toContainText('eGFR=', { timeout: 25_000 });
  await page.getByTestId("egfr-input-0").fill('0');
  await expect(page.getByTestId("egfr-error")).toBeVisible();
  await page.getByTestId("egfr-input-0").fill("1");
  await page.getByTestId("egfr-tab-cystatin").click();
  await expect(page.getByTestId("egfr-output")).toContainText('eGFRcys=');
  await page.getByTestId("egfr-tab-absolute").click();
  await expect(page.getByTestId("egfr-output")).toContainText('Absolute GFR=');
  await page.getByTestId("egfr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Absolute (de-indexed) GFR,Value');
});
