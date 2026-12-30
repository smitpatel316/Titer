import { expect, test } from "./fixtures";
test("CageseqTssEnrichmentDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cageseq-tss-enrichment.html");
  await expect(page.getByTestId("cage-output")).toContainText("Fold=6.25x", { timeout: 25_000 });
  await page.getByTestId("cage-prom").fill("-1");
  await expect(page.getByTestId("cage-error")).toBeVisible();
  await page.getByTestId("cage-prom").fill("25");
  await page.getByTestId("cage-tab-cage-cap-efficiency").click();
  await expect(page.getByTestId("cage-output")).toContainText("Cap=45.0%");
  await page.getByTestId("cage-tab-cage-promoter-width").click();
  await expect(page.getByTestId("cage-output")).toContainText("IQW=6 bp");
  await page.getByTestId("cage-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CAGE Promoter Width,Value");
});
