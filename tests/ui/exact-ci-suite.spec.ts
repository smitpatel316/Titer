import { expect, test } from "./fixtures";

test("ExactCiPanel edits Binomial & Poisson tabs live and emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/exact-ci-suite.html");
  await expect(page.getByTestId("eci-cp-high")).toHaveText("0.0362", { timeout: 25_000 });

  await page.getByTestId("eci-successes").fill("25");
  await expect(page.getByTestId("eci-phat")).toHaveText("0.2500");

  await page.getByTestId("eci-tab-pois").click();
  await expect(page.getByTestId("eci-garwood-high")).toHaveText("36.89");

  await page.getByTestId("eci-events").fill("5");
  await expect(page.getByTestId("eci-pois-rate")).toHaveText("50.00");

  await page.getByTestId("eci-events").fill("");
  await expect(page.getByTestId("eci-error")).toBeVisible();

  await page.getByTestId("eci-events").fill("5");
  await page.getByTestId("eci-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Method,Rate,CI Low,CI High,Notes");
});
