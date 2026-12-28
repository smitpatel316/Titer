import { expect, test } from "./fixtures";

test("DiagnosticOddsBivariatePanel pools DTA metrics, validates input, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/diagnostic-odds-bivariate.html");
  await expect(page.getByTestId("dta-output")).toContainText("Pooled Se", { timeout: 25_000 });

  await page.getByTestId("dta-input").fill("A,10,bad,2,30\nB,12,3,2,28");
  await expect(page.getByTestId("dta-error")).toBeVisible();

  await page.getByTestId("dta-input").fill("A,42,8,6,94\nB,35,10,5,80");
  await page.getByTestId("dta-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Estimate,95% CI / Detail");
});
