import { expect, test } from "./fixtures";
test("SpearmanFootruleRankPanel computes F/Sim/p, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/spearman-footrule-rank.html");
  await expect(page.getByTestId("sfr-output")).toContainText("Sim=1.00", { timeout: 25_000 });
  await page.getByTestId("sfr-input").fill("1 1\n2 2");
  await expect(page.getByTestId("sfr-error")).toBeVisible();
  await page.getByTestId("sfr-input").fill("1 1\n2 2\n3 3\n4 4\n5 5\n6 6\n7 7\n8 8");
  await expect(page.getByTestId("sfr-output")).toContainText("F=0.0");
  await page.getByTestId("sfr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Spearman Footrule Metric,Value,Note");
});
