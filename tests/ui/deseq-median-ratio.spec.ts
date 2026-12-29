import { expect, test } from "./fixtures";
test("DeseqMedianRatioPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/deseq-median-ratio.html");
  await expect(page.getByTestId("deseq-output")).toContainText('Size factors=', { timeout: 25_000 });
  await page.getByTestId("deseq-input").fill('100,abc');
  await expect(page.getByTestId("deseq-error")).toBeVisible();
  await page.getByTestId("deseq-input").fill('100,200\n50,100\n10,20');
  await page.getByTestId("deseq-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('DESeq median-of-ratios size factors,Value');
});
