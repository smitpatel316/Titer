import { expect, test } from "./fixtures";
test("KulczynskiSimilarityCalcPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/kulczynski-similarity-calc.html");
  await expect(page.getByTestId("kulc-output")).toContainText("Q=0.583", { timeout: 25_000 });
  await page.getByTestId("kulc-input").fill("0 0\n1 2");
  await expect(page.getByTestId("kulc-error")).toBeVisible();
  await page.getByTestId("kulc-input").fill("10 20 0\n10 10 20");
  await expect(page.getByTestId("kulc-output")).toContainText("B=0.833");
  await page.getByTestId("kulc-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Kulczynski Metric,Value,Notes");
});
