import { expect, test } from "./fixtures";
test("BhattacharyyaDistanceCalcPanel computes DB/BC, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/bhattacharyya-distance-calc.html");
  await expect(page.getByTestId("bh-output")).toContainText("DB=", { timeout: 25_000 });
  await page.getByTestId("bh-input").fill("1 2 3");
  await expect(page.getByTestId("bh-error")).toBeVisible();
  await page.getByTestId("bh-input").fill("10.0 10.5 11.2 10.8 11.0\n13.0 13.4 12.8 13.6 13.1");
  await expect(page.getByTestId("bh-output")).toContainText("BC=");
  await page.getByTestId("bh-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Bhattacharyya Metric,Value,Notes");
});
