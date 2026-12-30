import { expect, test } from "./fixtures";
test("TerryHoeffdingScoresPanel computes z/p, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/terry-hoeffding-scores.html");
  await expect(page.getByTestId("th-output")).toContainText("z=", { timeout: 25_000 });
  await page.getByTestId("th-input").fill("1 2 3");
  await expect(page.getByTestId("th-error")).toBeVisible();
  await page.getByTestId("th-input").fill("10.2 11.4 12.1 13.0 13.8\n7.5 8.1 8.9 9.2 9.8");
  await expect(page.getByTestId("th-output")).toContainText("p=");
  await page.getByTestId("th-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Terry-Hoeffding Metric,Value,Notes");
});
