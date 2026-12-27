import { expect, test } from "./fixtures";

test("TrendChangePointPanel computes Theil-Sen slope, Kendall tau, and emits table", async ({ page }) => {
  await page.goto("/tests/ui/trend-changepoint.html");
  await expect(page.getByTestId("tc-slope")).toHaveText("2.000", { timeout: 25_000 });
  await expect(page.getByTestId("tc-tau")).toHaveText("1.000");
  await expect(page.getByTestId("tc-dir")).toHaveText("Increasing");

  await page.getByTestId("tc-create-table").click();
  await expect(page.locator("#created")).toHaveText("Metric,Estimate,95% CI / Detail,p-value");
});
