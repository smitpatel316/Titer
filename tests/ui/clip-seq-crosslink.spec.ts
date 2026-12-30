import { expect, test } from "./fixtures";
test("ClipSeqCrosslinkDialog switches tabs, validates target, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clip-seq-crosslink.html");
  await expect(page.getByTestId("clp-output")).toContainText("Dil=200×", { timeout: 25_000 });
  await page.getByTestId("clp-target").fill("500");
  await expect(page.getByTestId("clp-error")).toBeVisible();
  await page.getByTestId("clp-target").fill("0.5");
  await page.getByTestId("clp-tab-clip-uv-fluence").click();
  await expect(page.getByTestId("clp-output")).toContainText("Time=100.0 s");
  await page.getByTestId("clp-tab-clip-ip-enrichment").click();
  await expect(page.getByTestId("clp-output")).toContainText("Fold=8.00×");
  await page.getByTestId("clp-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CLIP-seq IP vs Input Enrichment,Value");
});
