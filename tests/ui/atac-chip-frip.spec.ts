import { expect, test } from "./fixtures";
test("AtacChipFripPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/atac-chip-frip.html");
  await expect(page.getByTestId("frip-output")).toContainText('mean FRiP=', { timeout: 25_000 });
  await page.getByTestId("frip-input").fill('8000000,abc');
  await expect(page.getByTestId("frip-error")).toBeVisible();
  await page.getByTestId("frip-input").fill('8000000,20000000');
  await page.getByTestId("frip-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('ATAC/ChIP fraction of reads in peaks,Value');
});
