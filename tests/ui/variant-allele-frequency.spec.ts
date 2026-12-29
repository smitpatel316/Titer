import { expect, test } from "./fixtures";
test("VariantAlleleFrequencyPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/variant-allele-frequency.html");
  await expect(page.getByTestId("vaf-output")).toContainText('mean VAF=', { timeout: 25_000 });
  await page.getByTestId("vaf-input").fill('25,abc');
  await expect(page.getByTestId("vaf-error")).toBeVisible();
  await page.getByTestId("vaf-input").fill('25,75\n48,52');
  await page.getByTestId("vaf-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Variant allele frequency,Value');
});
