import { expect, test } from "./fixtures";
test("MantelHaenszelBreslowDayPanel computes OR_MH & Tarone chi2, validates strata, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/mantel-haenszel-breslow-day.html");
  await expect(page.getByTestId("bd-output")).toContainText("OR_MH=", { timeout: 25_000 });
  await page.getByTestId("bd-input").fill("bad row");
  await expect(page.getByTestId("bd-error")).toBeVisible();
  await page.getByTestId("bd-input").fill("Center1 12 8 6 14\nCenter2 18 12 9 21");
  await expect(page.getByTestId("bd-output")).toContainText("Tarone χ²=");
  await page.getByTestId("bd-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric / Stratum,Observed / Stat,Variance / p-value");
});
