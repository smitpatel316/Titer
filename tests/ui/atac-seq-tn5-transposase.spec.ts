import { expect, test } from "./fixtures";
test("AtacSeqTn5TransposaseDialog switches tabs, validates stock, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/atac-seq-tn5-transposase.html");
  await expect(page.getByTestId("atac-output")).toContainText("Stock=20.0 µL", { timeout: 25_000 });
  await page.getByTestId("atac-stock").fill("100");
  await expect(page.getByTestId("atac-error")).toBeVisible();
  await page.getByTestId("atac-tab-tn5-tagmentation-mix").click();
  await expect(page.getByTestId("atac-output")).toContainText("Tn5=27.5 µL");
  await page.getByTestId("atac-tab-atac-pcr-cycles").click();
  await expect(page.getByTestId("atac-output")).toContainText("Cycles=9");
  await page.getByTestId("atac-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("ATAC-seq Library PCR Plan,Value");
});
