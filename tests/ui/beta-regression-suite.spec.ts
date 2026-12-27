import { expect, test } from "./fixtures";

test("BetaRegressionPanel fits unit-interval proportions, validates bounds, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/beta-regression-suite.html");
  const r2 = Number((await page.getByTestId("beta-r2").textContent({ timeout: 25_000 })) ?? "0");
  expect(r2).toBeGreaterThan(0.95);

  await page.getByTestId("beta-data-input").fill("0, 0\n1, 0.2\n2, 0.4\n3, 0.6\n4, 0.8\n5, 1.0");
  await expect(page.getByTestId("beta-error")).toBeVisible();

  await page.getByTestId("beta-data-input").fill("-1,0.2\n0,0.4\n1,0.6\n2,0.8\n3,0.9\n4,0.95");
  await page.getByTestId("beta-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Estimate,Details");
});
