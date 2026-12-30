import { expect, test } from "./fixtures";
test("EnergyDistanceTwoSamplePanel computes E/T, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/energy-distance-two-sample.html");
  await expect(page.getByTestId("ed-output")).toContainText("E=", { timeout: 25_000 });
  await page.getByTestId("ed-input").fill("1 2");
  await expect(page.getByTestId("ed-error")).toBeVisible();
  await page.getByTestId("ed-input").fill("1 2 3 4 5\n5 6 7 8 9");
  await expect(page.getByTestId("ed-output")).toContainText("T=");
  await page.getByTestId("ed-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Energy Distance Metric,Value,Notes");
});
