import { expect, test } from "./fixtures";
test("HiCContactMatrixDialog switches tabs, validates bin size, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/hi-c-contact-matrix.html");
  await expect(page.getByTestId("hic-output")).toContainText("Bins=30000", { timeout: 25_000 });
  await page.getByTestId("hic-bin").fill("0");
  await expect(page.getByTestId("hic-error")).toBeVisible();
  await page.getByTestId("hic-bin").fill("100");
  await page.getByTestId("hic-tab-hic-read-depth").click();
  await expect(page.getByTestId("hic-output")).toContainText("Avg=1.11");
  await page.getByTestId("hic-tab-hic-cis-trans-qc").click();
  await expect(page.getByTestId("hic-output")).toContainText("Cis=70.0%");
  await page.getByTestId("hic-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Hi-C Cis / Trans QC,Value");
});
