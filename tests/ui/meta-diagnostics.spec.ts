import { expect, test } from "./fixtures";

test("MetaDiagnosticsPanel identifies outlier, displays Fail-Safe N, and switches estimator", async ({ page }) => {
  await page.goto("/tests/ui/meta-diagnostics.html");
  await expect(page.getByTestId("meta-diag-influential")).toHaveText("Outlier E", { timeout: 25_000 });
  await expect(page.getByTestId("meta-diag-failsafe")).toContainText("bench 35");
  await expect(page.getByTestId("meta-diag-table").locator("tbody tr")).toHaveCount(5);

  const remlEst = await page.getByTestId("meta-diag-estimate").textContent();
  await page.getByTestId("meta-diag-method-fixed").click();
  const fixedEst = await page.getByTestId("meta-diag-estimate").textContent();
  expect(fixedEst).not.toBe(remlEst);
});
