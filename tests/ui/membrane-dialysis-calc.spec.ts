import { expect, test } from "./fixtures";

test("MembraneDialysisDialog computes batch exchange, diafiltration & MWCO, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/membrane-dialysis-calc.html");
  await expect(page.getByTestId("dial-final")).toHaveText("0.50 mM", { timeout: 25_000 });
  await expect(page.getByTestId("dial-fold")).toHaveText("1000×");

  await page.getByTestId("dial-exch").fill("2.5");
  await expect(page.getByTestId("dial-error")).toBeVisible();
  await page.getByTestId("dial-exch").fill("3");

  await page.getByTestId("dial-tab-diafiltration").click();
  await expect(page.getByTestId("dial-df-rem")).toHaveText("99.33%");

  await page.getByTestId("dial-tab-mwco").click();
  await expect(page.getByTestId("dial-mwco-win")).toHaveText("15–50 kDa");
  await page.getByTestId("dial-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});
