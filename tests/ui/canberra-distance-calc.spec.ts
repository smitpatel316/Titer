import { expect, test } from "./fixtures";
test("CanberraDistanceCalcPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/canberra-distance-calc.html");
  await expect(page.getByTestId("canb-output")).toContainText("d=0.667", { timeout: 25_000 });
  await page.getByTestId("canb-input").fill("0 0\n0 0");
  await expect(page.getByTestId("canb-error")).toBeVisible();
  await page.getByTestId("canb-input").fill("1 2 3 0\n2 2 6 0");
  await expect(page.getByTestId("canb-output")).toContainText("Norm=");
  await page.getByTestId("canb-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Canberra Distance Metric,Value,Notes");
});
