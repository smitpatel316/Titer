import { expect, test } from "./fixtures";
test("WgbsSeqDepthDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/wgbs-seq-depth.html");
  await expect(page.getByTestId("wgbs-output")).toContainText("Pairs=310 M", { timeout: 25_000 });
  await page.getByTestId("wgbs-cov").fill("0");
  await expect(page.getByTestId("wgbs-error")).toBeVisible();
  await page.getByTestId("wgbs-cov").fill("30");
  await page.getByTestId("wgbs-tab-wgbs-dup-eff").click();
  await expect(page.getByTestId("wgbs-output")).toContainText("EffCov=24.0x");
  await page.getByTestId("wgbs-tab-wgbs-lambda-qc").click();
  await expect(page.getByTestId("wgbs-output")).toContainText("QC=PASS");
  await page.getByTestId("wgbs-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("WGBS Lambda QC,Value");
});
