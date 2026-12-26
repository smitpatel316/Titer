import { expect, test } from "./fixtures";

test("ReliabilitySuitePanel computes Cronbach's alpha and switches to Fleiss' kappa", async ({ page }) => {
  await page.goto("/tests/ui/reliability-suite.html");
  await expect(page.getByTestId("rel-alpha-val")).toContainText("0.9", { timeout: 25_000 });
  await expect(page.getByTestId("rel-summary")).toContainText("Feldt CI");

  await page.getByTestId("rel-tab-fleiss").click();
  await expect(page.getByTestId("rel-kappa-val")).toContainText(/\d/);
  await expect(page.getByTestId("rel-tier")).toContainText(/Substantial|Almost Perfect/);
});
