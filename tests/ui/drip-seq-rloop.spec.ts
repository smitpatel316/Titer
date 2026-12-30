import { expect, test } from "./fixtures";
test("DripSeqRloopDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/drip-seq-rloop.html");
  await expect(page.getByTestId("drip-output")).toContainText("S9.6=4.4 µL", { timeout: 25_000 });
  await page.getByTestId("drip-dna").fill("0");
  await expect(page.getByTestId("drip-error")).toBeVisible();
  await page.getByTestId("drip-dna").fill("4.4");
  await page.getByTestId("drip-tab-drip-rnaseh-enrichment").click();
  await expect(page.getByTestId("drip-output")).toContainText("Fold=6.0x");
  await page.getByTestId("drip-tab-drip-gc-skew").click();
  await expect(page.getByTestId("drip-output")).toContainText("Skew=0.30");
  await page.getByTestId("drip-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("DRIP-seq GC-Skew,Value");
});
