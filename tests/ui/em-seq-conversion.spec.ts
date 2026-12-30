import { expect, test } from "./fixtures";
test("EmSeqConversionDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/em-seq-conversion.html");
  await expect(page.getByTestId("ems-output")).toContainText("TET2=44.0 µL", { timeout: 25_000 });
  await page.getByTestId("ems-n").fill("0");
  await expect(page.getByTestId("ems-error")).toBeVisible();
  await page.getByTestId("ems-n").fill("10");
  await page.getByTestId("ems-tab-emseq-lambda-qc").click();
  await expect(page.getByTestId("ems-output")).toContainText("PASS");
  await page.getByTestId("ems-tab-emseq-puc19-qc").click();
  await expect(page.getByTestId("ems-output")).toContainText("pUC19=97.2% PASS");
  await page.getByTestId("ems-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("EM-seq pUC19 QC,Value");
});
