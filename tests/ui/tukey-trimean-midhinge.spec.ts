import { expect, test } from "./fixtures";
test("TukeyTrimeanMidhingePanel computes trimean and outliers, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/tukey-trimean-midhinge.html");
  await expect(page.getByTestId("tk-output")).toContainText("Trimean=18.0", { timeout: 25_000 });
  await page.getByTestId("tk-input").fill("1 2 3");
  await expect(page.getByTestId("tk-error")).toBeVisible();
  await page.getByTestId("tk-input").fill("10 12 14 16 18 20 22 24 100");
  await expect(page.getByTestId("tk-output")).toContainText("Out=1");
  await page.getByTestId("tk-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Tukey Resistant Metric,Value,Formula / Fence");
});
