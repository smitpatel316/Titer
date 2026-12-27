import { expect, test } from "./fixtures";

test("HillSchildPanel computes Ki, Schild pA2, and Hill coefficient", async ({ page }) => {
  await page.goto("/tests/ui/hill-schild-pd.html");
  await expect(page.getByTestId("hs-ki")).toHaveText("50.00 nM", { timeout: 25_000 });

  await page.getByTestId("hs-tab-schild").click();
  await page.getByTestId("hs-schild-input").fill("1e-8, 2\n1e-7, 11\n1e-6, 101");
  await expect(page.getByTestId("hs-pa2")).toHaveText("8.00");

  await page.getByTestId("hs-create-table").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");

  await page.getByTestId("hs-tab-hill").click();
  await expect(page.getByTestId("hs-nh")).toHaveText("2.00");
});
