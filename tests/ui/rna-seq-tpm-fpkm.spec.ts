import { expect, test } from "./fixtures";
test("RnaSeqTpmFpkmDialog switches tabs, validates gene rows, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/rna-seq-tpm-fpkm.html");
  await expect(page.getByTestId("rnaseq-output")).toContainText("TPM sum: 1e6", { timeout: 25_000 });
  await page.getByTestId("rnaseq-tab-size-factors").click();
  await expect(page.getByTestId("rnaseq-output")).toContainText("SF_A:");
  await page.getByTestId("rnaseq-tab-library-depth").click();
  await expect(page.getByTestId("rnaseq-output")).toContainText("Expected:");
  await page.getByTestId("rnaseq-tab-tpm-fpkm").click();
  await page.getByTestId("rnaseq-genes").fill("NaN,100,1000");
  await expect(page.getByTestId("rnaseq-error")).toBeVisible();
  await page.getByTestId("rnaseq-genes").fill("G1,1000,2000\nG2,500,1000");
  await page.getByTestId("rnaseq-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Gene,RPK,TPM,FPKM,CPM");
});
