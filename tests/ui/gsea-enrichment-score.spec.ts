import { expect, test } from "./fixtures";
test("GseaEnrichmentPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/gsea-enrichment-score.html");
  await expect(page.getByTestId("gsea-output")).toContainText('ES=', { timeout: 25_000 });
  await page.getByTestId("gsea-input").fill('5,abc');
  await expect(page.getByTestId("gsea-error")).toBeVisible();
  await page.getByTestId("gsea-input").fill('5,1\n4,1\n3,1\n2,0\n1,0\n0.5,0\n0,0\n-1,0\n-2,0\n-3,0');
  await page.getByTestId("gsea-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('GSEA enrichment score,Value');
});
