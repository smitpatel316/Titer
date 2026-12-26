import { expect, test } from "./fixtures";

test("KmLogRankPanel computes Mantel-Cox chi2, p-value, median survival, and hazard ratio", async ({ page }) => {
  await page.goto("/tests/ui/km-logrank.html");
  await expect(page.getByTestId("km-badge")).toHaveText("Significant difference", { timeout: 25_000 });
  await expect(page.getByTestId("km-chi2")).toContainText(/\d/);
  await expect(page.getByTestId("km-median")).toHaveText("18 / NR");
  await expect(page.getByTestId("km-hr")).toContainText(/\d/);
});
