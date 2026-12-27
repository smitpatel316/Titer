import { expect, test } from "./fixtures";

test("ExtremeValueGpdPanel fits heavy tail, validates threshold, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/extreme-value-gpd-suite.html");
  const xi = Number((await page.getByTestId("gpd-xi").textContent({ timeout: 25_000 })) ?? "0");
  expect(xi).toBeGreaterThan(0.15);
  await expect(page.getByTestId("gpd-regime")).toHaveText("Heavy Tail (Fréchet/Pareto)");

  await page.getByTestId("gpd-threshold-input").fill("500");
  await expect(page.getByTestId("gpd-error")).toBeVisible();

  await page.getByTestId("gpd-threshold-input").fill("10");
  await page.getByTestId("gpd-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});
