import { expect, test } from "./fixtures";
test("KaplanMeierMedianCiPanel computes medians, handles Not reached, validates rows, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/kaplan-meier-median-ci.html");
  await expect(page.getByTestId("kmmed-output")).toContainText("Control:", { timeout: 25_000 });
  await page.getByTestId("kmmed-input").fill("2,1,NaN\n5,0,Ctrl");
  await expect(page.getByTestId("kmmed-error")).toBeVisible();
  await page.getByTestId("kmmed-input").fill("time,event\n2,1\n5,0\n8,0\n12,0");
  await expect(page.getByTestId("kmmed-output")).toContainText("Not reached");
  await page.getByTestId("kmmed-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Group,Metric,Estimate,95% CI (log-log)");
});