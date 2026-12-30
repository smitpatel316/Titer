import { expect, test } from "./fixtures";
test("MmdRbfTwoSamplePanel computes MMD, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/mmd-rbf-two-sample.html");
  await expect(page.getByTestId("mmd-output")).toContainText("MMD=", { timeout: 25_000 });
  await page.getByTestId("mmd-input").fill("1 2");
  await expect(page.getByTestId("mmd-error")).toBeVisible();
  await page.getByTestId("mmd-input").fill("1 2 3 4 5\n5 6 7 8 9");
  await expect(page.getByTestId("mmd-output")).toContainText("σ=");
  await page.getByTestId("mmd-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("RBF MMD Metric,Value,Notes");
});
