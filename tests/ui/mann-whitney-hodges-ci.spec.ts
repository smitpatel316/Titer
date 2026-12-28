import { expect, test } from "./fixtures";
test("MannWhitneyHodgesCiPanel computes HL/A12, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/mann-whitney-hodges-ci.html");
  await expect(page.getByTestId("mw-output")).toContainText("HL Shift:", { timeout: 25_000 });
  await page.getByTestId("mw-input").fill("A: 5, 5\nB: 5, 5");
  await expect(page.getByTestId("mw-error")).toBeVisible();
  await page.getByTestId("mw-input").fill("A: 12, 13, 14\nB: 9, 10, 11");
  await page.getByTestId("mw-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Note");
});
