import { expect, test } from "./fixtures";

test("QuantileRegressionPanel resists outliers, adjusts tau live, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/quantile-regression.html");
  const slope50 = Number(await page.getByTestId("qr-slope").textContent({ timeout: 25_000 }));
  expect(slope50).toBeCloseTo(3.0, 0);
  const olsSlope = Number(await page.getByTestId("qr-ols-slope").textContent());
  expect(olsSlope).toBeGreaterThan(10);

  await page.getByTestId("qr-tau-input").fill("0.90");
  const slope90 = Number(await page.getByTestId("qr-slope").textContent());
  expect(slope90).toBeGreaterThan(slope50);

  await page.getByTestId("qr-tau-input").fill("");
  await expect(page.getByTestId("qr-error")).toBeVisible();

  await page.getByTestId("qr-tau-input").fill("0.50");
  await page.getByTestId("qr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Quantile Fit,OLS Reference,Notes");
});
