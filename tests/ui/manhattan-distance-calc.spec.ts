import { expect, test } from "./fixtures";
test("ManhattanDistanceCalcPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/manhattan-distance-calc.html");
  await expect(page.getByTestId("manh-output")).toContainText("L1=6.00", { timeout: 25_000 });
  await page.getByTestId("manh-input").fill("1 2\n1 2 3");
  await expect(page.getByTestId("manh-error")).toBeVisible();
  await page.getByTestId("manh-input").fill("1 2 3\n2 4 6");
  await expect(page.getByTestId("manh-output")).toContainText("MAD=2.00");
  await page.getByTestId("manh-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Manhattan L_1 Metric,Value,Notes");
});
