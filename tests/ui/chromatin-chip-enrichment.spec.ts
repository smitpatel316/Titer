import { expect, test } from "./fixtures";
test("ChromatinChipEnrichmentDialog switches tabs, validates Ct, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/chromatin-chip-enrichment.html");
  await expect(page.getByTestId("chip-output")).toContainText("0.250%", { timeout: 25_000 });
  await page.getByTestId("chip-tab-fold-enrichment").click();
  await expect(page.getByTestId("chip-output")).toContainText("32.0×");
  await page.getByTestId("chip-tab-spikein-scale").click();
  await expect(page.getByTestId("chip-output")).toContainText("2.00×");
  await page.getByTestId("chip-tab-percent-input").click();
  await page.getByTestId("chip-ip").fill("-1");
  await expect(page.getByTestId("chip-error")).toBeVisible();
  await page.getByTestId("chip-ip").fill("24");
  await page.getByTestId("chip-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Value");
});