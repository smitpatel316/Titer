import { expect, test } from "./fixtures";
test("PowerTwoRatesPoissonPanel computes person-time, validates equal rates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/power-two-rates-poisson.html");
  await expect(page.getByTestId("pois-output")).toContainText("Total=", { timeout: 25_000 });
  await page.getByTestId("pois-l2").fill("0.5");
  await expect(page.getByTestId("pois-error")).toBeVisible();
  await page.getByTestId("pois-l2").fill("0.8");
  await expect(page.getByTestId("pois-output")).toContainText("T₁=");
  await page.getByTestId("pois-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Poisson Rate Power,Value,Note");
});
