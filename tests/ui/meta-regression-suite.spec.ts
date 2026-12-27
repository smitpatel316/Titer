import { expect, test } from "./fixtures";

test("MetaRegressionPanel estimates slope, validates empty input, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/meta-regression-suite.html");
  const slope = Number(await page.getByTestId("mr-slope").textContent({ timeout: 25_000 }));
  expect(slope).toBeCloseTo(0.2, 1);
  const r2 = Number(((await page.getByTestId("mr-r2").textContent()) ?? "").replace("%", ""));
  expect(r2).toBeGreaterThan(70);

  const orig = await page.getByTestId("mr-data-input").inputValue();
  await page.getByTestId("mr-data-input").fill("");
  await expect(page.getByTestId("mr-error")).toBeVisible();

  await page.getByTestId("mr-data-input").fill(orig);
  await page.getByTestId("mr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Estimate,SE,Stat,p-value");
});
