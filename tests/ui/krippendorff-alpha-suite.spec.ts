import { expect, test } from "./fixtures";

test("KrippendorffAlphaPanel handles missing data, switches metric, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/krippendorff-alpha-suite.html");
  await expect(page.getByTestId("ka-alpha")).toHaveText("0.6216", { timeout: 25_000 });
  await expect(page.getByTestId("ka-missing")).toHaveText("16.7%");

  await page.getByTestId("ka-metric-select").selectOption("interval");
  await expect(page.getByTestId("ka-alpha")).toHaveText("0.8082");
  await expect(page.getByTestId("ka-tier")).toHaveText("Reliable (α ≥ 0.80)");

  await page.getByTestId("ka-nboot-input").fill("");
  await expect(page.getByTestId("ka-error")).toBeVisible();

  await page.getByTestId("ka-nboot-input").fill("500");
  await page.getByTestId("ka-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});
