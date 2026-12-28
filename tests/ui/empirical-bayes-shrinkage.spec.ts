import { expect, test } from "./fixtures";

test("EmpiricalBayesPanel pools and shrinks estimates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/empirical-bayes-shrinkage.html");
  await expect(page.getByTestId("eb-mu")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("eb-posterior-1")).toBeVisible();
  await page.getByTestId("eb-data-input").fill("0.2, 0\n0.3, 0.1\n0.4, 0.1");
  await expect(page.getByTestId("eb-error")).toBeVisible();
  await page.getByTestId("eb-data-input").fill("0.20, 0.10\n0.55, 0.15\n-0.10, 0.12\n0.90, 0.30");
  await page.getByTestId("eb-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Unit,Estimate,SE,Shrinkage B,Posterior mean,95% CI low,95% CI high");
});
