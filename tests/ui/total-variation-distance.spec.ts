import { expect, test } from "./fixtures";
test("TotalVariationDistancePanel computes TV, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/total-variation-distance.html");
  await expect(page.getByTestId("tv-output")).toContainText("TV=0.40", { timeout: 25_000 });
  await page.getByTestId("tv-input").fill("1 2");
  await expect(page.getByTestId("tv-error")).toBeVisible();
  await page.getByTestId("tv-input").fill("10 20 30 40\n40 30 20 10");
  await expect(page.getByTestId("tv-output")).toContainText("Ov=0.60");
  await page.getByTestId("tv-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Total Variation Metric,Value,Notes");
});
