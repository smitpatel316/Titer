import { expect, test } from "./fixtures";
test("ChebyshevDistanceCalcPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/chebyshev-distance-calc.html");
  await expect(page.getByTestId("cheb-output")).toContainText("Linf=3.00", { timeout: 25_000 });
  await page.getByTestId("cheb-input").fill("1 2\n1 2 3");
  await expect(page.getByTestId("cheb-error")).toBeVisible();
  await page.getByTestId("cheb-input").fill("1 2 3\n1 5 2");
  await expect(page.getByTestId("cheb-output")).toContainText("L1=4.00");
  await page.getByTestId("cheb-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Chebyshev Metric,Value,Notes");
});
