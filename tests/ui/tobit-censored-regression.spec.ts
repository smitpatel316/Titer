import { expect, test } from "./fixtures";

test("TobitRegressionPanel corrects left-censoring bias, validates inputs, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/tobit-censored-regression.html");
  const tobitSlope = Number((await page.getByTestId("tobit-slope").textContent({ timeout: 25_000 })) ?? "0");
  const olsSlope = Number((await page.getByTestId("tobit-ols-slope").textContent()) ?? "0");
  expect(tobitSlope).toBeGreaterThan(olsSlope);

  await page.getByTestId("tobit-threshold-input").fill("bad");
  await expect(page.getByTestId("tobit-error")).toBeVisible();

  await page.getByTestId("tobit-threshold-input").fill("3.0");
  await page.getByTestId("tobit-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Tobit MLE,Naive OLS");
});
