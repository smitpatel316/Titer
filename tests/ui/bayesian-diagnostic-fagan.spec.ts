import { expect, test } from "./fixtures";
test("BayesianDiagnosticFaganPanel chains LRs, validates prob, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/bayesian-diagnostic-fagan.html");
  await expect(page.getByTestId("fagan-output")).toContainText("Post-test Prob:", { timeout: 25_000 });
  await page.getByTestId("fagan-pre").fill("1.5");
  await expect(page.getByTestId("fagan-error")).toBeVisible();
  await page.getByTestId("fagan-pre").fill("0.10");
  await page.getByTestId("fagan-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Test,Result,LR,Pre Prob,Post Prob");
});
