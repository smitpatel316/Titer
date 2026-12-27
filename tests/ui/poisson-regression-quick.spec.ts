import { expect, test } from "./fixtures";

test("PoissonRegressionPanel computes exact IRR = 2.00 and emits table", async ({ page }) => {
  await page.goto("/tests/ui/poisson-regression-quick.html");
  await expect(page.getByTestId("pr-irr")).toHaveText("2.00", { timeout: 25_000 });
  await expect(page.getByTestId("pr-od")).toHaveText("No");

  await page.getByTestId("pr-create-table").click();
  await expect(page.locator("#created")).toHaveText(
    "Parameter,Estimate,SE,Quasi SE,p-value,95% CI Low,95% CI High",
  );
});
