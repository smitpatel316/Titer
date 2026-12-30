import { expect, test } from "./fixtures";
test("RrbsSeqDigestDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/rrbs-seq-digest.html");
  await expect(page.getByTestId("rrbs-output")).toContainText("MspI=1.0 µL", { timeout: 25_000 });
  await page.getByTestId("rrbs-ng").fill("0");
  await expect(page.getByTestId("rrbs-error")).toBeVisible();
  await page.getByTestId("rrbs-ng").fill("1000");
  await page.getByTestId("rrbs-tab-rrbs-size-window").click();
  await expect(page.getByTestId("rrbs-output")).toContainText("Lib=270-520 bp");
  await page.getByTestId("rrbs-tab-rrbs-bs-qc").click();
  await expect(page.getByTestId("rrbs-output")).toContainText("BS=PASS");
  await page.getByTestId("rrbs-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("RRBS Bisulfite QC,Value");
});
