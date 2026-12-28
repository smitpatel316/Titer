import { expect, test } from "./fixtures";
test("BayesFactorProportionPanel switches tabs, validates k, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/bayes-factor-proportion.html");
  await expect(page.getByTestId("bf-output")).toContainText("BF₁₀: 3.22", { timeout: 25_000 });
  await page.getByTestId("bf-tab-correlation-bf10").click();
  await expect(page.getByTestId("bf-output")).toContainText("BF₁₀:");
  await page.getByTestId("bf-tab-binomial-bf10").click();
  await page.getByTestId("bf-k").fill("25");
  await expect(page.getByTestId("bf-error")).toBeVisible();
  await page.getByTestId("bf-k").fill("15");
  await page.getByTestId("bf-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Note");
});