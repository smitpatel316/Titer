import { expect, test } from "./fixtures";

test("HillSchildPanel computes Ki, Schild pA2, and Hill coefficient", async ({ page }) => {
  await page.goto("/tests/ui/hill-schild-pd.html");
  await expect(page.getByTestId("hs-ki")).toHaveText("50.00 nM", { timeout: 25_000 });

  await page.getByTestId("hs-tab-schild").click();
  await expect(page.getByTestId("hs-pa2")).toHaveText("8.00");

  await page.getByTestId("hs-create-table").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");

  await page.getByTestId("hs-tab-hill").click();
  await expect(page.getByTestId("hs-nh")).toHaveText("2.00");
});
