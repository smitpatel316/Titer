import { expect, test } from "./fixtures";
test("SavageExponentialScoresPanel computes Z & p, validates samples, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/savage-exponential-scores.html");
  await expect(page.getByTestId("sav-output")).toContainText("Z=", { timeout: 25_000 });
  await page.getByTestId("sav-input").fill("A: NaN, 1, 2\nB: 3, 4, 5");
  await expect(page.getByTestId("sav-error")).toBeVisible();
  await page.getByTestId("sav-input").fill("A: 1.2, 2.4, 3.1, 4.5\nB: 4.8, 6.9, 8.3, 11.2");
  await page.getByTestId("sav-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value");
});
