import { expect, test } from "./fixtures";
test("DnaMethylationPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/dna-methylation-beta-mvalue.html");
  await expect(page.getByTestId("methyl-output")).toContainText('delta-beta=', { timeout: 25_000 });
  await page.getByTestId("methyl-input").fill('0.8,abc');
  await expect(page.getByTestId("methyl-error")).toBeVisible();
  await page.getByTestId("methyl-input").fill('0.8,0.2\n0.75,0.25\n0.3,0.32');
  await page.getByTestId("methyl-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('DNA methylation beta / M-value,Value');
});
