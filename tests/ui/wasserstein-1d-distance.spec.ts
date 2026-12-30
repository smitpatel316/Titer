import { expect, test } from "./fixtures";
test("Wasserstein1dDistancePanel computes W1, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/wasserstein-1d-distance.html");
  await expect(page.getByTestId("w1-output")).toContainText("W1=3.00", { timeout: 25_000 });
  await page.getByTestId("w1-input").fill("1 2");
  await expect(page.getByTestId("w1-error")).toBeVisible();
  await page.getByTestId("w1-input").fill("1 2 3 4 5\n4 5 6 7 8");
  await expect(page.getByTestId("w1-output")).toContainText("Δμ=-3.00");
  await page.getByTestId("w1-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Wasserstein-1D Metric,Value,Notes");
});
