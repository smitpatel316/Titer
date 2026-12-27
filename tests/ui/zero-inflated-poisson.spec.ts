import { expect, test } from "./fixtures";

test("ZeroInflatedPoissonPanel detects excess zeros, validates counts, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/zero-inflated-poisson.html");
  const pi = Number(((await page.getByTestId("zip-pi").textContent({ timeout: 25_000 })) ?? "").replace("%", ""));
  expect(pi).toBeGreaterThan(25);

  await page.getByTestId("zip-data-input").fill("0, -2, 1, 2");
  await expect(page.getByTestId("zip-error")).toBeVisible();

  await page.getByTestId("zip-data-input").fill("0,0,0,0,0,0,2,3,4,3,5,4,3,2");
  await page.getByTestId("zip-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Estimate,Notes");
});
