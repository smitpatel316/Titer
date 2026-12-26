import { expect, test } from "./fixtures";

test("PoissonRatesPanel computes exact IRR and switches to single Garwood rate", async ({ page }) => {
  await page.goto("/tests/ui/poisson-rates.html");
  await expect(page.getByTestId("pr-irr")).toHaveText("2.40", { timeout: 25_000 });
  await expect(page.getByTestId("pr-summary")).toContainText("Significant");

  await page.getByTestId("pr-tab-single").click();
  await expect(page.getByTestId("pr-single-rate")).toHaveText("0.2400");
  await expect(page.getByTestId("pr-garwood")).toContainText("[");
});
