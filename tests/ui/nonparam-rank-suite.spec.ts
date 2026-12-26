import { expect, test } from "./fixtures";

test("NonparamRankPanel computes Mann-Whitney U and switches to Wilcoxon Signed-Rank", async ({ page }) => {
  await page.goto("/tests/ui/nonparam-rank-suite.html");
  await expect(page.getByTestId("mw-u")).toHaveText("0.0", { timeout: 25_000 });
  await expect(page.getByTestId("mw-a12")).toHaveText("1.000 / 1.000");

  await page.getByTestId("nr-tab-wilcoxon").click();
  await expect(page.getByTestId("wx-w")).toHaveText("0.0");
  await expect(page.getByTestId("nr-summary")).toContainText("pseudomedian");
});
