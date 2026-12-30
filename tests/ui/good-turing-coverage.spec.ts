import { expect, test } from "./fixtures";
test("GoodTuringCoveragePanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/good-turing-coverage.html");
  await expect(page.getByTestId("gt-output")).toContainText("Cov=98.0%", { timeout: 25_000 });
  await page.getByTestId("gt-input").fill("0 0");
  await expect(page.getByTestId("gt-error")).toBeVisible();
  await page.getByTestId("gt-input").fill("1 1 2 5 11 30 50");
  await expect(page.getByTestId("gt-output")).toContainText("Unseen=0.020");
  await page.getByTestId("gt-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Good-Turing Metric,Value,Notes");
});
