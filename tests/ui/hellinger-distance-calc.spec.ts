import { expect, test } from "./fixtures";
test("HellingerDistanceCalcPanel computes H/BC, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/hellinger-distance-calc.html");
  await expect(page.getByTestId("hel-output")).toContainText("H=", { timeout: 25_000 });
  await page.getByTestId("hel-input").fill("1 2");
  await expect(page.getByTestId("hel-error")).toBeVisible();
  await page.getByTestId("hel-input").fill("10 20 30 40\n40 30 20 10");
  await expect(page.getByTestId("hel-output")).toContainText("BC=");
  await page.getByTestId("hel-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Hellinger Metric,Value,Notes");
});
